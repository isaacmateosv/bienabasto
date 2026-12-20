import hashlib
import hmac
import os
import secrets
from datetime import timedelta
from typing import Optional

from fastapi import Depends, Header, HTTPException
from sqlmodel import Session as DB

from .db import get_db
from .models import Session, User, Workspace, now, utc

ITERATIONS = 200_000
# Caducidad por inactividad: se renueva con cada uso
SESSION_DAYS = int(os.getenv("SESSION_DAYS", "30"))
DEVICE_SESSION_DAYS = int(os.getenv("DEVICE_SESSION_DAYS", "365"))  # apps de escritorio
TOUCH_EVERY = timedelta(minutes=10)


def hash_password(pw: str) -> str:
    salt = secrets.token_hex(16)
    h = hashlib.pbkdf2_hmac("sha256", pw.encode(), salt.encode(), ITERATIONS).hex()
    return f"pbkdf2${ITERATIONS}${salt}${h}"


def verify_password(pw: str, stored: str) -> bool:
    try:
        _, it, salt, h = stored.split("$")
    except ValueError:
        return False
    calc = hashlib.pbkdf2_hmac("sha256", pw.encode(), salt.encode(), int(it)).hex()
    return hmac.compare_digest(calc, h)


def hash_token(token: str) -> str:
    """En la base sólo se guarda el hash: si alguien la copia, no obtiene sesiones válidas."""
    return hashlib.sha256(token.encode()).hexdigest()


def new_session(db: DB, user: User, device_name: Optional[str] = None,
                user_agent: Optional[str] = None) -> str:
    token = secrets.token_urlsafe(32)
    db.add(Session(token=hash_token(token), user_id=user.id, last_seen=now(),
                   device_name=(device_name or "").strip()[:80] or None,
                   user_agent=(user_agent or "")[:200] or None))
    db.commit()
    return token


def session_expired(s: Session) -> bool:
    days = DEVICE_SESSION_DAYS if s.device_name else SESSION_DAYS
    return utc(s.last_seen or s.created_at) < now() - timedelta(days=days)


class Ctx:
    def __init__(self, user: User, ws: Workspace, token_hash: str):
        # token = hash de la sesión actual (para cerrarla o distinguirla)
        self.user, self.ws, self.token = user, ws, token_hash


def current(authorization: str = Header(default=""), db: DB = Depends(get_db)) -> Ctx:
    token = authorization.removeprefix("Bearer ").strip() if authorization else ""
    th = hash_token(token) if token else ""
    s = db.get(Session, th) if token else None
    if s and session_expired(s):
        db.delete(s)
        db.commit()
        s = None
    if not s:
        raise HTTPException(401, "Inicia sesión para continuar")
    user = db.get(User, s.user_id)
    ws = db.get(Workspace, user.workspace_id) if user else None
    if not user or not user.active or not ws:
        raise HTTPException(401, "Inicia sesión para continuar")
    if not s.last_seen or now() - utc(s.last_seen) > TOUCH_EVERY:
        s.last_seen = now()
        db.add(s)
        db.commit()
    return Ctx(user, ws, th)


def server_admin(ctx: Ctx = Depends(current)) -> Ctx:
    if not ctx.user.is_admin:
        raise HTTPException(403, "Solo quien administra el servidor puede hacer esto")
    return ctx


def owner(ctx: Ctx = Depends(current)) -> Ctx:
    if ctx.user.role != "owner":
        raise HTTPException(403, "Solo quien administra el espacio puede hacer esto")
    return ctx
