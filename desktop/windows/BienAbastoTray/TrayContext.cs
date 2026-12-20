using static BienAbastoTray.I18n;
using System.Diagnostics;
using System.Reflection;
using Microsoft.Toolkit.Uwp.Notifications;

namespace BienAbastoTray;

/// <summary>Vive en la bandeja del sistema: ícono con contador, menú con avisos y lista de compras,
/// y notificaciones toast nativas.</summary>
public sealed class TrayContext : ApplicationContext
{
    public Settings Settings { get; } = Settings.Load();
    public Me? Me { get; private set; }
    public string? LastError { get; private set; }
    public bool Connected => Settings.Token != null && ApiClient.Normalize(Settings.ServerUrl) != null;

    private readonly NotifyIcon _icon = new() { Visible = true, Text = "BienAbasto" };
    private readonly ContextMenuStrip _menu = new() { ShowImageMargin = false, ShowCheckMargin = true };
    private readonly System.Windows.Forms.Timer _timer = new();
    private readonly SynchronizationContext _ui;
    private Dashboard? _dash;
    private List<ShoppingLine> _shopping = [];
    private DateTime? _lastUpdate;
    private SettingsForm? _settingsForm;
    private Icon? _currentIcon;

    private ApiClient? Client => ApiClient.Normalize(Settings.ServerUrl) is { } u ? new ApiClient(u, Settings.Token) : null;
    private string Term(string k) => Me?.Workspace.Terms.GetValueOrDefault(k) ?? k;

    public TrayContext()
    {
        _ui = SynchronizationContext.Current ?? new WindowsFormsSynchronizationContext();
        _icon.ContextMenuStrip = _menu;
        _icon.DoubleClick += (_, _) => Open("/#/panel");
        // Clic izquierdo también abre el menú (como las apps de bandeja modernas)
        _icon.MouseUp += (_, e) =>
        {
            if (e.Button == MouseButtons.Left)
                typeof(NotifyIcon).GetMethod("ShowContextMenu", BindingFlags.Instance | BindingFlags.NonPublic)?.Invoke(_icon, null);
        };
        _menu.Opening += (_, _) => BuildMenu();

        // Clic en una notificación o en su botón "Ver"
        ToastNotificationManagerCompat.OnActivated += args =>
        {
            var a = ToastArguments.Parse(args.Argument);
            var path = a.Contains("path") ? a["path"] : "/#/panel";
            _ui.Post(_ => Open(path), null);
        };

        _timer.Tick += async (_, _) => await RefreshAsync();
        UpdateIcon();
        BuildMenu();

        if (Connected)
        {
            Reschedule();
            _ = RefreshAsync(notifyNew: true);
        }
        else
        {
            _ui.Post(_ => ShowSettings(), null);
        }
    }

    // ---------------- Sesión ----------------

    public async Task ConnectAsync(string server, string email, string password)
    {
        var url = ApiClient.Normalize(server);
        if (url == null) { LastError = L("La dirección del servidor no es válida."); return; }
        try
        {
            var r = await new ApiClient(url, null).LoginAsync(email, password, $"{Environment.MachineName} ({L("bandeja de Windows")})");
            Settings.ServerUrl = url.AbsoluteUri.TrimEnd('/');
            Settings.Email = email;
            Settings.Token = r.Token;
            Settings.NotifiedAlerts.Clear();
            Settings.Save();
            LastError = null;
            await RefreshAsync(notifyNew: false); // no avisar de lo que ya estaba pendiente
            Reschedule();
        }
        catch (ApiException e) { LastError = e.Message; }
    }

    public void Disconnect()
    {
        var c = Client;
        if (c?.Token != null) _ = c.SendAsync<object>("/auth/logout", HttpMethod.Post).ContinueWith(_ => { });
        Settings.Token = null;
        Settings.Save();
        Me = null; _dash = null; _shopping = []; _lastUpdate = null; LastError = null;
        _timer.Stop();
        UpdateIcon();
    }

    public void Reschedule()
    {
        _timer.Interval = Math.Max(Settings.RefreshMinutes, 1) * 60_000;
        _timer.Start();
    }

    // ---------------- Datos ----------------

    private async Task RefreshAsync(bool notifyNew = true)
    {
        var c = Client;
        if (c?.Token == null) return;
        try
        {
            var me = c.SendAsync<Me>("/me");
            var dash = c.SendAsync<Dashboard>("/dashboard");
            var list = c.SendAsync<ShoppingList>("/shopping");
            var alerts = c.SendAsync<List<AlertItem>>("/alerts");
            await Task.WhenAll(me, dash, list, alerts);
            Me = me.Result; _dash = dash.Result; _shopping = list.Result.Lines; _lastUpdate = DateTime.Now; LastError = null;
            HandleAlerts(alerts.Result, notifyNew);
        }
        catch (ApiException e)
        {
            LastError = e.Message;
            if (e.Unauthorized) { Settings.Token = null; Settings.Save(); _timer.Stop(); }
        }
        UpdateIcon();
    }

