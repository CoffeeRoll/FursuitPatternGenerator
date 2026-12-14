using System.Globalization;
using FursuitDesigner.Patterns.Layout;
using FursuitDesigner.Patterns.Model;
using FursuitDesigner.Patterns.Pdf;

namespace FursuitDesigner.Patterns.Render;

/// <summary>
/// Renders a pattern as a tiled, print-at-100% PDF: a cover sheet with the
/// scale check, cut list, seam key and page maps, followed by the tiled pages
/// of every section.
/// </summary>
public static class PatternPdfRenderer
{
    private const double K = 72.0 / 25.4; // points per millimetre

    public static byte[] Render(PatternRequest request, PatternLayout layout)
    {
        var doc = new PdfDocument { Title = WinAnsi.Sanitize(request.Title) };
        var ctx = new CoverWriter(doc, request, layout);
        ctx.Write();

        int totalPages = layout.TotalPages + ctx.PageCount;
        int pageNo = ctx.PageCount;
        foreach (var section in layout.Sections)
        {
            foreach (var tile in section.Pages)
            {
                if (tile.Blank) continue;
                pageNo++;
                RenderTile(doc, request, layout, section, tile, pageNo, totalPages);
            }
        }
        return doc.ToBytes();
    }

    // ------------------------------------------------------------------ tiles
    private static void RenderTile(PdfDocument doc, PatternRequest request, PatternLayout layout, LayoutSection section, PageTile tile, int pageNo, int totalPages)
    {
        var paper = layout.Paper;
        var page = doc.AddPage(paper.WidthMm * K, paper.HeightMm * K);
        double m = layout.MarginMm;
        // user space: millimetres, origin top-left, Y down
        page.Save().Transform(K, 0, 0, -K, 0, paper.HeightMm * K);

        page.Save();
        page.Rect(m, m, tile.Width, tile.Height).ClipPath();
        page.Transform(1, 0, 0, 1, m - tile.X0, m - tile.Y0);
        foreach (var placed in section.Pieces)
        {
            if (placed.X > tile.X0 + tile.Width || placed.X + placed.Width < tile.X0 ||
                placed.Y > tile.Y0 + tile.Height || placed.Y + placed.Height < tile.Y0) continue;
            DrawPiece(page, placed, request.Units);
        }
        page.Restore();

        // frame
        page.LineWidth(0.25).Stroke(0.35, 0.35, 0.4).Dash(3, 2);
        page.Rect(m, m, tile.Width, tile.Height).StrokePath();
        page.NoDash();

        // alignment half-diamonds + neighbour labels
        var byPos = section.Pages.ToDictionary(p => (p.Row, p.Col));
        void Mark(int dr, int dc)
        {
            if (!byPos.TryGetValue((tile.Row + dr, tile.Col + dc), out var nb) || nb.Blank) return;
            double s = 6;
            double cx = m + tile.Width / 2, cy = m + tile.Height / 2;
            page.Fill(0.2, 0.2, 0.25);
            if (dc == 1) { cx = m + tile.Width; page.Polygon([(cx, cy - s), (cx, cy + s), (cx - s, cy)]).FillPath(); TextMm(page, cx - s - 2, cy + 1.2, nb.Label, 8, PdfFont.HelveticaBold, Align.Right); }
            if (dc == -1) { cx = m; page.Polygon([(cx, cy - s), (cx, cy + s), (cx + s, cy)]).FillPath(); TextMm(page, cx + s + 2, cy + 1.2, nb.Label, 8, PdfFont.HelveticaBold, Align.Left); }
            if (dr == 1) { cy = m + tile.Height; page.Polygon([(cx - s, cy), (cx + s, cy), (cx, cy - s)]).FillPath(); TextMm(page, cx, cy - s - 2, nb.Label, 8, PdfFont.HelveticaBold, Align.Center); }
            if (dr == -1) { cy = m; page.Polygon([(cx - s, cy), (cx + s, cy), (cx, cy + s)]).FillPath(); TextMm(page, cx, cy + s + 4.5, nb.Label, 8, PdfFont.HelveticaBold, Align.Center); }
        }
        Mark(0, 1);
        Mark(0, -1);
        Mark(1, 0);
        Mark(-1, 0);

        // corner header
        string head = $"{section.Title} {tile.Label}";
        double hw = FontMetrics.Width(head, 10, PdfFont.HelveticaBold) / K + 4;
        page.Fill(1, 1, 1).Rect(m + 1, m + 1, hw, 6).FillPath();
        page.Fill(0.1, 0.1, 0.12);
        TextMm(page, m + 3, m + 5.6, head, 10, PdfFont.HelveticaBold, Align.Left);
        string foot = $"Page {pageNo} of {totalPages}  -  row {LayoutEngine.RowLetter(tile.Row)}, column {tile.Col + 1}  -  print at 100%";
        TextMm(page, m + tile.Width - 2, m + tile.Height - 2, foot, 6.5, PdfFont.Helvetica, Align.Right);
        page.Restore();
    }

