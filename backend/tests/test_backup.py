"""Copias de seguridad y migración desde la app (Ajustes → Servidor y primera pantalla)."""
import json
import os
from pathlib import Path
import sqlite3
import tempfile

import pytest
from sqlmodel import Session, select

from app.db import engine
from app.models import Item, User
from tests.test_features import client, register
from tests.test_server_settings import make_admin


def admin_client(email):
    c = client()
    register(c, email)
    make_admin(email)
    return c


def test_backup_roundtrip_replaces_everything():
    c = admin_client("bk-admin@x.com")
    c.post("/api/items", json={"name": "Café", "quantity": 3, "min_quantity": 1})
    r = c.get("/api/admin/backup")
    assert r.status_code == 200 and "attachment" in r.headers["content-disposition"]
    doc = r.json()
    assert doc["format"] == "bienabasto-backup" and "session" not in doc["tables"]
    # Algo creado después de la copia desaparece al restaurar
    c.post("/api/items", json={"name": "Después de la copia", "quantity": 1})
    # Sin confirmación no hace nada
    assert c.post("/api/admin/restore", content=json.dumps(doc)).status_code == 400
    r = c.post("/api/admin/restore?confirm=replace", content=json.dumps(doc))
    assert r.status_code == 200, r.text
    assert r.json()["users"] >= 1 and r.json()["items"] >= 1
    with Session(engine) as db:
        names = {i.name for i in db.exec(select(Item))}
    assert "Café" in names and "Después de la copia" not in names
    # Las sesiones no viajan: hay que volver a entrar, con la misma contraseña
    assert c.get("/api/me").status_code == 401
    assert client().post("/api/auth/login", json={"email": "bk-admin@x.com", "password": "secreto12"}).status_code == 200


@pytest.mark.skipif(engine.dialect.name != "sqlite", reason="Requiere el archivo SQLite de la instalación")
def test_restore_directly_from_sqlite_file():
    c = admin_client("bk-sqlite@x.com")
    data = Path(engine.url.database).read_bytes()
    r = c.post("/api/admin/restore?confirm=replace", content=data)
    assert r.status_code == 200, r.text
    assert client().post("/api/auth/login", json={"email": "bk-sqlite@x.com", "password": "secreto12"}).status_code == 200


def test_restore_old_database_without_new_columns():
    """Una base de una versión anterior (sin columnas nuevas) se restaura con valores por defecto."""
    c = admin_client("bk-old@x.com")
    fd, path = tempfile.mkstemp(suffix=".db")
    os.close(fd)
    con = sqlite3.connect(path)
    con.executescript("""
        CREATE TABLE workspace (id INTEGER PRIMARY KEY, name VARCHAR, profile VARCHAR, join_code VARCHAR,
            currency VARCHAR, coverage_days INTEGER, default_lead_time_days INTEGER, forecast_window_days INTEGER,
            created_at DATETIME);
        CREATE TABLE user (id INTEGER PRIMARY KEY, workspace_id INTEGER, email VARCHAR, name VARCHAR,
            password_hash VARCHAR, role VARCHAR, created_at DATETIME);
        INSERT INTO workspace VALUES (1, 'Casa vieja', 'hogar', 'ABC123', '$', 7, 0, 30, '2025-01-01 10:00:00');
    """)
    with Session(engine) as db:
        h = db.exec(select(User).where(User.email == "bk-old@x.com")).one().password_hash
    con.execute("INSERT INTO user VALUES (1, 1, 'viejo@x.com', 'Viejo', ?, 'owner', '2025-01-01 10:00:00')", (h,))
    con.commit()
    con.close()
    r = c.post("/api/admin/restore?confirm=replace", content=Path(path).read_bytes())
    os.unlink(path)
    assert r.status_code == 200, r.text
    c2 = client()
    r = c2.post("/api/auth/login", json={"email": "viejo@x.com", "password": "secreto12"})
    assert r.status_code == 200, r.text
    me = r.json()
    assert me["workspace"]["name"] == "Casa vieja" and me["user"]["lang"] == "es"
    assert me["user"]["is_admin"] is True  # nadie administraba: lo hace el primer usuario


def test_rejects_other_files_and_first_install_route_needs_empty_server():
    c = admin_client("bk-bad@x.com")
    r = c.post("/api/admin/restore?confirm=replace", content=b"hola")
    assert r.status_code == 400 and "BienAbasto" in r.json()["detail"]
    assert client().get("/api/config").json()["can_restore"] is False
    assert client().post("/api/setup/restore", content=b"{}").status_code == 403


def test_setup_restore_checks_again_before_replacing_data():
    from app import backup

    c = admin_client("bk-setup@x.com")
    tables = c.get("/api/admin/backup").json()["tables"]
    c.post("/api/items", json={"name": "Pan", "quantity": 4})
    # Simula una copia ya validada mientras otra persona termina el primer registro.
    with pytest.raises(backup.AlreadyInitialized):
        backup.restore(tables, empty_only=True)
    assert c.get("/api/items").json()[0]["quantity"] == 4


def test_damaged_backup_keeps_existing_data():
    c = admin_client("bk-malformed@x.com")
    doc = c.get("/api/admin/backup").json()
    doc["tables"]["user"][0]["created_at"] = "fecha inválida"
    assert c.post("/api/admin/restore?confirm=replace", json=doc).status_code == 400
    assert c.get("/api/me").status_code == 200
