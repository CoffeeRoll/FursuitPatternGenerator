using System.Globalization;
using System.IO.Compression;
using System.Text;

namespace FursuitDesigner.Patterns.Pdf;

public enum PdfFont
{
    Helvetica,
    HelveticaBold,
}

/// <summary>
/// A tiny PDF 1.4 writer: vector paths, RGB colours, clipping and the two
/// standard Helvetica fonts. No external dependencies; coordinates are points.
/// </summary>
public sealed class PdfDocument
{
    private readonly List<PdfPage> _pages = [];
    public string Title { get; set; } = "";
    public string Author { get; set; } = "Fursuit Head Designer";

    public PdfPage AddPage(double widthPt, double heightPt)
    {
        var page = new PdfPage(widthPt, heightPt);
        _pages.Add(page);
        return page;
    }

    public IReadOnlyList<PdfPage> Pages => _pages;

    public byte[] ToBytes()
    {
        using var ms = new MemoryStream();
        var offsets = new List<long>();
        void Write(string s)
        {
            var b = Encoding.ASCII.GetBytes(s);
            ms.Write(b, 0, b.Length);
        }
        void BeginObj(int id)
        {
            while (offsets.Count < id) offsets.Add(0);
            offsets[id - 1] = ms.Position;
            Write($"{id} 0 obj\n");
        }

        Write("%PDF-1.4\n");
        ms.Write([(byte)'%', 0xE2, 0xE3, 0xCF, 0xD3, (byte)'\n']);
        // Object layout: 1 catalog, 2 pages, 3 Helvetica, 4 Helvetica-Bold, 5 info, then (page, content) pairs.
        int firstPageObj = 6;
        var kids = string.Join(" ", _pages.Select((_, i) => $"{firstPageObj + i * 2} 0 R"));

        BeginObj(1);
        Write("<< /Type /Catalog /Pages 2 0 R >>\nendobj\n");
        BeginObj(2);
        Write($"<< /Type /Pages /Kids [{kids}] /Count {_pages.Count} >>\nendobj\n");
        BeginObj(3);
        Write("<< /Type /Font /Subtype /Type1 /BaseFont /Helvetica /Encoding /WinAnsiEncoding >>\nendobj\n");
        BeginObj(4);
        Write("<< /Type /Font /Subtype /Type1 /BaseFont /Helvetica-Bold /Encoding /WinAnsiEncoding >>\nendobj\n");
        BeginObj(5);
        Write($"<< /Title {PdfString(Title)} /Producer {PdfString(Author)} /CreationDate {PdfString("D:" + DateTime.UtcNow.ToString("yyyyMMddHHmmss", CultureInfo.InvariantCulture) + "Z")} >>\nendobj\n");

        for (int i = 0; i < _pages.Count; i++)
        {
            var page = _pages[i];
            int pageId = firstPageObj + i * 2;
            int contentId = pageId + 1;
            BeginObj(pageId);
            Write("<< /Type /Page /Parent 2 0 R ");
            Write($"/MediaBox [0 0 {Num(page.Width)} {Num(page.Height)}] ");
            Write("/Resources << /Font << /F1 3 0 R /F2 4 0 R >> >> ");
            Write($"/Contents {contentId} 0 R >>\nendobj\n");

            var raw = Encoding.Latin1.GetBytes(page.Content.ToString());
            byte[] compressed;
            using (var cs = new MemoryStream())
            {
                using (var z = new ZLibStream(cs, CompressionLevel.Optimal, leaveOpen: true))
                    z.Write(raw, 0, raw.Length);
                compressed = cs.ToArray();
            }
            BeginObj(contentId);
            Write($"<< /Length {compressed.Length} /Filter /FlateDecode >>\nstream\n");
            ms.Write(compressed, 0, compressed.Length);
            Write("\nendstream\nendobj\n");
        }

        long xref = ms.Position;
        int count = offsets.Count + 1;
        Write($"xref\n0 {count}\n0000000000 65535 f \n");
        foreach (var off in offsets) Write($"{off:D10} 00000 n \n");
        Write($"trailer\n<< /Size {count} /Root 1 0 R /Info 5 0 R >>\nstartxref\n{xref}\n%%EOF\n");
        return ms.ToArray();
    }

    internal static string Num(double v)
    {
        if (!double.IsFinite(v)) v = 0;
        return Math.Round(v, 3).ToString("0.###", CultureInfo.InvariantCulture);
    }

    internal static string PdfString(string s)
    {
        var sb = new StringBuilder("(");
        foreach (char ch in s)
        {
            byte b = WinAnsi.Encode(ch);
            char c = (char)b;
            if (c is '(' or ')' or '\\') sb.Append('\\').Append(c);
            else if (b < 32 || b > 126) sb.Append('\\').Append(Convert.ToString(b, 8).PadLeft(3, '0'));
            else sb.Append(c);
        }
        return sb.Append(')').ToString();
    }
}

public sealed class PdfPage
{
    public double Width { get; }
    public double Height { get; }
    internal StringBuilder Content { get; } = new();