    private enum Align { Left, Center, Right }

    /// <summary>Text in the flipped millimetre space. Size is in points.</summary>
    private static void TextMm(PdfPage page, double x, double y, string text, double sizePt, PdfFont font, Align align)
    {
        text = WinAnsi.Sanitize(text);
        double w = FontMetrics.Width(text, sizePt, font) / K;
        double sx = align switch { Align.Center => x - w / 2, Align.Right => x - w, _ => x };
        page.Text(sx, y, text, sizePt / K, font, flipY: true);
    }

    private static void DrawPiece(PdfPage page, PlacedPiece placed, string units)
    {
        var p = placed.Piece;
        var fill = p.Group switch
        {
            "foam" => Geometry.Tint("#e8d36a", 0.72),
            "template" => Geometry.Tint("#9aa4b5", 0.85),
            _ => Geometry.Tint(p.Color, 0.8),
        };
        // fill inside the cut line
        page.Fill(fill.R, fill.G, fill.B);
        page.Polygon(placed.CutOutline.Select(q => (q.X, q.Y)));
        foreach (var h in placed.CutHoles) page.Polygon(h.Select(q => (q.X, q.Y)));
        page.FillPath(evenOdd: true);

        // seam line (dashed) when there is an allowance
        var seam = p.Outline.Select(placed.ToSheet).ToList();
        var seamHoles = p.Holes.Select(h => h.Select(placed.ToSheet).ToList()).ToList();
        page.LineJoinRound();
        if (p.SeamAllowance > 0.01)
        {
            page.LineWidth(0.25).Stroke(0.25, 0.25, 0.3).Dash(2, 1.2);
            page.Polygon(seam.Select(q => (q.X, q.Y))).StrokePath();
            foreach (var h in seamHoles) page.Polygon(h.Select(q => (q.X, q.Y))).StrokePath();
            page.NoDash();
        }
        // cut line
        page.LineWidth(0.4).Stroke(0, 0, 0);
        page.Polygon(placed.CutOutline.Select(q => (q.X, q.Y))).StrokePath();
        foreach (var h in placed.CutHoles) page.Polygon(h.Select(q => (q.X, q.Y))).StrokePath();

        // guide lines (dotted, thin)
        if (p.Guides.Count > 0)
        {
            page.LineWidth(0.2).Stroke(0.35, 0.35, 0.55).Dash(0.8, 0.8);
            foreach (var g in p.Guides.Where(g => g.Count > 1))
            {
                var first = placed.ToSheet(g[0]);
                page.MoveTo(first.X, first.Y);
                foreach (var q in g.Skip(1).Select(placed.ToSheet)) page.LineTo(q.X, q.Y);
                page.StrokePath();
            }
            page.NoDash();
        }

        // notches
        page.LineWidth(0.45).Stroke(0, 0, 0);
        foreach (var n in p.Notches)
        {
            var a = placed.ToSheet(new Pt(n.X, n.Y));
            var d = PlacedPiece.DirToSheet(n.Nx, n.Ny);
            double len = p.SeamAllowance + 2.5;
            page.MoveTo(a.X - d.X * 2, a.Y - d.Y * 2).LineTo(a.X + d.X * len, a.Y + d.Y * len).StrokePath();
        }

        // nap arrow
        if (p.Arrow is { } ar)
        {
            var a = placed.ToSheet(new Pt(ar.X, ar.Y));
            var d = PlacedPiece.DirToSheet(ar.Dx, ar.Dy);
            double L = ar.Length;
            var tail = new Pt(a.X - d.X * L * 0.5, a.Y - d.Y * L * 0.5);
            var tip = new Pt(a.X + d.X * L * 0.5, a.Y + d.Y * L * 0.5);
            var nrm = new Pt(-d.Y, d.X);
            page.LineWidth(0.5).Stroke(0.15, 0.15, 0.2);
            page.MoveTo(tail.X, tail.Y).LineTo(tip.X, tip.Y).StrokePath();
            page.Fill(0.15, 0.15, 0.2);
            page.Polygon([(tip.X, tip.Y), (tip.X - d.X * 5 + nrm.X * 2.5, tip.Y - d.Y * 5 + nrm.Y * 2.5), (tip.X - d.X * 5 - nrm.X * 2.5, tip.Y - d.Y * 5 - nrm.Y * 2.5)]).FillPath();
            TextMm(page, tail.X + nrm.X * 3 + 1.5, tail.Y + 3.5, "NAP", 6, PdfFont.HelveticaBold, Align.Left);
        }

        // name + info block centred on the anchor
        var anchor = placed.ToSheet(p.Anchor);
        var lines = new List<(string Text, double Size, PdfFont Font)> { (p.Name, 9, PdfFont.HelveticaBold) };
        foreach (var info in p.Info) lines.Add((info, 6.5, PdfFont.Helvetica));
        double lineH(double s) => s / K * 1.25;
        double total = lines.Sum(l => lineH(l.Size));
        double y = anchor.Y + 6 - total / 2;
        page.Fill(0.05, 0.05, 0.08);
        foreach (var (text, size, font) in lines)
        {
            y += lineH(size);
            TextMm(page, anchor.X, y, text, size, font, Align.Center);
        }

        // edge labels
        foreach (var l in p.Labels)
        {
            var q = placed.ToSheet(new Pt(l.X, l.Y));
            bool seamLetter = l.Text.Length <= 3;
            page.Fill(seamLetter ? 0.75 : 0.25, 0.05, seamLetter ? 0.1 : 0.3);
            TextMm(page, q.X, q.Y + l.Size / K * 0.35, l.Text, l.Size, seamLetter ? PdfFont.HelveticaBold : PdfFont.Helvetica, Align.Center);
        }
    }

