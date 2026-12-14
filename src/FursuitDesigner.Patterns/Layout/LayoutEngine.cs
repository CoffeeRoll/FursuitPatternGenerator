using Clipper2Lib;
using FursuitDesigner.Patterns.Model;

namespace FursuitDesigner.Patterns.Layout;

/// <summary>A piece placed on a section sheet. Sheet coordinates are millimetres with Y pointing down.</summary>
public sealed class PlacedPiece
{
    public required PatternPiece Piece { get; init; }
    /// <summary>sheetX = OffsetX + x</summary>
    public double OffsetX { get; init; }
    /// <summary>sheetY = OffsetY + (FlipBase - y)</summary>
    public double OffsetY { get; init; }
    public double FlipBase { get; init; }
    public required List<Pt> CutOutline { get; init; }
    public required List<List<Pt>> CutHoles { get; init; }
    public double X { get; init; }
    public double Y { get; init; }
    public double Width { get; init; }
    public double Height { get; init; }

    public Pt ToSheet(Pt p) => new(OffsetX + p.X, OffsetY + (FlipBase - p.Y));

    /// <summary>Direction vectors flip their Y component on the sheet.</summary>
    public static Pt DirToSheet(double dx, double dy) => new(dx, -dy);
}

public sealed class PageTile
{
    public int Row { get; init; }
    public int Col { get; init; }
    public required string Label { get; init; }
    public double X0 { get; init; }
    public double Y0 { get; init; }
    public double Width { get; init; }
    public double Height { get; init; }
    public bool Blank { get; set; }
}

public sealed class LayoutSection
{
    public required string Group { get; init; }
    public required string Title { get; init; }
    public double SheetWidth { get; set; }
    public double SheetHeight { get; set; }
    public int Columns { get; set; }
    public int Rows { get; set; }
    public List<PlacedPiece> Pieces { get; } = [];
    public List<PageTile> Pages { get; } = [];
    public int PrintedPages => Pages.Count(p => !p.Blank);
}

public sealed class PatternLayout
{
    public required PaperSpec Paper { get; init; }
    public double MarginMm { get; init; }
    public double OverlapMm { get; init; }
    public double PrintableWidth { get; init; }
    public double PrintableHeight { get; init; }
    public List<LayoutSection> Sections { get; } = [];
    public int TotalPages => Sections.Sum(s => s.PrintedPages);
}

public static class LayoutEngine
{
    public const double Gap = 8;
    public const int MaxColumns = 6;

    private static readonly (string Group, string Title)[] SectionOrder =
    [
        ("fur", "Fur"),
        ("foam", "Foam base"),
        ("template", "Templates"),
    ];

    public static PatternLayout Compute(PatternRequest request)
    {
        var paper = Papers.Resolve(request.Paper);
        double margin = Math.Clamp(request.Paper.MarginMm, 3, 40);
        double overlap = Math.Clamp(request.Paper.OverlapMm, 0, 40);
        double pw = paper.WidthMm - 2 * margin;
        double ph = paper.HeightMm - 2 * margin;
        var layout = new PatternLayout
        {
            Paper = paper,
            MarginMm = margin,
            OverlapMm = overlap,
            PrintableWidth = pw,
            PrintableHeight = ph,
        };

        var groups = request.Groups.Count > 0 ? request.Groups : ["fur", "foam", "template"];
        foreach (var (group, title) in SectionOrder)
        {
            if (!groups.Contains(group, StringComparer.OrdinalIgnoreCase)) continue;
            var pieces = request.Pieces.Where(p => string.Equals(p.Group, group, StringComparison.OrdinalIgnoreCase) && p.Outline.Count >= 3).ToList();
            if (pieces.Count == 0) continue;
            var sectionTitle = group == "foam" && request.FoamThickness is { } ft ? $"{title} - {PatternRequest.FoamText(ft)} foam" : title;
            layout.Sections.Add(BuildSection(group, sectionTitle, pieces, pw, ph, overlap));
        }
        return layout;
    }

    private sealed record Prepared(PatternPiece Piece, List<Pt> Cut, List<List<Pt>> CutHoles, double MinX, double MinY, double MaxX, double MaxY)
    {
        public double W => MaxX - MinX;
        public double H => MaxY - MinY;
    }

