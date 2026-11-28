using System.Drawing.Drawing2D;
using System.Drawing.Text;
using System.Runtime.InteropServices;

namespace BienAbastoTray;

/// <summary>Dibuja el ícono de la bandeja con un contador, como hacen las apps nativas de Windows.</summary>
public static class TrayIcons
{
    [DllImport("user32.dll", SetLastError = true)]
    private static extern bool DestroyIcon(IntPtr hIcon);

    private static readonly Color Brand = Color.FromArgb(15, 118, 110);
    private static readonly Color Urgent = Color.FromArgb(220, 38, 38);
    private static readonly Color Warn = Color.FromArgb(217, 119, 6);

    /// <param name="count">número a mostrar (0 = sin contador)</param>
    /// <param name="urgent">rojo si hay agotados o vencidos; ámbar si no</param>
    /// <param name="connected">gris si no hay conexión</param>
    public static Icon Render(int count, bool urgent, bool connected)
    {
        int size = SystemInformation.SmallIconSize.Width * 2; // nítido en pantallas con escala
        using var bmp = new Bitmap(size, size);
        using (var g = Graphics.FromImage(bmp))
        {
            g.SmoothingMode = SmoothingMode.AntiAlias;
            g.TextRenderingHint = TextRenderingHint.AntiAliasGridFit;
            g.Clear(Color.Transparent);
            float k = size / 64f;

            using (var bg = new SolidBrush(connected ? Brand : Color.Gray))
            using (var path = RoundedRect(new RectangleF(2 * k, 2 * k, 60 * k, 60 * k), 14 * k))
                g.FillPath(bg, path);

            PointF P(float x, float y) => new(x * k, y * k);
            using (var pen = new Pen(Color.White, 5 * k) { LineJoin = LineJoin.Round, StartCap = LineCap.Round, EndCap = LineCap.Round })
            {
                g.DrawPolygon(pen, [P(10, 22), P(27, 13.5f), P(44, 22), P(44, 39), P(27, 47.5f), P(10, 39)]);
                g.DrawLines(pen, [P(10, 22), P(27, 30.5f), P(44, 22)]);
                g.DrawLine(pen, P(27, 30.5f), P(27, 47.5f));
            }

            if (count == 0 && connected)
            {
                // Todo en orden: insignia con palomita («bien abastecido»)
                var c = new RectangleF(33 * k, 33 * k, 27 * k, 27 * k);
                g.FillEllipse(Brushes.White, c);
                using var check = new Pen(Brand, 5 * k) { LineJoin = LineJoin.Round, StartCap = LineCap.Round, EndCap = LineCap.Round };
                g.DrawLines(check, [P(40.5f, 46.3f), P(44.3f, 50.1f), P(51.7f, 42.3f)]);
            }
            else if (count > 0)
            {
                string text = count > 99 ? "99+" : count.ToString();
                float d = (text.Length > 1 ? 40 : 34) * k;
                var r = new RectangleF(size - d, 0, d, d);
                using var badge = new SolidBrush(urgent ? Urgent : Warn);
                g.FillEllipse(badge, r);
                using var font = new Font("Segoe UI", (text.Length > 2 ? 13 : text.Length > 1 ? 17 : 22) * k, FontStyle.Bold, GraphicsUnit.Pixel);
                using var sf = new StringFormat { Alignment = StringAlignment.Center, LineAlignment = StringAlignment.Center };
                g.DrawString(text, font, Brushes.White, r, sf);
            }
        }
        IntPtr h = bmp.GetHicon();
        try { return (Icon)Icon.FromHandle(h).Clone(); }
        finally { DestroyIcon(h); }
    }

    private static GraphicsPath RoundedRect(RectangleF r, float radius)
    {
        var p = new GraphicsPath();
        float d = radius * 2;
        p.AddArc(r.X, r.Y, d, d, 180, 90);
        p.AddArc(r.Right - d, r.Y, d, d, 270, 90);
        p.AddArc(r.Right - d, r.Bottom - d, d, d, 0, 90);
        p.AddArc(r.X, r.Bottom - d, d, d, 90, 90);
        p.CloseFigure();
        return p;
    }
}
