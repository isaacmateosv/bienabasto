import asyncio
import csv
import hashlib
import io
import json
import logging
import math
import os
import re
import secrets
import time
from contextlib import asynccontextmanager
from datetime import date, datetime, timedelta
from pathlib import Path
from typing import List, Literal, Optional

from fastapi import Depends, FastAPI, HTTPException, Request
from fastapi.exceptions import HTTPException as FastAPIHTTPException
from fastapi.responses import FileResponse, HTMLResponse, JSONResponse, PlainTextResponse
from starlette.middleware.base import BaseHTTPMiddleware
from fastapi.staticfiles import StaticFiles
from pydantic import BaseModel, Field
from sqlalchemy.exc import SQLAlchemyError
from sqlmodel import Session as DB
from sqlmodel import select

from . import backup, config, i18n, logic, notify, production, snapshots
from .i18n import t
from .auth import Ctx, current, hash_password, new_session, owner, server_admin, verify_password
from .security import SecurityHeaders, guard_auth, limiter
from .db import engine, get_db, init_db, lock_setup
from .models import (Alert, AppConfig, Batch, Category, Item, Location, Movement, PasswordReset, PushSubscription, Session,
                     ShoppingLine,
                     ShoppingList, User, Workspace, now, utc)
from .fields import FieldError, clean_custom, normalize_defs
from .profiles import PROFILES, content, localized_terms, profile_fields, profile_terms, term_overrides

log = logging.getLogger("bienabasto")
CHECK_INTERVAL = int(os.getenv("ALERT_CHECK_MINUTES", "60")) * 60


async def periodic_check():
    """Revisa periódicamente todos los espacios: el pronóstico cambia con el tiempo."""
    while True:
        await asyncio.sleep(CHECK_INTERVAL)
        try:
            with DB(engine) as db:
                for ws in db.exec(select(Workspace)).all():
                    notify.send_alerts(ws, logic.refresh_alerts(db, ws))
        except Exception:  # noqa: BLE001
            log.exception("Revisión periódica falló")


@asynccontextmanager
async def lifespan(app: FastAPI):
    init_db()
    task = asyncio.create_task(periodic_check())
    jobs = [task]
    if snapshots.enabled():
        jobs.append(asyncio.create_task(snapshots.schedule()))
    try:
        yield
    finally:
        for job in jobs:
            job.cancel()
        await asyncio.gather(*jobs, return_exceptions=True)


app = FastAPI(title="BienAbasto", lifespan=lifespan,
              docs_url="/api/docs", redoc_url=None, openapi_url="/api/openapi.json")
app.add_middleware(SecurityHeaders)
app.include_router(production.router)


class LanguageMiddleware(BaseHTTPMiddleware):
    """Idioma de cada petición: X-Lang (elegido en la app) o Accept-Language."""

    async def dispatch(self, request, call_next):
        i18n.set_lang(i18n.from_headers(request.headers.get("x-lang"), request.headers.get("accept-language")))
        resp = await call_next(request)
        resp.headers.setdefault("Content-Language", i18n.lang())
        return resp


app.add_middleware(LanguageMiddleware)


@app.exception_handler(FastAPIHTTPException)
async def translated_http_error(request: Request, exc: FastAPIHTTPException):
    """Los mensajes de error se escriben en español y se traducen al idioma de la petición."""
    with i18n.use_lang(i18n.from_headers(request.headers.get("x-lang"), request.headers.get("accept-language"))):
        detail = t(exc.detail) if isinstance(exc.detail, str) else exc.detail
    return JSONResponse({"detail": detail}, status_code=exc.status_code, headers=getattr(exc, "headers", None))


def after_change(db: DB, ws: Workspace) -> None:
    logic.sync_list(db, ws)
    notify.send_alerts(ws, logic.refresh_alerts(db, ws))


# ---------------- Esquemas ----------------

class RegisterIn(BaseModel):
    name: str
    email: str
    password: str
    workspace_name: Optional[str] = None
    time_zone: Optional[str] = None
    profile: str = "generico"
    join_code: Optional[str] = None  # unirse a un espacio existente
    lang: Optional[str] = None  # es | en (por defecto, el de la petición)


class LoginIn(BaseModel):
    email: str
    password: str
    # Apps de escritorio: nombre del equipo; crea una sesión de larga duración revocable
    device_name: Optional[str] = None


class WorkspaceIn(BaseModel):
    name: Optional[str] = None
    terms: Optional[dict] = None
    units: Optional[List[str]] = None
    coverage_days: Optional[int] = None
    default_lead_time_days: Optional[int] = None
    forecast_window_days: Optional[int] = None
    webhook_url: Optional[str] = None
    currency: Optional[str] = None
    time_zone: Optional[str] = None
    field_defs: Optional[List[dict]] = None
    expiry_warning_days: Optional[int] = None
    lang: Optional[str] = None  # idioma del espacio (webhook)


class NamedIn(BaseModel):
    name: str


class ItemIn(BaseModel):
    name: str
    updated_at: Optional[datetime] = None
    code: Optional[str] = None
    category_id: Optional[int] = None
    location_id: Optional[int] = None
    unit: str = "pz"
    quantity: float = 0
    min_quantity: float = 0
    target_quantity: float = 0
    pack_size: float = 1
    lead_time_days: Optional[int] = None
    supplier: Optional[str] = None
    unit_cost: Optional[float] = None
    notes: Optional[str] = None
    custom: dict = {}
    track_expiry: bool = False
    # Sólo al crear: caducidad y lote de la existencia inicial
    initial_expires_on: Optional[date] = None
    initial_lot: Optional[str] = None


class MovementIn(BaseModel):
    kind: str  # in | out | sale | adjust | waste
    amount: float
    expected_quantity: Optional[float] = None
    note: Optional[str] = None
    expires_on: Optional[date] = None  # para entradas de artículos con caducidad
    lot: Optional[str] = None
    batch_id: Optional[int] = None  # salida/merma de un lote específico


class CountEntry(BaseModel):
    item_id: int
    quantity: float = Field(ge=0, allow_inf_nan=False)
    expected_quantity: Optional[float] = None


class CountIn(BaseModel):
    counts: List[CountEntry]


class LineIn(BaseModel):
    item_id: Optional[int] = None
    label: Optional[str] = None
    quantity: float = 1
    unit: Optional[str] = None


class LinePatch(BaseModel):
    quantity: Optional[float] = None
    checked: Optional[bool] = None
    expires_on: Optional[date] = None
    clear_expiry: bool = False


# ---------------- Auth ----------------

@app.get("/api/profiles")
def get_profiles():
    lang = i18n.lang()
    return {k: {"label": content(k, lang)["label"], "terms": profile_terms(k, lang)} for k in PROFILES}


def dump(obj, exclude=()) -> dict:
    """Serializa un modelo leyendo cada atributo (recarga si quedó expirado tras commit)."""
    return {k: getattr(obj, k) for k in type(obj).model_fields if k not in exclude}


def me_payload(user: User, ws: Workspace) -> dict:
    return {
        "user": {"id": user.id, "name": user.name, "email": user.email, "role": user.role, "is_admin": user.is_admin,
                 "email_alerts": user.email_alerts, "lang": user.lang or "es"},
        "workspace": {
            **dump(ws, exclude=("terms", "join_code", "webhook_url")),
            "webhook_url": ws.webhook_url if user.role == "owner" else None,
            # Términos en el idioma de quien consulta, respetando lo que el espacio personalizó
            "terms": localized_terms(ws.profile, ws.terms or {}, i18n.lang()),
            "join_code": ws.join_code if user.role == "owner" else None,
        },
    }


def verify_setup(request: Request):
    code = os.getenv("SETUP_CODE")
    provided = request.headers.get("X-Setup-Code", "")
    if code and not secrets.compare_digest(code.encode(), provided.encode()):
        raise HTTPException(403, "Revisa el código de activación de la instalación")


@app.get("/api/config")
def public_config(db: DB = Depends(get_db)):
    """Lo que el frontend necesita saber antes de iniciar sesión."""
    first_install = db.exec(select(User.id)).first() is None
    return {
        "signup_enabled": config.get("ALLOW_SIGNUP") or first_install,
        # Instalación nueva y vacía: se ofrece restaurar una copia (migrar desde otra instalación)
        "can_restore": first_install,
        "setup_code_required": first_install and bool(os.getenv("SETUP_CODE")),
        "smtp_enabled": config.smtp_enabled(),
        "push_enabled": notify.push_available(),
    }


