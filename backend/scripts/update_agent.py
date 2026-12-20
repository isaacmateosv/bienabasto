"""Actualizador de BienAbasto para ejecutarse en el host de Docker Compose."""

import argparse
import fcntl
import json
import logging
import os
import re
import subprocess
import tempfile
import time
from pathlib import Path
from urllib.request import Request, urlopen

IMAGE = "ghcr.io/isaacmateosv/bienabasto"
RELEASE = "https://api.github.com/repos/isaacmateosv/bienabasto/releases/latest"
PROJECT = Path(__file__).resolve().parents[2]
VERSION = re.compile(r"(0|[1-9][0-9]*)\.(0|[1-9][0-9]*)\.(0|[1-9][0-9]*)")
SQLITE_BACKUP = """
import os, shutil, sqlite3, sys, tempfile
from pathlib import Path

url = os.environ["DATABASE_URL"]
if not url.startswith("sqlite:///"):
    raise ValueError("Unsupported database URL")
source = Path(url[len("sqlite:///"):]).resolve()
with tempfile.NamedTemporaryFile(dir="/tmp") as file:
    with sqlite3.connect(source.as_uri() + "?mode=ro", uri=True) as db, sqlite3.connect(file.name) as copy:
        db.backup(copy)
        if copy.execute("PRAGMA quick_check").fetchone() != ("ok",):
            raise ValueError("Invalid backup")
    shutil.copyfileobj(file, sys.stdout.buffer)
"""


def version_tuple(value):
    match = VERSION.fullmatch(value)
    if not match:
        raise ValueError("Expected a stable release version")
    return tuple(map(int, match.groups()))


def latest_release():
    request = Request(RELEASE, headers={"Accept": "application/vnd.github+json", "User-Agent": "BienAbasto-Updater"})
    with urlopen(request, timeout=15) as response:
        tag = json.load(response)["tag_name"]
    if not tag.startswith("v"):
        raise ValueError("Invalid release tag")
    version = tag[1:]
    version_tuple(version)
    return version


