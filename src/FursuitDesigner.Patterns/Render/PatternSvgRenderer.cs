using System.Globalization;
using System.Net;
using System.Text;
using FursuitDesigner.Patterns.Layout;
using FursuitDesigner.Patterns.Model;

namespace FursuitDesigner.Patterns.Render;

/// <summary>
/// One large 1:1 SVG (millimetre units) with every section stacked vertically:
/// suited to plotters, projectors, copy shops and cutting machines.
/// </summary>
public static class PatternSvgRenderer
{
    private static string N(double v) => Math.Round(v, 2).ToString("0.##", CultureInfo.InvariantCulture);

    public static string Render(PatternRequest request, PatternLayout layout, bool showPageGrid = true)
    {
        const double header = 22;
        const double sectionGap = 30;
        double width = layout.Sections.Count == 0 ? 200 : layout.Sections.Max(s => s.SheetWidth) + 20;
        double height = 20 + layout.Sections.Sum(s => s.SheetHeight + header + sectionGap);
        var sb = new StringBuilder();
        sb.Append($"<svg xmlns=\"http://www.w3.org/2000/svg\" width=\"{N(width)}mm\" height=\"{N(height)}mm\" viewBox=\"0 0 {N(width)} {N(height)}\" font-family=\"Helvetica, Arial, sans-serif\">\n");
        sb.Append($"<title>{Esc(request.Title)}</title>\n");
        sb.Append("<style>.cut{fill-rule:evenodd;stroke:#000;stroke-width:0.4;stroke-linejoin:round}.seam{fill:none;stroke:#444;stroke-width:0.25;stroke-dasharray:2 1.2}.notch{stroke:#000;stroke-width:0.45}.guide{fill:none;stroke:#556;stroke-width:0.2;stroke-dasharray:0.8 0.8}.grid{fill:none;stroke:#3355bb;stroke-width:0.3;stroke-dasharray:4 3;opacity:.5}.lbl{font-size:3.2px;text-anchor:middle;fill:#111}.name{font-size:3.6px;font-weight:bold;text-anchor:middle}.seamlbl{font-size:3.4px;font-weight:bold;text-anchor:middle;fill:#c0101a}.edge{font-size:2.2px;text-anchor:middle;fill:#552255}</style>\n");
        sb.Append($"<text x=\"10\" y=\"12\" font-size=\"7\" font-weight=\"bold\">{Esc(request.Title)}</text>\n");
        double oy = 20;
        foreach (var section in layout.Sections)
        {
            sb.Append($"<g transform=\"translate(10 {N(oy)})\">\n");
            sb.Append($"<text x=\"0\" y=\"10\" font-size=\"6\" font-weight=\"bold\">{Esc(section.Title)}</text>\n");
            sb.Append($"<g transform=\"translate(0 {N(header)})\">\n");
            if (showPageGrid)
            {
                foreach (var t in section.Pages)
                {
                    sb.Append($"<rect class=\"grid\" x=\"{N(t.X0)}\" y=\"{N(t.Y0)}\" width=\"{N(t.Width)}\" height=\"{N(t.Height)}\"/>");
                    sb.Append($"<text x=\"{N(t.X0 + 4)}\" y=\"{N(t.Y0 + 7)}\" font-size=\"5\" fill=\"#3355bb\" opacity=\".6\">{t.Label}</text>\n");
                }
            }
            foreach (var placed in section.Pieces) AppendPiece(sb, placed);
            sb.Append("</g>\n</g>\n");
            oy += section.SheetHeight + header + sectionGap;
        }
        sb.Append("</svg>\n");
        return sb.ToString();
    }

    private static string Esc(string s) => WebUtility.HtmlEncode(s);

    private static string PathD(IEnumerable<Pt> ring)
    {
        var sb = new StringBuilder();
        bool first = true;
        foreach (var p in ring)
        {
            sb.Append(first ? 'M' : 'L').Append(N(p.X)).Append(' ').Append(N(p.Y));
            first = false;
        }
        return sb.Append('Z').ToString();
    }