@app.post("/api/auth/register")
def register(data: RegisterIn, request: Request, db: DB = Depends(get_db)):
    email = data.email.strip().lower()
    guard_auth(request, email)
    first_user = db.exec(select(User.id)).first() is None
    if first_user:
        verify_setup(request)
        # Solo una cuenta puede ser la primera incluso con dos registros simultáneos.
        lock_setup(db.connection())
        first_user = db.exec(select(User.id)).first() is None
    if "@" not in email or len(email) > 254:
        raise HTTPException(400, "Correo inválido")
    if not data.name.strip():
        raise HTTPException(400, "Escribe tu nombre")
    if len(data.password) < 8:
        raise HTTPException(400, "La contraseña debe tener al menos 8 caracteres")
    if not data.join_code and not config.get("ALLOW_SIGNUP") and db.exec(select(Workspace)).first():
        raise HTTPException(403, "El registro de espacios nuevos está cerrado. Pide un código de invitación.")
    if db.exec(select(User).where(User.email == email)).first():
        raise HTTPException(400, "Ese correo ya está registrado")
    role = "member"
    user_lang = i18n.normalize(data.lang) or i18n.lang()
    if data.join_code:
        ws = db.exec(select(Workspace).where(Workspace.join_code == data.join_code.strip().upper())).first()
        if not ws:
            raise HTTPException(404, "Código de invitación inválido")
    else:
        if data.profile not in PROFILES:
            raise HTTPException(400, "Plantilla desconocida")
        p, lang = PROFILES[data.profile], user_lang
        c = content(data.profile, lang)
        ws = Workspace(
            name=(data.workspace_name or ("My workspace" if lang == "en" else "Mi espacio")).strip(), profile=data.profile,
            join_code=secrets.token_hex(3).upper(), terms=profile_terms(data.profile, lang),
            units=c["units"], coverage_days=p["coverage_days"], time_zone=logic.time_zone(data.time_zone),
            default_lead_time_days=p["lead_time_days"],
            field_defs=profile_fields(data.profile, lang),
            expiry_warning_days=p.get("expiry_warning_days", 3), lang=lang,
        )
        db.add(ws)
        db.flush()
        for cat in c["categories"]:
            db.add(Category(workspace_id=ws.id, name=cat))
        for loc in c["locations"]:
            db.add(Location(workspace_id=ws.id, name=loc))
        role = "owner"
    # El primer usuario de la instalación administra el servidor
    user = User(workspace_id=ws.id, email=email, name=data.name.strip(),
                password_hash=hash_password(data.password), role=role, lang=user_lang, is_admin=first_user)
    db.add(user)
    db.commit()
    db.refresh(user)
    return {"token": new_session(db, user), **me_payload(user, ws)}


@app.post("/api/auth/login")
def login(data: LoginIn, request: Request, db: DB = Depends(get_db)):
    email = data.email.strip().lower()
    guard_auth(request, email)
    user = db.exec(select(User).where(User.email == email)).first()
    if not user or not user.active or not verify_password(data.password, user.password_hash):
        raise HTTPException(401, "Correo o contraseña incorrectos")
    limiter.reset(f"acct:{email}")
    token = new_session(db, user, data.device_name, request.headers.get("user-agent"))
    return {"token": token, **me_payload(user, db.get(Workspace, user.workspace_id))}


class ForgotIn(BaseModel):
    email: str


class ResetIn(BaseModel):
    token: str
    password: str


RESET_MINUTES = 60


@app.post("/api/auth/forgot")
def forgot_password(data: ForgotIn, request: Request, db: DB = Depends(get_db)):
    """Envía un enlace de recuperación. Responde igual exista o no la cuenta."""
    email = data.email.strip().lower()
    guard_auth(request, email)
    if not config.smtp_enabled():
        raise HTTPException(501, "Este servidor no tiene correo configurado. Pide al administrador que "
                                 "restablezca tu contraseña.")
    user = db.exec(select(User).where(User.email == email)).first()
    if user and user.active:
        token = secrets.token_urlsafe(32)
        db.add(PasswordReset(token_hash=hashlib.sha256(token.encode()).hexdigest(), user_id=user.id))
        db.commit()
        base = config.app_url() or str(request.base_url).rstrip("/")
        link = f"{base}/#/reset?token={token}"
        with i18n.use_lang(user.lang):
            subject = t("Recupera tu contraseña")
            text = (t("Para elegir una contraseña nueva abre este enlace (vale {m} minutos):", m=RESET_MINUTES)
                    + f"\n{link}\n\n" + t("Si no lo pediste, ignora este correo."))
            html = notify.email_html(subject, [t("El enlace vale {m} minutos.", m=RESET_MINUTES),
                                               t("Si no lo pediste, ignora este correo.")],
                                     link_label=t("Elegir contraseña nueva"), link_url=link)
        notify._bg(notify._safe_email, [user.email], subject, text, html)
    return {"ok": True}


@app.post("/api/auth/reset")
def reset_password(data: ResetIn, request: Request, db: DB = Depends(get_db)):
    guard_auth(request, "reset")
    row = db.get(PasswordReset, hashlib.sha256(data.token.encode()).hexdigest())
    if not row or utc(row.created_at) < now() - timedelta(minutes=RESET_MINUTES):
        if row:
            db.delete(row)
            db.commit()
        raise HTTPException(400, "El enlace no es válido o ya caducó. Pide otro.")
    if len(data.password) < 8:
        raise HTTPException(400, "La contraseña debe tener al menos 8 caracteres")
    user = db.get(User, row.user_id)
    if not user or not user.active:
        raise HTTPException(400, "El enlace no es válido o ya caducó. Pide otro.")
    user.password_hash = hash_password(data.password)
    db.add(user)
    for r in db.exec(select(PasswordReset).where(PasswordReset.user_id == user.id)):
        db.delete(r)
    for s in db.exec(select(Session).where(Session.user_id == user.id)):
        db.delete(s)
    db.commit()
    limiter.reset(f"acct:{user.email}")
    return {"token": new_session(db, user), **me_payload(user, db.get(Workspace, user.workspace_id))}


@app.post("/api/auth/logout")
def logout(ctx: Ctx = Depends(current), db: DB = Depends(get_db)):
    s = db.get(Session, ctx.token)
    if s:
        db.delete(s)
        db.commit()
    return {"ok": True}


@app.get("/api/me")
def me(ctx: Ctx = Depends(current)):
    return me_payload(ctx.user, ctx.ws)


@app.get("/api/me/sessions")
def my_sessions(ctx: Ctx = Depends(current), db: DB = Depends(get_db)):
    """Navegadores y apps de escritorio con sesión abierta (para revisarlos o cerrarlos)."""
    rows = db.exec(select(Session).where(Session.user_id == ctx.user.id)).all()
    rows = sorted(rows, key=lambda s: utc(s.last_seen or s.created_at), reverse=True)
    return [{"id": s.token[:16], "device_name": s.device_name, "user_agent": s.user_agent,
             "created_at": s.created_at, "last_seen": s.last_seen, "current": s.token == ctx.token}
            for s in rows]


@app.delete("/api/me/sessions/{sid}")
def revoke_session(sid: str, ctx: Ctx = Depends(current), db: DB = Depends(get_db)):
    if len(sid) < 16:
        raise HTTPException(404)
    s = next((s for s in db.exec(select(Session).where(Session.user_id == ctx.user.id))
              if s.token.startswith(sid)), None)
    if not s:
        raise HTTPException(404, "Sesión no encontrada")
    db.delete(s)
    db.commit()
    return {"ok": True}


class PrefsIn(BaseModel):
    email_alerts: Optional[bool] = None
    name: Optional[str] = None
    lang: Optional[str] = None


@app.put("/api/me")
def update_me(data: PrefsIn, ctx: Ctx = Depends(current), db: DB = Depends(get_db)):
    user = db.get(User, ctx.user.id)
    if data.email_alerts is not None:
        user.email_alerts = data.email_alerts
    if data.name and data.name.strip():
        user.name = data.name.strip()
    if i18n.normalize(data.lang):
        user.lang = i18n.normalize(data.lang)
        i18n.set_lang(user.lang)  # la respuesta ya sale en el idioma nuevo
    db.add(user)
    db.commit()
    db.refresh(user)
    return me_payload(user, ctx.ws)


class PasswordIn(BaseModel):
    current: str
    new: str


