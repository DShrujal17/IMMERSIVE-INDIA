namespace ImmersiveIndia.Api.Configuration;

public sealed class FileStorageSettings
{
    public const string SectionName = "FileStorage";

    // "Volume" (local directory), "S3" (MinIO / AWS S3), or "Cloudinary".
    public string Provider { get; set; } = "Volume";

    // Cloudinary settings (stored in User Secrets / environment variables).
    public string CloudinaryCloudName { get; set; } = string.Empty;
    public string CloudinaryApiKey { get; set; } = string.Empty;
    public string CloudinaryApiSecret { get; set; } = string.Empty;
    public string CloudinaryFolder { get; set; } = "immersive-india";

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
