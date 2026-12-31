namespace ImmersiveIndia.Api.Options;

public sealed class StorageOptions
{
    public const string SectionName = "Storage";

    public string ShopsPath { get; set; } = "../../storage/shops";
    public string UploadsPath { get; set; } = "../../storage/uploads";
    public string GenerationsPath { get; set; } = "../../storage/generations";
}

public sealed class UploadLimitsOptions
{
    public const string SectionName = "UploadLimits";

    public int MinImages { get; set; } = 3;
    public int MaxImages { get; set; } = 20;
    public int MaxFileSizeMb { get; set; } = 15;
    public int MaxTotalSizeMb { get; set; } = 120;
}

public sealed class ReconstructionServiceOptions
{
    public const string SectionName = "ReconstructionService";

    public string BaseUrl { get; set; } = "http://127.0.0.1:8000";
    public int PollIntervalMs { get; set; } = 700;
    public int TimeoutMinutes { get; set; } = 15;
}
