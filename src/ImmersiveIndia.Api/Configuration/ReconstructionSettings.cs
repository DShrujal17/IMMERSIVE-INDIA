namespace ImmersiveIndia.Api.Configuration;

public sealed class ReconstructionSettings
{
    public const string SectionName = "Reconstruction";

    public string BaseUrl { get; set; } = "http://localhost:8000";
    public int TimeoutSeconds { get; set; } = 120;
}
