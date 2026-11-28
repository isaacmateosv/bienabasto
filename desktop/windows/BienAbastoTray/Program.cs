namespace BienAbastoTray;

internal static class Program
{
    [STAThread]
    private static void Main()
    {
        // Una sola instancia por usuario
        using var mutex = new Mutex(true, @"Local\BienAbasto.Tray", out bool first);
        if (!first) return;

        ApplicationConfiguration.Initialize();
        Application.Run(new TrayContext());
    }
}
