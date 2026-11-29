"""Configuración del servidor.

Dos fuentes, en este orden de prioridad:
  1. Variables de entorno (.env / docker compose). Si una está definida, manda y en la
     app se muestra como bloqueada.
  2. Ajustes guardados desde la app (Ajustes → Servidor), en la tabla AppConfig.
Usa `get(NOMBRE)` para leer el valor efectivo de un ajuste editable desde la app.
"""
import os


def env_bool(name: str, default: bool) -> bool:
    v = os.getenv(name)
    return default if v is None or v == "" else v.strip().lower() in ("1", "true", "yes", "si", "sí", "on")


# Si es False, nadie puede crear espacios nuevos (sólo unirse con código).
# El primer registro de la instalación siempre se permite.
ALLOW_SIGNUP = env_bool("ALLOW_SIGNUP", True)

# URL pública de la app (para enlaces en correos). Ej. https://bienabasto.midominio.com
APP_URL = os.getenv("APP_URL", "").rstrip("/")

# Correo (SMTP). Si SMTP_HOST está vacío, los avisos por correo se desactivan.
SMTP_HOST = os.getenv("SMTP_HOST", "")
SMTP_PORT = int(os.getenv("SMTP_PORT") or "587")
SMTP_USER = os.getenv("SMTP_USER", "")
SMTP_PASSWORD = os.getenv("SMTP_PASSWORD", "")
SMTP_FROM = os.getenv("SMTP_FROM", SMTP_USER)
# starttls (587) | ssl (465) | none
SMTP_SECURITY = (os.getenv("SMTP_SECURITY") or "starttls").lower()

# Web Push. Si no se definen claves VAPID se generan y guardan en la base de datos.
VAPID_PRIVATE_KEY = os.getenv("VAPID_PRIVATE_KEY", "")
VAPID_SUBJECT = os.getenv("VAPID_SUBJECT", "mailto:admin@example.com")

# Límite de intentos de inicio de sesión / registro
LOGIN_MAX_ATTEMPTS = int(os.getenv("LOGIN_MAX_ATTEMPTS", "10"))
LOGIN_WINDOW_MINUTES = int(os.getenv("LOGIN_WINDOW_MINUTES", "15"))


# ---- Ajustes editables desde la app ----
EDITABLE = {  # nombre -> tipo
    "SMTP_HOST": str, "SMTP_PORT": int, "SMTP_SECURITY": str, "SMTP_USER": str,
    "SMTP_PASSWORD": str, "SMTP_FROM": str, "APP_URL": str, "ALLOW_SIGNUP": bool,
}
DB_PREFIX = "server."
_saved: dict = {}  # valores guardados desde la app (cargados al iniciar y al guardar)


def from_env(name: str) -> bool:
    """True si el ajuste viene de una variable de entorno (y por tanto no se edita en la app)."""
    return os.getenv(name, "") != ""


def _coerce(name: str, raw: str):
    kind = EDITABLE[name]
    if kind is bool:
        return raw.strip().lower() in ("1", "true", "yes", "si", "sí", "on")
    if kind is int:
        return int(raw)
    return raw


def get(name: str):
    """Valor efectivo: entorno > guardado en la app > valor por defecto."""
    if not from_env(name) and name in _saved:
        return _coerce(name, _saved[name])
    return globals()[name]


def load_saved(rows: dict) -> None:
    """Reemplaza los ajustes guardados (claves sin prefijo, valores en texto)."""
    _saved.clear()
    _saved.update({k: v for k, v in rows.items() if k in EDITABLE})


def smtp_from() -> str:
    return get("SMTP_FROM") or get("SMTP_USER")


def app_url() -> str:
    return (get("APP_URL") or "").rstrip("/")


def smtp_enabled() -> bool:
    return bool(get("SMTP_HOST") and smtp_from())