    private static LayoutSection BuildSection(string group, string title, List<PatternPiece> pieces, double pw, double ph, double overlap)
    {
        var prepared = pieces.Select(Prepare).ToList();
        double stepW = pw - overlap;
        double stepH = ph - overlap;
        double widest = prepared.Max(p => p.W) + Gap;

        (List<(Prepared P, double X, double Y)> Places, double Height, int Cols, int Rows)? best = null;
        int bestPages = int.MaxValue;
        for (int cols = 1; cols <= MaxColumns; cols++)
        {
            double width = cols * stepW + overlap;
            if (width < widest && cols < MaxColumns) continue;
            var places = Skyline.Pack(prepared.Select(p => (p, p.W + Gap, p.H + Gap)).ToList(), Math.Max(width, widest));
            double height = places.Count == 0 ? 0 : places.Max(q => q.Y + q.Item.H + Gap);
            int rows = Math.Max(1, (int)Math.Ceiling((height - overlap) / stepH - 1e-9));
            int pages = CountNonBlank(places.Select(q => (q.X, q.Y, q.Item.W + Gap, q.Item.H + Gap)).ToList(), cols, rows, stepW, stepH, pw, ph);
            if (pages < bestPages || (pages == bestPages && best is { } b && rows < b.Rows))
            {
                bestPages = pages;
                best = (places.Select(q => (q.Item, q.X, q.Y)).ToList(), height, cols, rows);
            }
        }

        var (placesBest, sheetHeight, columns, rowsBest) = best!.Value;
        var section = new LayoutSection
        {
            Group = group,
            Title = title,
            Columns = columns,
            Rows = rowsBest,
            SheetWidth = columns * stepW + overlap,
            SheetHeight = Math.Max(sheetHeight, rowsBest * stepH + overlap),
        };
        foreach (var (p, x, y) in placesBest)
        {
            double offX = x + Gap / 2 - p.MinX;
            double offY = y + Gap / 2;
            double flip = p.MaxY;
            Pt toSheet(Pt q) => new(offX + q.X, offY + (flip - q.Y));
            section.Pieces.Add(new PlacedPiece
            {
                Piece = p.Piece,
                OffsetX = offX,
                OffsetY = offY,
                FlipBase = flip,
                CutOutline = p.Cut.Select(toSheet).ToList(),
                CutHoles = p.CutHoles.Select(h => h.Select(toSheet).ToList()).ToList(),
                X = x + Gap / 2,
                Y = y + Gap / 2,
                Width = p.W,
                Height = p.H,
            });
        }

        for (int r = 0; r < rowsBest; r++)
        {
            for (int c = 0; c < columns; c++)
            {
                var tile = new PageTile
                {
                    Row = r,
                    Col = c,
                    Label = $"{RowLetter(r)}{c + 1}",
                    X0 = c * stepW,
                    Y0 = r * stepH,
                    Width = pw,
                    Height = ph,
                };
                tile.Blank = !section.Pieces.Any(pp => Intersects(pp.X, pp.Y, pp.Width, pp.Height, tile.X0, tile.Y0, pw, ph));
                section.Pages.Add(tile);
            }
        }
        return section;
    }

    private static int CountNonBlank(List<(double X, double Y, double W, double H)> rects, int cols, int rows, double stepW, double stepH, double pw, double ph)
    {
        int n = 0;
        for (int r = 0; r < rows; r++)
            for (int c = 0; c < cols; c++)
                if (rects.Any(q => Intersects(q.X + Gap / 2, q.Y + Gap / 2, q.W - Gap, q.H - Gap, c * stepW, r * stepH, pw, ph))) n++;
        return n;
    }

    private static bool Intersects(double x, double y, double w, double h, double x0, double y0, double tw, double th) =>
        x < x0 + tw && x + w > x0 && y < y0 + th && y + h > y0;

    public static string RowLetter(int r)
    {
        const string letters = "ABCDEFGHJKLMNPQRSTUVWXYZ";
        return r < letters.Length ? letters[r].ToString() : $"{letters[r / letters.Length - 1]}{letters[r % letters.Length]}";
    }

