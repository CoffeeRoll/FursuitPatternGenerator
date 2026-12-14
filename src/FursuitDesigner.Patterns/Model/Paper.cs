namespace FursuitDesigner.Patterns.Model;

public sealed record PaperSpec(string Id, string Name, double WidthMm, double HeightMm);

public static class Papers
{
    public static readonly IReadOnlyList<PaperSpec> All =
    [
        new("letter", "US Letter", 215.9, 279.4),
        new("legal", "US Legal", 215.9, 355.6),
        new("tabloid", "Tabloid / Ledger", 279.4, 431.8),
        new("a4", "A4", 210, 297),
        new("a3", "A3", 297, 420),
        new("a0", "A0 (copy shop)", 841, 1189),
        new("plotter36", "36\" plotter roll", 914.4, 1219.2),
    ];

    public static PaperSpec Resolve(PaperSettings settings)
    {
        var spec = All.FirstOrDefault(p => string.Equals(p.Id, settings.Size, StringComparison.OrdinalIgnoreCase)) ?? All[0];
        bool landscape = string.Equals(settings.Orientation, "landscape", StringComparison.OrdinalIgnoreCase);
        return landscape ? spec with { WidthMm = spec.HeightMm, HeightMm = spec.WidthMm } : spec;
    }
}