    // ------------------------------------------------------------------ cover
    private sealed class CoverWriter(PdfDocument doc, PatternRequest request, PatternLayout layout)
    {
        private PdfPage _page = null!;
        private double _y;
        private readonly double _m = Math.Max(12, layout.MarginMm);
        private double W => layout.Paper.WidthMm;
        private double H => layout.Paper.HeightMm;
        public int PageCount { get; private set; }

        private void NewPage()
        {
            if (PageCount > 0) _page.Restore();
            _page = doc.AddPage(W * K, H * K);
            _page.Save().Transform(K, 0, 0, -K, 0, H * K);
            PageCount++;
            _y = _m;
        }

        private void Ensure(double h)
        {
            if (_y + h > H - _m) NewPage();
        }

        private void Line(string text, double size, PdfFont font = PdfFont.Helvetica, double x = 0, double gap = 1.3)
        {
            double lh = size / K * gap;
            Ensure(lh);
            _y += lh;
            _page.Fill(0.08, 0.08, 0.1);
            TextMm(_page, _m + x, _y, text, size, font, Align.Left);
        }

        private void Paragraph(string text, double size = 9)
        {
            foreach (var l in FontMetrics.Wrap(WinAnsi.Sanitize(text), size, (W - 2 * _m) * K)) Line(l, size);
        }

        private string Len(double mm) => request.Units == "mm"
            ? $"{mm.ToString("0", CultureInfo.InvariantCulture)} mm"
            : $"{(mm / 25.4).ToString("0.0", CultureInfo.InvariantCulture)}\"";