@app.post("/api/me/password")
def change_password(data: PasswordIn, request: Request, ctx: Ctx = Depends(current), db: DB = Depends(get_db)):
    guard_auth(request, ctx.user.email)
    user = db.get(User, ctx.user.id)
    if not verify_password(data.current, user.password_hash):
        raise HTTPException(400, "La contraseña actual no es correcta")
    if len(data.new) < 8:
        raise HTTPException(400, "La contraseña debe tener al menos 8 caracteres")
    user.password_hash = hash_password(data.new)
    db.add(user)
    # Cierra las demás sesiones
    for s in db.exec(select(Session).where(Session.user_id == user.id, Session.token != ctx.token)):
        db.delete(s)
    db.commit()
    return {"ok": True}


# ---------------- Notificaciones push ----------------

class PushSubIn(BaseModel):
    endpoint: str
    keys: dict


@app.get("/api/push/key")
def push_key(ctx: Ctx = Depends(current), db: DB = Depends(get_db)):
    if not notify.push_available():
        raise HTTPException(501, "Las notificaciones push no están disponibles en este servidor")
    return {"public_key": notify.vapid_keys(db)[1]}


@app.post("/api/push/subscribe")
def push_subscribe(data: PushSubIn, request: Request, ctx: Ctx = Depends(current), db: DB = Depends(get_db)):
    if not data.endpoint.startswith("https://") or not data.keys.get("p256dh") or not data.keys.get("auth"):
        raise HTTPException(400, "Suscripción inválida")
    sub = db.exec(select(PushSubscription).where(PushSubscription.endpoint == data.endpoint)).first()
    sub = sub or PushSubscription(endpoint=data.endpoint, user_id=ctx.user.id, workspace_id=ctx.ws.id,
                                  p256dh="", auth="")
    sub.user_id, sub.workspace_id = ctx.user.id, ctx.ws.id
    sub.p256dh, sub.auth = data.keys["p256dh"], data.keys["auth"]
    sub.user_agent = (request.headers.get("user-agent") or "")[:200]
    db.add(sub)
    db.commit()
    return {"ok": True}


@app.post("/api/push/unsubscribe")
def push_unsubscribe(data: PushSubIn, ctx: Ctx = Depends(current), db: DB = Depends(get_db)):
    sub = db.exec(select(PushSubscription).where(PushSubscription.endpoint == data.endpoint,
                                                 PushSubscription.user_id == ctx.user.id)).first()
    if sub:
        db.delete(sub)
        db.commit()
    return {"ok": True}


@app.post("/api/me/test-notification")
def test_my_notifications(ctx: Ctx = Depends(current), db: DB = Depends(get_db)):
    """Prueba los canales personales: push a mis dispositivos y correo a mí."""
    subs = db.exec(select(PushSubscription).where(PushSubscription.user_id == ctx.user.id)).all()
    sent = notify.send_push(db, subs, {"title": t("Notificación de prueba ✅"),
                                       "body": t("Así te avisaremos cuando algo se acabe en {ws}.", ws=ctx.ws.name),
                                       "url": "/#/panel", "tag": "test"})
    emailed = False
    if config.smtp_enabled() and ctx.user.email_alerts:
        try:
            msg = t("Así te avisaremos cuando algo se acabe en {ws}.", ws=ctx.ws.name)
            notify.send_email([ctx.user.email], t("Correo de prueba ✅"), msg,
                              notify.email_html(t("Correo de prueba ✅"), [msg], "/#/panel"))
            emailed = True
        except Exception as e:  # noqa: BLE001
            raise HTTPException(502, t("No se pudo enviar el correo: {e}", e=e))
    return {"push_sent": sent, "push_devices": len(subs), "emailed": emailed}


# ---------------- Servidor (solo quien lo administra) ----------------

class ServerIn(BaseModel):
    smtp_host: Optional[str] = None
    smtp_port: Optional[int] = None
    smtp_security: Optional[str] = None
    smtp_user: Optional[str] = None
    smtp_password: Optional[str] = None  # None o "" = conservar la guardada
    clear_password: bool = False
    smtp_from: Optional[str] = None
    app_url: Optional[str] = None
    allow_signup: Optional[bool] = None


_SERVER_FIELDS = {"smtp_host": "SMTP_HOST", "smtp_port": "SMTP_PORT", "smtp_security": "SMTP_SECURITY",
                  "smtp_user": "SMTP_USER", "smtp_from": "SMTP_FROM", "app_url": "APP_URL",
                  "allow_signup": "ALLOW_SIGNUP"}


def server_payload() -> dict:
    return {
        **{field: config.get(name) for field, name in _SERVER_FIELDS.items()},
        "smtp_from_effective": config.smtp_from(),
        "has_password": bool(config.get("SMTP_PASSWORD")),
        "smtp_enabled": config.smtp_enabled(),
        # Lo que viene del entorno (.env) manda y no se puede cambiar aquí
        "locked": sorted([f for f, n in _SERVER_FIELDS.items() if config.from_env(n)]
                         + (["smtp_password"] if config.from_env("SMTP_PASSWORD") else [])),
    }


def _clean_server(data: ServerIn) -> dict:
    """Valida y devuelve {NOMBRE: texto} con lo que se va a guardar."""
    out = {}
    for field, name in _SERVER_FIELDS.items():
        v = getattr(data, field)
        if v is None or config.from_env(name):
            continue
        if isinstance(v, str):
            v = v.strip()
        if field == "smtp_host" and (" " in v or "/" in v):
            raise HTTPException(400, "El servidor de correo no es válido")
        if field == "smtp_port" and not 1 <= v <= 65535:
            raise HTTPException(400, "El puerto debe estar entre 1 y 65535")
        if field == "smtp_security" and v not in ("starttls", "ssl", "none"):
            raise HTTPException(400, "Seguridad inválida")
        if field == "smtp_from" and v and "@" not in v:
            raise HTTPException(400, "El remitente debe incluir un correo")
        if field == "app_url" and v and not re.match(r"^https?://[^\s/]+", v):
            raise HTTPException(400, "La dirección pública debe empezar con http:// o https://")
        out[name] = ("true" if v else "false") if isinstance(v, bool) else str(v).rstrip("/") if field == "app_url" else str(v)
    if not config.from_env("SMTP_PASSWORD"):
        if data.clear_password:
            out["SMTP_PASSWORD"] = ""
        elif data.smtp_password:
            out["SMTP_PASSWORD"] = data.smtp_password
    return out


@app.get("/api/admin/server")
def get_server_settings(ctx: Ctx = Depends(server_admin)):
    return server_payload()


@app.get("/api/admin/update")
def get_server_update(ctx: Ctx = Depends(server_admin)):
    current_version = os.getenv("APP_VERSION", "dev")
    directory = os.getenv("BIENABASTO_UPDATE_DIR")
    if not directory:
        if os.getenv("BIENABASTO_LOCAL") == "1":
            return {"enabled": False, "current": current_version, "local": True}
        return {"enabled": False, "current": current_version}

    root = Path(directory)
    try:
        state = json.loads((root / "state/status.json").read_text())
    except (OSError, ValueError):
        state = {}
    now_s = time.time()
    requests = [root / "requests" / action for action in ("check", "apply")]
    try:
        ages = [now_s - path.stat().st_mtime for path in requests if path.exists()]
        idle = now_s - (root / "state/status.json").stat().st_mtime if state else 0
    except OSError:
        ages, idle = [], 0
    phase = state.get("phase", "starting")
    timeout = 1200 if phase == "updating" else 120
    if idle > 2400 or (phase in ("checking", "updating") and idle > timeout) or max(ages, default=0) > timeout:
        phase = "offline"
    return {"enabled": True, "current": current_version, "latest": state.get("latest"),
            "phase": phase, "available": state.get("available", False) and phase != "offline",
            "pending": bool(ages) and phase != "offline"}


@app.post("/api/admin/update/{action}", status_code=202)
def request_server_update(action: Literal["check", "apply"], version: Optional[str] = None,
                          ctx: Ctx = Depends(server_admin)):
    directory = os.getenv("BIENABASTO_UPDATE_DIR")
    if not directory:
        raise HTTPException(503, "El actualizador del servidor no está conectado")
    if action == "apply":
        state = get_server_update(ctx)
        if not state.get("available") or (version is not None and version != state.get("latest")):
            raise HTTPException(409, "Busca actualizaciones antes de instalar")
    request = Path(directory) / "requests" / action
    try:
        # La misma solicitud queda pendiente hasta que el actualizador del host la procesa.
        request.touch(exist_ok=False)
    except FileExistsError:
        pass
    except OSError:
        raise HTTPException(503, "El actualizador del servidor no está conectado")
    return {"accepted": True}


