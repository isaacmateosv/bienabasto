"""Seguridad para internet, correo, push y escaneo por código."""
from fastapi.testclient import TestClient

from app import config, notify
from app.main import app


def client():
    c = TestClient(app)
    c.__enter__()
    return c


def register(c, email, **kw):
    r = c.post("/api/auth/register", json={"name": "Ana", "email": email, "password": "secreto12", **kw})
    assert r.status_code == 200, r.text
    c.headers["Authorization"] = "Bearer " + r.json()["token"]
    return r.json()


# ---------- Seguridad ----------

def test_security_headers():
    r = client().get("/api/health")
    assert r.headers["x-content-type-options"] == "nosniff"
    assert "frame-ancestors 'none'" in r.headers["content-security-policy"]
    assert r.headers["cache-control"] == "no-store"


def test_login_rate_limit():
    c = client()
    register(c, "rl@x.com")
    for _ in range(config.LOGIN_MAX_ATTEMPTS - 1):
        assert c.post("/api/auth/login", json={"email": "rl@x.com", "password": "mal"}).status_code == 401
    # (el registro contó como 1 intento) -> el siguiente se bloquea
    r = c.post("/api/auth/login", json={"email": "rl@x.com", "password": "secreto12"})
    assert r.status_code == 429 and "Retry-After" in r.headers


def test_successful_login_resets_account_counter():
    c = client()
    register(c, "ok@x.com")
    for _ in range(3):
        c.post("/api/auth/login", json={"email": "ok@x.com", "password": "mal"})
    assert c.post("/api/auth/login", json={"email": "ok@x.com", "password": "secreto12"}).status_code == 200
    for _ in range(config.LOGIN_MAX_ATTEMPTS - 1):
        c.post("/api/auth/login", json={"email": "ok@x.com", "password": "mal"})
    assert c.post("/api/auth/login", json={"email": "ok@x.com", "password": "secreto12"}).status_code == 200


def test_short_password_rejected():
    r = client().post("/api/auth/register", json={"name": "A", "email": "s@x.com", "password": "1234567"})
    assert r.status_code == 400


def test_signup_can_be_closed(monkeypatch):
    c = client()
    me = register(c, "first@x.com")  # ya existe al menos un espacio
    monkeypatch.setattr(config, "ALLOW_SIGNUP", False)
    assert client().get("/api/config").json()["signup_enabled"] is False
    r = client().post("/api/auth/register", json={"name": "B", "email": "b@x.com", "password": "secreto12",
                                                    "workspace_name": "Otro"})
    assert r.status_code == 403
    # Unirse con código sigue funcionando
    register(client(), "joiner@x.com", join_code=me["workspace"]["join_code"])


def test_change_password_closes_other_sessions():
    a = client()
    register(a, "pw@x.com")
    b = client()
    login = b.post("/api/auth/login", json={"email": "pw@x.com", "password": "secreto12"})
    b.headers["Authorization"] = "Bearer " + login.json()["token"]
    assert a.post("/api/me/password", json={"current": "mal", "new": "otraclave1"}).status_code == 400
    assert a.post("/api/me/password", json={"current": "secreto12", "new": "otraclave1"}).status_code == 200
    assert a.get("/api/me").status_code == 200
    assert b.get("/api/me").status_code == 401


def test_password_reset_by_email(monkeypatch):
    import re
    sent = []
    monkeypatch.setattr(config, "SMTP_HOST", "smtp.test")
    monkeypatch.setattr(config, "SMTP_FROM", "app@test")
    monkeypatch.setattr(notify, "_safe_email", lambda to, subject, text, html=None: sent.append((to, text, html)))
    c = client()
    register(c, "forgot@x.com")
    anon = client()
    # No revela si la cuenta existe
    assert anon.post("/api/auth/forgot", json={"email": "nadie@x.com"}).json() == {"ok": True}
    assert sent == []
    assert anon.post("/api/auth/forgot", json={"email": "forgot@x.com"}).json() == {"ok": True}
    to, text, html = sent[0]
    token = re.search(r"token=([\w-]+)", text).group(1)
    assert to == ["forgot@x.com"] and token in html
    assert anon.post("/api/auth/reset", json={"token": "falso", "password": "nuevaclave1"}).status_code == 400
    r = anon.post("/api/auth/reset", json={"token": token, "password": "nuevaclave1"})
    assert r.status_code == 200 and r.json()["token"]
    assert c.get("/api/me").status_code == 401  # sesiones anteriores cerradas
    assert anon.post("/api/auth/reset", json={"token": token, "password": "otra12345"}).status_code == 400  # un solo uso
    assert anon.post("/api/auth/login", json={"email": "forgot@x.com", "password": "nuevaclave1"}).status_code == 200


