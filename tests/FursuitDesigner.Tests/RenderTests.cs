using System.IO.Compression;
using System.Text;
using System.Text.RegularExpressions;
using System.Xml.Linq;
using FursuitDesigner.Patterns.Layout;
using FursuitDesigner.Patterns.Pdf;
using FursuitDesigner.Patterns.Render;

namespace FursuitDesigner.Tests;

public class RenderTests
{
    private static string Latin1(byte[] b) => Encoding.Latin1.GetString(b);

    [Fact]
    public void PdfHasValidStructureAndOnePagePerPrintedTile()
    {
        var req = TestData.Request(10);
        var layout = LayoutEngine.Compute(req);
        var bytes = PatternPdfRenderer.Render(req, layout);
        var text = Latin1(bytes);

        Assert.StartsWith("%PDF-1.4", text);
        Assert.EndsWith("%%EOF\n", text);

        // startxref points at the xref table and each entry points at "n 0 obj".
        var startxref = int.Parse(Regex.Match(text, @"startxref\s+(\d+)").Groups[1].Value);
        Assert.StartsWith("xref", text[startxref..]);
        var entries = Regex.Matches(text[startxref..], @"(\d{10}) 00000 n").Select(m => int.Parse(m.Groups[1].Value)).ToList();
        Assert.NotEmpty(entries);
        for (var i = 0; i < entries.Count; i++)
            Assert.StartsWith($"{i + 1} 0 obj", text[entries[i]..]);

        var pageCount = Regex.Matches(text, @"/Type /Page\b").Count;
        Assert.True(pageCount > layout.TotalPages, "cover page(s) + one per printed tile");
        Assert.Contains($"/Count {pageCount}", text);
    }

    [Fact]
    public void PdfPagesUseRequestedPaperSize()
    {
        var req = TestData.Request(3, "a4");
        var text = Latin1(PatternPdfRenderer.Render(req, LayoutEngine.Compute(req)));
        // A4 = 595.28 x 841.89 pt
        Assert.Matches(@"/MediaBox \[0 0 595\.2\d* 841\.8\d*\]", text);
    }

    [Fact]
    public void PdfContentStreamsDecompress()
    {
        var doc = new PdfDocument { Title = "t" };
        var page = doc.AddPage(200, 200);
        page.Text(10, 10, "Héllo – world", 12, PdfFont.Helvetica, false);
        var text = Latin1(doc.ToBytes());
        var m = Regex.Match(text, @"stream\r?\n", RegexOptions.Singleline);
        Assert.True(m.Success);
        var start = m.Index + m.Length;
        var end = text.IndexOf("endstream", start, StringComparison.Ordinal);
        var raw = Encoding.Latin1.GetBytes(text[start..end].TrimEnd('\r', '\n'));
        using var z = new ZLibStream(new MemoryStream(raw), CompressionMode.Decompress);
        using var sr = new StreamReader(z, Encoding.Latin1);
        var content = sr.ReadToEnd();
        Assert.Contains("Tj", content);
        Assert.Contains("llo", content);
        Assert.Contains("BT", content);
    }

    [Fact]
    public void FontMetricsWrapLongText()
    {
        var lines = FontMetrics.Wrap("the quick brown fox jumps over the lazy dog again and again", 10, 100, PdfFont.Helvetica);
        Assert.True(lines.Count > 1);
        Assert.All(lines, l => Assert.True(FontMetrics.Width(l, 10, PdfFont.Helvetica) <= 100.5));
    }

    [Fact]
    public void SvgIsWellFormedAndInMillimetres()
    {
        var req = TestData.Request(4);
        var svg = PatternSvgRenderer.Render(req, LayoutEngine.Compute(req));
        var doc = XDocument.Parse(svg);
        var root = doc.Root!;
        Assert.Equal("svg", root.Name.LocalName);
        Assert.EndsWith("mm", root.Attribute("width")!.Value);
        Assert.EndsWith("mm", root.Attribute("height")!.Value);
    }
}