    private static Prepared Prepare(PatternPiece piece)
    {
        var (cut, holes) = CutPaths(piece);
        double minX = cut.Min(p => p.X), maxX = cut.Max(p => p.X);
        double minY = cut.Min(p => p.Y), maxY = cut.Max(p => p.Y);
        // Leave room for arrows / labels that might poke out of tiny pieces.
        return new Prepared(piece, cut, holes, minX, minY, maxX, maxY);
    }

    /// <summary>Cut line = seam line grown by the seam allowance (holes shrink accordingly).</summary>
    public static (List<Pt> Outline, List<List<Pt>> Holes) CutPaths(PatternPiece piece)
    {
        var outline = Geometry.EnsureOrientation(piece.Outline, ccw: true);
        var holes = piece.Holes.Where(h => h.Count >= 3).Select(h => Geometry.EnsureOrientation(h, ccw: false)).ToList();
        if (piece.SeamAllowance <= 0.01)
            return (outline, holes);

        var paths = new PathsD { Geometry.ToPath(outline) };
        foreach (var h in holes) paths.Add(Geometry.ToPath(h));
        var grown = Clipper.InflatePaths(paths, piece.SeamAllowance, JoinType.Round, EndType.Polygon, 2.0, 3);
        if (grown.Count == 0) return (outline, holes);
        var outer = grown.OrderByDescending(p => Clipper.Area(p)).First();
        var cutHoles = grown.Where(p => !ReferenceEquals(p, outer) && Clipper.Area(p) < 0).Select(Geometry.FromPath).ToList();
        return (Geometry.FromPath(outer), cutHoles);
    }
}

/// <summary>Skyline bottom-left strip packing (Y grows downwards).</summary>
public static class Skyline
{
    public static List<(T Item, double X, double Y)> Pack<T>(List<(T Item, double W, double H)> items, double stripWidth)
    {
        var order = items.OrderByDescending(i => i.H).ThenByDescending(i => i.W).ToList();
        var sky = new List<(double X, double Y, double W)> { (0, 0, stripWidth) };
        var result = new List<(T, double, double)>();
        foreach (var (item, w, h) in order)
        {
            int bestIdx = -1;
            double bestY = double.MaxValue, bestX = double.MaxValue;
            for (int i = 0; i < sky.Count; i++)
            {
                double x = sky[i].X;
                if (x + w > stripWidth + 1e-6) break;
                double y = 0, covered = 0;
                for (int j = i; j < sky.Count && covered < w - 1e-9; j++)
                {
                    y = Math.Max(y, sky[j].Y);
                    covered = sky[j].X + sky[j].W - x;
                }
                if (y < bestY - 1e-9 || (Math.Abs(y - bestY) < 1e-9 && x < bestX))
                {
                    bestY = y;
                    bestX = x;
                    bestIdx = i;
                }
            }
            if (bestIdx < 0)
            {
                // Wider than the strip: put it at the bottom on its own.
                double y = sky.Max(s => s.Y);
                result.Add((item, 0, y));
                sky = [(0, y + h, Math.Max(stripWidth, w))];
                continue;
            }
            result.Add((item, bestX, bestY));
            // Update skyline: replace [bestX, bestX + w] with height bestY + h.
            var next = new List<(double X, double Y, double W)>();
            double nx0 = bestX, nx1 = bestX + w;
            foreach (var s in sky)
            {
                double s0 = s.X, s1 = s.X + s.W;
                if (s1 <= nx0 + 1e-9 || s0 >= nx1 - 1e-9)
                {
                    next.Add(s);
                    continue;
                }
                if (s0 < nx0) next.Add((s0, s.Y, nx0 - s0));
                if (s1 > nx1) next.Add((nx1, s.Y, s1 - nx1));
            }
            next.Add((nx0, bestY + h, w));
            next.Sort((a, b) => a.X.CompareTo(b.X));
            // merge equal-height neighbours
            var merged = new List<(double X, double Y, double W)>();
            foreach (var s in next)
            {
                if (merged.Count > 0 && Math.Abs(merged[^1].Y - s.Y) < 1e-9 && Math.Abs(merged[^1].X + merged[^1].W - s.X) < 1e-6)
                    merged[^1] = (merged[^1].X, s.Y, merged[^1].W + s.W);
                else merged.Add(s);
            }
            sky = merged;
        }
        return result;
    }
}
