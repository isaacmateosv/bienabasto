"""Envío de avisos fuera de la app: webhook, correo (SMTP) y push nativo (Web Push).

Todo se envía en un hilo aparte para no bloquear la petición del usuario.
"""
import base64
import json
import logging
import smtplib
import ssl
import threading
import urllib.request
from email.message import EmailMessage
from html import escape
from typing import List, Optional, Tuple

from sqlmodel import Session, select

from . import config
from .db import engine
from .models import Alert, AppConfig, PushSubscription, User, Workspace

log = logging.getLogger("bienabasto.notify")


def _bg(fn, *args):
    threading.Thread(target=fn, args=args, daemon=True).start()


# ---------------- Webhook ----------------

def _post(url: str, payload: dict) -> None:
    try:
        req = urllib.request.Request(
            url, data=json.dumps(payload).encode(), method="POST",
            headers={"Content-Type": "application/json", "User-Agent": "bienabasto/1.0"},
        )
        urllib.request.urlopen(req, timeout=10).read()
    except Exception as e:  # noqa: BLE001
        log.warning("Webhook falló: %s", e)


# ---------------- Correo ----------------

def send_email(to: List[str], subject: str, text: str, html: Optional[str] = None) -> None:
    """Envío síncrono (llamar desde un hilo). Lanza excepción si falla."""
    if not config.smtp_enabled() or not to:
        return
    msg = EmailMessage()
    msg["Subject"], msg["From"], msg["To"] = subject, config.SMTP_FROM, ", ".join(to)
    msg.set_content(text)
    if html:
        msg.add_alternative(html, subtype="html")
    ctx = ssl.create_default_context()
    if config.SMTP_SECURITY == "ssl":
        server = smtplib.SMTP_SSL(config.SMTP_HOST, config.SMTP_PORT, context=ctx, timeout=20)
    else:
        server = smtplib.SMTP(config.SMTP_HOST, config.SMTP_PORT, timeout=20)
    with server:
        if config.SMTP_SECURITY == "starttls":
            server.starttls(context=ctx)
        if config.SMTP_USER:
            server.login(config.SMTP_USER, config.SMTP_PASSWORD)
        server.send_message(msg)


def _safe_email(to, subject, text, html=None):
    try:
        send_email(to, subject, text, html)
    except Exception as e:  # noqa: BLE001
        log.warning("Correo falló: %s", e)


def email_html(title: str, lines: List[str], link_path: str = "/#/compras", link_label: str = "Abrir la app",
               link_url: Optional[str] = None) -> str:
    url = link_url or (config.APP_URL + link_path if config.APP_URL else "")
    btn = "background:#0f766e;color:#fff;padding:10px 16px;border-radius:8px;text-decoration:none;display:inline-block"
    link = f'<p><a href="{escape(url)}" style="{btn}">{escape(link_label)}</a></p>' if url else ""
    items = "".join(f"<li style='margin:4px 0'>{escape(l)}</li>" for l in lines)
    return (f"<div style='font-family:system-ui,sans-serif;max-width:560px'>"
            f"<h2 style='color:#0f766e'>{escape(title)}</h2><ul>{items}</ul>{link}"
            f"<p style='color:#888;font-size:12px'>Puedes desactivar estos correos en Ajustes → Mis notificaciones.</p></div>")


# ---------------- Web Push ----------------

def _b64(b: bytes) -> str:
    return base64.urlsafe_b64encode(b).rstrip(b"=").decode()


