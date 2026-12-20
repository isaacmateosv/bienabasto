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

from . import config, i18n
from .i18n import t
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

def send_email(to: List[str], subject: str, text: str, html: Optional[str] = None,
               smtp: Optional[dict] = None) -> None:
    """Envío síncrono (llamar desde un hilo). Lanza excepción si falla.
    `smtp` permite probar ajustes antes de guardarlos; si no, usa los del servidor."""
    if smtp is None:
        if not config.smtp_enabled():
            return
        smtp = {k: config.get("SMTP_" + k.upper()) for k in ("host", "port", "security", "user", "password")}
        smtp["from"] = config.smtp_from()
    if not to:
        return
    msg = EmailMessage()
    msg["Subject"], msg["From"], msg["To"] = subject, smtp["from"], ", ".join(to)
    msg.set_content(text)
    if html:
        msg.add_alternative(html, subtype="html")
    ctx = ssl.create_default_context()
    if smtp["security"] == "ssl":
        server = smtplib.SMTP_SSL(smtp["host"], smtp["port"], context=ctx, timeout=20)
    else:
        server = smtplib.SMTP(smtp["host"], smtp["port"], timeout=20)
    with server:
        if smtp["security"] == "starttls":
            server.starttls(context=ctx)
        if smtp["user"]:
            server.login(smtp["user"], smtp["password"])
        server.send_message(msg)


def _safe_email(to, subject, text, html=None):
    try:
        send_email(to, subject, text, html)
    except Exception as e:  # noqa: BLE001
        log.warning("Correo falló: %s", e)


def email_html(title: str, lines: List[str], link_path: str = "/#/compras", link_label: Optional[str] = None,
               link_url: Optional[str] = None) -> str:
    link_label = link_label or t("Abrir la app")
    url = link_url or (config.app_url() + link_path if config.app_url() else "")
    btn = "background:#0f766e;color:#fff;padding:10px 16px;border-radius:8px;text-decoration:none;display:inline-block"
    link = f'<p><a href="{escape(url)}" style="{btn}">{escape(link_label)}</a></p>' if url else ""
    items = "".join(f"<li style='margin:4px 0'>{escape(l)}</li>" for l in lines)
    footer = t("Puedes desactivar estos correos en Ajustes → Mis notificaciones.")
    return (f"<div style='font-family:system-ui,sans-serif;max-width:560px'>"
            f"<h2 style='color:#0f766e'>{escape(title)}</h2><ul>{items}</ul>{link}"
            f"<p style='color:#888;font-size:12px'>{escape(footer)}</p></div>")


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

def _title(ws: Workspace, kinds: set) -> str:
    expiry = {"expiring", "expired"}
    if kinds and kinds <= expiry:
        return t("{ws}: productos por vencer", ws=ws.name)
    if kinds & expiry:
        return t("{ws}: avisos de inventario", ws=ws.name)
    return t("{ws}: hay que reabastecer", ws=ws.name)


def _messages(db: Session, ws: Workspace, alert_ids: List[int], test: bool) -> List[str]:
    if test:
        return [t("Mensaje de prueba ✅")]
    from .logic import localized_messages
    alerts = [a for a in (db.get(Alert, i) for i in alert_ids) if a]
    texts = localized_messages(db, ws, alerts)
    return [texts[a.id] for a in alerts]


def _dispatch(ws_id: int, alert_ids: List[int], test: bool) -> None:
    """Envía cada aviso en el idioma de quien lo recibe (webhook: idioma del espacio)."""
    with Session(engine) as db:
        ws = db.get(Workspace, ws_id)
        if not ws:
            return
        kinds = set() if test else {a.kind for a in (db.get(Alert, i) for i in alert_ids) if a}

        def content(lang):
            with i18n.use_lang(lang):
                msgs = _messages(db, ws, alert_ids, test)
                return _title(ws, kinds), msgs

        if ws.webhook_url:
            title, msgs = content(ws.lang)
            if msgs:
                text = "\n".join(f"• {m}" for m in msgs)
                _post(ws.webhook_url, {
                    "text": f"{title}:\n{text}",  # Slack/Mattermost/Teams
                    "content": f"{title}:\n{text}",  # Discord
                    "workspace": ws.name, "messages": msgs,
                })

        users = db.exec(select(User).where(User.workspace_id == ws.id, User.active.is_(True))).all()
        if config.smtp_enabled():
            for lang in {u.lang for u in users if u.email_alerts}:
                to = [u.email for u in users if u.email_alerts and u.lang == lang]
                title, msgs = content(lang)
                if to and msgs:
                    text = "\n".join(f"• {m}" for m in msgs)
                    with i18n.use_lang(lang):
                        html = email_html(title, msgs)
                    _safe_email(to, title, text + (f"\n\n{config.app_url()}/#/compras" if config.app_url() else ""), html)

        user_lang = {u.id: u.lang for u in users}
        subs = db.exec(select(PushSubscription).where(PushSubscription.workspace_id == ws.id,
                                                       PushSubscription.user_id.in_(list(user_lang)))).all()
        for lang in {user_lang.get(s.user_id, ws.lang) for s in subs}:
            group = [s for s in subs if user_lang.get(s.user_id, ws.lang) == lang]
            title, msgs = content(lang)
            if not msgs:
                continue
            with i18n.use_lang(lang):
                body = msgs[0] if len(msgs) == 1 else t("{n} artículos: ", n=len(msgs)) + "; ".join(m.split(":")[0] for m in msgs)
            send_push(db, group, {"title": title, "body": body[:240], "url": "/#/compras", "tag": f"ws-{ws.id}"})


def send_alerts(ws: Workspace, alerts: List[Alert]) -> None:
    if alerts:
        _bg(_dispatch, ws.id, [a.id for a in alerts], False)


def send_test(ws: Workspace) -> None:
    _bg(_dispatch, ws.id, [], True)
