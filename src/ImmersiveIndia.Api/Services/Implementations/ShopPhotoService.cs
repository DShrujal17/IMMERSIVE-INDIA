using System.ComponentModel.DataAnnotations;
using ImmersiveIndia.Api.DTOs.Assets;
using ImmersiveIndia.Api.Exceptions;
using ImmersiveIndia.Api.Models;
using ImmersiveIndia.Api.Repositories.Interfaces;
using ImmersiveIndia.Api.Services.Interfaces;
using MongoDB.Bson;

namespace ImmersiveIndia.Api.Services.Implementations;

public sealed class ShopPhotoService(
    IAssetRepository assets,
    IFileStorage storage,
    ILogger<ShopPhotoService> logger) : IShopPhotoService
{
    public const int MaxFiles = 5;
    public const long MaxFileBytes = 5L * 1024 * 1024;

    private static readonly byte[] PngSignature = [137, 80, 78, 71, 13, 10, 26, 10];

    public async Task<ShopPhotoUploadResponse> UploadAsync(
        ObjectId ownerId, IReadOnlyList<IFormFile> files, CancellationToken cancellationToken = default)
    {
        if (ownerId == ObjectId.Empty || files is null || files.Count is < 1 or > MaxFiles)
        {
            throw new BadRequestAppException("Upload between one and five shop photos.");
        }

        var savedKeys = new List<string>();
        var documents = new List<Asset>();
        var insertAttempted = false;
        try
        {
            foreach (var file in files)
            {
                if (file is null || file.Length is < 1 or > MaxFileBytes)
                {
                    throw new BadRequestAppException("Each shop photo must be between 1 byte and 5 MiB.");
                }

                var fileName = (file.FileName ?? string.Empty).Replace('\\', '/').Split('/').Last();
                if (string.IsNullOrWhiteSpace(fileName) || fileName.Length > 255 ||
                    fileName.Any(char.IsControl))
                {
                    throw new BadRequestAppException("A shop photo has an invalid filename.");
                }

                await using var source = file.OpenReadStream();
                var header = new byte[8];
                var headerLength = await source.ReadAtLeastAsync(header, header.Length,
                    throwOnEndOfStream: false, cancellationToken);
                var contentType = DetectContentType(header, headerLength);
                var key = Guid.NewGuid().ToString("N");
                var size = await storage.WriteAsync(key, source, header.AsMemory(0, headerLength),
                    MaxFileBytes, cancellationToken);
                savedKeys.Add(key);

                var document = new Asset
                {
                    Id = ObjectId.GenerateNewId(),
                    UploadedBy = ownerId,
                    Kind = AssetKinds.ShopPhoto,
                    OriginalFileName = fileName,
                    StorageKey = key,
                    ContentType = contentType,
                    SizeBytes = size,
                    Status = AssetStatuses.Ready,
                    CreatedAt = DateTime.UtcNow
                };
                if (!Validator.TryValidateObject(document, new ValidationContext(document), [],
                    validateAllProperties: true))
                {
                    throw new InvalidOperationException("Shop photo metadata is invalid.");
                }

                documents.Add(document);
            }

            insertAttempted = true;
            await assets.InsertManyAsync(documents, cancellationToken);
            return new ShopPhotoUploadResponse
            {
                Assets = documents.Select(document => new ShopPhotoAssetResponse
                {
                    AssetId = document.Id.ToString(),
                    Kind = document.Kind,
                    Status = document.Status
                }).ToList()
            };
        }
        catch (Exception exception)
        {
            var metadataCleaned = true;
            if (insertAttempted)
            {
                try
                {
                    await assets.DeleteByIdsAsync(documents.Select(document => document.Id).ToList(),
                        CancellationToken.None);
                }
                catch (Exception cleanupException)
                {
                    metadataCleaned = false;
                    logger.LogError("Could not remove asset metadata after a failed shop photo upload: {ExceptionType}",
                        cleanupException.GetType().Name);
                }
            }

            // Keep files if metadata cleanup fails, avoiding Ready records that point to missing content.
            if (metadataCleaned)
            {
                foreach (var key in savedKeys)
                {
                    try
                    {
                        await storage.DeleteAsync(key, CancellationToken.None);
                    }
                    catch (Exception cleanupException)
                    {
                        logger.LogError("Could not remove stored shop photo after a failed upload: {ExceptionType}",
                            cleanupException.GetType().Name);
                    }
                }
            }

            if (exception is IOException or UnauthorizedAccessException)
            {
                throw new DependencyUnavailableAppException("File storage is unavailable.");
            }

            throw;
        }
    }

    private static string DetectContentType(byte[] header, int length)
    {
        if (length >= PngSignature.Length && header.AsSpan(0, PngSignature.Length).SequenceEqual(PngSignature))
        {
            return "image/png";
        }

        if (length >= 3 && header[0] == 0xFF && header[1] == 0xD8 && header[2] == 0xFF)
        {
            return "image/jpeg";
        }

        throw new BadRequestAppException("Only JPEG and PNG shop photos are supported.");
    }
}
