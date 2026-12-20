"""Idiomas: español (base) e inglés.

Estilo gettext: el texto en español es la clave. `t("Hola {n}", n=1)` devuelve la
traducción según el idioma activo de la petición (cabecera X-Lang o Accept-Language)
o el que se fije con `use_lang()` para tareas en segundo plano (correos, push).
"""
from contextlib import contextmanager
from contextvars import ContextVar
from typing import Optional

LANGS = ("es", "en")
DEFAULT_LANG = "es"
_current: ContextVar[str] = ContextVar("lang", default=DEFAULT_LANG)

EN = {
    "La clave no corresponde a esta copia o el archivo está dañado":
        "The recovery key does not match this backup or the file is damaged",
    "No se pudo guardar el respaldo. Revisa el espacio disponible y los permisos de la carpeta":
        "Could not save the backup. Check the available disk space and folder permissions",
    "Respaldos automáticos desactivados": "Automatic backups are off",
    "No puedes cambiar el acceso de quien administra el espacio o el servidor":
        "You cannot change access for a workspace or server administrator",
    "Revisa el código de activación de la instalación": "Check the activation code for this installation",
    "Busca actualizaciones antes de instalar": "Check for updates before installing",
    "No hay suficiente cantidad disponible. Revisa los lotes y las fechas de caducidad":
        "Not enough usable stock. Check the lots and expiration dates",
    "No hay suficiente cantidad disponible. Revisa las existencias": "Not enough stock. Check the available quantity",
    "Las existencias cambiaron. Actualiza la página y revisa la cantidad antes de guardar":
        "Stock changed. Refresh the page and check the quantity before saving",
    "{name}: {reason}. Tandas sugeridas: {n}": "{name}: {reason}. Suggested batches: {n}",
    "Zona horaria inválida": "Invalid time zone",
    "El archivo debe incluir la columna name": "The file must include a name column",
    "Cantidad inválida en la fila {n}": "Invalid quantity on row {n}",
    "Fila inválida: {n}": "Invalid row: {n}",
    "Desactiva el control de caducidad desde la ficha del artículo": "Turn off expiration tracking in the item details",
    # --- Autenticación y cuenta ---
    "Inicia sesión para continuar": "Sign in to continue",
    "Solo quien administra el espacio puede hacer esto": "Only the workspace admin can do this",
    "Demasiados intentos. Intenta de nuevo en {n} min.": "Too many attempts. Try again in {n} min.",
    "Correo inválido": "Invalid email",
    "Escribe tu nombre": "Enter your name",
    "La contraseña debe tener al menos 8 caracteres": "The password must be at least 8 characters long",
    "El registro de espacios nuevos está cerrado. Pide un código de invitación.":
        "New workspace sign-up is closed. Ask for an invite code.",
    "Ese correo ya está registrado": "That email is already registered",
    "Código de invitación inválido": "Invalid invite code",
    "Plantilla desconocida": "Unknown template",
    "Correo o contraseña incorrectos": "Incorrect email or password",
    "Este servidor no tiene correo configurado. Pide al administrador que restablezca tu contraseña.":
        "This server has no email configured. Ask the administrator to reset your password.",
    "El enlace no es válido o ya caducó. Pide otro.": "The link is invalid or has expired. Request a new one.",
    "Sesión no encontrada": "Session not found",
    "La contraseña actual no es correcta": "The current password is incorrect",
    "Las notificaciones push no están disponibles en este servidor": "Push notifications are not available on this server",
    "Suscripción inválida": "Invalid subscription",
    "No se pudo enviar el correo: {e}": "The email could not be sent: {e}",
    "Recupera tu contraseña": "Reset your password",
    "Para elegir una contraseña nueva abre este enlace (vale {m} minutos):":
        "To choose a new password open this link (valid for {m} minutes):",
    "Si no lo pediste, ignora este correo.": "If you didn't request it, ignore this email.",
    "El enlace vale {m} minutos.": "The link is valid for {m} minutes.",
    "Elegir contraseña nueva": "Choose a new password",
    # --- Servidor ---
    "Solo quien administra el servidor puede hacer esto": "Only the server administrator can do this",
    "El actualizador del servidor no está conectado": "The server updater is not connected",
    "El servidor de correo no es válido": "The mail server isn't valid",
    "El puerto debe estar entre 1 y 65535": "The port must be between 1 and 65535",
    "Seguridad inválida": "Invalid security option",
    "El remitente debe incluir un correo": "The sender must include an email address",
    "La dirección pública debe empezar con http:// o https://": "The public address must start with http:// or https://",
    "Escribe el servidor de correo y el remitente": "Enter the mail server and the sender",
    "Si te llegó este correo, BienAbasto ya puede enviar avisos y enlaces para recuperar contraseñas.":
        "If you got this email, BienAbasto can now send alerts and password reset links.",
    "el usuario o la contraseña no son correctos (en Gmail usa una contraseña de aplicación)":
        "the username or password is wrong (with Gmail, use an app password)",
    "no se encontró el servidor de correo; revisa el nombre": "the mail server wasn't found; check its name",
    "el servidor no respondió; revisa el puerto y la seguridad": "the server didn't respond; check the port and security",
    "el servidor rechazó el remitente; usa la misma dirección de la cuenta":
        "the server rejected the sender; use the same address as the account",
    # --- Copias de seguridad ---
    "El archivo está vacío": "The file is empty",
    "El archivo es demasiado grande": "The file is too large",
    "El archivo no es una base de datos de BienAbasto": "The file isn't a BienAbasto database",
    "No se pudo leer el archivo de base de datos": "The database file couldn't be read",
    "El archivo no es una copia de BienAbasto ni una base de datos SQLite":
        "The file isn't a BienAbasto backup or a SQLite database",
    "La copia es de una versión más nueva de BienAbasto; actualiza este servidor primero":
        "The backup is from a newer version of BienAbasto; update this server first",
    "La copia está dañada": "The backup is damaged",
    "La copia no tiene usuarios": "The backup has no users",
    "No se pudo restaurar la copia: {e}": "The backup couldn't be restored: {e}",
    "Confirma que quieres reemplazar todos los datos": "Confirm that you want to replace all data",
    "Este servidor ya tiene datos. Restaura desde Ajustes → Servidor.":
        "This server already has data. Restore from Settings → Server.",
    # --- Espacio ---
    "El webhook debe ser una URL http(s)": "The webhook must be an http(s) URL",
    "Los días no pueden ser negativos": "Days cannot be negative",
    "No hay webhook configurado": "No webhook configured",
    "Mensaje de prueba ✅": "Test message ✅",
    "Notificación de prueba ✅": "Test notification ✅",
    "Correo de prueba ✅": "Test email ✅",
    "Así te avisaremos cuando algo se acabe en {ws}.": "This is how we'll let you know when something runs out in {ws}.",
    # --- Artículos ---
    "No encontrado": "Not found",
    "El nombre es obligatorio": "The name is required",
    "Cantidades inválidas": "Invalid quantities",
    "Categoría o ubicación inválida": "Invalid category or location",
    "El código ya pertenece a «{name}»": "That code already belongs to “{name}”",
    "Sin coincidencias": "No matches",
    "Movimiento inválido": "Invalid movement",
    "Receta no encontrada": "Recipe not found",
    "Todos los ingredientes y el producto deben ser artículos activos del espacio":
        "All ingredients and the finished product must be active items in this workspace",
    "Elige ingredientes distintos al producto y sin repetir": "Choose distinct ingredients other than the finished product",
    "Cambió una unidad de medida. Revisa y guarda la receta antes de producir":
        "A unit of measure changed. Review and save the recipe before recording production",
    "Esta confirmación ya se usó para otra tanda": "This confirmation was already used for another production run",
    "La receta cambió. Revisa la tanda de nuevo": "The recipe changed. Review production again",
    "Faltan ingredientes. Revisa las existencias antes de confirmar": "Ingredients are missing. Check stock before confirming",
    "La fecha de caducidad debe ser hoy o una fecha futura": "The expiry date must be today or later",
    "Activa el control de caducidad para registrar la fecha o el lote":
        "Enable expiry tracking to record the expiry date or batch",
    "Lote inválido": "Invalid batch",
    "Lote no encontrado": "Batch not found",
    "Fila «{name}»: {e}": "Row “{name}”: {e}",
    # --- Campos propios ---
    "Máximo {n} campos": "Maximum {n} fields",
    "Definición de campo inválida": "Invalid field definition",
    "Cada campo necesita un nombre": "Every field needs a name",
    "Tipo de campo inválido: {t}": "Invalid field type: {t}",
    "«{label}» necesita al menos una opción": "“{label}” needs at least one option",
    "«{label}» debe ser un número": "“{label}” must be a number",
    "«{label}» debe ser una fecha (AAAA-MM-DD)": "“{label}” must be a date (YYYY-MM-DD)",
    "«{label}» debe ser una de: {opts}": "“{label}” must be one of: {opts}",
    # --- Lista de compras ---
    "Indica un artículo o una descripción": "Choose an item or enter a description",
    "Cantidad inválida": "Invalid quantity",
    "Marca al menos un artículo como comprado": "Check off at least one item first",
    "El servidor no tiene correo configurado": "The server has no email configured",
    "La lista está vacía": "The list is empty",
    "Estimado": "Estimated",
    "Lista de compras": "Shopping list",
    # --- Estados y avisos ---
    "Agotado": "Out of stock",
    "Bajo el mínimo ({q} {u})": "Below minimum ({q} {u})",
    "Se agota en ~1 día según tu consumo": "Runs out in ~1 day at your usage rate",
    "Se agota en ~{n} días según tu consumo": "Runs out in ~{n} days at your usage rate",
    " (sin contar {q} {u} vencido)": " (not counting {q} {u} expired)",
    "{name}: {q} {u} vencido. Revisa y desecha si corresponde": "{name}: {q} {u} expired. Check it and discard if needed",
    "{name}: {q} {u} vence {when} ({date})": "{name}: {q} {u} expires {when} ({date})",
    "hoy": "today",
    "mañana": "tomorrow",
    "en {n} días": "in {n} days",
    "{name}: {reason}. Sugerido: {q} {u}": "{name}: {reason}. Suggested: {q} {u}",
    "{ws}: productos por vencer": "{ws}: items expiring soon",
    "{ws}: avisos de inventario": "{ws}: inventory alerts",
    "{ws}: hay que reabastecer": "{ws}: time to restock",
    "{n} artículos: ": "{n} items: ",
    "Abrir la app": "Open the app",
    "Puedes desactivar estos correos en Ajustes → Mis notificaciones.":
        "You can turn these emails off in Settings → My notifications.",
}

