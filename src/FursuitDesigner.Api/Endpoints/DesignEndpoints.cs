using System.Text.Json.Nodes;
using FursuitDesigner.Api.Services;

namespace FursuitDesigner.Api.Endpoints;

public sealed record SaveDesignRequest(string? Name, JsonObject? Design);

public static class DesignEndpoints
{
    public static RouteGroupBuilder MapDesignEndpoints(this RouteGroupBuilder api)
    {
        api.MapGet("/presets", (PresetStore store) => store.All.Select(p => new
        {
            p.Id,
            p.Name,
            p.Species,
            p.Description,
            BaseColor = PresetStore.BaseColorOf(p),
            p.Design,
            p.Variants,
        })).WithName("GetPresets");

        api.MapGet("/presets/{id}", (string id, PresetStore store) =>
            store.Find(id) is { } p ? Results.Ok(new { p.Id, p.Name, p.Species, p.Description, p.Design, p.Variants }) : Results.NotFound())
            .WithName("GetPreset");

        var g = api.MapGroup("/designs");
        g.MapGet("/", async (IDesignStore store, CancellationToken ct) => Results.Ok(await store.ListAsync(ct))).WithName("ListDesigns");

        g.MapGet("/{id:guid}", async (Guid id, IDesignStore store, CancellationToken ct) =>
            await store.GetAsync(id, ct) is { } rec ? Results.Ok(rec) : Results.NotFound()).WithName("GetDesign");

        g.MapPost("/", async (SaveDesignRequest req, IDesignStore store, CancellationToken ct) =>
        {
            if (Validate(req, out var name) is { } problem) return problem;
            var rec = await store.CreateAsync(name, req.Design!, ct);
            return Results.Created($"/api/designs/{rec.Id}", rec);
        }).WithName("CreateDesign");

        g.MapPut("/{id:guid}", async (Guid id, SaveDesignRequest req, IDesignStore store, CancellationToken ct) =>
        {
            if (Validate(req, out var name) is { } problem) return problem;
            var rec = await store.UpdateAsync(id, name, req.Design!, ct);
            return rec is null ? Results.NotFound() : Results.Ok(rec);
        }).WithName("UpdateDesign");

        g.MapDelete("/{id:guid}", async (Guid id, IDesignStore store, CancellationToken ct) =>
            await store.DeleteAsync(id, ct) ? Results.NoContent() : Results.NotFound()).WithName("DeleteDesign");

        return api;
    }

    private static IResult? Validate(SaveDesignRequest req, out string name)
    {
        var designName = req.Design?["name"] is JsonValue v && v.TryGetValue<string>(out var n) ? n : null;
        name = (req.Name ?? designName ?? "Untitled head").Trim();
        if (name.Length == 0) name = "Untitled head";
        if (name.Length > 80) name = name[..80];
        if (req.Design is null)
            return Results.ValidationProblem(new Dictionary<string, string[]> { ["design"] = ["A design object is required."] });
        if (req.Design.ToJsonString().Length > 256 * 1024)
            return Results.ValidationProblem(new Dictionary<string, string[]> { ["design"] = ["The design is too large."] });
        return null;
    }
}
