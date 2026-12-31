namespace ImmersiveIndia.Api.Configuration;

public sealed class FileStorageSettings
{
    public const string SectionName = "FileStorage";

    // "Volume" (local directory) or "S3" (MinIO local S3 or AWS S3).
    public string Provider { get; set; } = "Volume";

    // Absolute directory outside the source repository, mounted as a persistent volume in containers.
    public string RootPath { get; set; } = string.Empty;

    // S3-compatible endpoint (e.g., http://localhost:9000 for MinIO). Leave empty for standard AWS S3.
    public string Endpoint { get; set; } = string.Empty;

    public string Region { get; set; } = "us-east-1";

    public string BucketName { get; set; } = "immersive-india-storage";

    public string AccessKey { get; set; } = string.Empty;

    public string SecretKey { get; set; } = string.Empty;

    public bool ForcePathStyle { get; set; } = true;
}
