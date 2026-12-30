using System.Text.Json;
using System.Text.Json.Serialization;
using ImmersiveIndia.Api.Options;
using ImmersiveIndia.Api.Services;
using Microsoft.AspNetCore.Http.Features;

var builder = WebApplication.CreateBuilder(args);

builder.Services.Configure<StorageOptions>(
    builder.Configuration.GetSection(StorageOptions.SectionName));
builder.Services.Configure<UploadLimitsOptions>(
    builder.Configuration.GetSection(UploadLimitsOptions.SectionName));
builder.Services.Configure<ReconstructionServiceOptions>(
    builder.Configuration.GetSection(ReconstructionServiceOptions.SectionName));

var uploadLimits = builder.Configuration
    .GetSection(UploadLimitsOptions.SectionName)
    .Get<UploadLimitsOptions>() ?? new UploadLimitsOptions();
var maxMultipartBytes = (long)(Math.Max(32, uploadLimits.MaxTotalSizeMb + 16)) * 1024L * 1024L;

builder.WebHost.ConfigureKestrel(options =>
{
    options.Limits.MaxRequestBodySize = maxMultipartBytes;
});

builder.Services.Configure<FormOptions>(options =>
{
    options.MultipartBodyLengthLimit = maxMultipartBytes;
});

builder.Services.AddControllers()
    .AddJsonOptions(options =>
    {
        options.JsonSerializerOptions.PropertyNamingPolicy = JsonNamingPolicy.CamelCase;
        options.JsonSerializerOptions.Converters.Add(new JsonStringEnumConverter());
    });

builder.Services.AddOpenApi();

var allowedOrigins = builder.Configuration
    .GetSection("Cors:AllowedOrigins")
    .Get<string[]>() ?? ["http://localhost:5173", "http://127.0.0.1:5173"];

builder.Services.AddCors(options =>
{
    options.AddPolicy("FrontendPolicy", policy =>
    {
        policy.WithOrigins(allowedOrigins)
              .AllowAnyHeader()
              .AllowAnyMethod();
    });
});

builder.Services.AddSingleton<JobStore>();
builder.Services.AddSingleton<ImageValidator>();
builder.Services.AddSingleton<GenerationQueue>();
builder.Services.AddHttpClient<ReconstructionClient>(client =>
{
    client.Timeout = TimeSpan.FromMinutes(2);
});
builder.Services.AddHostedService<GenerationBackgroundWorker>();

var app = builder.Build();

if (app.Environment.IsDevelopment())
{
    app.MapOpenApi();
}

app.UseCors("FrontendPolicy");
app.MapControllers();
app.MapGet("/health", () => Results.Ok(new { status = "ok", service = "ImmersiveIndia.Api" }));

app.Run();

public partial class Program;