@app.put("/api/admin/server")
def save_server_settings(data: ServerIn, ctx: Ctx = Depends(server_admin), db: DB = Depends(get_db)):
    for name, value in _clean_server(data).items():
        key = config.DB_PREFIX + name
        row = db.get(AppConfig, key)
        if row:
            row.value = value
        else:
            row = AppConfig(key=key, value=value)
        db.add(row)
    db.commit()
    rows = db.exec(select(AppConfig).where(AppConfig.key.startswith(config.DB_PREFIX))).all()
    config.load_saved({r.key[len(config.DB_PREFIX):]: r.value for r in rows})
    log.info("Ajustes del servidor actualizados por %s", ctx.user.email)
    return server_payload()


@app.post("/api/admin/server/test-email")
def test_server_email(data: ServerIn, ctx: Ctx = Depends(server_admin)):
    """Envía un correo de prueba a quien administra con los ajustes del formulario (sin guardarlos)."""
    pending = _clean_server(data)

    def val(name):
        return config._coerce(name, pending[name]) if name in pending else config.get(name)
    smtp = {"host": val("SMTP_HOST"), "port": val("SMTP_PORT"), "security": val("SMTP_SECURITY"),
            "user": val("SMTP_USER"), "password": val("SMTP_PASSWORD")}
    smtp["from"] = val("SMTP_FROM") or smtp["user"]
    if not smtp["host"] or not smtp["from"]:
        raise HTTPException(400, "Escribe el servidor de correo y el remitente")
    msg = t("Si te llegó este correo, BienAbasto ya puede enviar avisos y enlaces para recuperar contraseñas.")
    try:
        notify.send_email([ctx.user.email], t("Correo de prueba ✅"), msg,
                          notify.email_html(t("Correo de prueba ✅"), [msg], "/#/ajustes"), smtp=smtp)
    except Exception as e:  # noqa: BLE001
        raise HTTPException(502, t("No se pudo enviar el correo: {e}", e=_smtp_error(e)))
    return {"sent_to": ctx.user.email}


def _smtp_error(e: Exception) -> str:
    """Mensaje entendible para los errores de SMTP más comunes."""
    import smtplib
    import socket
    if isinstance(e, smtplib.SMTPAuthenticationError):
        return t("el usuario o la contraseña no son correctos (en Gmail usa una contraseña de aplicación)")
    if isinstance(e, (socket.gaierror,)):
        return t("no se encontró el servidor de correo; revisa el nombre")
    if isinstance(e, (socket.timeout, TimeoutError, ConnectionRefusedError)):
        return t("el servidor no respondió; revisa el puerto y la seguridad")
    if isinstance(e, smtplib.SMTPSenderRefused):
        return t("el servidor rechazó el remitente; usa la misma dirección de la cuenta")
    return str(e)


# ---------------- Copias de seguridad y migración ----------------

@app.get("/api/admin/snapshots")
def snapshot_status(ctx: Ctx = Depends(server_admin)):
    return snapshots.status()


def _save_snapshot(kind):
    try:
        snapshots.save(kind)
    except Exception:
        raise HTTPException(503, snapshots.UNAVAILABLE)


@app.post("/api/admin/snapshots")
def save_snapshot(ctx: Ctx = Depends(server_admin)):
    if not snapshots.enabled():
        raise HTTPException(503, "Respaldos automáticos desactivados")
    _save_snapshot("manual")
    return snapshots.status()


@app.get("/api/admin/snapshots/{name}")
def download_snapshot(name: str, ctx: Ctx = Depends(server_admin)):
    if not snapshots.enabled():
        raise HTTPException(404, "No encontrado")
    if name == "key":
        path = snapshots.key_path()
        name = "bienabasto-recovery-key.txt"
    elif snapshots.NAME.fullmatch(name):
        path = snapshots.folder() / name
    else:
        raise HTTPException(404, "No encontrado")
    if path.is_symlink() or not path.is_file():
        raise HTTPException(404, "No encontrado")
    return FileResponse(path, media_type="application/octet-stream", filename=name)


async def _upload(request: Request):
    data = bytearray()
    async for chunk in request.stream():
        if len(data) + len(chunk) > snapshots.MAX_FILE:
            raise HTTPException(413, "El archivo es demasiado grande")
        data.extend(chunk)
    return bytes(data)


def _backup_restore(data: bytes, key: str = "", *, empty_only: bool = False) -> dict:
    try:
        tables = backup.read_upload(snapshots.decrypt(data, key))
        if not empty_only:
            _save_snapshot("restore")
        return backup.restore(tables, empty_only=empty_only)
    except backup.AlreadyInitialized:
        raise HTTPException(403, "Este servidor ya tiene datos. Restaura desde Ajustes → Servidor.")
    except backup.BackupError as e:
        raise HTTPException(400, t(e.key, **e.kw))


@app.get("/api/admin/backup")
def download_backup(ctx: Ctx = Depends(server_admin)):
    """Copia completa de todos los datos del servidor, para respaldar o mudarse a otra instalación."""
    doc = backup.export_backup(os.getenv("APP_VERSION", "dev"))
    name = f"bienabasto-copia-{date.today().isoformat()}.json"
    log.info("Copia de seguridad descargada por %s", ctx.user.email)
    return JSONResponse(doc, headers={"Content-Disposition": f'attachment; filename="{name}"'})


@app.post("/api/admin/restore")
async def restore_backup(request: Request, confirm: str = "", ctx: Ctx = Depends(server_admin),
                         db: DB = Depends(get_db)):
    """Reemplaza TODOS los datos del servidor por los de una copia o base SQLite."""
    if confirm != "replace":
        raise HTTPException(400, "Confirma que quieres reemplazar todos los datos")
    admin_email = ctx.user.email
    db.close()  # suelta la conexión antes de reemplazar las tablas (SQLite bloquea si queda abierta)
    summary = await asyncio.to_thread(_backup_restore, await _upload(request), request.headers.get("X-Recovery-Key", ""))
    log.warning("Datos restaurados desde una copia por %s: %s", admin_email, summary)
    return summary


@app.post("/api/setup/restore")
async def restore_on_first_install(request: Request, db: DB = Depends(get_db)):
    """Instalación nueva y vacía: restaurar una copia sin cuenta (igual que el primer registro)."""
    guard_auth(request, "setup-restore")
    verify_setup(request)
    if db.exec(select(User.id)).first() is not None:
        raise HTTPException(403, "Este servidor ya tiene datos. Restaura desde Ajustes → Servidor.")
    db.close()
    summary = await asyncio.to_thread(_backup_restore, await _upload(request),
                                      request.headers.get("X-Recovery-Key", ""), empty_only=True)
    log.warning("Instalación nueva restaurada desde una copia: %s", summary)
    return summary


# ---------------- Workspace / personalización ----------------

@app.put("/api/workspace")
def update_workspace(data: WorkspaceIn, ctx: Ctx = Depends(owner), db: DB = Depends(get_db)):
    ws = db.get(Workspace, ctx.ws.id)
    for k, v in data.model_dump(exclude_unset=True).items():
        if k == "time_zone":
            v = logic.time_zone(v)
        if k == "webhook_url":
            v = (v or "").strip() or None
            if v and not v.startswith(("http://", "https://")):
                raise HTTPException(400, "El webhook debe ser una URL http(s)")
        if k in ("coverage_days", "forecast_window_days", "default_lead_time_days",
                 "expiry_warning_days") and v is not None and v < 0:
            raise HTTPException(400, "Los días no pueden ser negativos")
        if k == "lang":
            v = i18n.normalize(v)
            if not v:
                continue
        if k == "field_defs":
            try:
                v = normalize_defs(v or [], ws.field_defs or [])
            except FieldError as e:
                raise HTTPException(400, str(e))
        if v is None and k in ("coverage_days", "forecast_window_days", "default_lead_time_days",
                               "expiry_warning_days", "name", "currency"):
            continue
        setattr(ws, k, v)
    ws.forecast_window_days = max(ws.forecast_window_days, 1)
    db.add(ws)
    db.commit()
    db.refresh(ws)
    after_change(db, ws)
    return me_payload(ctx.user, ws)


