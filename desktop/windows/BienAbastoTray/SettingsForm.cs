using static BienAbastoTray.I18n;
namespace BienAbastoTray;

/// <summary>Ventana de conexión y preferencias.</summary>
public sealed class SettingsForm : Form
{
    private readonly TrayContext _app;
    private readonly TextBox _server = new() { Width = 320, PlaceholderText = "https://bienabasto.midominio.com" };
    private readonly TextBox _email = new() { Width = 320 };
    private readonly TextBox _password = new() { Width = 320, UseSystemPasswordChar = true };
    private readonly Button _connect = new() { Text = L("Conectar"), AutoSize = true };
    private readonly Button _disconnect = new() { Text = L("Desconectar"), AutoSize = true };
    private readonly Label _status = new() { AutoSize = true, MaximumSize = new Size(420, 0) };
    private readonly CheckBox _notify = new() { Text = L("Mostrar notificaciones de avisos"), AutoSize = true };
    private readonly CheckBox _autostart = new() { Text = L("Iniciar con Windows"), AutoSize = true };
    private readonly ComboBox _interval = new() { DropDownStyle = ComboBoxStyle.DropDownList, Width = 100 };
    private static readonly int[] Intervals = [1, 5, 15, 30, 60];

    public SettingsForm(TrayContext app)
    {
        _app = app;
        Text = L("BienAbasto · Ajustes");
        Icon = TrayIcons.Render(0, false, true);
        FormBorderStyle = FormBorderStyle.FixedDialog;
        MaximizeBox = MinimizeBox = false;
        StartPosition = FormStartPosition.CenterScreen;
        AutoSize = true;
        AutoSizeMode = AutoSizeMode.GrowAndShrink;
        Padding = new Padding(16);
        Font = SystemFonts.MessageBoxFont ?? Font;
        AcceptButton = _connect;

        var layout = new TableLayoutPanel { ColumnCount = 2, AutoSize = true, Dock = DockStyle.Fill };
        layout.ColumnStyles.Add(new ColumnStyle(SizeType.AutoSize));
        layout.ColumnStyles.Add(new ColumnStyle(SizeType.AutoSize));

        void Row(string label, Control c)
        {
            layout.Controls.Add(new Label { Text = label, AutoSize = true, Anchor = AnchorStyles.Left, Margin = new Padding(0, 6, 8, 0) });
            layout.Controls.Add(c);
        }

        var title = new Label { Text = L("Cuenta"), Font = new Font(Font, FontStyle.Bold), AutoSize = true, Margin = new Padding(0, 0, 0, 6) };
        layout.Controls.Add(title);
        layout.SetColumnSpan(title, 2);
        Row(L("Servidor"), _server);
        Row(L("Correo"), _email);
        Row(L("Contraseña"), _password);

        var hint = new Label
        {
            Text = L("La contraseña no se guarda: se crea una sesión de dispositivo que puedes cerrar desde la web."),
            AutoSize = true, MaximumSize = new Size(420, 0), ForeColor = SystemColors.GrayText, Margin = new Padding(0, 4, 0, 4),
        };
        layout.Controls.Add(hint);
        layout.SetColumnSpan(hint, 2);

        var buttons = new FlowLayoutPanel { AutoSize = true, FlowDirection = FlowDirection.LeftToRight };
        buttons.Controls.AddRange([_connect, _disconnect]);
        layout.Controls.Add(buttons);
        layout.SetColumnSpan(buttons, 2);
        layout.Controls.Add(_status);
        layout.SetColumnSpan(_status, 2);

        var prefs = new Label { Text = L("Preferencias"), Font = new Font(Font, FontStyle.Bold), AutoSize = true, Margin = new Padding(0, 12, 0, 6) };
        layout.Controls.Add(prefs);
        layout.SetColumnSpan(prefs, 2);
        layout.Controls.Add(_notify);
        layout.SetColumnSpan(_notify, 2);
        layout.Controls.Add(_autostart);
        layout.SetColumnSpan(_autostart, 2);
        foreach (var m in Intervals) _interval.Items.Add(L("{n} min", ("n", m)));
        Row(L("Revisar cada"), _interval);

        var version = new Label { Text = $"BienAbasto {ApiClient.Version}", AutoSize = true, ForeColor = SystemColors.GrayText, Margin = new Padding(0, 12, 0, 0) };
        layout.Controls.Add(version);
        layout.SetColumnSpan(version, 2);
        Controls.Add(layout);

        _connect.Click += async (_, _) => await ConnectAsync();
        _disconnect.Click += (_, _) => { _app.Disconnect(); RefreshState(); };
        _notify.CheckedChanged += (_, _) => { _app.Settings.Notifications = _notify.Checked; _app.Settings.Save(); };
        _autostart.CheckedChanged += (_, _) =>
        {
            try { Settings.StartWithWindows = _autostart.Checked; }
            catch (Exception e) { _status.Text = L("No se pudo cambiar el inicio automático: {e}", ("e", e.Message)); }
        };
        _interval.SelectedIndexChanged += (_, _) =>
        {
            _app.Settings.RefreshMinutes = Intervals[Math.Max(_interval.SelectedIndex, 0)];
            _app.Settings.Save();
            _app.Reschedule();
        };

        RefreshState();
    }

    private void RefreshState()
    {
        var s = _app.Settings;
        bool connected = _app.Connected;
        _server.Text = s.ServerUrl;
        _email.Text = s.Email;
        _server.ReadOnly = _email.ReadOnly = connected;
        _password.Enabled = !connected;
        _connect.Visible = !connected;
        _disconnect.Visible = connected;
        _notify.Checked = s.Notifications;
        _autostart.Checked = Settings.StartWithWindows;
        int idx = Array.IndexOf(Intervals, s.RefreshMinutes);
        _interval.SelectedIndex = idx >= 0 ? idx : 1; // 5 min por defecto
        _status.ForeColor = _app.LastError != null ? Color.Firebrick : SystemColors.ControlText;
        _status.Text = _app.LastError ?? (connected && _app.Me != null
            ? L("Conectado como {name} · {ws}", ("name", _app.Me.User.Name), ("ws", _app.Me.Workspace.Name))
            : connected ? L("Conectado") : "");
    }

    private async Task ConnectAsync()
    {
        _connect.Enabled = false;
        _status.ForeColor = SystemColors.ControlText;
        _status.Text = L("Conectando…");
        var pw = _password.Text;
        _password.Clear();
        await _app.ConnectAsync(_server.Text, _email.Text.Trim(), pw);
        _connect.Enabled = true;
        RefreshState();
    }
}
