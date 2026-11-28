"""Configuración por variables de entorno (ver README / .env.example)."""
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
SMTP_PORT = int(os.getenv("SMTP_PORT", "587"))
SMTP_USER = os.getenv("SMTP_USER", "")
SMTP_PASSWORD = os.getenv("SMTP_PASSWORD", "")
SMTP_FROM = os.getenv("SMTP_FROM", SMTP_USER)
# starttls (587) | ssl (465) | none
SMTP_SECURITY = os.getenv("SMTP_SECURITY", "starttls").lower()

# Web Push. Si no se definen claves VAPID se generan y guardan en la base de datos.
VAPID_PRIVATE_KEY = os.getenv("VAPID_PRIVATE_KEY", "")
VAPID_SUBJECT = os.getenv("VAPID_SUBJECT", "mailto:admin@example.com")

# Límite de intentos de inicio de sesión / registro
LOGIN_MAX_ATTEMPTS = int(os.getenv("LOGIN_MAX_ATTEMPTS", "10"))
LOGIN_WINDOW_MINUTES = int(os.getenv("LOGIN_WINDOW_MINUTES", "15"))


def smtp_enabled() -> bool:
    return bool(SMTP_HOST and SMTP_FROM)
