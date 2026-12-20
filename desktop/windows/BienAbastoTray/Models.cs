using static BienAbastoTray.I18n;
namespace BienAbastoTray;

// Subconjunto de la API REST del servidor (JSON en snake_case).

public sealed record ItemStatus(string Level, string Reason, double Suggested, string? ExpiryLevel, string? NextExpiry, double? UsableQty);

public sealed record Item(int Id, string Name, string Unit, double Quantity, ItemStatus Status);

public sealed record ExpiringBatch(int BatchId, int ItemId, string Name, string Unit, double Quantity, string ExpiresOn, int Days);

public sealed record Counts(int Ok, int Forecast, int Low, int Out, int? Expiring, int? Expired);

public sealed record Dashboard(int Total, Counts Counts, List<Item> Attention, List<ExpiringBatch>? Expiring, int ShoppingPending);

public sealed record ShoppingLine(int Id, string? Name, double Quantity, string? Unit, bool Checked, string? Supplier);

public sealed record ShoppingList(List<ShoppingLine> Lines);

public sealed record AlertItem(int Id, string Kind, string Message);

public sealed record Workspace(string Name, Dictionary<string, string> Terms);

public sealed record User(string Name, string Email);

public sealed record Me(User User, Workspace Workspace);

public sealed record LoginResponse(string Token, User User, Workspace Workspace);

public static class Fmt
{
    public static string Qty(double x) =>
        Math.Abs(x - Math.Round(x)) < 1e-9 ? ((long)Math.Round(x)).ToString() : x.ToString("0.####", System.Globalization.CultureInfo.CurrentCulture);

    public static string Days(int n) => n < 0 ? L("venció") : n == 0 ? L("vence hoy") : n == 1 ? L("vence mañana") : L("vence en {n} días", ("n", n));
}