    private void HandleAlerts(List<AlertItem> alerts, bool notifyNew)
    {
        var known = Settings.NotifiedAlerts.ToHashSet();
        var fresh = alerts.Where(a => !known.Contains(a.Id)).ToList();
        Settings.NotifiedAlerts.AddRange(fresh.Select(a => a.Id));
        Settings.Save();
        if (!notifyNew || !Settings.Notifications || fresh.Count == 0 || Me == null) return;

        var expiry = new HashSet<string> { "expiring", "expired" };
        bool allExpiry = fresh.All(a => expiry.Contains(a.Kind));
        bool anyExpiry = fresh.Any(a => expiry.Contains(a.Kind));
        string title = allExpiry ? L("{ws}: productos por vencer", ("ws", Me.Workspace.Name))
            : anyExpiry ? L("{ws}: avisos de inventario", ("ws", Me.Workspace.Name)) : L("{ws}: hay que reabastecer", ("ws", Me.Workspace.Name));
        string body = fresh.Count == 1 ? fresh[0].Message
            : L("{n} avisos: ", ("n", fresh.Count)) + string.Join(", ", fresh.Take(4).Select(a => a.Message.Split(':')[0]));
        string path = allExpiry ? "/#/panel" : "/#/compras";

        new ToastContentBuilder()
            .AddArgument("path", path)
            .AddText(title)
            .AddText(body)
            .AddButton(new ToastButton().SetContent(L("Ver")).AddArgument("path", path))
            .AddButton(new ToastButtonDismiss(L("Cerrar")))
            .Show();
    }

    // ---------------- Interfaz ----------------

    private int Badge => _dash == null ? 0
        : _dash.Counts.Out + _dash.Counts.Low + _dash.Counts.Forecast + (_dash.Counts.Expired ?? 0) + (_dash.Counts.Expiring ?? 0);

    private void UpdateIcon()
    {
        bool urgent = _dash != null && _dash.Counts.Out + (_dash.Counts.Expired ?? 0) > 0;
        var old = _currentIcon;
        _currentIcon = TrayIcons.Render(Connected ? Badge : 0, urgent, Connected && LastError == null);
        _icon.Icon = _currentIcon;
        old?.Dispose();
        string tip = !Connected ? L("BienAbasto · sin conectar")
            : LastError != null ? "BienAbasto · " + LastError
            : $"{Me?.Workspace.Name ?? "BienAbasto"} · {Summary()}";
        _icon.Text = tip.Length > 127 ? tip[..127] : tip; // límite de Windows
    }

    private string Summary()
    {
        if (_dash == null) return L("cargando…");
        var c = _dash.Counts;
        var parts = new List<string>();
        if (c.Out > 0) parts.Add(L(c.Out == 1 ? "{n} agotado" : "{n} agotados", ("n", c.Out)));
        if (c.Low > 0) parts.Add(L("{n} bajo mínimo", ("n", c.Low)));
        if (c.Forecast > 0) parts.Add(L("{n} por agotarse", ("n", c.Forecast)));
        int exp = (c.Expired ?? 0) + (c.Expiring ?? 0);
        if (exp > 0) parts.Add(L("{n} por vencer", ("n", exp)));
        return parts.Count == 0 ? L("todo en orden ✓") : string.Join(" · ", parts);
    }

