using System.Text.Json;

namespace ImmersiveIndia.Api.Models;

public enum GenerationStatus
{
    Uploaded,
    Analyzing,
    BuildingScene,
    Exporting,
    Validating,
    Completed,
    Failed
}

public sealed class UploadedImageInfo
{
    public required string FileName { get; init; }
    public required string OriginalName { get; init; }
    public required string ContentType { get; init; }
    public required long SizeBytes { get; init; }
    public required string RelativePath { get; init; }
}

public sealed class GenerationJobRecord
{
    public required string JobId { get; init; }
    public string ShopId { get; set; } = string.Empty;
    public GenerationStatus Status { get; set; } = GenerationStatus.Uploaded;
    public int Progress { get; set; }
    public string Message { get; set; } = string.Empty;
    public string? Error { get; set; }
    public DateTimeOffset CreatedAtUtc { get; init; }
    public DateTimeOffset UpdatedAtUtc { get; set; }
    public List<UploadedImageInfo> Images { get; init; } = [];
    public string? InputDir { get; set; }
    public string? AnalysisDir { get; set; }
    public string? OutputDir { get; set; }
    public string? ModelPath { get; set; }
    public string? SceneJsonPath { get; set; }
    public string? ShopMetadataPath { get; set; }
    public JsonElement? SceneSummary { get; set; }
    public JsonElement? ShopMetadata { get; set; }
    public JsonElement? Validation { get; set; }
}

public sealed class UploadResponse
{
    public required string JobId { get; init; }
    public required string ShopId { get; init; }
    public required GenerationStatus Status { get; init; }
    public required int Progress { get; init; }
    public required string Message { get; init; }
    public required int ImageCount { get; init; }
    public required int MinImagesRequired { get; init; }
    public required List<UploadedImageInfo> Images { get; init; }
}

public sealed class JobStatusResponse
{
    public required string JobId { get; init; }
    public string? ShopId { get; init; }
    public required GenerationStatus Status { get; init; }
    public required int Progress { get; init; }
    public required string Message { get; init; }
    public string? Error { get; init; }
    public required int ImageCount { get; init; }
    public required bool ModelReady { get; init; }
    public required DateTimeOffset CreatedAtUtc { get; init; }
    public required DateTimeOffset UpdatedAtUtc { get; init; }
    public JsonElement? SceneSummary { get; init; }
    public JsonElement? Validation { get; init; }
}

public sealed class PreviewResponse
{
    public required string JobId { get; init; }
    public string? ShopId { get; init; }
    public required GenerationStatus Status { get; init; }
    public required bool ModelReady { get; init; }
    public string? ModelUrl { get; init; }
    public string? DownloadUrl { get; init; }
    public long? FileSizeBytes { get; init; }
    public required int ImageCount { get; init; }
    public required List<UploadedImageInfo> Images { get; init; }
    public JsonElement? SceneSummary { get; init; }
    public JsonElement? Scene { get; init; }
    public JsonElement? ShopMetadata { get; init; }
    public JsonElement? Validation { get; init; }
    public required DateTimeOffset CreatedAtUtc { get; init; }
    public required DateTimeOffset UpdatedAtUtc { get; init; }
}
