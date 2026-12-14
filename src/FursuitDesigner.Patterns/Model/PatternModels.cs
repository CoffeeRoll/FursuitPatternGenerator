using System.Text.Json;
using System.Text.Json.Serialization;

namespace FursuitDesigner.Patterns.Model;

/// <summary>A 2D point in millimetres. Serialised as a two element array.</summary>
[JsonConverter(typeof(PtJsonConverter))]
public readonly record struct Pt(double X, double Y)
{
    public static Pt operator +(Pt a, Pt b) => new(a.X + b.X, a.Y + b.Y);
    public static Pt operator -(Pt a, Pt b) => new(a.X - b.X, a.Y - b.Y);
    public static Pt operator *(Pt a, double s) => new(a.X * s, a.Y * s);
}

public sealed record PatternNotch(double X, double Y, double Nx, double Ny);

public sealed record PatternLabel(double X, double Y, string Text, double Size);

public sealed record PatternArrow(double X, double Y, double Dx, double Dy, double Length);

/// <summary>
/// One flattened pattern piece as produced by the client. Coordinates are in
/// millimetres with Y pointing up; the outline is the seam (stitch) line.
/// </summary>
public sealed class PatternPiece
{
    public string Id { get; set; } = "";
    public string Name { get; set; } = "";
    /// <summary>fur | foam | template</summary>
    public string Group { get; set; } = "fur";
    public string Material { get; set; } = "";
    public string Color { get; set; } = "#888888";
    public string ColorName { get; set; } = "";
    public int Quantity { get; set; } = 1;
    public bool Mirrored { get; set; }
    public double SeamAllowance { get; set; }
    public List<Pt> Outline { get; set; } = [];
    public List<List<Pt>> Holes { get; set; } = [];
    public List<PatternNotch> Notches { get; set; } = [];
    public List<PatternLabel> Labels { get; set; } = [];
    public PatternArrow? Arrow { get; set; }
    /// <summary>Reference lines drawn thin and dotted (iris, lip line); never cut.</summary>
    public List<List<Pt>> Guides { get; set; } = [];
    public Pt Anchor { get; set; }
    public List<string> Info { get; set; } = [];
}

/// <summary>Angled cut for a foam seam: degrees from square per edge. Inside = a concave corner (inside face larger).</summary>
public sealed record SeamBevel(double Min, double Max, bool Inside)
{
    public string Text
    {
        get
        {
            static string D(double v) => Math.Round(v).ToString(System.Globalization.CultureInfo.InvariantCulture);
            var angle = Min == Max ? $"{D(Max)}\u00b0" : Min == 0 ? $"up to {D(Max)}\u00b0" : $"{D(Min)}-{D(Max)}\u00b0";
            return $"bevel {angle}" + (Inside ? " in" : "");
        }
    }
}

public sealed record SeamInfo(string Label, string A, string B, double Length, string? Group = null, SeamBevel? Bevel = null);

public sealed class PaperSettings
{
    /// <summary>letter | a4 | a3 | tabloid | legal | a0 | plotter36</summary>
    public string Size { get; set; } = "letter";
    /// <summary>portrait | landscape</summary>
    public string Orientation { get; set; } = "portrait";
    public double MarginMm { get; set; } = 10;
    public double OverlapMm { get; set; } = 0;
}

public sealed class PatternRequest
{
    public string Title { get; set; } = "Fursuit head pattern";
    /// <summary>mm | in : only affects printed text.</summary>
    public string Units { get; set; } = "in";
    public PaperSettings Paper { get; set; } = new();
    public List<string> Groups { get; set; } = ["fur", "foam", "template"];
    public List<PatternPiece> Pieces { get; set; } = [];
    public List<SeamInfo> Seams { get; set; } = [];
    public List<string> Notes { get; set; } = [];
    public HeadDimensions? Dimensions { get; set; }
    /// <summary>Foam thickness (mm) the foam pieces were made for.</summary>
    public double? FoamThickness { get; set; }

    /// <summary>"12.7 mm (1/2")": millimetres, plus the nearest sixteenth of an inch when it is one.</summary>
    public static string FoamText(double mm)
    {
        var inv = System.Globalization.CultureInfo.InvariantCulture;
        string metric = $"{Math.Round(mm, 1).ToString("0.#", inv)} mm";
        int sixteenths = (int)Math.Round(mm / 25.4 * 16);
        if (sixteenths == 0 || Math.Abs(sixteenths * 25.4 / 16 - mm) > 0.25) return $"{metric} ({(mm / 25.4).ToString("0.00", inv)}\")";
        int whole = sixteenths / 16, rest = sixteenths % 16;
        static int Gcd(int a, int b) => b == 0 ? a : Gcd(b, a % b);
        int g = rest == 0 ? 1 : Gcd(rest, 16);
        string frac = rest == 0 ? "" : $"{rest / g}/{16 / g}";
        string inch = whole > 0 ? (frac.Length > 0 ? $"{whole} {frac}" : $"{whole}") : frac;
        return $"{metric} ({inch}\")";
    }
}

public sealed record HeadDimensions(double Width, double Height, double Length);

/// <summary>Reads and writes <see cref="Pt"/> as <c>[x, y]</c>.</summary>
public sealed class PtJsonConverter : JsonConverter<Pt>
{
    public override Pt Read(ref Utf8JsonReader reader, Type typeToConvert, JsonSerializerOptions options)
    {
        if (reader.TokenType != JsonTokenType.StartArray)
            throw new JsonException("Expected [x, y]");
        reader.Read();
        double x = reader.GetDouble();
        reader.Read();
        double y = reader.GetDouble();
        reader.Read();
        while (reader.TokenType != JsonTokenType.EndArray) reader.Read();
        if (!double.IsFinite(x) || !double.IsFinite(y)) throw new JsonException("Non-finite coordinate");
        return new Pt(x, y);
    }

    public override void Write(Utf8JsonWriter writer, Pt value, JsonSerializerOptions options)
    {
        writer.WriteStartArray();
        writer.WriteNumberValue(Math.Round(value.X, 3));
        writer.WriteNumberValue(Math.Round(value.Y, 3));
        writer.WriteEndArray();
    }
}