@app.post("/api/workspace/apply-profile/{profile}")
def apply_profile(profile: str, ctx: Ctx = Depends(owner), db: DB = Depends(get_db)):
    """Aplica los términos de la plantilla y agrega sus catálogos al espacio."""
    if profile not in PROFILES:
        raise HTTPException(400, "Plantilla desconocida")
    ws = db.get(Workspace, ctx.ws.id)
    lang = ws.lang or i18n.DEFAULT_LANG
    template = content(profile, lang)
    custom_terms = term_overrides(ws.profile, ws.terms)
    ws.profile = profile
    ws.terms = {**profile_terms(profile, lang), **custom_terms}
    ws.units = list(dict.fromkeys([*(ws.units or []), *template["units"]]))
    fields = ws.field_defs or []
    have = {d["label"].casefold() for d in fields}
    extra = [d for d in profile_fields(profile, lang) if d["label"].casefold() not in have]
    if extra:
        try:
            ws.field_defs = normalize_defs(fields + extra, fields)
        except FieldError as e:
            raise HTTPException(400, str(e))
    for model, names in ((Category, template["categories"]), (Location, template["locations"])):
        existing = {name.casefold() for name in db.exec(select(model.name).where(model.workspace_id == ws.id))}
        db.add_all([model(workspace_id=ws.id, name=name) for name in names if name.casefold() not in existing])
    db.add(ws)
    db.commit()
    db.refresh(ws)
    return me_payload(ctx.user, ws)


@app.post("/api/workspace/rotate-code")
def rotate_code(ctx: Ctx = Depends(owner), db: DB = Depends(get_db)):
    ws = db.get(Workspace, ctx.ws.id)
    ws.join_code = secrets.token_hex(3).upper()
    db.add(ws)
    db.commit()
    return {"join_code": ws.join_code}


@app.post("/api/workspace/test-webhook")
def test_webhook(ctx: Ctx = Depends(owner)):
    if not ctx.ws.webhook_url:
        raise HTTPException(400, "No hay webhook configurado")
    notify._bg(notify._post, ctx.ws.webhook_url, {
        "text": f"[{ctx.ws.name}] " + t("Mensaje de prueba ✅"), "content": f"[{ctx.ws.name}] " + t("Mensaje de prueba ✅"),
        "workspace": ctx.ws.name, "messages": [t("Mensaje de prueba ✅")]})
    return {"ok": True}


@app.get("/api/members")
def members(ctx: Ctx = Depends(current), db: DB = Depends(get_db)):
    us = db.exec(select(User).where(User.workspace_id == ctx.ws.id)).all()
    return [{"id": u.id, "name": u.name, "email": u.email, "role": u.role,
             "is_admin": u.is_admin, "active": u.active} for u in us if u.active or ctx.user.role == "owner"]


class AccessIn(BaseModel):
    active: bool


@app.put("/api/members/{member_id}/access")
def member_access(member_id: int, data: AccessIn, ctx: Ctx = Depends(owner), db: DB = Depends(get_db)):
    logic.lock_workspace(db, ctx.ws.id)
    member = db.get(User, member_id)
    if not member or member.workspace_id != ctx.ws.id:
        raise HTTPException(404, "No encontrado")
    if member.role != "member" or member.is_admin:
        raise HTTPException(403, "No puedes cambiar el acceso de quien administra el espacio o el servidor")
    if member.active and not data.active:
        for model in (Session, PasswordReset, PushSubscription):
            for row in db.exec(select(model).where(model.user_id == member_id)):
                db.delete(row)
        ctx.ws.join_code = secrets.token_hex(3).upper()
        db.add(ctx.ws)
    member.active = data.active
    db.add(member)
    db.commit()
    return {"active": member.active}


# ---------------- Catálogos (categorías / ubicaciones) ----------------

def catalog_routes(path: str, model):
    @app.get(f"/api/{path}", name=f"list_{path}")
    def list_(ctx: Ctx = Depends(current), db: DB = Depends(get_db)):
        return db.exec(select(model).where(model.workspace_id == ctx.ws.id).order_by(model.name)).all()

    @app.post(f"/api/{path}", name=f"create_{path}")
    def create(data: NamedIn, ctx: Ctx = Depends(current), db: DB = Depends(get_db)):
        obj = model(workspace_id=ctx.ws.id, name=data.name.strip())
        db.add(obj)
        db.commit()
        db.refresh(obj)
        return obj

    @app.put(f"/api/{path}/{{oid}}", name=f"update_{path}")
    def update(oid: int, data: NamedIn, ctx: Ctx = Depends(current), db: DB = Depends(get_db)):
        obj = db.get(model, oid)
        if not obj or obj.workspace_id != ctx.ws.id:
            raise HTTPException(404)
        obj.name = data.name.strip()
        db.add(obj)
        db.commit()
        return obj

    @app.delete(f"/api/{path}/{{oid}}", name=f"delete_{path}")
    def delete(oid: int, ctx: Ctx = Depends(current), db: DB = Depends(get_db)):
        obj = db.get(model, oid)
        if not obj or obj.workspace_id != ctx.ws.id:
            raise HTTPException(404)
        col = Item.category_id if model is Category else Item.location_id
        for it in db.exec(select(Item).where(col == oid)).all():
            setattr(it, "category_id" if model is Category else "location_id", None)
            db.add(it)
        db.delete(obj)
        db.commit()
        return {"ok": True}


catalog_routes("categories", Category)
catalog_routes("locations", Location)


# ---------------- Artículos ----------------

def item_out(item: Item, st: logic.Status) -> dict:
    return {**dump(item), "status": st.__dict__}


def get_item(db: DB, ctx: Ctx, item_id: int) -> Item:
    item = db.get(Item, item_id)
    if not item or item.workspace_id != ctx.ws.id or not item.active:
        raise HTTPException(404, "No encontrado")
    return item


def valid_quantity(q: float) -> bool:
    return math.isfinite(q) and 0 <= q <= 1e12 and round(q, 4) == q


STALE = "Las existencias cambiaron. Actualiza la página y revisa la cantidad antes de guardar"


def validate_item(data: ItemIn, ctx: Ctx, db: DB, item_id: Optional[int] = None) -> None:
    if not data.name.strip():
        raise HTTPException(400, "El nombre es obligatorio")
    amounts = (data.quantity, data.min_quantity, data.target_quantity, data.pack_size)
    data.unit = data.unit.strip()
    if (not data.unit or any(not valid_quantity(q) for q in amounts) or not data.pack_size
            or (data.unit_cost is not None and (not math.isfinite(data.unit_cost) or data.unit_cost < 0))):
        raise HTTPException(400, "Cantidades inválidas")
    for model, oid in ((Category, data.category_id), (Location, data.location_id)):
        if oid is not None:
            o = db.get(model, oid)
            if not o or o.workspace_id != ctx.ws.id:
                raise HTTPException(400, "Categoría o ubicación inválida")
    data.code = (data.code or "").strip() or None
    if data.code:
        dup = db.exec(select(Item).where(Item.workspace_id == ctx.ws.id, Item.code == data.code,
                                         Item.active == True, Item.id != (item_id or -1))).first()  # noqa: E712
        if dup:
            raise HTTPException(409, t("El código ya pertenece a «{name}»", name=dup.name))
    try:
        data.custom = clean_custom(ctx.ws.field_defs or [], data.custom)
    except FieldError as e:
        raise HTTPException(400, str(e))


@app.get("/api/items/by-code/{code}")
def item_by_code(code: str, ctx: Ctx = Depends(current), db: DB = Depends(get_db)):
    """Busca por código de barras / SKU (para el escáner)."""
    item = db.exec(select(Item).where(Item.workspace_id == ctx.ws.id, Item.code == code.strip(),
                                      Item.active == True)).first()  # noqa: E712
    if not item:
        raise HTTPException(404, "Sin coincidencias")
    return item_out(item, logic.statuses(db, ctx.ws, [item])[item.id])


@app.get("/api/items")
def list_items(ctx: Ctx = Depends(current), db: DB = Depends(get_db)):
    items = db.exec(select(Item).where(Item.workspace_id == ctx.ws.id, Item.active == True)  # noqa: E712
                    .order_by(Item.name)).all()
    st = logic.statuses(db, ctx.ws, items)
    return [item_out(i, st[i.id]) for i in items]