MONTHS = {
    "es": ["ene", "feb", "mar", "abr", "may", "jun", "jul", "ago", "sep", "oct", "nov", "dic"],
    "en": ["Jan", "Feb", "Mar", "Apr", "May", "Jun", "Jul", "Aug", "Sep", "Oct", "Nov", "Dec"],
}


def lang() -> str:
    return _current.get()


def t(msg: str, **kw) -> str:
    """Traduce `msg` al idioma activo y aplica los parámetros."""
    s = EN.get(msg, msg) if _current.get() == "en" else msg
    return s.format(**kw) if kw else s


def normalize(value: Optional[str]) -> Optional[str]:
    v = (value or "").strip().lower()[:2]
    return v if v in LANGS else None


def from_headers(x_lang: Optional[str], accept: Optional[str]) -> str:
    """X-Lang (elegido en la app) > Accept-Language (navegador/sistema) > español."""
    if normalize(x_lang):
        return normalize(x_lang)
    for part in (accept or "").split(","):
        code = normalize(part.split(";")[0])
        if code:
            return code
    return DEFAULT_LANG


def set_lang(value: Optional[str]):
    return _current.set(normalize(value) or DEFAULT_LANG)


@contextmanager
def use_lang(value: Optional[str]):
    token = set_lang(value)
    try:
        yield
    finally:
        _current.reset(token)
