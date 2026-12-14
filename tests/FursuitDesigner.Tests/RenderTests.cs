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

    [Theory]
    [InlineData(12.7, "12.7 mm (1/2\")")]
    [InlineData(25.4, "25.4 mm (1\")")]
    [InlineData(31.75, "31.8 mm (1 1/4\")")]
    [InlineData(10, "10 mm (0.39\")")]
    public void FoamThicknessIsShownInMillimetresAndInches(double mm, string expected) =>
        Assert.Equal(expected, FursuitDesigner.Patterns.Model.PatternRequest.FoamText(mm));

    [Fact]
    public void FoamSectionNamesItsThicknessAndBevelsAreSpelledOut()
    {
        var req = TestData.Request(2);
        req.FoamThickness = 12.7;
        req.Seams.Add(new FursuitDesigner.Patterns.Model.SeamInfo("A", "foam0", "foam0", 90, "foam", new(5, 20, false)));
        req.Seams.Add(new FursuitDesigner.Patterns.Model.SeamInfo("B", "foam0", "foam0", 90, "foam", new(15, 15, true)));
        var layout = LayoutEngine.Compute(req);
        Assert.Equal("Foam base - 12.7 mm (1/2\") foam", layout.Sections.Single(s => s.Group == "foam").Title);
        Assert.Equal("bevel 5-20\u00b0", req.Seams[1].Bevel!.Text);
        Assert.Equal("bevel 15\u00b0 in", req.Seams[2].Bevel!.Text);
        Assert.Equal("bevel up to 10\u00b0", new FursuitDesigner.Patterns.Model.SeamBevel(0, 10, false).Text);
        Assert.Contains("Foam base - 12.7 mm", PatternSvgRenderer.Render(req, layout));
        Assert.StartsWith("%PDF", Latin1(PatternPdfRenderer.Render(req, layout)));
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

    [Fact]
    public void GuideLinesAreDrawnButNotCut()
    {
        var req = TestData.Request(2);
        var piece = req.Pieces[0];
        piece.Guides = [TestData.Circle(30, 30, 10, 24)];
        var layout = LayoutEngine.Compute(req);
        // guides never change the cut line
        var cutBefore = LayoutEngine.CutPaths(piece).Outline.Count;
        Assert.Equal(cutBefore, LayoutEngine.CutPaths(TestData.Piece(piece.Id, piece.Group, piece.Outline)).Outline.Count);

        var svg = XDocument.Parse(PatternSvgRenderer.Render(req, layout));
        var guides = svg.Descendants().Where(e => e.Name.LocalName == "path" && (string?)e.Attribute("class") == "guide").ToList();
        Assert.Single(guides);
        Assert.StartsWith("M", guides[0].Attribute("d")!.Value);

        var pdf = PatternPdfRenderer.Render(req, layout);
        Assert.StartsWith("%PDF", Latin1(pdf));
    }
}