@app.post("/api/items")
def create_item(data: ItemIn, ctx: Ctx = Depends(current), db: DB = Depends(get_db)):
    validate_item(data, ctx, db)
    qty = data.quantity
    item = Item(**data.model_dump(exclude={"quantity", "initial_expires_on", "initial_lot", "updated_at"}),
                workspace_id=ctx.ws.id, quantity=0)
    item.name = item.name.strip()
    db.add(item)
    db.flush()
    if qty:
        logic.apply_movement(db, ctx.ws, item, "in", qty, ctx.user.id, note="Existencia inicial",
                             expires_on=data.initial_expires_on, lot=data.initial_lot, commit=False)
    db.commit()
    after_change(db, ctx.ws)
    db.refresh(item)
    return item_out(item, logic.statuses(db, ctx.ws, [item])[item.id])


@app.put("/api/items/{item_id}")
def update_item(item_id: int, data: ItemIn, ctx: Ctx = Depends(current), db: DB = Depends(get_db)):
    item = get_item(db, ctx, item_id)
    logic.lock_stock(db, [item_id])
    db.refresh(item)
    if data.updated_at is not None and utc(data.updated_at) != utc(item.updated_at):
        raise HTTPException(409, STALE)
    validate_item(data, ctx, db, item_id)
    was_tracking = item.track_expiry
    for k, v in data.model_dump(exclude={"quantity", "initial_expires_on", "initial_lot", "updated_at"}).items():
        setattr(item, k, v)
    item.name = item.name.strip()
    item.updated_at = now()
    if item.track_expiry and not was_tracking:
        logic.reconcile_batches(db, item)  # lo que ya había queda como lote "sin fecha"
    elif was_tracking and not item.track_expiry:
        for b in db.exec(select(Batch).where(Batch.item_id == item.id)):
            db.delete(b)
    db.add(item)
    if data.quantity != item.quantity:
        logic.apply_movement(db, ctx.ws, item, "adjust", data.quantity, ctx.user.id, note="Edición", commit=False)
    db.commit()
    after_change(db, ctx.ws)
    db.refresh(item)
    return item_out(item, logic.statuses(db, ctx.ws, [item])[item.id])


@app.delete("/api/items/{item_id}")
def delete_item(item_id: int, ctx: Ctx = Depends(current), db: DB = Depends(get_db)):
    item = get_item(db, ctx, item_id)
    item.active = False  # baja lógica: se conserva el historial
    db.add(item)
    db.commit()
    after_change(db, ctx.ws)
    return {"ok": True}


@app.post("/api/items/{item_id}/movements")
def add_movement(item_id: int, data: MovementIn, ctx: Ctx = Depends(current), db: DB = Depends(get_db)):
    item = get_item(db, ctx, item_id)
    if data.kind not in ("in", "out", "sale", "adjust", "waste") or data.amount < 0:
        raise HTTPException(400, "Movimiento inválido")
    logic.lock_stock(db, [item_id])
    db.refresh(item)
    if data.expected_quantity is not None and item.quantity != data.expected_quantity:
        raise HTTPException(409, STALE)
    if data.batch_id:
        b = db.get(Batch, data.batch_id)
        if not b or b.item_id != item.id:
            raise HTTPException(400, "Lote inválido")
    note = data.note or ("Merma" if data.kind == "waste" else None)
    logic.apply_movement(db, ctx.ws, item, data.kind, data.amount, ctx.user.id, note,
                         expires_on=data.expires_on, lot=data.lot, batch_id=data.batch_id, commit=False)
    db.commit()
    after_change(db, ctx.ws)
    db.refresh(item)
    return item_out(item, logic.statuses(db, ctx.ws, [item])[item.id])


def get_batch(db: DB, ctx: Ctx, batch_id: int) -> Batch:
    b = db.get(Batch, batch_id)
    if not b or b.workspace_id != ctx.ws.id:
        raise HTTPException(404, "Lote no encontrado")
    logic.lock_stock(db, [b.item_id])
    b = db.get(Batch, batch_id, populate_existing=True)
    if not b:
        raise HTTPException(404, "Lote no encontrado")
    return b


@app.get("/api/items/{item_id}/batches")
def list_batches(item_id: int, ctx: Ctx = Depends(current), db: DB = Depends(get_db)):
    item = get_item(db, ctx, item_id)
    if item.track_expiry:
        logic.lock_stock(db, [item_id])
        db.refresh(item)
        logic.reconcile_batches(db, item)
        db.commit()
    t = logic.today(ctx.ws)
    return [{**dump(b), "days": (b.expires_on - t).days if b.expires_on else None}
            for b in logic.item_batches(db, item)]


class BatchPatch(BaseModel):
    expires_on: Optional[date] = None
    clear_expiry: bool = False
    lot: Optional[str] = None


@app.patch("/api/batches/{batch_id}")
def patch_batch(batch_id: int, data: BatchPatch, ctx: Ctx = Depends(current), db: DB = Depends(get_db)):
    b = get_batch(db, ctx, batch_id)
    if data.clear_expiry:
        b.expires_on = None
    elif data.expires_on:
        b.expires_on = data.expires_on
    if data.lot is not None:
        b.lot = data.lot.strip() or None
    db.add(b)
    db.commit()
    after_change(db, ctx.ws)
    return dump(b)


@app.post("/api/batches/{batch_id}/discard")
def discard_batch(batch_id: int, ctx: Ctx = Depends(current), db: DB = Depends(get_db)):
    """Desecha un lote completo (merma): resta su cantidad sin contarla como consumo."""
    b = get_batch(db, ctx, batch_id)
    item = get_item(db, ctx, b.item_id)
    vencido = b.expires_on and b.expires_on < logic.today(ctx.ws)
    logic.apply_movement(db, ctx.ws, item, "waste", b.quantity, ctx.user.id,
                         note="Merma (vencido)" if vencido else "Merma", batch_id=b.id)
    after_change(db, ctx.ws)
    db.refresh(item)
    return item_out(item, logic.statuses(db, ctx.ws, [item])[item.id])


@app.post("/api/count")
def bulk_count(data: CountIn, ctx: Ctx = Depends(current), db: DB = Depends(get_db)):
    """Conteo rápido: fija la existencia de varios artículos a la vez."""
    ids = {row.item_id for row in data.counts}
    if len(ids) != len(data.counts):
        raise HTTPException(400, "Cantidad inválida")
    local = db.exec(select(Item.id).where(Item.workspace_id == ctx.ws.id, Item.id.in_(list(ids)))).all()
    if len(local) != len(ids):
        raise HTTPException(404, "No encontrado")
    logic.lock_stock(db, list(local))
    n = 0
    for row in data.counts:
        item = get_item(db, ctx, row.item_id)
        if row.expected_quantity is not None and item.quantity != row.expected_quantity:
            raise HTTPException(409, STALE)
        if row.quantity != item.quantity:
            logic.apply_movement(db, ctx.ws, item, "adjust", row.quantity, ctx.user.id, note="Conteo", commit=False)
            n += 1
    db.commit()
    after_change(db, ctx.ws)
    return {"updated": n}


@app.get("/api/movements")
def list_movements(item_id: Optional[int] = None, limit: int = 100,
                   ctx: Ctx = Depends(current), db: DB = Depends(get_db)):
    q = select(Movement).where(Movement.workspace_id == ctx.ws.id)
    if item_id:
        q = q.where(Movement.item_id == item_id)
    mvs = db.exec(q.order_by(Movement.created_at.desc(), Movement.id.desc()).limit(min(limit, 500))).all()
    names = {i.id: i.name for i in db.exec(select(Item).where(Item.workspace_id == ctx.ws.id))}
    users = {u.id: u.name for u in db.exec(select(User).where(User.workspace_id == ctx.ws.id))}
    return [{**dump(m), "item_name": names.get(m.item_id, "?"),
             "user_name": users.get(m.user_id)} for m in mvs]


CSV_FIELDS = ["name", "code", "category", "location", "unit", "quantity", "min_quantity",
              "target_quantity", "pack_size", "lead_time_days", "supplier", "unit_cost", "notes",
              "track_expiry"]


