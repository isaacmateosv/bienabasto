using static BienAbastoTray.I18n;
using System.Net;
using System.Net.Http.Headers;
using System.Net.Http.Json;
using System.Reflection;
using System.Text.Json;

namespace BienAbastoTray;

public sealed class ApiException(string message, bool unauthorized = false) : Exception(message)
{
    public bool Unauthorized { get; } = unauthorized;
}

public sealed class ApiClient
{
    private static readonly HttpClient Http = new() { Timeout = TimeSpan.FromSeconds(20) };
    private static readonly JsonSerializerOptions Json = new()
    {
        PropertyNamingPolicy = JsonNamingPolicy.SnakeCaseLower,
        PropertyNameCaseInsensitive = true,
    };

    public static string Version =>
        Assembly.GetExecutingAssembly().GetName().Version?.ToString(3) ?? "dev";

    public Uri BaseUrl { get; }
    public string? Token { get; }

    public ApiClient(Uri baseUrl, string? token)
    {
        BaseUrl = baseUrl;
        Token = token;
    }

    /// <summary>Normaliza lo que escribe el usuario: agrega https:// y quita la barra final.</summary>
    public static Uri? Normalize(string? raw)
    {
        var s = (raw ?? "").Trim();
        if (s.Length == 0) return null;
        if (!s.StartsWith("http://", StringComparison.OrdinalIgnoreCase) &&
            !s.StartsWith("https://", StringComparison.OrdinalIgnoreCase)) s = "https://" + s;
        s = s.TrimEnd('/');
        return Uri.TryCreate(s, UriKind.Absolute, out var u) && !string.IsNullOrEmpty(u.Host) ? u : null;
    }

    public async Task<T> SendAsync<T>(string path, HttpMethod? method = null, object? body = null)
    {
        using var req = new HttpRequestMessage(method ?? HttpMethod.Get, Url("/api" + path));
        req.Headers.Accept.Add(new MediaTypeWithQualityHeaderValue("application/json"));
        req.Headers.UserAgent.ParseAdd($"BienAbastoTray/{Version} (Windows)");
        req.Headers.Add("X-Lang", I18n.Lang); // mensajes del servidor en el idioma de Windows
        if (Token != null) req.Headers.Authorization = new AuthenticationHeaderValue("Bearer", Token);
        if (body != null) req.Content = JsonContent.Create(body, options: Json);

        HttpResponseMessage resp;
        try
        {
            resp = await Http.SendAsync(req).ConfigureAwait(false);
        }
        catch (Exception e) when (e is HttpRequestException or TaskCanceledException)
        {
            throw new ApiException(L("Sin conexión con el servidor ({e})", ("e", e.Message)));
        }
        using (resp)
        {
            if (resp.StatusCode == HttpStatusCode.Unauthorized && Token != null)
                throw new ApiException(L("La sesión expiró o fue cerrada. Vuelve a conectar."), unauthorized: true);
            if (!resp.IsSuccessStatusCode)
            {
                string detail = L("Error del servidor ({code})", ("code", (int)resp.StatusCode));
                try
                {
                    using var doc = JsonDocument.Parse(await resp.Content.ReadAsStringAsync().ConfigureAwait(false));
                    if (doc.RootElement.TryGetProperty("detail", out var d) && d.ValueKind == JsonValueKind.String)
                        detail = d.GetString() ?? detail;
                }
                catch (JsonException) { }
                throw new ApiException(detail);
            }
            return (await resp.Content.ReadFromJsonAsync<T>(Json).ConfigureAwait(false))!;
        }
    }

    /// <summary>URL absoluta dentro del servidor (sirve también para abrir páginas en el navegador).</summary>
    public string Url(string path) => BaseUrl.AbsoluteUri.TrimEnd('/') + path;

    public Task<LoginResponse> LoginAsync(string email, string password, string device) =>
        SendAsync<LoginResponse>("/auth/login", HttpMethod.Post,
            new Dictionary<string, string> { ["email"] = email, ["password"] = password, ["device_name"] = device });
}
