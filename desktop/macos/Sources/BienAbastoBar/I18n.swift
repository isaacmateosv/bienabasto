import Foundation

/// Idioma de la app: el del sistema (español si empieza con «es»; si no, inglés).
/// Estilo gettext: el texto en español es la clave, igual que en la web.
enum I18n {
    static let lang: String = {
        let pref = (Locale.preferredLanguages.first ?? "es").lowercased()
        return pref.hasPrefix("es") ? "es" : "en"
    }()

    static let en: [String: String] = [
        "Sin conectar a un servidor": "Not connected to a server",
        "Conectar…": "Connect…",
        "Abrir BienAbasto": "Open BienAbasto",
        "Actualizar ahora": "Refresh now",
        "Ajustes…": "Settings…",
        "Salir de BienAbasto": "Quit BienAbasto",
        "Actualizado {when}": "Updated {when}",
        "{n} agotado": "{n} out of stock",
        "{n} agotados": "{n} out of stock",
        "{n} bajo mínimo": "{n} below minimum",
        "{n} por agotarse": "{n} running low",
        "{n} por vencer": "{n} expiring",
        "Todo en orden ✓": "All good ✓",
        "Requieren atención": "Need attention",
        "y {n} más…": "and {n} more…",
        "Por vencer": "Expiring soon",
        "Ver en el panel": "View on dashboard",
        "No falta nada 🎉": "Nothing missing 🎉",
        "Copiar lista": "Copy list",
        "Abrir lista…": "Open list…",
        "venció": "expired",
        "vence hoy": "expires today",
        "vence mañana": "expires tomorrow",
        "vence en {n} días": "expires in {n} days",
        "Cuenta": "Account",
        "Servidor": "Server",
        "Abrir en el navegador": "Open in browser",
        "Desconectar": "Disconnect",
        "Correo": "Email",
        "Contraseña": "Password",
        "La contraseña no se guarda: se usa una sesión de dispositivo que puedes cerrar desde la web.":
            "Your password isn't stored: a device session is used that you can revoke from the web.",
        "Conectar": "Connect",
        "Preferencias": "Preferences",
        "Mostrar notificaciones de avisos": "Show alert notifications",
        "Abrir al iniciar sesión": "Open at login",
        "Revisar cada": "Check every",
        "{n} min": "{n} min",
        "Ver": "View",
        "La sesión expiró o fue cerrada. Vuelve a conectar.": "The session expired or was signed out. Connect again.",
        "La dirección del servidor no es válida.": "The server address isn't valid.",
        "Error del servidor ({code})": "Server error ({code})",
        "Sin conexión con el servidor: {e}": "Can't reach the server: {e}",
        "No se pudo cambiar el inicio automático: {e}": "Couldn't change launch at login: {e}",
        "{ws}: productos por vencer": "{ws}: items expiring soon",
        "{ws}: hay que reabastecer": "{ws}: time to restock",
        "{ws}: avisos de inventario": "{ws}: inventory alerts",
        "{n} avisos: ": "{n} alerts: ",
        "Sin {x}": "No {x}",
        "barra de menú": "menu bar",
        "Lista de compras": "Shopping list",
        "Proveedor": "Supplier",
        "Usar": "Use",
    ]
}

/// Traduce `s` al idioma del sistema y sustituye `{nombre}` por los valores dados.
func L(_ s: String, _ args: [String: CustomStringConvertible] = [:]) -> String {
    var out = I18n.lang == "en" ? (I18n.en[s] ?? s) : s
    for (k, v) in args { out = out.replacingOccurrences(of: "{\(k)}", with: v.description) }
    return out
}
