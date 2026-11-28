using System.Security.Cryptography;
using System.Text;
using System.Text.Json;
using Microsoft.Win32;

namespace BienAbastoTray;

/// <summary>Preferencias en %APPDATA%\BienAbasto\settings.json. El token se cifra con DPAPI
/// (sólo tu cuenta de Windows en este equipo puede descifrarlo).</summary>
public sealed class Settings
{
    public string ServerUrl { get; set; } = "";
    public string Email { get; set; } = "";
    public string? ProtectedToken { get; set; }
    public bool Notifications { get; set; } = true;
    public int RefreshMinutes { get; set; } = 5;
    public List<int> NotifiedAlerts { get; set; } = [];

    private static readonly string Dir =
        Path.Combine(Environment.GetFolderPath(Environment.SpecialFolder.ApplicationData), "BienAbasto");
    private static readonly string FilePath = Path.Combine(Dir, "settings.json");
    private static readonly byte[] Entropy = Encoding.UTF8.GetBytes("BienAbasto.Tray.v1");

    public static Settings Load()
    {
        try
        {
            if (File.Exists(FilePath))
                return JsonSerializer.Deserialize<Settings>(File.ReadAllText(FilePath)) ?? new Settings();
        }
        catch (Exception) { /* archivo dañado: se empieza de cero */ }
        return new Settings();
    }

    public void Save()
    {
        Directory.CreateDirectory(Dir);
        if (NotifiedAlerts.Count > 500) NotifiedAlerts = NotifiedAlerts.TakeLast(500).ToList();
        File.WriteAllText(FilePath, JsonSerializer.Serialize(this, new JsonSerializerOptions { WriteIndented = true }));
    }

    public string? Token
    {
        get
        {
            if (string.IsNullOrEmpty(ProtectedToken)) return null;
            try
            {
                var data = ProtectedData.Unprotect(Convert.FromBase64String(ProtectedToken), Entropy, DataProtectionScope.CurrentUser);
                return Encoding.UTF8.GetString(data);
            }
            catch (Exception) { return null; }
        }
        set
        {
            ProtectedToken = value == null ? null
                : Convert.ToBase64String(ProtectedData.Protect(Encoding.UTF8.GetBytes(value), Entropy, DataProtectionScope.CurrentUser));
        }
    }

    // ---- Inicio con Windows (HKCU\…\Run, no requiere permisos de administrador) ----
    private const string RunKey = @"Software\Microsoft\Windows\CurrentVersion\Run";

    public static bool StartWithWindows
    {
        get
        {
            using var k = Registry.CurrentUser.OpenSubKey(RunKey);
            return k?.GetValue("BienAbasto") is string;
        }
        set
        {
            using var k = Registry.CurrentUser.CreateSubKey(RunKey);
            if (value) k.SetValue("BienAbasto", $"\"{Environment.ProcessPath}\"");
            else k.DeleteValue("BienAbasto", throwOnMissingValue: false);
        }
    }
}