class Updater:
    def __init__(self, compose_file, root):
        self.root = root
        self.state = root / "state" / "status.json"
        self.requests = root / "requests"
        self.command = ["docker", "compose", "-f", str(compose_file), "-f", str(PROJECT / "docker-compose.update.yml")]
        self.env = {**os.environ, "BIENABASTO_UPDATE_HOST_DIR": str(root)}
        self.sqlite = compose_file.name == "docker-compose.sqlite.yml"

    def compose(self, *args, image=IMAGE, tag="latest", **kwargs):
        return subprocess.run([*self.command, *args], cwd=PROJECT, env={**self.env, "IMAGE": image, "TAG": tag},
                              check=True, timeout=360, **kwargs)

    def installed(self):
        app = self.compose("ps", "-q", "app", capture_output=True, text=True).stdout.strip()
        if not app:
            raise ValueError("Compose application is not running")
        fields = '{{.Image}} {{index .Config.Labels "org.opencontainers.image.version"}}'
        return subprocess.check_output(["docker", "inspect", "--format", fields, app], text=True, timeout=20).split()

    def publish(self, phase, latest=None, available=False):
        temporary = self.state.with_suffix(".tmp")
        temporary.write_text(json.dumps({"phase": phase, "latest": latest, "available": available}))
        temporary.chmod(0o644)
        temporary.replace(self.state)

    def backup(self, current):
        folder = self.root / "backups"
        folder.mkdir(mode=0o700, exist_ok=True)
        suffix = ".db" if self.sqlite else ".dump"
        with tempfile.NamedTemporaryFile(dir=folder, prefix=f"before-{current}-", suffix=suffix, delete=False) as backup:
            target = Path(backup.name)
            try:
                if self.sqlite:
                    self.compose("exec", "-T", "app", "python", "-c", SQLITE_BACKUP, stdout=backup)
                else:
                    self.compose("exec", "-T", "db", "sh", "-ec",
                                 'pg_dump --format=custom --username="$POSTGRES_USER" --dbname="$POSTGRES_DB"',
                                 stdout=backup)
                    with target.open("rb") as archive:
                        self.compose("exec", "-T", "db", "pg_restore", "--list", stdin=archive, stdout=subprocess.DEVNULL)
                if target.stat().st_size == 0:
                    raise ValueError("Empty backup")
            except Exception:
                target.unlink(missing_ok=True)
                raise
        logging.info("Saved backup %s", target)

    def run(self, apply, reviewed=None):
        latest, available = None, False
        self.publish("checking")
        try:
            old_image, current = self.installed()
            latest = latest_release()
            available = version_tuple(latest) > version_tuple(current)
            if not apply or not available or (reviewed is not None and latest != reviewed):
                self.publish("ready", latest, available)
                return
            self.publish("updating", latest, True)
            self.compose("pull", "app", tag=latest)
            label = '{{index .Config.Labels "org.opencontainers.image.version"}}'
            pulled_version = subprocess.check_output(["docker", "image", "inspect", "--format", label, f"{IMAGE}:{latest}"],
                                                     text=True, timeout=20).strip()
            if pulled_version != latest:
                raise ValueError("Unexpected version in the release image")
            self.backup(current)
            rollback = "bienabasto-local-rollback"
            subprocess.run(["docker", "image", "tag", old_image, f"{rollback}:{current}"], check=True, timeout=20)
            restart = ("up", "-d", "--no-deps", "--no-build", "--pull", "never", "--wait", "--wait-timeout", "120", "app")
            try:
                self.compose(*restart, tag=latest)
                if self.installed()[1] != latest:
                    raise ValueError("Container did not switch to the requested version")
            except (ValueError, subprocess.SubprocessError):
                logging.exception("Update failed, restoring previous application image")
                self.compose(*restart, image=rollback, tag=current)
                self.publish("rolled_back", latest, True)
                return
            self.publish("updated", latest)
        except (OSError, ValueError, KeyError, subprocess.SubprocessError):
            logging.exception("Unable to complete update operation")
            self.publish("failed", latest, available)

    def serve(self):
        self.state.parent.mkdir(mode=0o755, parents=True, exist_ok=True)
        self.state.parent.chmod(0o755)
        self.requests.mkdir(mode=0o777, exist_ok=True)
        self.requests.chmod(0o777)  # El contenedor de la app usa otro UID.
        with (self.root / "agent.lock").open("a") as lock:
            fcntl.flock(lock, fcntl.LOCK_EX | fcntl.LOCK_NB)
            next_check = 0
            while True:
                check, apply = (self.requests / name for name in ("check", "apply"))
                requested = [path for path in (check, apply) if path.is_file()]
                if requested or time.monotonic() >= next_check:
                    # No instales una versión distinta de la que se mostró en Ajustes.
                    reviewed = None
                    if apply in requested:
                        try:
                            previous = json.loads(self.state.read_text())
                            if previous.get("available") and time.time() - apply.stat().st_mtime <= 120:
                                reviewed = previous.get("latest")
                        except (OSError, ValueError):
                            pass
                    self.run(bool(reviewed), reviewed)
                    for path in requested:
                        path.unlink(missing_ok=True)
                    next_check = time.monotonic() + 30 * 60
                time.sleep(3)


def main():
    parser = argparse.ArgumentParser(description=__doc__)
    parser.add_argument("--compose-file", type=Path, default=PROJECT / "docker-compose.yml")
    parser.add_argument("--data-dir", type=Path, default=PROJECT / "backend/data/updater")
    args = parser.parse_args()
    os.umask(0o077)
    logging.basicConfig(level=logging.INFO, format="%(asctime)s %(levelname)s %(message)s")
    Updater(args.compose_file.resolve(), args.data_dir.resolve()).serve()


if __name__ == "__main__":
    main()
