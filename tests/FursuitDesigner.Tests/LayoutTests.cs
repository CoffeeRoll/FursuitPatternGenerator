using Clipper2Lib;
using FursuitDesigner.Patterns.Layout;
using FursuitDesigner.Patterns.Model;

namespace FursuitDesigner.Tests;

public class LayoutTests
{
    private static double Area(List<Pt> pts)
    {
        double a = 0;
        for (var i = 0; i < pts.Count; i++)
        {
            var p = pts[i];
            var q = pts[(i + 1) % pts.Count];
            a += p.X * q.Y - q.X * p.Y;
        }
        return a / 2;
    }

    [Fact]
    public void SeamAllowanceGrowsOutlineAndShrinksHoles()
    {
        var piece = TestData.Piece("p", "fur", TestData.Rect(100, 80), sa: 6, holes: [TestData.Circle(50, 40, 20)]);
        var (outline, holes) = LayoutEngine.CutPaths(piece);

        // Rounded offset of a 100 x 80 rectangle by 6 mm: area + perimeter*6 + pi*36.
        var expected = 100 * 80 + 2 * (100 + 80) * 6 + Math.PI * 36;
        Assert.InRange(Math.Abs(Area(outline)), expected * 0.99, expected * 1.01);

        var hole = Assert.Single(holes);
        var holeArea = Math.Abs(Area(hole));
        Assert.InRange(holeArea, Math.PI * 14 * 14 * 0.97, Math.PI * 14 * 14 * 1.03);
    }

    [Fact]
    public void SeamAllowanceWorksForClockwiseInput()
    {
        var cw = TestData.Rect(100, 80);
        cw.Reverse();
        var hole = TestData.Circle(50, 40, 20);
        var piece = TestData.Piece("p", "fur", cw, sa: 6, holes: [hole]);
        var (outline, holes) = LayoutEngine.CutPaths(piece);
        Assert.True(Math.Abs(Area(outline)) > 100 * 80);
        Assert.True(Math.Abs(Area(Assert.Single(holes))) < Math.PI * 20 * 20);
    }

    [Fact]
    public void ZeroSeamAllowanceKeepsOutline()
    {
        var piece = TestData.Piece("p", "foam", TestData.Rect(50, 50), sa: 0);
        var (outline, _) = LayoutEngine.CutPaths(piece);
        Assert.Equal(2500, Math.Abs(Area(outline)), 3);
    }

    [Theory]
    [InlineData("letter")]
    [InlineData("a4")]
    [InlineData("a0")]
    public void PiecesDoNotOverlapAndStayOnTheSheet(string paper)
    {
        var layout = LayoutEngine.Compute(TestData.Request(14, paper));
        Assert.Equal(["fur", "foam", "template"], layout.Sections.Select(s => s.Group));
        Assert.Equal(17, layout.Sections.Sum(s => s.Pieces.Count));

        foreach (var section in layout.Sections)
        {
            var cuts = section.Pieces.Select(p => new PathsD { new PathD(p.CutOutline.Select(q => new PointD(q.X, q.Y))) }).ToList();
            for (var i = 0; i < cuts.Count; i++)
            {
                foreach (var pt in cuts[i][0])
                {
                    Assert.InRange(pt.x, -0.01, section.SheetWidth + 0.01);
                    Assert.InRange(pt.y, -0.01, section.SheetHeight + 0.01);
                }
                for (var j = i + 1; j < cuts.Count; j++)
                {
                    var overlap = Clipper.Intersect(cuts[i], cuts[j], FillRule.NonZero);
                    Assert.True(overlap.Sum(p => Math.Abs(Clipper.Area(p))) < 0.5, $"{section.Pieces[i].Piece.Id} overlaps {section.Pieces[j].Piece.Id}");
                }
            }
            Assert.Equal(section.Rows * section.Columns, section.Pages.Count);
        }
    }

    [Fact]
    public void BlankPagesAreSkipped()
    {
        var layout = LayoutEngine.Compute(TestData.Request(2));
        foreach (var section in layout.Sections)
        {
            foreach (var page in section.Pages.Where(p => !p.Blank))
            {
                var touched = section.Pieces.Any(pp =>
                    pp.CutOutline.Any(q => q.X >= page.X0 && q.X <= page.X0 + page.Width && q.Y >= page.Y0 && q.Y <= page.Y0 + page.Height)
                    || (pp.X < page.X0 + page.Width && pp.X + pp.Width > page.X0 && pp.Y < page.Y0 + page.Height && pp.Y + pp.Height > page.Y0));
                Assert.True(touched, $"page {page.Label} printed but empty");
            }
        }
        Assert.True(layout.TotalPages >= 3);
    }

    [Fact]
    public void SkylinePackRespectsStripWidth()
    {
        var items = Enumerable.Range(0, 30).Select(i => (i, W: 10.0 + i % 7 * 9, H: 5.0 + i % 5 * 11)).ToList();
        var placed = Skyline.Pack(items, 100);
        Assert.Equal(items.Count, placed.Count);
        var boxes = placed.Select(p => (p.X, p.Y, items[p.Item].W, items[p.Item].H)).ToList();
        foreach (var b in boxes) Assert.True(b.X >= 0 && b.X + b.W <= 100.0001);
        for (var i = 0; i < boxes.Count; i++)
            for (var j = i + 1; j < boxes.Count; j++)
            {
                var a = boxes[i];
                var b = boxes[j];
                var overlaps = a.X < b.X + b.W - 1e-9 && b.X < a.X + a.W - 1e-9 && a.Y < b.Y + b.H - 1e-9 && b.Y < a.Y + a.H - 1e-9;
                Assert.False(overlaps);
            }
    }

    [Theory]
    [InlineData(0, "A")]
    [InlineData(7, "H")]
    [InlineData(8, "J")] // I and O are skipped so they are not confused with 1 and 0
    [InlineData(23, "Z")]
    [InlineData(24, "AA")]
    public void RowLettersAreSpreadsheetStyle(int row, string expected) => Assert.Equal(expected, LayoutEngine.RowLetter(row));
}
