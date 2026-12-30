namespace ImmersiveIndia.Api.Configuration;

public sealed class FileStorageSettings
{
    public const string SectionName = "FileStorage";

    // Absolute directory outside the source repository, mounted as a persistent volume in containers.
    public string RootPath { get; set; } = string.Empty;
}