def test_forgot_without_smtp():
    assert client().post("/api/auth/forgot", json={"email": "a@x.com"}).status_code == 501


def test_tokens_hashed_and_device_sessions():
    from sqlmodel import Session as DBS
    from sqlmodel import select as sel

    from app.db import engine
    from app.models import Session as SessionRow

    c = client()
    register(c, "dev@x.com")
    raw = c.headers["Authorization"].split()[1]
    with DBS(engine) as db:
        tokens = [s.token for s in db.exec(sel(SessionRow))]
    assert raw not in tokens  # nunca se guarda en claro

    tray = client()
    r = tray.post("/api/auth/login", json={"email": "dev@x.com", "password": "secreto12", "device_name": "MacBook de Ana"})
    tray.headers["Authorization"] = "Bearer " + r.json()["token"]
    sessions = c.get("/api/me/sessions").json()
    assert len(sessions) == 2
    dev = next(s for s in sessions if s["device_name"] == "MacBook de Ana")
    assert dev["current"] is False and next(s for s in sessions if s["current"])["device_name"] is None
    # Revocar el dispositivo desde la web
    assert c.delete(f"/api/me/sessions/{dev['id']}").json() == {"ok": True}
    assert tray.get("/api/me").status_code == 401
    assert c.get("/api/me").status_code == 200
    assert c.delete("/api/me/sessions/corto").status_code == 404


def test_sliding_expiry(monkeypatch):
    from datetime import timedelta

    from sqlmodel import Session as DBS
    from sqlmodel import select as sel

    from app import auth
    from app.db import engine
    from app.models import Session as SessionRow
    from app.models import utc

    c = client()
    register(c, "slide@x.com")
    th = auth.hash_token(c.headers["Authorization"].split()[1])
    with DBS(engine) as db:
        s = db.get(SessionRow, th)
        s.last_seen = s.created_at = utc(s.created_at) - timedelta(days=auth.SESSION_DAYS + 1)
        db.add(s)
        db.commit()
    assert c.get("/api/me").status_code == 401  # inactiva demasiado tiempo
    # Una sesión de dispositivo con la misma inactividad sigue viva
    d = client()
    d.headers["Authorization"] = "Bearer " + d.post("/api/auth/login", json={
        "email": "slide@x.com", "password": "secreto12", "device_name": "PC"}).json()["token"]
    with DBS(engine) as db:
        s = next(x for x in db.exec(sel(SessionRow)) if x.device_name == "PC")
        s.last_seen = s.created_at = utc(s.created_at) - timedelta(days=auth.SESSION_DAYS + 1)
        db.add(s)
        db.commit()
    assert d.get("/api/me").status_code == 200


# ---------- Códigos de barras ----------

def test_lookup_by_code_and_uniqueness():
    c = client()
    register(c, "code@x.com")
    it = c.post("/api/items", json={"name": "Atún", "code": " 7501234567890 ", "quantity": 2}).json()
    assert it["code"] == "7501234567890"
    assert c.get("/api/items/by-code/7501234567890").json()["id"] == it["id"]
    assert c.get("/api/items/by-code/000").status_code == 404
    dup = c.post("/api/items", json={"name": "Otro", "code": "7501234567890"})
    assert dup.status_code == 409 and "Atún" in dup.json()["detail"]
    # Editar el mismo artículo conservando su código no choca consigo mismo
    assert c.put(f"/api/items/{it['id']}", json={**it, "min_quantity": 1}).status_code == 200
    # Otro espacio puede usar el mismo código
    o = client()
    register(o, "code2@x.com")
    assert o.post("/api/items", json={"name": "Atún", "code": "7501234567890"}).status_code == 200
    assert o.get("/api/items/by-code/7501234567890").json()["id"] != it["id"]


