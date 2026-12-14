using System.Net;
using System.Net.Http.Json;
using System.Text.Json;
using System.Text.Json.Nodes;
using Microsoft.AspNetCore.Hosting;
using Microsoft.AspNetCore.Mvc.Testing;

namespace FursuitDesigner.Tests;

public sealed class ApiFactory : WebApplicationFactory<Program>
{
    public string DataDir { get; } = Path.Combine(Path.GetTempPath(), "fursuit-tests-" + Guid.NewGuid().ToString("N"));

    protected override void ConfigureWebHost(IWebHostBuilder builder)
    {
        builder.UseSetting("Storage:DesignsPath", DataDir);
        builder.UseEnvironment("Testing");
    }

    protected override void Dispose(bool disposing)
    {
        base.Dispose(disposing);
        try { Directory.Delete(DataDir, true); } catch (IOException) { } catch (UnauthorizedAccessException) { }
    }
}

public class ApiTests(ApiFactory factory) : IClassFixture<ApiFactory>
{
    private static readonly JsonSerializerOptions Web = new(JsonSerializerDefaults.Web);

    [Fact]
    public async Task HealthIsOk()
    {
        var res = await factory.CreateClient().GetAsync("/api/health");
        res.EnsureSuccessStatusCode();
    }

    [Fact]
    public async Task PresetsAreServedInOrder()
    {
        var client = factory.CreateClient();
        var list = await client.GetFromJsonAsync<JsonArray>("/api/presets");
        Assert.NotNull(list);
        Assert.True(list!.Count >= 10);
        Assert.Equal("base", list[0]!["id"]!.GetValue<string>());

        var wolf = await client.GetFromJsonAsync<JsonObject>("/api/presets/wolf");
        Assert.Equal("wolf", wolf!["design"]!["presetId"]!.GetValue<string>());
        Assert.Equal(HttpStatusCode.NotFound, (await client.GetAsync("/api/presets/unicorn")).StatusCode);
    }

    [Fact]
    public async Task DesignCrudRoundTrip()
    {
        var client = factory.CreateClient();
        var design = new JsonObject { ["version"] = 1, ["name"] = "My wolf", ["params"] = new JsonObject { ["headWidth"] = 260 } };

        var created = await client.PostAsJsonAsync("/api/designs", new { design });
        Assert.Equal(HttpStatusCode.Created, created.StatusCode);
        var rec = await created.Content.ReadFromJsonAsync<JsonObject>(Web);
        var id = rec!["id"]!.GetValue<Guid>();
        Assert.Equal("My wolf", rec["name"]!.GetValue<string>());

        var list = await client.GetFromJsonAsync<JsonArray>("/api/designs");
        Assert.Contains(list!, d => d!["id"]!.GetValue<Guid>() == id);

        var updated = await client.PutAsJsonAsync($"/api/designs/{id}", new { name = "Renamed", design });
        updated.EnsureSuccessStatusCode();
        var got = await client.GetFromJsonAsync<JsonObject>($"/api/designs/{id}");
        Assert.Equal("Renamed", got!["name"]!.GetValue<string>());
        Assert.Equal(260, got["design"]!["params"]!["headWidth"]!.GetValue<int>());

        Assert.Equal(HttpStatusCode.NoContent, (await client.DeleteAsync($"/api/designs/{id}")).StatusCode);
        Assert.Equal(HttpStatusCode.NotFound, (await client.GetAsync($"/api/designs/{id}")).StatusCode);
    }

    [Fact]
    public async Task DesignWithoutBodyIsRejected()
    {
        var res = await factory.CreateClient().PostAsJsonAsync("/api/designs", new { name = "x" });
        Assert.Equal(HttpStatusCode.BadRequest, res.StatusCode);
    }

    [Fact]
    public async Task NonStringDesignNameFallsBack()
    {
        var res = await factory.CreateClient().PostAsJsonAsync("/api/designs", new { design = new JsonObject { ["name"] = 42 } });
        Assert.Equal(HttpStatusCode.Created, res.StatusCode);
    }

    [Fact]
    public async Task PatternEndpointsProduceLayoutPdfAndSvg()
    {
        var client = factory.CreateClient();
        var req = TestData.Request(6);

        var layout = await client.PostAsJsonAsync("/api/patterns/layout", req, Web);
        layout.EnsureSuccessStatusCode();
        var body = await layout.Content.ReadFromJsonAsync<JsonObject>(Web);
        Assert.NotNull(body!["sections"]);

        var pdf = await client.PostAsJsonAsync("/api/patterns/pdf", req, Web);
        pdf.EnsureSuccessStatusCode();
        Assert.Equal("application/pdf", pdf.Content.Headers.ContentType!.MediaType);
        var bytes = await pdf.Content.ReadAsByteArrayAsync();
        Assert.Equal("%PDF", System.Text.Encoding.ASCII.GetString(bytes, 0, 4));

        var svg = await client.PostAsJsonAsync("/api/patterns/svg", req, Web);
        svg.EnsureSuccessStatusCode();
        Assert.Contains("<svg", await svg.Content.ReadAsStringAsync());
    }

    [Fact]
    public async Task PatternRequestsAreValidated()
    {
        var client = factory.CreateClient();
        var empty = await client.PostAsJsonAsync("/api/patterns/pdf", new { pieces = Array.Empty<object>() }, Web);
        Assert.Equal(HttpStatusCode.BadRequest, empty.StatusCode);

        var req = TestData.Request(1);
        req.Pieces[0].SeamAllowance = 500;
        var badSa = await client.PostAsJsonAsync("/api/patterns/pdf", req, Web);
        Assert.Equal(HttpStatusCode.BadRequest, badSa.StatusCode);

        var badFoam = TestData.Request(1);
        badFoam.FoamThickness = 0;
        Assert.Equal(HttpStatusCode.BadRequest, (await client.PostAsJsonAsync("/api/patterns/pdf", badFoam, Web)).StatusCode);

        var foam = TestData.Request(1);
        foam.FoamThickness = 12.7;
        foam.Seams.Add(new FursuitDesigner.Patterns.Model.SeamInfo("A", "foam0", "foam0", 80, "foam", new(10, 10, true)));
        Assert.Equal(HttpStatusCode.OK, (await client.PostAsJsonAsync("/api/patterns/pdf", foam, Web)).StatusCode);
        var layout = await (await client.PostAsJsonAsync("/api/patterns/layout", foam, Web)).Content.ReadAsStringAsync();
        Assert.Contains("12.7 mm", layout);

        var badPaper = TestData.Request(1, "napkin");
        var res = await client.PostAsJsonAsync("/api/patterns/pdf", badPaper, Web);
        Assert.Equal(HttpStatusCode.BadRequest, res.StatusCode);
    }
}
