using FursuitDesigner.Api.Endpoints;
using FursuitDesigner.Api.Services;

var builder = WebApplication.CreateBuilder(args);

builder.Services.AddOpenApi();
builder.Services.AddProblemDetails();
builder.Services.AddSingleton<PresetStore>();
builder.Services.AddSingleton<IDesignStore>(sp =>
{
    var env = sp.GetRequiredService<IWebHostEnvironment>();
    var configured = builder.Configuration["Storage:DesignsPath"];
    var path = string.IsNullOrWhiteSpace(configured)
        ? Path.Combine(env.ContentRootPath, "App_Data", "designs")
        : Path.GetFullPath(configured, env.ContentRootPath);
    return new FileDesignStore(path);
});
builder.WebHost.ConfigureKestrel(o => o.Limits.MaxRequestBodySize = 32 * 1024 * 1024);

var app = builder.Build();

app.UseExceptionHandler();
if (app.Environment.IsDevelopment())
{
    app.MapOpenApi();
}

app.UseDefaultFiles();
app.UseStaticFiles();

var api = app.MapGroup("/api");
api.MapGet("/health", () => Results.Ok(new { status = "ok" }));
api.MapDesignEndpoints();
api.MapPatternEndpoints();

// Single page app: anything that is not an API route or a static file gets index.html.
app.MapFallbackToFile("index.html");

app.Run();

public partial class Program;
