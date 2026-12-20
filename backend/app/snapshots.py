"""Copias cifradas del servidor. Se ejecuta en el proceso único de BienAbasto."""
import asyncio
import base64
import json
import logging
import os
import re
import secrets
import tempfile
import threading
from contextlib import suppress
from datetime import datetime, timedelta, timezone
from pathlib import Path

from cryptography.exceptions import InvalidTag
from cryptography.hazmat.primitives.ciphers.aead import AESGCM
from sqlmodel import Session, select

from . import backup
from .db import engine
from .models import User

log = logging.getLogger("bienabasto.snapshots")
MAGIC = b"BienAbasto-1\n"
MAX_FILE = backup.MAX_BYTES + len(MAGIC) + 12 + 16
INVALID = "La clave no corresponde a esta copia o el archivo está dañado"
UNAVAILABLE = "No se pudo guardar el respaldo. Revisa el espacio disponible y los permisos de la carpeta"
LIMITS = {"daily": 14, "manual": 5, "restore": 3}
NAME = re.compile(r"bienabasto-(daily|manual|restore)-\d{8}T\d{12}Z\.bab")
_lock = threading.Lock()
_failed = False


def enabled():
    return bool(os.getenv("BACKUP_DIR"))


def folder():
    return Path(os.environ["BACKUP_DIR"])


def key_path():
    return Path(os.getenv("BACKUP_KEY_FILE") or "./data/recovery.key")


def _files():
    return sorted((p for p in folder().iterdir() if NAME.fullmatch(p.name)
                   and not p.is_symlink() and p.is_file()), key=lambda p: p.stat().st_mtime_ns, reverse=True)


def _save(path, data):
    fd, temp = tempfile.mkstemp(dir=path.parent)
    try:
        with os.fdopen(fd, "wb") as f:
            f.write(data)
            f.flush()
            os.fsync(f.fileno())
        os.replace(temp, path)
    finally:
        Path(temp).unlink(missing_ok=True)


def _key():
    path = key_path()
    if not path.exists():
        # No se debe rotar una clave perdida en silencio.
        if _files():
            raise OSError("Missing recovery key")
        path.parent.mkdir(mode=0o700, parents=True, exist_ok=True)
        _save(path, base64.urlsafe_b64encode(AESGCM.generate_key(bit_length=256)))
    return path.read_bytes().strip()


def decrypt(data, supplied=""):
    if not data.startswith(MAGIC):
        return data
    n = len(MAGIC)
    try:
        key = supplied.strip().encode("ascii") if supplied else key_path().read_bytes().strip()
        cipher = AESGCM(base64.urlsafe_b64decode(key))
        return cipher.decrypt(data[n:n+12], data[n+12:], MAGIC)
    except (OSError, InvalidTag, ValueError, TypeError) as exc:
        raise backup.BackupError(INVALID) from exc


def _iso(path):
    return datetime.fromtimestamp(path.stat().st_mtime, timezone.utc)


def status():
    if not enabled():
        return {"enabled": False}
    try:
        entries = [{"name": p.name, "created_at": _iso(p).isoformat(), "kind": NAME.fullmatch(p.name)[1]}
                   for p in _files()]
        return {"enabled": True, "failed": _failed, "files": entries, "key_ready": key_path().is_file(),
                "keep": LIMITS["daily"]}
    except OSError:
        return {"enabled": True, "failed": True, "files": [], "key_ready": False, "keep": LIMITS["daily"]}


def save(kind="daily"):
    global _failed
    if not enabled():
        return
    with _lock:
        try:
            folder().mkdir(mode=0o700, parents=True, exist_ok=True)
            now = datetime.now(timezone.utc)
            older = [p for p in _files() if NAME.fullmatch(p.name)[1] == kind]
            if kind == "daily" and older and timedelta(0) <= now - _iso(older[0]) < timedelta(days=1):
                if not key_path().is_file():
                    raise OSError("Missing recovery key")
                return
            with Session(engine) as db:
                if db.exec(select(User.id).limit(1)).first() is None:
                    return
            doc = backup.export_backup(os.getenv("APP_VERSION", "dev"))
            raw = json.dumps(doc, separators=(",", ":"), ensure_ascii=False, allow_nan=False).encode()
            if len(raw) > backup.MAX_BYTES:
                raise backup.BackupError("El archivo es demasiado grande")
            key = _key()
            nonce = secrets.token_bytes(12)
            encrypted = MAGIC + nonce + AESGCM(base64.urlsafe_b64decode(key)).encrypt(nonce, raw, MAGIC)
            target = folder() / f"bienabasto-{kind}-{now:%Y%m%dT%H%M%S%fZ}.bab"
            _save(target, encrypted)
            try:
                if decrypt(target.read_bytes()) != raw:
                    raise OSError("Backup verification failed")
            except Exception:
                target.unlink(missing_ok=True)
                raise
            # Las copias manuales y las previas a una restauración tienen su propia retención.
            for expired in older[LIMITS[kind] - 1:]:
                expired.unlink(missing_ok=True)
            _failed = False
            log.info("Respaldo cifrado verificado %s", target.name)
        except Exception:
            _failed = True
            log.exception("No se pudo crear el respaldo automático")
            raise


async def schedule():
    while True:
        # save registra el fallo y lo muestra en Ajustes. Reintentar sin detener el servidor.
        with suppress(Exception):
            await asyncio.to_thread(save)
        await asyncio.sleep(300)
