using System.Net;
using System.Net.Http.Json;
using System.Text.Json;
using System.Text.Json.Serialization;
using ImmersiveIndia.Api.Models;
using ImmersiveIndia.Api.Options;
using Microsoft.Extensions.Options;

namespace ImmersiveIndia.Api.Services;

public sealed class PythonStatusPayload
{
    [JsonPropertyName("job_id")]
    public string JobId { get; set; } = string.Empty;

    [JsonPropertyName("shop_id")]
    public string? ShopId { get; set; }

    [JsonPropertyName("status")]
    public string Status { get; set; } = string.Empty;

    [JsonPropertyName("progress")]
    public int Progress { get; set; }

    [JsonPropertyName("message")]
    public string Message { get; set; } = string.Empty;

    [JsonPropertyName("error")]
    public string? Error { get; set; }

    [JsonPropertyName("model_path")]
    public string? ModelPath { get; set; }

    [JsonPropertyName("scene_json_path")]
    public string? SceneJsonPath { get; set; }

    [JsonPropertyName("shop_metadata_path")]
    public string? ShopMetadataPath { get; set; }

    [JsonPropertyName("scene_summary")]
    public JsonElement? SceneSummary { get; set; }

    [JsonPropertyName("shop_metadata")]
    public JsonElement? ShopMetadata { get; set; }

    [JsonPropertyName("validation")]
    public JsonElement? Validation { get; set; }
}

public sealed class ReconstructionClient
{
    private readonly HttpClient _http;
    private readonly string _baseUrl;

    public ReconstructionClient(HttpClient http, IOptions<ReconstructionServiceOptions> options)
    {
        _http = http;
        _baseUrl = options.Value.BaseUrl.TrimEnd('/');
    }

    public async Task StartAsync(
        string jobId,
        string shopId,
        IReadOnlyList<string> imagePaths,
        string analysisDir,
        string outputDir,
        CancellationToken ct)
    {
        var payload = new
        {
            job_id = jobId,
            shop_id = shopId,
            image_paths = imagePaths,
            analysis_dir = analysisDir,
            output_dir = outputDir
        };

        using var response = await _http.PostAsJsonAsync($"{_baseUrl}/api/reconstruct", payload, ct);
        if (!response.IsSuccessStatusCode)
        {
            var body = await response.Content.ReadAsStringAsync(ct);
            throw new InvalidOperationException(
                $"Python reconstruction service returned {(int)response.StatusCode}: {body}");
        }
    }

    public async Task<PythonStatusPayload?> GetStatusAsync(string jobId, CancellationToken ct)
    {
        using var response = await _http.GetAsync($"{_baseUrl}/api/reconstruct/{Uri.EscapeDataString(jobId)}/status", ct);
        if (response.StatusCode == HttpStatusCode.NotFound)
        {
            return null;
        }

        if (!response.IsSuccessStatusCode)
        {
            var body = await response.Content.ReadAsStringAsync(ct);
            throw new InvalidOperationException(
                $"Failed to poll reconstruction status ({(int)response.StatusCode}): {body}");
        }

        return await response.Content.ReadFromJsonAsync<PythonStatusPayload>(cancellationToken: ct);
    }

    public static bool TryParseStatus(string raw, out GenerationStatus status) =>
        Enum.TryParse(raw, ignoreCase: true, out status);
}
