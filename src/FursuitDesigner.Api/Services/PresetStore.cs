using System.Text.Json;
using System.Text.Json.Nodes;

namespace FursuitDesigner.Api.Services;

public sealed record PresetSummary(string Id, string Name, string Species, string Description, string BaseColor, int Order);

/// <param name="Variants">Optional per-style changes, e.g. <c>{ "toony": { "params": { ... } } }</c>,
/// applied by the client on top of <paramref name="Design"/> for that set of base models.</param>
public sealed record Preset(string Id, string Name, string Species, string Description, int Order, JsonObject Design, JsonObject? Variants = null);

/// <summary>
/// Species presets loaded from <c>Presets/*.json</c>. Each file holds an id,
/// display name, species, description and a (partial) design document; the
/// client fills in defaults for anything a preset leaves out.
/// </summary>
public sealed class PresetStore
{
    private readonly IReadOnlyList<Preset> _presets;

    public PresetStore(IWebHostEnvironment env, ILogger<PresetStore> logger)
        : this(Path.Combine(env.ContentRootPath, "Presets"), logger)
    {
    }

    public PresetStore(string folder, ILogger<PresetStore>? logger = null)
    {
        var list = new List<Preset>();
        if (Directory.Exists(folder))
        {
            foreach (var file in Directory.EnumerateFiles(folder, "*.json").Order(StringComparer.Ordinal))
            {
                try
                {
                    var node = JsonNode.Parse(File.ReadAllText(file), documentOptions: new JsonDocumentOptions { CommentHandling = JsonCommentHandling.Skip, AllowTrailingCommas = true }) as JsonObject
                        ?? throw new JsonException("Preset must be a JSON object");
                    string id = node["id"]?.GetValue<string>() ?? Path.GetFileNameWithoutExtension(file);
                    var design = node["design"] as JsonObject ?? new JsonObject();
                    design["presetId"] = id;
                    design["name"] ??= node["name"]?.GetValue<string>() ?? id;
                    list.Add(new Preset(
                        id,
                        node["name"]?.GetValue<string>() ?? id,
                        node["species"]?.GetValue<string>() ?? "",
                        node["description"]?.GetValue<string>() ?? "",
                        node["order"]?.GetValue<int>() ?? 100,
                        design,
                        node["variants"] as JsonObject));
                }
                catch (Exception ex)
                {
                    logger?.LogWarning(ex, "Skipping invalid preset {File}", file);
                }
            }
        }
        _presets = list.OrderBy(p => p.Order).ThenBy(p => p.Name, StringComparer.OrdinalIgnoreCase).ToList();
    }

    public IReadOnlyList<Preset> All => _presets;

    public Preset? Find(string id) => _presets.FirstOrDefault(p => string.Equals(p.Id, id, StringComparison.OrdinalIgnoreCase));

    public static string BaseColorOf(Preset p) => (p.Design["colors"]?["base"]?.GetValue<string>()) ?? "#888888";
}