        public void Write()
        {
            NewPage();
            Line(request.Title, 20, PdfFont.HelveticaBold, gap: 1.1);
            var d = request.Dimensions;
            var sub = $"Generated {DateTime.UtcNow:yyyy-MM-dd} - {layout.Paper.Name}" + (d is null ? "" : $" - finished head approx. {Len(d.Width)} wide x {Len(d.Height)} tall x {Len(d.Length)} long");
            Line(sub, 9);
            _y += 4;

            // scale check
            Ensure(62);
            double top = _y;
            double sq = 50.8;
            _page.LineWidth(0.4).Stroke(0, 0, 0).Fill(0.95, 0.95, 0.97);
            _page.Rect(_m, top, sq, sq).FillStrokePath();
            _page.Fill(0, 0, 0);
            TextMm(_page, _m + sq / 2, top + sq / 2 - 1, "2 in x 2 in", 9, PdfFont.HelveticaBold, Align.Center);
            TextMm(_page, _m + sq / 2, top + sq / 2 + 4, "(50.8 mm)", 8, PdfFont.Helvetica, Align.Center);
            // 10 cm ruler
            double rx = _m + sq + 10, ry = top + 8;
            _page.LineWidth(0.3);
            _page.MoveTo(rx, ry).LineTo(rx + 100, ry).StrokePath();
            for (int i = 0; i <= 100; i++)
            {
                double t = i % 10 == 0 ? 5 : i % 5 == 0 ? 3.5 : 2;
                _page.MoveTo(rx + i, ry).LineTo(rx + i, ry + t).StrokePath();
                if (i % 10 == 0) TextMm(_page, rx + i, ry + 9, (i / 10).ToString(CultureInfo.InvariantCulture), 7, PdfFont.Helvetica, Align.Center);
            }
            TextMm(_page, rx, ry - 2, "10 cm", 8, PdfFont.HelveticaBold, Align.Left);
            double tx = rx;
            double ty = ry + 18;
            foreach (var l in FontMetrics.Wrap("PRINT AT 100% / \"ACTUAL SIZE\". Turn off \"fit to page\". Measure the square before cutting anything - if it is not exactly 2 inches, fix your printer scaling and print again.", 8.5, (W - _m - tx) * K))
            {
                TextMm(_page, tx, ty, l, 8.5, PdfFont.HelveticaBold, Align.Left);
                ty += 4;
            }
            _y = top + sq + 6;

            Line("How to use this pattern", 12, PdfFont.HelveticaBold);
            Paragraph("1. Trim each page along the dashed frame on two sides and butt it against its neighbours so the black half-diamonds form full diamonds. Tape from the back. The page maps below show where each page goes; blank pages are skipped.");
            Paragraph("2. Solid lines are cut lines. Dashed lines are seam (stitch) lines; the seam allowance is already included on fur pieces. Foam pieces have no allowance - butt the edges together with contact cement.");
            Paragraph("3. Pieces are drawn fur side up. Trace them on the back of the fur flipped over. \"Cut 2 (mirror pair)\" means cut one as drawn and one flipped for the other side of the head.");
            Paragraph("4. Keep the NAP arrow pointing in the direction the pile lies. Cut fur from the back with a craft knife, only through the backing.");
            Paragraph("5. Match seam letters and notches: an edge marked B is sewn to the other edge marked B. Sew the head first, try it on the foam base, then attach ears by hand.");
            if (layout.Sections.Any(s => s.Group == "foam"))
            {
                var foam = request.FoamThickness is { } ft
                    ? $"6. Foam pieces are sized for {PatternRequest.FoamText(ft)} foam, measured along the middle of the foam wall; foam of another thickness gives a different head size."
                    : "6. Foam pieces:";
                Paragraph($"{foam} Trace them on the outside face. Where a seam is marked with a bevel, tilt the blade by that angle so the inside face ends up smaller; for seams marked \"in\" (inside corners) tilt it the other way so the inside face is larger. Unmarked seams are cut straight down.");
            }
            _y += 3;

            // cut list
            Line("Cut list", 12, PdfFont.HelveticaBold);
            double[] cols = [0, 62, 100, 150];
            Ensure(6);
            _y += 4.5;
            _page.Fill(0.3, 0.3, 0.35);
            string[] hdr = ["Piece", "Cut", "Material / colour", "Size (w x h)"];
            for (int i = 0; i < hdr.Length; i++) TextMm(_page, _m + cols[i], _y, hdr[i], 8, PdfFont.HelveticaBold, Align.Left);
            foreach (var section in layout.Sections)
            {
                Ensure(10);
                _y += 5.5;
                _page.Fill(0.1, 0.1, 0.12);
                TextMm(_page, _m, _y, section.Title.ToUpperInvariant(), 8, PdfFont.HelveticaBold, Align.Left);
                foreach (var pp in section.Pieces)
                {
                    var p = pp.Piece;
                    Ensure(5);
                    _y += 4.2;
                    var (r, g, b) = Geometry.ParseHex(p.Group == "fur" ? p.Color : p.Group == "foam" ? "#e8d36a" : "#9aa4b5");
                    _page.Fill(r, g, b).LineWidth(0.2).Stroke(0.3, 0.3, 0.3).Rect(_m + cols[2], _y - 2.8, 3, 3).FillStrokePath();
                    _page.Fill(0.08, 0.08, 0.1);
                    TextMm(_page, _m + cols[0], _y, Clip(p.Name, 40), 8, PdfFont.Helvetica, Align.Left);
                    TextMm(_page, _m + cols[1], _y, p.Mirrored ? $"{p.Quantity} (mirror)" : $"{p.Quantity}", 8, PdfFont.Helvetica, Align.Left);
                    TextMm(_page, _m + cols[2] + 4.5, _y, Clip(string.IsNullOrEmpty(p.ColorName) ? p.Material : $"{p.Material} - {p.ColorName}", 34), 8, PdfFont.Helvetica, Align.Left);
                    TextMm(_page, _m + cols[3], _y, $"{Len(pp.Width)} x {Len(pp.Height)}", 8, PdfFont.Helvetica, Align.Left);
                }
            }
            _y += 4;

            foreach (var section in layout.Sections)
            {
                var seams = request.Seams.Where(s => string.Equals(s.Group ?? "fur", section.Group, StringComparison.OrdinalIgnoreCase)).ToList();
                if (seams.Count == 0) continue;
                Line($"Seam key - {section.Title}", 12, PdfFont.HelveticaBold);
                double colW = (W - 2 * _m) / 2;
                for (int i = 0; i < seams.Count; i += 2)
                {
                    Ensure(5);
                    _y += 4.2;
                    for (int c = 0; c < 2 && i + c < seams.Count; c++)
                    {
                        var s = seams[i + c];
                        _page.Fill(0.75, 0.05, 0.1);
                        TextMm(_page, _m + c * colW, _y, s.Label, 8, PdfFont.HelveticaBold, Align.Left);
                        _page.Fill(0.08, 0.08, 0.1);
                        var bevel = s.Bevel is null ? "" : $" - {s.Bevel.Text}";
                        TextMm(_page, _m + c * colW + 8, _y, Clip($"{s.A} <-> {s.B} ({Len(s.Length)})", 60 - bevel.Length) + bevel, 7.5, PdfFont.Helvetica, Align.Left);
                    }
                }
                _y += 4;
            }

            foreach (var note in request.Notes.Take(12))
            {
                Paragraph("Note: " + note, 8);
            }

            // page maps
            foreach (var section in layout.Sections) PageMap(section);
            _page.Restore();
        }

