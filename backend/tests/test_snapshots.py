import os
import time
from concurrent.futures import ThreadPoolExecutor

import pytest

from app import snapshots
from tests.test_backup import admin_client
from tests.test_features import client, register


@pytest.fixture
def storage(tmp_path, monkeypatch):
    def setup():
        monkeypatch.setenv("BACKUP_DIR", str(tmp_path / "copies"))
        monkeypatch.setenv("BACKUP_KEY_FILE", str(tmp_path / "private" / "recovery.key"))
        monkeypatch.setattr(snapshots, "_failed", False)
    return setup


def test_snapshot_access_recovery_and_tampering(storage, monkeypatch, tmp_path):
    c = admin_client("snapshot-admin@example.com")
    other = client()
    register(other, "snapshot-staff@example.com")
    storage()
    c.post("/api/items", json={"name": "Chispas de chocolate", "unit": "g", "quantity": 850})
    state = c.post("/api/admin/snapshots").json()
    name = state["files"][0]["name"]
    route = "/api/admin/snapshots"
    for path in [route, route + "/key", route + "/" + name]:
        assert other.get(path).status_code == 403
    assert other.post(route).status_code == 403
    assert c.get(route + "/other.txt").status_code == 404
    data = c.get(route + "/" + name).content
    assert data.startswith(snapshots.MAGIC) and b"Chispas de chocolate" not in data
    key = c.get(route + "/key").text
    assert len(key) == 44 and key.encode() not in data
    c.post("/api/items", json={"name": "Posterior", "quantity": 5})
    restore = "/api/admin/restore?confirm=replace"
    for body, headers in [(data, {"X-Recovery-Key": "incorrecta"}), (data[:-1], {})]:
        assert c.post(restore, content=body, headers=headers).status_code == 400
        assert len(c.get("/api/items").json()) == 2
    monkeypatch.setenv("BACKUP_KEY_FILE", str(tmp_path / "other.key"))
    monkeypatch.setenv("BACKUP_DIR", str(tmp_path / "other-copies"))
    assert c.post(restore, content=data, headers={"X-Recovery-Key": key}).status_code == 200
    assert snapshots.status()["files"][0]["kind"] == "restore"
    assert c.get("/api/items").status_code == 401
    auth = c.post("/api/auth/login", json={"email": "snapshot-admin@example.com", "password": "secreto12"}).json()
    c.headers["Authorization"] = "Bearer " + auth["token"]
    assert [row["quantity"] for row in c.get("/api/items").json()] == [850]


def test_daily_retention_and_retries(storage, monkeypatch):
    c = admin_client("daily@example.com")
    storage()
    monkeypatch.setitem(snapshots.LIMITS, "daily", 2)
    with ThreadPoolExecutor(max_workers=2) as executor:
        list(executor.map(snapshots.save, ["daily", "daily"]))
    assert len(snapshots.status()["files"]) == 1
    previous = snapshots._files()[0]
    other = previous.parent / "keep.txt"
    other.write_text("keep")
    at = time.time() - 3 * 86400
    os.utime(previous, (at, at))
    snapshots.save()
    at += 86400
    os.utime(snapshots._files()[0], (at, at))
    snapshots.save("manual")
    with monkeypatch.context() as patch:
        def full(*args):
            raise OSError("disk full")
        patch.setattr(snapshots, "_save", full)
        assert c.post("/api/admin/snapshots").status_code == 503
        assert snapshots.status()["failed"]
        assert previous.is_file()
    snapshots.save()
    assert not snapshots.status()["failed"]
    assert not previous.exists() and other.is_file()
    assert sorted(e["kind"] for e in snapshots.status()["files"]) == ["daily", "daily", "manual"]
    snapshots.key_path().unlink()
    with pytest.raises(OSError):
        snapshots.save("manual")
    assert snapshots.status()["failed"] and not snapshots.key_path().exists()