# ---------- Correo ----------

def test_email_alerts_and_list(monkeypatch):
    sent = []
    monkeypatch.setattr(config, "SMTP_HOST", "smtp.test")
    monkeypatch.setattr(config, "SMTP_FROM", "app@test")
    monkeypatch.setattr(notify, "send_email", lambda to, subject, text, html=None: sent.append((to, subject, text)))
    c = client()
    me = register(c, "mail@x.com", workspace_name="Casa Mail")
    m = client()
    register(m, "mail2@x.com", join_code=me["workspace"]["join_code"])
    m.put("/api/me", json={"email_alerts": False})  # este miembro no quiere correos
    assert c.get("/api/config").json()["smtp_enabled"] is True

    c.post("/api/items", json={"name": "Leche", "quantity": 1, "min_quantity": 2})
    assert len(sent) == 1
    to, subject, text = sent[0]
    assert to == ["mail@x.com"] and "Casa Mail" in subject and "Leche" in text

    sent.clear()
    assert c.post("/api/shopping/email", json={"to": "all"}).json() == {"sent_to": 2}
    assert sorted(sent[0][0]) == ["mail2@x.com", "mail@x.com"] and "Leche" in sent[0][2]


def test_email_disabled_without_smtp():
    c = client()
    register(c, "nomail@x.com")
    assert c.post("/api/shopping/email", json={"to": "me"}).status_code == 501


# ---------- Push ----------

def test_push_subscription_flow(monkeypatch):
    pushes = []
    monkeypatch.setattr(notify, "send_push", lambda db, subs, payload: pushes.append((len(subs), payload)) or len(subs))
    c = client()
    register(c, "push@x.com")
    key = c.get("/api/push/key").json()["public_key"]
    assert len(key) == 87  # punto P-256 sin comprimir en base64url
    sub = {"endpoint": "https://push.example.com/abc", "keys": {"p256dh": "k", "auth": "a"}}
    assert c.post("/api/push/subscribe", json={**sub, "endpoint": "http://inseguro"}).status_code == 400
    assert c.post("/api/push/subscribe", json=sub).status_code == 200
    assert c.post("/api/push/subscribe", json=sub).status_code == 200  # idempotente

    c.post("/api/items", json={"name": "Pan", "quantity": 0, "min_quantity": 1})
    assert pushes and pushes[-1][0] == 1 and "Pan" in pushes[-1][1]["body"]

    r = c.post("/api/me/test-notification").json()
    assert r["push_devices"] == 1 and r["push_sent"] == 1

    c.post("/api/push/unsubscribe", json=sub)
    assert c.post("/api/me/test-notification").json()["push_devices"] == 0


def test_send_push_removes_expired(monkeypatch):
    """Una suscripción que el servicio de push reporta como 410 se elimina."""
    import pywebpush
    from sqlmodel import Session, select

    from app.db import engine
    from app.models import PushSubscription

    class Gone:
        status_code = 410

    def fake_webpush(**kw):
        raise pywebpush.WebPushException("gone", response=Gone())

    monkeypatch.setattr(pywebpush, "webpush", fake_webpush)
    c = client()
    register(c, "gone@x.com")
    c.post("/api/push/subscribe", json={"endpoint": "https://push.example.com/gone", "keys": {"p256dh": "k", "auth": "a"}})
    r = c.post("/api/me/test-notification").json()
    assert r["push_sent"] == 0
    with Session(engine) as db:
        gone = select(PushSubscription).where(PushSubscription.endpoint == "https://push.example.com/gone")
        assert db.exec(gone).first() is None