@app.get("/api/items/export.csv")
def export_items(ctx: Ctx = Depends(current), db: DB = Depends(get_db)):
    cats = {c.id: c.name for c in db.exec(select(Category).where(Category.workspace_id == ctx.ws.id))}
    locs = {l.id: l.name for l in db.exec(select(Location).where(Location.workspace_id == ctx.ws.id))}
    buf = io.StringIO()
    defs = ctx.ws.field_defs or []
    w = csv.DictWriter(buf, fieldnames=CSV_FIELDS + [d["label"] for d in defs])
    w.writeheader()
    for i in db.exec(select(Item).where(Item.workspace_id == ctx.ws.id, Item.active == True)):  # noqa: E712
        row = {k: getattr(i, k, None) for k in CSV_FIELDS}
        row["category"], row["location"] = cats.get(i.category_id, ""), locs.get(i.location_id, "")
        row["track_expiry"] = "si" if i.track_expiry else ""
        for d in defs:
            v = (i.custom or {}).get(d["key"])
            row[d["label"]] = ("si" if v else "") if d["type"] == "bool" else ("" if v is None else v)
        w.writerow(row)
    return PlainTextResponse(buf.getvalue(), media_type="text/csv",
                             headers={"Content-Disposition": "attachment; filename=inventario.csv"})


class ImportIn(BaseModel):
    csv: str


@app.post("/api/items/import")
def import_items(data: ImportIn, ctx: Ctx = Depends(current), db: DB = Depends(get_db)):
    """Importa/actualiza artículos desde CSV (mismas columnas que la exportación).
    Si el nombre ya existe se actualiza; categorías/ubicaciones nuevas se crean."""
    reader = csv.DictReader(io.StringIO(data.csv.lstrip("﻿")))
    if not reader.fieldnames or "name" not in reader.fieldnames:
        raise HTTPException(400, "El archivo debe incluir la columna name")
    logic.lock_workspace(db, ctx.ws.id)
    logic.lock_stock(db, list(db.exec(select(Item.id).where(Item.workspace_id == ctx.ws.id))))
    cats = {c.name.lower(): c for c in db.exec(select(Category).where(Category.workspace_id == ctx.ws.id))}
    locs = {l.name.lower(): l for l in db.exec(select(Location).where(Location.workspace_id == ctx.ws.id))}
    existing = {i.name.lower(): i for i in db.exec(
        select(Item).where(Item.workspace_id == ctx.ws.id, Item.active == True))}  # noqa: E712
    defs = ctx.ws.field_defs or []

    def ref(store, model, name):
        name = (name or "").strip()
        if not name:
            return None
        if name.lower() not in store:
            o = model(workspace_id=ctx.ws.id, name=name)
            db.add(o)
            db.flush()
            store[name.lower()] = o
        return store[name.lower()].id

    def num(v, default=0.0, *, cost=False):
        if v is None or not v.strip():
            return default
        try:
            n = float(v.replace(",", "."))
            if valid_quantity(n) or (cost and math.isfinite(n) and n >= 0):
                return n
        except ValueError:
            pass
        raise HTTPException(400, t("Cantidad inválida en la fila {n}", n=reader.line_num))

    created = updated = 0
    for row in reader:
        name = (row.get("name") or "").strip()
        if not name or None in row:
            raise HTTPException(400, t("Fila inválida: {n}", n=reader.line_num))
        item = existing.get(name.lower())
        is_new = item is None
        if is_new:
            item = Item(workspace_id=ctx.ws.id, name=name)
        was_tracking = item.track_expiry
        item.code = (row.get("code") or "").strip() or item.code
        if item.code and db.exec(select(Item.id).where(
            Item.workspace_id == ctx.ws.id, Item.active.is_(True), Item.id != (item.id or -1),
            Item.code == item.code)).first():
            raise HTTPException(409, t("Fila inválida: {n}", n=reader.line_num))
        item.category_id = ref(cats, Category, row.get("category")) or item.category_id
        item.location_id = ref(locs, Location, row.get("location")) or item.location_id
        item.unit = row.get("unit") or item.unit
        item.min_quantity = num(row.get("min_quantity"), item.min_quantity)
        item.target_quantity = num(row.get("target_quantity"), item.target_quantity)
        item.pack_size = num(row.get("pack_size"), item.pack_size)
        if not item.pack_size:
            raise HTTPException(400, t("Cantidad inválida en la fila {n}", n=reader.line_num))
        lt = row.get("lead_time_days")
        item.lead_time_days = int(num(lt)) if lt not in (None, "") else item.lead_time_days
        item.supplier = row.get("supplier") or item.supplier
        uc = row.get("unit_cost")
        item.unit_cost = num(uc, cost=True) if uc not in (None, "") else item.unit_cost
        item.notes = row.get("notes") or item.notes
        te = row.get("track_expiry")
        if te not in (None, ""):
            item.track_expiry = te.strip().lower() in ("1", "si", "sí", "true", "x", "yes")
        custom = dict(item.custom or {})
        for d in defs:
            col = next((c for c in row if c and c.strip().lower() in (d["label"].lower(), d["key"])), None)
            if col and row[col] not in (None, ""):
                custom[d["key"]] = row[col]
        try:
            item.custom = clean_custom(defs, custom)
        except FieldError as e:
            raise HTTPException(400, t("Fila «{name}»: {e}", name=name, e=e))
        if item.track_expiry and item.id:
            logic.reconcile_batches(db, item)
        elif was_tracking and not item.track_expiry:
            raise HTTPException(400, "Desactiva el control de caducidad desde la ficha del artículo")
        item.updated_at = now()
        db.add(item)
        db.flush()
        existing[name.lower()] = item
        q = num(row.get("quantity"), item.quantity)
        if q != item.quantity:
            logic.apply_movement(db, ctx.ws, item, "adjust", q, ctx.user.id, note="Importación", commit=False)
        created, updated = created + is_new, updated + (not is_new)
    db.commit()
    after_change(db, ctx.ws)
    return {"created": created, "updated": updated}


# ---------------- Panel y avisos ----------------

@app.get("/api/dashboard")
def dashboard(ctx: Ctx = Depends(current), db: DB = Depends(get_db)):
    items = db.exec(select(Item).where(Item.workspace_id == ctx.ws.id, Item.active == True)).all()  # noqa: E712
    st = logic.statuses(db, ctx.ws, items)
    counts = {"ok": 0, "forecast": 0, "low": 0, "out": 0, "expiring": 0, "expired": 0}
    for s in st.values():
        counts[s.level] += 1
        if s.expiry_level != "none":
            counts[s.expiry_level] += 1
    attention = sorted(
        [item_out(i, st[i.id]) for i in items if st[i.id].level != "ok"],
        key=lambda x: ({"out": 0, "low": 1, "forecast": 2}[x["status"]["level"]],
                       x["status"]["days_left"] if x["status"]["days_left"] is not None else 1e9),
    )
    value = sum((i.unit_cost or 0) * st[i.id].usable_qty for i in items)
    sl = logic.sync_list(db, ctx.ws)
    pending = len(db.exec(select(ShoppingLine).where(ShoppingLine.list_id == sl.id,
                                                     ShoppingLine.quantity > 0)).all())
    return {"total": len(items), "counts": counts, "attention": attention[:20],
            "expiring": logic.expiring_batches(db, ctx.ws)[:30],
            "inventory_value": round(value, 2), "shopping_pending": pending}


@app.get("/api/alerts")
def list_alerts(ctx: Ctx = Depends(current), db: DB = Depends(get_db)):
    alerts = db.exec(select(Alert).where(Alert.workspace_id == ctx.ws.id, Alert.resolved_at == None)  # noqa: E711
                     .order_by(Alert.created_at.desc())).all()
    texts = logic.localized_messages(db, ctx.ws, alerts)  # en el idioma de quien consulta
    return [{**dump(a), "message": texts.get(a.id, a.message)} for a in alerts]


@app.post("/api/alerts/seen")
def alerts_seen(ctx: Ctx = Depends(current), db: DB = Depends(get_db)):
    for a in db.exec(select(Alert).where(Alert.workspace_id == ctx.ws.id, Alert.seen == False)):  # noqa: E712
        a.seen = True
        db.add(a)
    db.commit()
    return {"ok": True}


# ---------------- Lista de compras ----------------

def list_payload(db: DB, ctx: Ctx, sl: ShoppingList) -> dict:
    lines = db.exec(select(ShoppingLine).where(ShoppingLine.list_id == sl.id)).all()
    ids = [l.item_id for l in lines if l.item_id]
    items = {i.id: i for i in db.exec(select(Item).where(Item.id.in_(ids)))} if ids else {}
    expiry = logic.expiry_info(db, ctx.ws, list(items.values()))
    out, total = [], 0.0
    for l in lines:
        if l.quantity <= 0:  # línea automática descartada por el usuario
            continue
        it = items.get(l.item_id)
        cost = (it.unit_cost or 0) * l.quantity if it and it.unit_cost else None
        total += cost or 0
        available = max(0, round(it.quantity - expiry.get(it.id, {}).get("expired", 0), 4)) if it else None
        out.append({**dump(l), "name": it.name if it else l.label,
                    "unit": l.unit or (it.unit if it else ""), "supplier": it.supplier if it else None,
                    "category_id": it.category_id if it else None,
                    "stock": available, "est_cost": cost,
                    "track_expiry": bool(it and it.track_expiry)})
    out.sort(key=lambda x: (x["checked"], (x["supplier"] or "~").lower(), (x["name"] or "").lower()))
    return {"id": sl.id, "created_at": sl.created_at, "lines": out, "est_total": round(total, 2)}


