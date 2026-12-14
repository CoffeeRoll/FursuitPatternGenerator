using FursuitDesigner.Patterns.Model;

namespace FursuitDesigner.Tests;

/// <summary>Small synthetic pattern pieces so layout and rendering can be tested without the client.</summary>
internal static class TestData
{
    public static List<Pt> Rect(double w, double h) => [new(0, 0), new(w, 0), new(w, h), new(0, h)];

    public static List<Pt> Circle(double cx, double cy, double r, int n = 48) =>
        Enumerable.Range(0, n).Select(i => new Pt(cx + r * Math.Cos(2 * Math.PI * i / n), cy + r * Math.Sin(2 * Math.PI * i / n))).ToList();

    public static PatternPiece Piece(string id, string group, List<Pt> outline, double sa = 6.35, List<List<Pt>>? holes = null) => new()
    {
        Id = id,
        Name = id,
        Group = group,
        Material = group == "foam" ? "Foam" : "Fur",
        Color = "#8a8f99",
        ColorName = "Grey",
        Quantity = 2,
        Mirrored = true,
        SeamAllowance = sa,
        Outline = outline,
        Holes = holes ?? [],
        Notches = [new PatternNotch(outline[0].X, outline[0].Y, 0, -1)],
        Labels = [new PatternLabel(10, 10, "A", 9)],
        Arrow = new PatternArrow(20, 20, 0, -1, 30),
        Anchor = new Pt(20, 20),
        Info = ["Cut 2 (mirror pair)"],
    };

    public static PatternRequest Request(int furPieces = 8, string paper = "letter")
    {
        var rnd = new Random(7);
        var pieces = new List<PatternPiece>();
        for (var i = 0; i < furPieces; i++)
            pieces.Add(Piece($"fur{i}", "fur", Rect(60 + rnd.Next(240), 40 + rnd.Next(200))));
        pieces.Add(Piece("brow", "fur", Rect(180, 120), holes: [Circle(90, 60, 25)]));
        pieces.Add(Piece("foam0", "foam", Rect(200, 150), sa: 0));
        pieces.Add(Piece("eye", "template", Circle(30, 30, 25), sa: 0));
        return new PatternRequest
        {
            Title = "Test head",
            Paper = new PaperSettings { Size = paper },
            Pieces = pieces,
            Seams = [new SeamInfo("A", "fur0", "fur1", 120, "fur")],
            Notes = ["A note"],
            Dimensions = new HeadDimensions(250, 285, 380),
        };
    }
}