def vapid_keys(db: Session) -> Tuple[str, str]:
    """(privada, pública) en base64url. Usa VAPID_PRIVATE_KEY o genera y guarda un par."""
    from cryptography.hazmat.primitives import serialization
    from cryptography.hazmat.primitives.asymmetric import ec

    priv_b64 = config.VAPID_PRIVATE_KEY
    if not priv_b64:
        row = db.get(AppConfig, "vapid_private")
        if row:
            priv_b64 = row.value
        else:
            key = ec.generate_private_key(ec.SECP256R1())
            priv_b64 = _b64(key.private_numbers().private_value.to_bytes(32, "big"))
            db.add(AppConfig(key="vapid_private", value=priv_b64))
            db.commit()
    raw = base64.urlsafe_b64decode(priv_b64 + "=" * (-len(priv_b64) % 4))
    key = ec.derive_private_key(int.from_bytes(raw, "big"), ec.SECP256R1())
    pub = key.public_key().public_bytes(serialization.Encoding.X962, serialization.PublicFormat.UncompressedPoint)
    return priv_b64, _b64(pub)


def push_available() -> bool:
    try:
        import pywebpush  # noqa: F401
        return True
    except ImportError:
        return False


def send_push(db: Session, subs: List[PushSubscription], payload: dict) -> int:
    """Envía a cada suscripción; borra las que el navegador ya invalidó. Devuelve enviados."""
    if not subs or not push_available():
        return 0
    from pywebpush import WebPushException, webpush

    priv, _ = vapid_keys(db)
    sent = 0
    for s in subs:
        try:
            webpush(subscription_info={"endpoint": s.endpoint, "keys": {"p256dh": s.p256dh, "auth": s.auth}},
                    data=json.dumps(payload), vapid_private_key=priv,
                    vapid_claims={"sub": config.VAPID_SUBJECT}, ttl=24 * 3600, timeout=10)
            sent += 1
        except WebPushException as e:
            code = getattr(e.response, "status_code", None)
            if code in (404, 410):
                db.delete(s)
                db.commit()
            else:
                log.warning("Push falló (%s): %s", code, e)
        except Exception as e:  # noqa: BLE001
            log.warning("Push falló: %s", e)
    return sent


# ---------------- Despacho de avisos ----------------

def _dispatch(ws_id: int, alert_ids: List[int], test: bool) -> None:
    with Session(engine) as db:
        ws = db.get(Workspace, ws_id)
        if not ws:
            return
        kinds = set()
        if test:
            msgs = ["Mensaje de prueba ✅"]
        else:
            alerts = [a for a in (db.get(Alert, i) for i in alert_ids) if a]
            msgs = [a.message for a in alerts]
            kinds = {a.kind for a in alerts}
        if not msgs:
            return
        expiry = {"expiring", "expired"}
        if kinds and kinds <= expiry:
            title = f"{ws.name}: productos por vencer"
        elif kinds & expiry:
            title = f"{ws.name}: avisos de inventario"
        else:
            title = f"{ws.name}: hay que reabastecer"
        text = "\n".join(f"• {m}" for m in msgs)

        if ws.webhook_url:
            _post(ws.webhook_url, {
                "text": f"{title}:\n{text}",  # Slack/Mattermost/Teams
                "content": f"{title}:\n{text}",  # Discord
                "workspace": ws.name, "messages": msgs,
            })

        if config.smtp_enabled():
            to = [u.email for u in db.exec(select(User).where(User.workspace_id == ws.id,
                                                                User.email_alerts == True))]  # noqa: E712
            if to:
                _safe_email(to, title, text + (f"\n\n{config.APP_URL}/#/compras" if config.APP_URL else ""),
                            email_html(title, msgs))

        subs = db.exec(select(PushSubscription).where(PushSubscription.workspace_id == ws.id)).all()
        body = msgs[0] if len(msgs) == 1 else f"{len(msgs)} artículos: " + "; ".join(m.split(":")[0] for m in msgs)
        send_push(db, subs, {"title": title, "body": body[:240], "url": "/#/compras", "tag": f"ws-{ws.id}"})


def send_alerts(ws: Workspace, alerts: List[Alert]) -> None:
    if alerts:
        _bg(_dispatch, ws.id, [a.id for a in alerts], False)


def send_test(ws: Workspace) -> None:
    _bg(_dispatch, ws.id, [], True)