        private static string Clip(string s, int n) => s.Length <= n ? s : s[..(n - 1)] + "...";

        private void PageMap(LayoutSection section)
        {
            double boxW = W - 2 * _m;
            double scale = Math.Min(boxW / section.SheetWidth, 70 / section.SheetHeight);
            double mapH = section.SheetHeight * scale;
            Ensure(mapH + 14);
            Line($"{section.Title} - page map ({section.PrintedPages} pages)", 11, PdfFont.HelveticaBold);
            _y += 2;
            double ox = _m, oy = _y;
            _page.Save();
            _page.Transform(1, 0, 0, 1, ox, oy);
            _page.Transform(scale, 0, 0, scale, 0, 0);
            foreach (var pp in section.Pieces)
            {
                var c = pp.Piece.Group == "fur" ? Geometry.Tint(pp.Piece.Color, 0.45) : Geometry.Tint("#e8d36a", 0.4);
                _page.Fill(c.R, c.G, c.B).LineWidth(0.3 / scale).Stroke(0.2, 0.2, 0.2);
                _page.Polygon(pp.CutOutline.Select(q => (q.X, q.Y))).FillStrokePath();
            }
            foreach (var t in section.Pages)
            {
                _page.LineWidth(0.4 / scale).Stroke(0.2, 0.3, 0.7);
                if (t.Blank) _page.Dash(2 / scale, 2 / scale);
                _page.Rect(t.X0, t.Y0, t.Width, t.Height).StrokePath();
                _page.NoDash();
            }
            _page.Restore();
            foreach (var t in section.Pages)
            {
                _page.Fill(t.Blank ? 0.6 : 0.15, t.Blank ? 0.6 : 0.25, t.Blank ? 0.6 : 0.6);
                TextMm(_page, ox + (t.X0 + t.Width / 2) * scale, oy + (t.Y0 + t.Height / 2) * scale + 1.5, t.Blank ? $"{t.Label} (skip)" : t.Label, 9, PdfFont.HelveticaBold, Align.Center);
            }
            _y += mapH + 6;
        }
    }
}