@app.get("/api/shopping")
def get_shopping(ctx: Ctx = Depends(current), db: DB = Depends(get_db)):
    return list_payload(db, ctx, logic.sync_list(db, ctx.ws))


def get_line(db: DB, ctx: Ctx, line_id: int) -> ShoppingLine:
    logic.lock_workspace(db, ctx.ws.id)
    line = db.get(ShoppingLine, line_id)
    sl = db.get(ShoppingList, line.list_id) if line else None
    if not line or not sl or sl.workspace_id != ctx.ws.id or sl.status != "open":
        raise HTTPException(404)
    return line


@app.post("/api/shopping/lines")
def add_line(data: LineIn, ctx: Ctx = Depends(current), db: DB = Depends(get_db)):
    if not valid_quantity(data.quantity) or not data.quantity:
        raise HTTPException(400, "Cantidad inválida")
    sl = logic.open_list(db, ctx.ws)
    if data.item_id:
        get_item(db, ctx, data.item_id)
        existing = db.exec(select(ShoppingLine).where(ShoppingLine.list_id == sl.id,
                                                      ShoppingLine.item_id == data.item_id)).first()
        if existing:
            existing.quantity, existing.edited = data.quantity, True
            db.add(existing)
            db.commit()
            return list_payload(db, ctx, sl)
    elif not (data.label or "").strip():
        raise HTTPException(400, "Indica un artículo o una descripción")
    db.add(ShoppingLine(list_id=sl.id, item_id=data.item_id, label=(data.label or "").strip() or None,
                        quantity=data.quantity, unit=data.unit, source="manual", edited=True))
    db.commit()
    return list_payload(db, ctx, sl)


@app.patch("/api/shopping/lines/{line_id}")
def patch_line(line_id: int, data: LinePatch, ctx: Ctx = Depends(current), db: DB = Depends(get_db)):
    line = get_line(db, ctx, line_id)
    if data.quantity is not None:
        if not valid_quantity(data.quantity) or not data.quantity:
            raise HTTPException(400, "Cantidad inválida")
        line.quantity, line.edited = data.quantity, True
    if data.checked is not None:
        line.checked = data.checked
    if data.clear_expiry:
        line.expires_on = None
    elif data.expires_on:
        line.expires_on = data.expires_on
    db.add(line)
    db.commit()
    return list_payload(db, ctx, db.get(ShoppingList, line.list_id))


@app.delete("/api/shopping/lines/{line_id}")
def delete_line(line_id: int, ctx: Ctx = Depends(current), db: DB = Depends(get_db)):
    line = get_line(db, ctx, line_id)
    sl = db.get(ShoppingList, line.list_id)
    if line.source == "auto":
        # Se mantiene como "descartada" para que la regeneración no la vuelva a crear
        # hasta que cambie el inventario: la marcamos editada con cantidad 0 -> la ocultamos.
        line.edited, line.quantity, line.checked = True, 0, False
        db.add(line)
    else:
        db.delete(line)
    db.commit()
    return list_payload(db, ctx, sl)


@app.post("/api/shopping/reset")
def reset_list(ctx: Ctx = Depends(current), db: DB = Depends(get_db)):
    """Descarta ediciones y vuelve a la sugerencia automática."""
    sl = logic.open_list(db, ctx.ws)
    for l in db.exec(select(ShoppingLine).where(ShoppingLine.list_id == sl.id, ShoppingLine.source == "auto")):
        db.delete(l)
    db.commit()
    return list_payload(db, ctx, logic.sync_list(db, ctx.ws))


@app.post("/api/shopping/complete")
def complete_shopping(ctx: Ctx = Depends(current), db: DB = Depends(get_db)):
    sl = logic.open_list(db, ctx.ws)
    checked = db.exec(select(ShoppingLine).where(ShoppingLine.list_id == sl.id, ShoppingLine.checked == True)).all()  # noqa: E712
    if not checked:
        raise HTTPException(400, "Marca al menos un artículo como comprado")
    new = logic.complete_list(db, ctx.ws, ctx.user.id)
    return list_payload(db, ctx, new)


class EmailListIn(BaseModel):
    to: str = "me"  # me | all


@app.post("/api/shopping/email")
def email_shopping(data: EmailListIn, ctx: Ctx = Depends(current), db: DB = Depends(get_db)):
    if not config.smtp_enabled():
        raise HTTPException(501, "El servidor no tiene correo configurado")
    p = list_payload(db, ctx, logic.sync_list(db, ctx.ws))
    pending = [l for l in p["lines"] if not l["checked"]]
    if not pending:
        raise HTTPException(400, "La lista está vacía")
    fmtq = logic.fmt
    lines = [f"{l['name']}: {fmtq(l['quantity'])} {l['unit'] or ''}".strip()
             + (f"  ({l['supplier']})" if l["supplier"] else "") for l in pending]
    if data.to == "all":
        to = [u.email for u in db.exec(select(User).where(User.workspace_id == ctx.ws.id, User.active.is_(True)))]
    else:
        to = [ctx.user.email]
    terms = localized_terms(ctx.ws.profile, ctx.ws.terms or {}, i18n.lang())
    title = f"{terms.get('shopping_list', t('Lista de compras'))} – {ctx.ws.name}"
    total = f"\n{t('Estimado')}: {ctx.ws.currency}{p['est_total']:,.2f}" if p["est_total"] else ""
    try:
        notify.send_email(to, title, "\n".join(f"• {l}" for l in lines) + total,
                          notify.email_html(title, lines + ([total.strip()] if total else [])))
    except Exception as e:  # noqa: BLE001
        raise HTTPException(502, t("No se pudo enviar el correo: {e}", e=e))
    return {"sent_to": len(to)}


@app.get("/api/shopping/history")
def shopping_history(ctx: Ctx = Depends(current), db: DB = Depends(get_db)):
    lists = db.exec(select(ShoppingList).where(ShoppingList.workspace_id == ctx.ws.id,
                                               ShoppingList.status == "done")
                    .order_by(ShoppingList.completed_at.desc()).limit(30)).all()
    res = []
    for sl in lists:
        p = list_payload(db, ctx, sl)
        p["completed_at"] = sl.completed_at
        p["lines"] = [l for l in p["lines"] if l["checked"]]
        res.append(p)
    return res


# ---------------- Frontend ----------------

FRONTEND = Path(os.getenv("FRONTEND_DIR", Path(__file__).resolve().parents[2] / "frontend"))


@app.get("/api/health")
def health(db: DB = Depends(get_db)):
    try:
        db.exec(select(Workspace.id).limit(1)).first()
    except SQLAlchemyError:
        return JSONResponse({"ok": False}, status_code=503)
    return {"ok": True, "version": os.getenv("APP_VERSION", "dev")}


if FRONTEND.exists():
    app.mount("/static", StaticFiles(directory=FRONTEND), name="static")

    def _asset_version() -> str:
        """Versión de los archivos estáticos: cambia con cada despliegue, así el navegador no usa copias viejas."""
        v = os.getenv("APP_VERSION", "dev")
        if v and v != "dev":
            return v
        h = hashlib.sha256()
        for f in sorted(FRONTEND.iterdir()):
            if f.is_file():
                h.update(f.read_bytes())
        return h.hexdigest()[:10]

    _INDEX = re.sub(r'(/static/[\w.-]+\.(?:js|css|json|svg))"', rf'\1?v={_asset_version()}"',
                    (FRONTEND / "index.html").read_text())

    @app.get("/")
    def index():
        return HTMLResponse(_INDEX, headers={"Cache-Control": "no-cache"})

    @app.get("/sw.js")
    def service_worker():
        # Servido desde la raíz para que su alcance cubra toda la app
        return FileResponse(FRONTEND / "sw.js", media_type="application/javascript",
                            headers={"Cache-Control": "no-cache"})