    internal PdfPage(double w, double h)
    {
        Width = w;
        Height = h;
    }

    private PdfPage Op(string s)
    {
        Content.Append(s).Append('\n');
        return this;
    }

    private static string N(double v) => PdfDocument.Num(v);

    public PdfPage Save() => Op("q");
    public PdfPage Restore() => Op("Q");
    public PdfPage Transform(double a, double b, double c, double d, double e, double f) => Op($"{N(a)} {N(b)} {N(c)} {N(d)} {N(e)} {N(f)} cm");
    public PdfPage LineWidth(double w) => Op($"{N(w)} w");
    public PdfPage LineJoinRound() => Op("1 j 1 J");
    public PdfPage Dash(double on, double off) => Op($"[{N(on)} {N(off)}] 0 d");
    public PdfPage NoDash() => Op("[] 0 d");
    public PdfPage Stroke(double r, double g, double b) => Op($"{N(r)} {N(g)} {N(b)} RG");
    public PdfPage Fill(double r, double g, double b) => Op($"{N(r)} {N(g)} {N(b)} rg");
    public PdfPage MoveTo(double x, double y) => Op($"{N(x)} {N(y)} m");
    public PdfPage LineTo(double x, double y) => Op($"{N(x)} {N(y)} l");
    public PdfPage Close() => Op("h");
    public PdfPage Rect(double x, double y, double w, double h) => Op($"{N(x)} {N(y)} {N(w)} {N(h)} re");
    public PdfPage StrokePath() => Op("S");
    public PdfPage FillPath(bool evenOdd = false) => Op(evenOdd ? "f*" : "f");
    public PdfPage FillStrokePath(bool evenOdd = false) => Op(evenOdd ? "B*" : "B");
    public PdfPage ClipPath() => Op("W n");
    public PdfPage EndPath() => Op("n");

    public PdfPage Polygon(IEnumerable<(double X, double Y)> pts)
    {
        bool first = true;
        foreach (var (x, y) in pts)
        {
            if (first) MoveTo(x, y);
            else LineTo(x, y);
            first = false;
        }
        return Close();
    }

    public PdfPage Polyline(IEnumerable<(double X, double Y)> pts)
    {
        bool first = true;
        foreach (var (x, y) in pts)
        {
            if (first) MoveTo(x, y);
            else LineTo(x, y);
            first = false;
        }
        return this;
    }

    public PdfPage Circle(double cx, double cy, double r)
    {
        const double k = 0.5522847498;
        MoveTo(cx + r, cy);
        Op($"{N(cx + r)} {N(cy + r * k)} {N(cx + r * k)} {N(cy + r)} {N(cx)} {N(cy + r)} c");
        Op($"{N(cx - r * k)} {N(cy + r)} {N(cx - r)} {N(cy + r * k)} {N(cx - r)} {N(cy)} c");
        Op($"{N(cx - r)} {N(cy - r * k)} {N(cx - r * k)} {N(cy - r)} {N(cx)} {N(cy - r)} c");
        Op($"{N(cx + r * k)} {N(cy - r)} {N(cx + r)} {N(cy - r * k)} {N(cx + r)} {N(cy)} c");
        return Close();
    }

    /// <summary>
    /// Draw text with its baseline starting at (x, y) in the current user space.
    /// When <paramref name="flipY"/> is true the current space has Y pointing down
    /// and the glyphs are flipped back upright.
    /// </summary>
    public PdfPage Text(double x, double y, string text, double size, PdfFont font = PdfFont.Helvetica, bool flipY = false)
    {
        string f = font == PdfFont.HelveticaBold ? "/F2" : "/F1";
        string m = flipY ? $"1 0 0 -1 {N(x)} {N(y)}" : $"1 0 0 1 {N(x)} {N(y)}";
        return Op($"BT {f} {N(size)} Tf {m} Tm {PdfDocument.PdfString(text)} Tj ET");
    }
}

/// <summary>WinAnsi (CP1252) encoding for the handful of characters we print.</summary>
public static class WinAnsi
{
    private static readonly Dictionary<char, byte> Special = new()
    {
        ['–'] = 0x96, // en dash
        ['—'] = 0x97, // em dash
        ['•'] = 0x95, // bullet
        ['’'] = 0x92,
        ['‘'] = 0x91,
        ['“'] = 0x93,
        ['”'] = 0x94,
        ['…'] = 0x85,
        ['′'] = 0x27,
        ['″'] = 0x22,
    };

    public static byte Encode(char c)
    {
        if (c < 128) return (byte)c;
        if (Special.TryGetValue(c, out var b)) return b;
        if (c is >= ' ' and <= 'ÿ') return (byte)c;
        return (byte)'?';
    }

    /// <summary>Replace characters the standard fonts cannot show.</summary>
    public static string Sanitize(string s) => s
        .Replace("↔", "<->")
        .Replace("→", "->")
        .Replace("←", "<-")
        .Replace("↑", "^")
        .Replace("↓", "v")
        .Replace("≤", "<=")
        .Replace("≥", ">=");
}
