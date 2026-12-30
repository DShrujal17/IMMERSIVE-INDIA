using ImmersiveIndia.Api.Options;
using Microsoft.Extensions.Options;

namespace ImmersiveIndia.Api.Services;

public sealed class ImageValidationResult
{
    public bool IsValid { get; init; }
    public string? ErrorMessage { get; init; }
}

public sealed class ImageValidator
{
    private static readonly HashSet<string> AllowedExtensions = new(StringComparer.OrdinalIgnoreCase)
    {
        ".jpg", ".jpeg", ".png", ".webp"
    };

    private static readonly Dictionary<string, string> ExtensionToMime = new(StringComparer.OrdinalIgnoreCase)
    {
        [".jpg"] = "image/jpeg",
        [".jpeg"] = "image/jpeg",
        [".png"] = "image/png",
        [".webp"] = "image/webp"
    };

    private readonly UploadLimitsOptions _limits;

    public ImageValidator(IOptions<UploadLimitsOptions> limits)
    {
        _limits = limits.Value;
    }

    public async Task<ImageValidationResult> ValidateBatchAsync(
        IReadOnlyList<IFormFile> files,
        CancellationToken ct)
    {
        var minImages = Math.Max(1, _limits.MinImages);
        var maxImages = Math.Max(minImages, _limits.MaxImages);

        if (files.Count < minImages)
        {
            return Fail($"Please upload at least {minImages} images of the shop (6–10 varied views recommended). Received {files.Count}.");
        }

        if (files.Count > maxImages)
        {
            return Fail($"Too many images uploaded ({files.Count}). Maximum allowed per generation is {maxImages}.");
        }

        var maxFileBytes = (long)Math.Max(1, _limits.MaxFileSizeMb) * 1024L * 1024L;
        var maxTotalBytes = (long)Math.Max(_limits.MaxFileSizeMb, _limits.MaxTotalSizeMb) * 1024L * 1024L;
        long totalBytes = 0;

        foreach (var file in files)
        {
            var ext = Path.GetExtension(file.FileName);
            if (string.IsNullOrWhiteSpace(ext) || !AllowedExtensions.Contains(ext))
            {
                return Fail($"Unsupported file format for '{file.FileName}'. Allowed formats: JPG, JPEG, PNG, and WebP.");
            }

            if (file.Length <= 0)
            {
                return Fail($"File '{file.FileName}' is empty.");
            }

            if (file.Length > maxFileBytes)
            {
                return Fail($"File '{file.FileName}' exceeds the {_limits.MaxFileSizeMb} MB per-image limit.");
            }

            totalBytes += file.Length;
            if (totalBytes > maxTotalBytes)
            {
                return Fail($"Total upload size exceeds {_limits.MaxTotalSizeMb} MB.");
            }

            var signatureValid = await HasValidImageHeaderAsync(file, ext, ct);
            if (!signatureValid)
            {
                return Fail($"File '{file.FileName}' does not appear to be a valid {ext.TrimStart('.').ToUpperInvariant()} image.");
            }
        }

        return new ImageValidationResult { IsValid = true };
    }

    public static string NormalizeContentType(string extension)
    {
        return ExtensionToMime.TryGetValue(extension, out var mime) ? mime : "application/octet-stream";
    }

    private static async Task<bool> HasValidImageHeaderAsync(IFormFile file, string extension, CancellationToken ct)
    {
        var buffer = new byte[12];
        await using var stream = file.OpenReadStream();
        var read = await stream.ReadAtLeastAsync(buffer, buffer.Length, throwOnEndOfStream: false, ct);
        if (read < 4)
        {
            return false;
        }

        var ext = extension.ToLowerInvariant();
        if (ext is ".jpg" or ".jpeg")
        {
            return buffer[0] == 0xFF && buffer[1] == 0xD8 && buffer[2] == 0xFF;
        }

        if (ext == ".png")
        {
            return read >= 8
                && buffer[0] == 0x89 && buffer[1] == 0x50 && buffer[2] == 0x4E && buffer[3] == 0x47
                && buffer[4] == 0x0D && buffer[5] == 0x0A && buffer[6] == 0x1A && buffer[7] == 0x0A;
        }

        if (ext == ".webp")
        {
            return read >= 12
                && buffer[0] == (byte)'R' && buffer[1] == (byte)'I' && buffer[2] == (byte)'F' && buffer[3] == (byte)'F'
                && buffer[8] == (byte)'W' && buffer[9] == (byte)'E' && buffer[10] == (byte)'B' && buffer[11] == (byte)'P';
        }

        return false;
    }

    private static ImageValidationResult Fail(string message) =>
        new() { IsValid = false, ErrorMessage = message };
}
