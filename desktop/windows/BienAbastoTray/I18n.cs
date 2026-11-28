using System.Globalization;

namespace BienAbastoTray;

/// <summary>Idioma de la app: el de la interfaz de Windows (español si es «es»; si no, inglés).
/// Estilo gettext: el texto en español es la clave, igual que en la web y en macOS.</summary>
public static class I18n
{
    public static readonly string Lang =
        CultureInfo.CurrentUICulture.TwoLetterISOLanguageName.Equals("es", StringComparison.OrdinalIgnoreCase) ? "es" : "en";

    private static readonly Dictionary<string, string> En = new()
    {
        ["venció"] = "expired", ["vence hoy"] = "expires today", ["vence mañana"] = "expires tomorrow",
        ["vence en {n} días"] = "expires in {n} days",
        ["Sin conexión con el servidor ({e})"] = "Can't reach the server ({e})",
        ["La sesión expiró o fue cerrada. Vuelve a conectar."] = "The session expired or was signed out. Connect again.",
        ["Error del servidor ({code})"] = "Server error ({code})",
        ["La dirección del servidor no es válida."] = "The server address isn't valid.",
        ["Conectar"] = "Connect", ["Desconectar"] = "Disconnect", ["Conectar…"] = "Connect…",
        ["Mostrar notificaciones de avisos"] = "Show alert notifications", ["Iniciar con Windows"] = "Start with Windows",
        ["BienAbasto · Ajustes"] = "BienAbasto · Settings", ["Cuenta"] = "Account", ["Servidor"] = "Server",
        ["Correo"] = "Email", ["Contraseña"] = "Password",
        ["La contraseña no se guarda: se crea una sesión de dispositivo que puedes cerrar desde la web."] =
            "Your password isn't stored: a device session is created that you can revoke from the web.",
        ["Preferencias"] = "Preferences", ["Revisar cada"] = "Check every", ["{n} min"] = "{n} min",
        ["No se pudo cambiar el inicio automático: {e}"] = "Couldn't change start with Windows: {e}",
        ["Conectado como {name} · {ws}"] = "Signed in as {name} · {ws}", ["Conectado"] = "Connected", ["Conectando…"] = "Connecting…",
        ["bandeja de Windows"] = "Windows tray",
        ["{ws}: productos por vencer"] = "{ws}: items expiring soon", ["{ws}: avisos de inventario"] = "{ws}: inventory alerts",
        ["{ws}: hay que reabastecer"] = "{ws}: time to restock", ["{n} avisos: "] = "{n} alerts: ",
        ["Ver"] = "View", ["Cerrar"] = "Close",
        ["BienAbasto · sin conectar"] = "BienAbasto · not connected", ["cargando…"] = "loading…",
        ["{n} agotado"] = "{n} out of stock", ["{n} agotados"] = "{n} out of stock", ["{n} bajo mínimo"] = "{n} below minimum",
        ["{n} por agotarse"] = "{n} running low", ["{n} por vencer"] = "{n} expiring", ["todo en orden ✓"] = "all good ✓",
        ["Sin conectar a un servidor"] = "Not connected to a server", ["Actualizado {t}"] = "Updated {t}",
        ["Requieren atención"] = "Need attention", ["y {n} más…"] = "and {n} more…", ["Por vencer"] = "Expiring soon",
        ["Ver en el panel"] = "View on dashboard", ["No falta nada 🎉"] = "Nothing missing 🎉", ["Copiar lista"] = "Copy list",
        ["Abrir lista…"] = "Open list…", ["Abrir BienAbasto"] = "Open BienAbasto", ["Actualizar ahora"] = "Refresh now",
        ["Ajustes…"] = "Settings…", ["Salir"] = "Exit", ["Sin {x}"] = "No {x}",
    };

    /// <summary>Traduce <paramref name="s"/> y sustituye {nombre} por los valores dados (pares nombre, valor).</summary>
    public static string L(string s, params (string Key, object Value)[] args)
    {
        var text = Lang == "en" && En.TryGetValue(s, out var t) ? t : s;
        foreach (var (k, v) in args) text = text.Replace("{" + k + "}", Convert.ToString(v, CultureInfo.CurrentCulture));
        return text;
    }
}