    private static void AppendPiece(StringBuilder sb, PlacedPiece placed)
    {
        var p = placed.Piece;
        var (r, g, b) = p.Group switch
        {
            "foam" => Geometry.Tint("#e8d36a", 0.72),
            "template" => Geometry.Tint("#9aa4b5", 0.85),
            _ => Geometry.Tint(p.Color, 0.8),
        };
        string fill = $"rgb({(int)(r * 255)},{(int)(g * 255)},{(int)(b * 255)})";
        sb.Append($"<g id=\"{Esc(p.Id)}\">\n");
        var cut = PathD(placed.CutOutline) + string.Concat(placed.CutHoles.Select(PathD));
        sb.Append($"<path class=\"cut\" fill=\"{fill}\" d=\"{cut}\"/>\n");
        if (p.SeamAllowance > 0.01)
        {
            var seam = PathD(p.Outline.Select(placed.ToSheet)) + string.Concat(p.Holes.Select(h => PathD(h.Select(placed.ToSheet))));
            sb.Append($"<path class=\"seam\" d=\"{seam}\"/>\n");
        }
        foreach (var guide in p.Guides.Where(gl => gl.Count > 1))
        {
            var d = string.Concat(guide.Select(placed.ToSheet).Select((q, i) => $"{(i == 0 ? "M" : "L")}{N(q.X)} {N(q.Y)}"));
            sb.Append($"<path class=\"guide\" d=\"{d}\"/>\n");
        }
        foreach (var n in p.Notches)
        {
            var a = placed.ToSheet(new Pt(n.X, n.Y));
            var d = PlacedPiece.DirToSheet(n.Nx, n.Ny);
            double len = p.SeamAllowance + 2.5;
            sb.Append($"<line class=\"notch\" x1=\"{N(a.X - d.X * 2)}\" y1=\"{N(a.Y - d.Y * 2)}\" x2=\"{N(a.X + d.X * len)}\" y2=\"{N(a.Y + d.Y * len)}\"/>");
        }
        if (p.Arrow is { } ar)
        {
            var a = placed.ToSheet(new Pt(ar.X, ar.Y));
            var d = PlacedPiece.DirToSheet(ar.Dx, ar.Dy);
            var tail = new Pt(a.X - d.X * ar.Length / 2, a.Y - d.Y * ar.Length / 2);
            var tip = new Pt(a.X + d.X * ar.Length / 2, a.Y + d.Y * ar.Length / 2);
            var nrm = new Pt(-d.Y, d.X);
            sb.Append($"<line x1=\"{N(tail.X)}\" y1=\"{N(tail.Y)}\" x2=\"{N(tip.X)}\" y2=\"{N(tip.Y)}\" stroke=\"#222\" stroke-width=\"0.5\"/>");
            sb.Append($"<polygon fill=\"#222\" points=\"{N(tip.X)},{N(tip.Y)} {N(tip.X - d.X * 5 + nrm.X * 2.5)},{N(tip.Y - d.Y * 5 + nrm.Y * 2.5)} {N(tip.X - d.X * 5 - nrm.X * 2.5)},{N(tip.Y - d.Y * 5 - nrm.Y * 2.5)}\"/>");
            sb.Append($"<text x=\"{N(tail.X + nrm.X * 3 + 4)}\" y=\"{N(tail.Y + 3.5)}\" font-size=\"2.2\" font-weight=\"bold\">NAP</text>\n");
        }
        var anchor = placed.ToSheet(p.Anchor);
        double y = anchor.Y + 4 - (1 + p.Info.Count) * 2.2;
        sb.Append($"<text class=\"name\" x=\"{N(anchor.X)}\" y=\"{N(y)}\">{Esc(p.Name)}</text>");
        foreach (var info in p.Info)
        {
            y += 4;
            sb.Append($"<text class=\"lbl\" x=\"{N(anchor.X)}\" y=\"{N(y)}\">{Esc(info)}</text>");
        }
        foreach (var l in p.Labels)
        {
            var q = placed.ToSheet(new Pt(l.X, l.Y));
            string cls = l.Text.Length <= 3 ? "seamlbl" : "edge";
            sb.Append($"<text class=\"{cls}\" x=\"{N(q.X)}\" y=\"{N(q.Y + 1.2)}\">{Esc(l.Text)}</text>");
        }
        sb.Append("\n</g>\n");
    }
}
