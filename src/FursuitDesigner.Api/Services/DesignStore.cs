using System.Text.Json;
using System.Text.Json.Nodes;

namespace FursuitDesigner.Api.Services;

public sealed record DesignSummary(Guid Id, string Name, DateTimeOffset CreatedAt, DateTimeOffset UpdatedAt);

public sealed record DesignRecord(Guid Id, string Name, DateTimeOffset CreatedAt, DateTimeOffset UpdatedAt, JsonObject Design);

public interface IDesignStore
{
    Task<IReadOnlyList<DesignSummary>> ListAsync(CancellationToken ct = default);
    Task<DesignRecord?> GetAsync(Guid id, CancellationToken ct = default);
    Task<DesignRecord> CreateAsync(string name, JsonObject design, CancellationToken ct = default);
    Task<DesignRecord?> UpdateAsync(Guid id, string name, JsonObject design, CancellationToken ct = default);
    Task<bool> DeleteAsync(Guid id, CancellationToken ct = default);
}

/// <summary>
/// Stores each saved design as a JSON file. Small, dependency free and easy to
/// back up; swap for a database-backed <see cref="IDesignStore"/> when needed.
/// </summary>
public sealed class FileDesignStore : IDesignStore
{
    private static readonly JsonSerializerOptions Json = new(JsonSerializerDefaults.Web) { WriteIndented = true };
    private readonly string _folder;
    private readonly SemaphoreSlim _lock = new(1, 1);

    public FileDesignStore(string folder)
    {
        _folder = folder;
        Directory.CreateDirectory(_folder);
    }

    private string PathFor(Guid id) => Path.Combine(_folder, $"{id:N}.json");

    public async Task<IReadOnlyList<DesignSummary>> ListAsync(CancellationToken ct = default)
    {
        var list = new List<DesignSummary>();
        foreach (var file in Directory.EnumerateFiles(_folder, "*.json"))
        {
            var rec = await ReadAsync(file, ct);
            if (rec is not null) list.Add(new DesignSummary(rec.Id, rec.Name, rec.CreatedAt, rec.UpdatedAt));
        }
        return list.OrderByDescending(d => d.UpdatedAt).ToList();
    }

    public Task<DesignRecord?> GetAsync(Guid id, CancellationToken ct = default) => ReadAsync(PathFor(id), ct);

    public async Task<DesignRecord> CreateAsync(string name, JsonObject design, CancellationToken ct = default)
    {
        var now = DateTimeOffset.UtcNow;
        var rec = new DesignRecord(Guid.NewGuid(), name, now, now, design);
        await WriteAsync(rec, ct);
        return rec;
    }

    public async Task<DesignRecord?> UpdateAsync(Guid id, string name, JsonObject design, CancellationToken ct = default)
    {
        var existing = await GetAsync(id, ct);
        if (existing is null) return null;
        var rec = existing with { Name = name, Design = design, UpdatedAt = DateTimeOffset.UtcNow };
        await WriteAsync(rec, ct);
        return rec;
    }

    public async Task<bool> DeleteAsync(Guid id, CancellationToken ct = default)
    {
        await _lock.WaitAsync(ct);
        try
        {
            var path = PathFor(id);
            if (!File.Exists(path)) return false;
            File.Delete(path);
            return true;
        }
        finally
        {
            _lock.Release();
        }
    }

    private async Task WriteAsync(DesignRecord rec, CancellationToken ct)
    {
        await _lock.WaitAsync(ct);
        try
        {
            var tmp = PathFor(rec.Id) + ".tmp";
            await File.WriteAllTextAsync(tmp, JsonSerializer.Serialize(rec, Json), ct);
            File.Move(tmp, PathFor(rec.Id), overwrite: true);
        }
        finally
        {
            _lock.Release();
        }
    }

    private static async Task<DesignRecord?> ReadAsync(string path, CancellationToken ct)
    {
        if (!File.Exists(path)) return null;
        try
        {
            return JsonSerializer.Deserialize<DesignRecord>(await File.ReadAllTextAsync(path, ct), Json);
        }
        catch (JsonException)
        {
            return null;
        }
    }
}
