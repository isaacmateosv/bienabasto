"""Ajustes del servidor desde la app (Ajustes → Servidor)."""
from sqlmodel import Session, select

from app import config, notify
from app.db import engine
from app.models import User
from tests.test_features import client, register


def make_admin(email):
    with Session(engine) as db:
        u = db.exec(select(User).where(User.email == email)).one()
        u.is_admin = True
        db.add(u)
        db.commit()


def test_only_server_admin_can_see_settings():
    c = client()
    me = register(c, "srvnoadmin@x.com")
    if not me["user"]["is_admin"]:
        assert c.get("/api/admin/server").status_code == 403


def test_save_smtp_from_app_and_password_is_write_only(monkeypatch):
    c = client()
    register(c, "srvsave@x.com")
    make_admin("srvsave@x.com")
    r = c.put("/api/admin/server", json={"smtp_host": "smtp.example.com", "smtp_port": 465, "smtp_security": "ssl",
                                         "smtp_user": "me@example.com", "smtp_password": "app-pass",
                                         "app_url": "https://inv.example.com/"})
    assert r.status_code == 200, r.text
    body = r.json()
    assert body["smtp_enabled"] and body["has_password"] and body["smtp_from_effective"] == "me@example.com"
    assert "app-pass" not in r.text and body["app_url"] == "https://inv.example.com"
    assert config.smtp_enabled() and config.get("SMTP_PORT") == 465
    assert c.get("/api/config").json()["smtp_enabled"] is True
    # Guardar sin contraseña conserva la anterior; clear_password la borra
    c.put("/api/admin/server", json={"smtp_host": "smtp2.example.com"})
    assert config.get("SMTP_PASSWORD") == "app-pass"
    c.put("/api/admin/server", json={"clear_password": True})
    assert config.get("SMTP_PASSWORD") == ""
    # Validación
    assert c.put("/api/admin/server", json={"smtp_port": 70000}).status_code == 400
    assert c.put("/api/admin/server", json={"app_url": "inv.example.com"}).status_code == 400


def test_env_variables_win_and_are_locked(monkeypatch):
    c = client()
    register(c, "srvenv@x.com")
    make_admin("srvenv@x.com")
    monkeypatch.setenv("SMTP_HOST", "smtp.env.com")
    monkeypatch.setattr(config, "SMTP_HOST", "smtp.env.com")
    r = c.put("/api/admin/server", json={"smtp_host": "smtp.app.com"})
    assert "smtp_host" in r.json()["locked"] and r.json()["smtp_host"] == "smtp.env.com"


def test_test_email_uses_form_values(monkeypatch):
    c = client()
    register(c, "srvtest@x.com")
    make_admin("srvtest@x.com")
    used = {}
    monkeypatch.setattr(notify, "send_email", lambda to, subject, text, html=None, smtp=None: used.update(to=to, smtp=smtp))
    r = c.post("/api/admin/server/test-email", json={"smtp_host": "smtp.gmail.com", "smtp_port": 587,
                                                     "smtp_security": "starttls", "smtp_user": "a@gmail.com",
                                                     "smtp_password": "x"})
    assert r.status_code == 200, r.text
    assert used["to"] == ["srvtest@x.com"] and used["smtp"]["host"] == "smtp.gmail.com" and used["smtp"]["from"] == "a@gmail.com"