    private void BuildMenu()
    {
        _menu.Items.Clear();
        ToolStripMenuItem Item(string text, Action? onClick = null, bool bold = false, bool enabled = true)
        {
            var i = new ToolStripMenuItem(text) { Enabled = enabled };
            if (bold) i.Font = new Font(i.Font, FontStyle.Bold);
            if (onClick != null) i.Click += (_, _) => onClick();
            return i;
        }
        ToolStripLabel Header(string text) => new(text) { ForeColor = SystemColors.GrayText, Margin = new Padding(0, 4, 0, 0) };

        if (!Connected)
        {
            _menu.Items.Add(Item(LastError ?? L("Sin conectar a un servidor"), enabled: false));
            _menu.Items.Add(Item(L("Conectar…"), ShowSettings, bold: true));
        }
        else
        {
            _menu.Items.Add(Item(Me?.Workspace.Name ?? "BienAbasto", () => Open("/#/panel"), bold: true));
            _menu.Items.Add(Item(LastError != null ? "⚠ " + LastError : Summary(), enabled: false));
            if (_lastUpdate is { } t) _menu.Items.Add(Item(L("Actualizado {t}", ("t", t.ToString("t"))), enabled: false));

            if (_dash?.Attention is { Count: > 0 } att)
            {
                _menu.Items.Add(new ToolStripSeparator());
                _menu.Items.Add(Header(L("Requieren atención")));
                foreach (var it in att.Take(10))
                {
                    string dot = it.Status.Level switch { "out" => "🔴", "low" => "🟠", _ => "🟡" };
                    _menu.Items.Add(Item($"{dot}  {it.Name} — {Fmt.Qty(it.Status.UsableQty ?? it.Quantity)} {it.Unit}", () => Open("/#/inventario?f=need")));
                }
                if (att.Count > 10) _menu.Items.Add(Item(L("y {n} más…", ("n", att.Count - 10)), () => Open("/#/inventario?f=need")));
            }

            if (_dash?.Expiring is { Count: > 0 } exp)
            {
                _menu.Items.Add(new ToolStripSeparator());
                _menu.Items.Add(Header(L("Por vencer")));
                foreach (var b in exp.Take(8))
                {
                    var sub = Item($"{(b.Days < 0 ? "⛔" : "⏳")}  {b.Name} — {Fmt.Qty(b.Quantity)} {b.Unit}, {Fmt.Days(b.Days)}");
                    if (b.Days >= 0 && b.Quantity >= 1 && b.Unit.ToLowerInvariant() is "unid." or "unid" or "pz" or "pcs" or "unidad" or "unit")
                        sub.DropDownItems.Add(Item($"{Term("consume")} 1 {b.Unit}", () => _ = ConsumeOneAsync(b)));
                    sub.DropDownItems.Add(Item(L("Ver en el panel"), () => Open("/#/panel")));
                    _menu.Items.Add(sub);
                }
            }

            _menu.Items.Add(new ToolStripSeparator());
            int pending = _shopping.Count(l => !l.Checked);
            var shop = Item($"{Term("shopping_list")} ({pending})");
            if (_shopping.Count == 0) shop.DropDownItems.Add(Item(L("No falta nada 🎉"), enabled: false));
            foreach (var l in _shopping)
            {
                var li = Item($"{l.Name} — {Fmt.Qty(l.Quantity)} {l.Unit}", () => _ = ToggleAsync(l));
                li.Checked = l.Checked;
                shop.DropDownItems.Add(li);
            }
            if (_shopping.Count > 0)
            {
                shop.DropDownItems.Add(new ToolStripSeparator());
                shop.DropDownItems.Add(Item(L("Copiar lista"), CopyShoppingList));
            }
            shop.DropDownItems.Add(Item(L("Abrir lista…"), () => Open("/#/compras")));
            _menu.Items.Add(shop);

            _menu.Items.Add(new ToolStripSeparator());
            _menu.Items.Add(Item(L("Abrir BienAbasto"), () => Open("/#/panel")));
            _menu.Items.Add(Item(L("Actualizar ahora"), () => _ = RefreshAsync(notifyNew: false)));
        }
        _menu.Items.Add(new ToolStripSeparator());
        _menu.Items.Add(Item(L("Ajustes…"), ShowSettings));
        _menu.Items.Add(Item(L("Salir"), ExitThread));
    }

    // ---------------- Acciones ----------------

    private async Task ToggleAsync(ShoppingLine l)
    {
        var c = Client;
        if (c == null) return;
        try
        {
            var r = await c.SendAsync<ShoppingList>($"/shopping/lines/{l.Id}", HttpMethod.Patch, new Dictionary<string, bool> { ["checked"] = !l.Checked });
            _shopping = r.Lines;
        }
        catch (ApiException e) { LastError = e.Message; UpdateIcon(); }
    }

    private async Task ConsumeOneAsync(ExpiringBatch b)
    {
        var c = Client;
        if (c == null) return;
        try
        {
            await c.SendAsync<Item>($"/items/{b.ItemId}/movements", HttpMethod.Post,
                new Dictionary<string, object> { ["kind"] = "out", ["amount"] = 1, ["batch_id"] = b.BatchId });
            await RefreshAsync(notifyNew: false);
        }
        catch (ApiException e) { LastError = e.Message; UpdateIcon(); }
    }

    private void CopyShoppingList()
    {
        var groups = _shopping.Where(l => !l.Checked)
            .GroupBy(l => l.Supplier ?? L("Sin {x}", ("x", Term("supplier").ToLowerInvariant())))
            .OrderBy(g => g.Key);
        var text = $"{Term("shopping_list")} – {Me?.Workspace.Name}\r\n";
        foreach (var g in groups)
            text += $"\r\n{g.Key}:\r\n" + string.Join("\r\n", g.Select(l => $"- {l.Name}: {Fmt.Qty(l.Quantity)} {l.Unit}")) + "\r\n";
        Clipboard.SetText(text);
    }

    private void Open(string path)
    {
        var c = Client;
        if (c == null) { ShowSettings(); return; }
        Process.Start(new ProcessStartInfo(c.Url(path)) { UseShellExecute = true });
    }

    private void ShowSettings()
    {
        if (_settingsForm is { IsDisposed: false }) { _settingsForm.Activate(); return; }
        _settingsForm = new SettingsForm(this);
        _settingsForm.FormClosed += (_, _) => { _settingsForm = null; UpdateIcon(); };
        _settingsForm.Show();
        _settingsForm.Activate();
    }

    protected override void ExitThreadCore()
    {
        _timer.Stop();
        _icon.Visible = false;
        _icon.Dispose();
        _currentIcon?.Dispose();
        base.ExitThreadCore();
    }
}
