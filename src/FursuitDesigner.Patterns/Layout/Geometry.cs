using Clipper2Lib;
using FursuitDesigner.Patterns.Model;

namespace FursuitDesigner.Patterns.Layout;

public static class Geometry
{
    public static double SignedArea(IReadOnlyList<Pt> ring)
    {
        double a = 0;
        for (int i = 0; i < ring.Count; i++)
        {
            var p = ring[i];
            var q = ring[(i + 1) % ring.Count];
            a += p.X * q.Y - q.X * p.Y;
        }
        return a / 2;
    }

    public static List<Pt> EnsureOrientation(IReadOnlyList<Pt> ring, bool ccw)
    {
        var list = ring.ToList();
        if (list.Count > 1 && list[0] == list[^1]) list.RemoveAt(list.Count - 1);
        if ((SignedArea(list) > 0) != ccw) list.Reverse();
        return list;
    }

    public static PathD ToPath(IEnumerable<Pt> ring)
    {
        var p = new PathD();
        foreach (var q in ring) p.Add(new PointD(q.X, q.Y));
        return p;
    }

    public static List<Pt> FromPath(PathD path) => path.Select(p => new Pt(p.x, p.y)).ToList();

    public static (double MinX, double MinY, double MaxX, double MaxY) Bounds(IEnumerable<Pt> pts)
    {
        double minX = double.MaxValue, minY = double.MaxValue, maxX = double.MinValue, maxY = double.MinValue;
        foreach (var p in pts)
        {
            minX = Math.Min(minX, p.X);
            minY = Math.Min(minY, p.Y);
            maxX = Math.Max(maxX, p.X);
            maxY = Math.Max(maxY, p.Y);
        }
        return (minX, minY, maxX, maxY);
    }

    /// <summary>Blend a hex colour toward white. amount = 0 keeps the colour, 1 gives white.</summary>
    public static (double R, double G, double B) Tint(string hex, double amount)
    {
        var (r, g, b) = ParseHex(hex);
        return (r + (1 - r) * amount, g + (1 - g) * amount, b + (1 - b) * amount);
    }

    public static (double R, double G, double B) ParseHex(string hex)
    {
        if (hex is { Length: 7 } && hex[0] == '#' && int.TryParse(hex.AsSpan(1), System.Globalization.NumberStyles.HexNumber, null, out int v))
            return (((v >> 16) & 255) / 255.0, ((v >> 8) & 255) / 255.0, (v & 255) / 255.0);
        return (0.5, 0.5, 0.5);
    }

    /// <summary>Relative luminance, used to choose readable swatch outlines.</summary>
    public static double Luminance(string hex)
    {
        var (r, g, b) = ParseHex(hex);
        return 0.2126 * r + 0.7152 * g + 0.0722 * b;
    }
}
