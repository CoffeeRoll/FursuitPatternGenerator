using FursuitDesigner.Patterns.Layout;
using FursuitDesigner.Patterns.Model;
using FursuitDesigner.Patterns.Render;

namespace FursuitDesigner.Api.Endpoints;

public static class PatternEndpoints
{
    public const int MaxPieces = 300;
    public const int MaxPointsPerPiece = 20_000;

    public static RouteGroupBuilder MapPatternEndpoints(this RouteGroupBuilder api)
    {
        api.MapGet("/papers", () => Papers.All).WithName("GetPapers");

        var g = api.MapGroup("/patterns");

        g.MapPost("/layout", (PatternRequest req) =>
        {
            if (Validate(req) is { } problem) return problem;
            var layout = LayoutEngine.Compute(req);
            return Results.Ok(LayoutDto.From(layout));
        }).WithName("LayoutPattern");

        g.MapPost("/pdf", (PatternRequest req) =>
        {
            if (Validate(req) is { } problem) return problem;
            var layout = LayoutEngine.Compute(req);
            var bytes = PatternPdfRenderer.Render(req, layout);
            return Results.File(bytes, "application/pdf", FileName(req.Title, "pdf"));
        }).WithName("PatternPdf");

        g.MapPost("/svg", (PatternRequest req) =>
        {
            if (Validate(req) is { } problem) return problem;
            var layout = LayoutEngine.Compute(req);
            var svg = PatternSvgRenderer.Render(req, layout);
            return Results.File(System.Text.Encoding.UTF8.GetBytes(svg), "image/svg+xml", FileName(req.Title, "svg"));
        }).WithName("PatternSvg");

        return api;
    }

    private static string FileName(string title, string ext)
    {
        var safe = new string((title ?? "pattern").Select(c => char.IsLetterOrDigit(c) ? c : '-').ToArray()).Trim('-');
        if (string.IsNullOrEmpty(safe)) safe = "pattern";
        if (safe.Length > 60) safe = safe[..60];
        return $"{safe}.{ext}";
    }

    internal static IResult? Validate(PatternRequest req)
    {
        var errors = new Dictionary<string, string[]>();
        if (req.Pieces.Count == 0) errors["pieces"] = ["At least one piece is required."];
        if (req.Pieces.Count > MaxPieces) errors["pieces"] = [$"At most {MaxPieces} pieces."];
        for (int i = 0; i < req.Pieces.Count && errors.Count == 0; i++)
        {
            var p = req.Pieces[i];
            int pts = p.Outline.Count + p.Holes.Sum(h => h.Count);
            if (p.Outline.Count < 3) errors[$"pieces[{i}].outline"] = ["An outline needs at least three points."];
            else if (pts > MaxPointsPerPiece) errors[$"pieces[{i}]"] = [$"Too many points ({pts})."];
            else if (p.SeamAllowance is < 0 or > 50) errors[$"pieces[{i}].seamAllowance"] = ["Seam allowance must be between 0 and 50 mm."];
            else if (p.Outline.Any(q => Math.Abs(q.X) > 5000 || Math.Abs(q.Y) > 5000)) errors[$"pieces[{i}].outline"] = ["Coordinates out of range."];
        }
        if (!Papers.All.Any(p => string.Equals(p.Id, req.Paper.Size, StringComparison.OrdinalIgnoreCase)))
            errors["paper.size"] = [$"Unknown paper size. Use one of: {string.Join(", ", Papers.All.Select(p => p.Id))}."];
        if (req.Paper.Orientation is not ("portrait" or "landscape"))
            errors["paper.orientation"] = ["Orientation must be portrait or landscape."];
        if (req.FoamThickness is { } ft && (!double.IsFinite(ft) || ft is < 1 or > 60))
            errors["foamThickness"] = ["Foam thickness must be between 1 and 60 mm."];
        req.Title ??= "Fursuit head pattern";
        if (req.Title.Length > 120) req.Title = req.Title[..120];
        return errors.Count > 0 ? Results.ValidationProblem(errors) : null;
    }
}

/// <summary>Layout shape returned to the client for the on-screen preview.</summary>
public sealed record LayoutDto(
    PaperSpec Paper,
    double MarginMm,
    double PrintableWidth,
    double PrintableHeight,
    int TotalPages,
    List<SectionDto> Sections)
{
    public static LayoutDto From(PatternLayout l) => new(
        l.Paper,
        l.MarginMm,
        l.PrintableWidth,
        l.PrintableHeight,
        l.TotalPages,
        l.Sections.Select(s => new SectionDto(
            s.Group,
            s.Title,
            s.SheetWidth,
            s.SheetHeight,
            s.Columns,
            s.Rows,
            s.PrintedPages,
            s.Pages.Select(p => new PageDto(p.Label, p.Row, p.Col, p.X0, p.Y0, p.Width, p.Height, p.Blank)).ToList(),
            s.Pieces.Select(p => new PlacementDto(p.Piece.Id, p.OffsetX, p.OffsetY, p.FlipBase, p.X, p.Y, p.Width, p.Height, p.CutOutline, p.CutHoles)).ToList()
        )).ToList());
}

public sealed record SectionDto(string Group, string Title, double SheetWidth, double SheetHeight, int Columns, int Rows, int PrintedPages, List<PageDto> Pages, List<PlacementDto> Placements);

public sealed record PageDto(string Label, int Row, int Col, double X0, double Y0, double Width, double Height, bool Blank);

public sealed record PlacementDto(string PieceId, double OffsetX, double OffsetY, double FlipBase, double X, double Y, double Width, double Height, List<Pt> CutOutline, List<List<Pt>> CutHoles);
