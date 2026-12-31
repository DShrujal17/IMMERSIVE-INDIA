using System.Net.Http.Headers;
using System.Security.Claims;
using System.Text.Json;
using ImmersiveIndia.Api.Configuration;
using ImmersiveIndia.Api.DTOs.Scenes;
using ImmersiveIndia.Api.Exceptions;
using ImmersiveIndia.Api.Models;
using ImmersiveIndia.Api.Repositories.Interfaces;
using ImmersiveIndia.Api.Services.Interfaces;
using Microsoft.Extensions.Options;
using MongoDB.Bson;

namespace ImmersiveIndia.Api.Services.Implementations;

public sealed class AdminSceneService(
    IShopRepository shops,
    IShopRequestRepository requests,
    IAssetRepository assets,
    ISceneRepository scenes,
    IFileStorage storage,
    IHttpClientFactory httpClientFactory,
    IOptions<ReconstructionSettings> reconstructionSettings,
    ILogger<AdminSceneService> logger) : IAdminSceneService
{
    public const long MaxGlbBytes = 50L * 1024 * 1024;
    private static readonly byte[] GlbMagic = [(byte)'g', (byte)'l', (byte)'T', (byte)'F'];

    public async Task<ShopSceneResponse> ReconstructRequestSceneAsync(
        ObjectId requestId, ObjectId adminId, CancellationToken cancellationToken = default)
    {
        var request = await requests.GetByIdAsync(requestId, cancellationToken)
            ?? throw new NotFoundAppException("Shop request was not found.");
        if (request.Status != ShopRequestStatuses.Accepted)
        {
            throw new ConflictAppException("Only an accepted shop request can generate a draft 3D shop.");
        }

        var photoAssets = await assets.GetByIdsAsync(request.PhotoAssetIds, cancellationToken);
        if (photoAssets.Count == 0)
        {
            throw new BadRequestAppException("Shop request has no uploaded photos to reconstruct.");
        }

        var existingScene = await scenes.GetByShopRequestIdAsync(request.Id, cancellationToken);
        var nextVersion = (existingScene?.Versions.Select(v => v.Version).DefaultIfEmpty(0).Max() ?? 0) + 1;

        var (glbBytes, engine, metadataJson) = await CallReconstructionAsync(
            request.ShopName, request.Id.ToString(), photoAssets, cancellationToken);

        var key = $"{request.OwnerId}/requests/{request.Id}/models/shop-v{nextVersion}.glb";
        await using var ms = new MemoryStream(glbBytes);
        return await SaveDraftRequestSceneAsync(
            request, existingScene, nextVersion, adminId, $"shop-v{nextVersion}.glb",
            key, ms, ReadOnlyMemory<byte>.Empty, engine, metadataJson, cancellationToken);
    }

    public async Task<ShopSceneResponse> UploadRequestGlbAsync(
        ObjectId requestId, ObjectId adminId, IFormFile file, CancellationToken cancellationToken = default)
    {
        var request = await requests.GetByIdAsync(requestId, cancellationToken)
            ?? throw new NotFoundAppException("Shop request was not found.");
        if (request.Status != ShopRequestStatuses.Accepted)
        {
            throw new ConflictAppException("Only an accepted shop request can upload a draft 3D shop.");
        }

        var (source, header, fileName) = await ValidateUploadedGlbAsync(file, cancellationToken);
        await using (source)
        {
            var existingScene = await scenes.GetByShopRequestIdAsync(request.Id, cancellationToken);
            var nextVersion = (existingScene?.Versions.Select(v => v.Version).DefaultIfEmpty(0).Max() ?? 0) + 1;
            var name = string.IsNullOrWhiteSpace(fileName) ? $"shop-v{nextVersion}.glb" : fileName;
            var key = $"{request.OwnerId}/requests/{request.Id}/models/shop-v{nextVersion}.glb";

            return await SaveDraftRequestSceneAsync(
                request, existingScene, nextVersion, adminId, name,
                key, source, header, "manual-glb-upload", BuildDefaultMetadataJson(request.ShopName), cancellationToken);
        }
    }

    public async Task<ShopSceneResponse> GetRequestSceneAsync(
        ObjectId requestId, CancellationToken cancellationToken = default)
    {
        var request = await requests.GetByIdAsync(requestId, cancellationToken)
            ?? throw new NotFoundAppException("Shop request was not found.");

        var scene = (request.ApprovedShopId is ObjectId shopId
                ? await scenes.GetByShopIdAsync(shopId, cancellationToken)
                : null)
            ?? await scenes.GetByShopRequestIdAsync(request.Id, cancellationToken)
            ?? throw new NotFoundAppException("No 3D scene has been generated for this request yet.");

        var active = scene.Versions.FirstOrDefault(v => v.Version == scene.ActiveVersion)
            ?? throw new NotFoundAppException("Active scene version was not found.");

        var shop = request.ApprovedShopId is ObjectId approvedId
            ? await shops.GetByIdAsync(approvedId, cancellationToken)
            : null;

        return MapResponse(shop, request.Id, scene, active);
    }

    public async Task<ShopSceneResponse> ReconstructShopSceneAsync(
        ObjectId shopId, ObjectId adminId, CancellationToken cancellationToken = default)
    {
        var shop = await shops.GetByIdAsync(shopId, cancellationToken)
            ?? throw new NotFoundAppException("Shop was not found.");

        var photoAssets = await assets.GetByIdsAsync(shop.PhotoAssetIds, cancellationToken);
        if (photoAssets.Count == 0)
        {
            throw new BadRequestAppException("Shop has no uploaded photos to reconstruct.");
        }

        var existingScene = await scenes.GetByShopIdAsync(shop.Id, cancellationToken);
        var nextVersion = (existingScene?.Versions.Select(v => v.Version).DefaultIfEmpty(0).Max() ?? 0) + 1;

        var (glbBytes, engine, metadataJson) = await CallReconstructionAsync(
            shop.Name, shop.Id.ToString(), photoAssets, cancellationToken);

        await using var ms = new MemoryStream(glbBytes);
        return await SaveSceneVersionAsync(
            shop, existingScene, nextVersion, adminId, $"shop-v{nextVersion}.glb",
            ms, ReadOnlyMemory<byte>.Empty, engine, metadataJson, cancellationToken);
    }

    public async Task<ShopSceneResponse> UploadShopGlbAsync(
        ObjectId shopId, ObjectId adminId, IFormFile file, CancellationToken cancellationToken = default)
    {
        var shop = await shops.GetByIdAsync(shopId, cancellationToken)
            ?? throw new NotFoundAppException("Shop was not found.");

        var (source, header, fileName) = await ValidateUploadedGlbAsync(file, cancellationToken);
        await using (source)
        {
            var existingScene = await scenes.GetByShopIdAsync(shop.Id, cancellationToken);
            var nextVersion = (existingScene?.Versions.Select(v => v.Version).DefaultIfEmpty(0).Max() ?? 0) + 1;
            var name = string.IsNullOrWhiteSpace(fileName) ? $"shop-v{nextVersion}.glb" : fileName;

            return await SaveSceneVersionAsync(
                shop, existingScene, nextVersion, adminId, name,
                source, header, "manual-glb-upload", BuildDefaultMetadataJson(shop.Name), cancellationToken);
        }
    }

    public async Task<PublishShopResponse> PublishShopAsync(
        ObjectId shopId, ObjectId adminId, bool publish, CancellationToken cancellationToken = default)
    {
        var shop = await shops.GetByIdAsync(shopId, cancellationToken)
            ?? throw new NotFoundAppException("Shop was not found.");

        var scene = await scenes.GetByShopIdAsync(shop.Id, cancellationToken);
        if (publish && (scene is null || scene.ActiveVersion < 1 || scene.Versions.Count == 0))
        {
            throw new ConflictAppException("Generate or upload a 3D shop model before publishing.");
        }

        var now = DateTime.UtcNow;
        var startSceneId = scene?.Id ?? shop.StartSceneId;
        await shops.UpdateScenePublicationAsync(
            shop.Id, startSceneId, publish, publish ? adminId : null, publish ? now : null, cancellationToken);

        return new PublishShopResponse
        {
            ShopId = shop.Id.ToString(),
            IsPublished = publish,
            StartSceneId = startSceneId?.ToString(),
            PublishedAt = publish ? now : null
        };
    }

    public async Task<ShopSceneResponse> GetShopSceneAsync(
        ObjectId shopId, ClaimsPrincipal principal, CancellationToken cancellationToken = default)
    {
        var shop = await shops.GetByIdAsync(shopId, cancellationToken)
            ?? throw new NotFoundAppException("Shop was not found.");

        var isAdmin = principal.Identity?.IsAuthenticated == true && principal.IsInRole(UserRoles.Admin);
        var isOwner = principal.Identity?.IsAuthenticated == true &&
            principal.IsInRole(UserRoles.Owner) &&
            ObjectId.TryParse(principal.FindFirstValue("sub"), out var ownerId) &&
            ownerId == shop.OwnerId;

        if (!isAdmin && !isOwner && !(shop.IsActive && shop.IsPublished))
        {
            throw new NotFoundAppException("3D shop scene is not available.");
        }

        var scene = await scenes.GetByShopIdAsync(shop.Id, cancellationToken)
            ?? throw new NotFoundAppException("3D shop scene has not been created yet.");

        var active = scene.Versions.FirstOrDefault(v => v.Version == scene.ActiveVersion)
            ?? throw new NotFoundAppException("Active scene version was not found.");

        return MapResponse(shop, shop.ShopRequestId, scene, active);
    }

    private async Task<(byte[] GlbBytes, string Engine, string MetadataJson)> CallReconstructionAsync(
        string shopName, string targetId, IReadOnlyList<Asset> photoAssets, CancellationToken cancellationToken)
    {
        using var form = new MultipartFormDataContent();
        form.Add(new StringContent(shopName), "shopName");

        var openedStreams = new List<Stream>();
        try
        {
            foreach (var photo in photoAssets)
            {
                var stream = await storage.OpenReadAsync(photo.StorageKey, cancellationToken);
                openedStreams.Add(stream);
                var fileContent = new StreamContent(stream);
                fileContent.Headers.ContentType = new MediaTypeHeaderValue(photo.ContentType);
                form.Add(fileContent, "files", photo.OriginalFileName);
            }

            var client = httpClientFactory.CreateClient("Reconstruction");
            var baseUrl = reconstructionSettings.Value.BaseUrl.TrimEnd('/');
            var response = await client.PostAsync($"{baseUrl}/reconstruct/shop", form, cancellationToken);
            if (!response.IsSuccessStatusCode)
            {
                logger.LogWarning("Reconstruction service returned {StatusCode} for {TargetId}",
                    (int)response.StatusCode, targetId);
                throw new DependencyUnavailableAppException("3D reconstruction service failed to generate the shop model.");
            }

            using var doc = await JsonDocument.ParseAsync(
                await response.Content.ReadAsStreamAsync(cancellationToken), cancellationToken: cancellationToken);
            var root = doc.RootElement;
            var glbBase64 = root.GetProperty("glbBase64").GetString()
                ?? throw new DependencyUnavailableAppException("Reconstruction response was missing glbBase64.");
            var engine = root.TryGetProperty("engine", out var eng) ? eng.GetString() ?? "blender-headless" : "blender-headless";
            var metadataJson = root.TryGetProperty("metadata", out var meta) ? meta.GetRawText() : BuildDefaultMetadataJson(shopName);

            var glbBytes = Convert.FromBase64String(glbBase64);
            ValidateGlbHeader(glbBytes);
            return (glbBytes, engine, metadataJson);
        }
        catch (HttpRequestException ex)
        {
            logger.LogError(ex, "Could not reach reconstruction service.");
            throw new DependencyUnavailableAppException("3D reconstruction service is unavailable. You can upload a .glb file directly.");
        }
        finally
        {
            foreach (var s in openedStreams)
            {
                await s.DisposeAsync();
            }
        }
    }

    private async Task<(Stream Source, byte[] Header, string FileName)> ValidateUploadedGlbAsync(
        IFormFile file, CancellationToken cancellationToken)
    {
        if (file is null || file.Length is < 12 or > MaxGlbBytes)
        {
            throw new BadRequestAppException("Upload a valid .glb file up to 50 MiB.");
        }

        var source = file.OpenReadStream();
        var header = new byte[4];
        var read = await source.ReadAtLeastAsync(header, 4, throwOnEndOfStream: false, cancellationToken);
        if (read < 4)
        {
            await source.DisposeAsync();
            throw new BadRequestAppException("Invalid GLB file.");
        }

        try
        {
            ValidateGlbHeader(header);
        }
        catch
        {
            await source.DisposeAsync();
            throw;
        }

        return (source, header, Path.GetFileName(file.FileName));
    }

    private async Task<ShopSceneResponse> SaveDraftRequestSceneAsync(
        ShopRequest request,
        Scene? existingScene,
        int version,
        ObjectId adminId,
        string originalFileName,
        string key,
        Stream source,
        ReadOnlyMemory<byte> prefix,
        string engine,
        string metadataJson,
        CancellationToken cancellationToken)
    {
        var sizeBytes = await storage.WriteAsync(key, source, prefix, MaxGlbBytes, cancellationToken);
        var now = DateTime.UtcNow;
        var asset = new Asset
        {
            Id = ObjectId.GenerateNewId(),
            UploadedBy = adminId,
            ShopId = null,
            Kind = AssetKinds.SceneModel,
            OriginalFileName = originalFileName,
            StorageKey = key,
            ContentType = "model/gltf-binary",
            SizeBytes = sizeBytes,
            Status = AssetStatuses.Ready,
            CreatedAt = now
        };

        try
        {
            await assets.InsertManyAsync([asset], cancellationToken);
        }
        catch
        {
            await storage.DeleteAsync(key, CancellationToken.None);
            throw;
        }

        var sceneVersion = new SceneVersion
        {
            Version = version,
            ModelAssetId = asset.Id,
            Engine = engine,
            MetadataJson = metadataJson,
            CreatedBy = adminId,
            CreatedAt = now
        };

        Scene targetScene;
        if (existingScene is null)
        {
            targetScene = new Scene
            {
                Id = ObjectId.GenerateNewId(),
                ShopId = null,
                ShopRequestId = request.Id,
                Name = $"{request.ShopName} 3D",
                ActiveVersion = version,
                Versions = [sceneVersion],
                CreatedBy = adminId,
                CreatedAt = now,
                UpdatedAt = now
            };
            await scenes.InsertAsync(targetScene, cancellationToken);
        }
        else
        {
            existingScene.Versions.Add(sceneVersion);
            existingScene.ActiveVersion = version;
            existingScene.UpdatedAt = now;
            await scenes.ReplaceAsync(existingScene, cancellationToken);
            targetScene = existingScene;
        }

        await requests.SetDraftSceneAsync(request.Id, targetScene.Id, cancellationToken);
        return MapResponse(null, request.Id, targetScene, sceneVersion);
    }

    private async Task<ShopSceneResponse> SaveSceneVersionAsync(
        Shop shop,
        Scene? existingScene,
        int version,
        ObjectId adminId,
        string originalFileName,
        Stream source,
        ReadOnlyMemory<byte> prefix,
        string engine,
        string metadataJson,
        CancellationToken cancellationToken)
    {
        var key = $"{shop.OwnerId}/{shop.Id}/models/shop-v{version}.glb";
        var sizeBytes = await storage.WriteAsync(key, source, prefix, MaxGlbBytes, cancellationToken);

        var now = DateTime.UtcNow;
        var asset = new Asset
        {
            Id = ObjectId.GenerateNewId(),
            UploadedBy = adminId,
            ShopId = shop.Id,
            Kind = AssetKinds.SceneModel,
            OriginalFileName = originalFileName,
            StorageKey = key,
            ContentType = "model/gltf-binary",
            SizeBytes = sizeBytes,
            Status = AssetStatuses.Ready,
            CreatedAt = now
        };

        try
        {
            await assets.InsertManyAsync([asset], cancellationToken);
        }
        catch
        {
            await storage.DeleteAsync(key, CancellationToken.None);
            throw;
        }

        var sceneVersion = new SceneVersion
        {
            Version = version,
            ModelAssetId = asset.Id,
            Engine = engine,
            MetadataJson = metadataJson,
            CreatedBy = adminId,
            CreatedAt = now
        };

        Scene targetScene;
        if (existingScene is null)
        {
            targetScene = new Scene
            {
                Id = ObjectId.GenerateNewId(),
                ShopId = shop.Id,
                ShopRequestId = shop.ShopRequestId,
                Name = $"{shop.Name} 3D",
                ActiveVersion = version,
                Versions = [sceneVersion],
                CreatedBy = adminId,
                CreatedAt = now,
                UpdatedAt = now
            };
            await scenes.InsertAsync(targetScene, cancellationToken);
        }
        else
        {
            existingScene.Versions.Add(sceneVersion);
            existingScene.ActiveVersion = version;
            existingScene.UpdatedAt = now;
            await scenes.ReplaceAsync(existingScene, cancellationToken);
            targetScene = existingScene;
        }

        await shops.UpdateScenePublicationAsync(
            shop.Id, targetScene.Id, shop.IsPublished, shop.PublishedBy, shop.PublishedAt, cancellationToken);

        return MapResponse(shop, shop.ShopRequestId, targetScene, sceneVersion);
    }

    private static void ValidateGlbHeader(ReadOnlySpan<byte> bytes)
    {
        if (bytes.Length < 4 || !bytes[..4].SequenceEqual(GlbMagic))
        {
            throw new BadRequestAppException("Uploaded file is not a valid binary GLB model.");
        }
    }

    private static ShopSceneResponse MapResponse(Shop? shop, ObjectId? requestId, Scene scene, SceneVersion version)
    {
        using var doc = JsonDocument.Parse(string.IsNullOrWhiteSpace(version.MetadataJson) ? "{}" : version.MetadataJson);
        return new ShopSceneResponse
        {
            ShopId = shop?.Id.ToString(),
            ShopRequestId = requestId?.ToString(),
            SceneId = scene.Id.ToString(),
            Name = scene.Name,
            ActiveVersion = scene.ActiveVersion,
            IsPublished = shop?.IsPublished ?? false,
            ModelAssetId = version.ModelAssetId.ToString(),
            ModelUrl = $"/api/v1/assets/{version.ModelAssetId}/content",
            Engine = version.Engine,
            Metadata = doc.RootElement.Clone(),
            UpdatedAt = scene.UpdatedAt
        };
    }

    private static string BuildDefaultMetadataJson(string shopName) =>
        JsonSerializer.Serialize(new
        {
            shopName,
            format = "glb",
            units = "meters",
            spawnPoint = new[] { 0.0, 1.6, 3.2 },
            counterPosition = new[] { -2.6, 0.0, 2.2 },
            shopkeeperStart = new[] { -2.6, 0.0, 1.3 },
            walkBounds = new { minX = -4.2, maxX = 3.8, minZ = -2.8, maxZ = 3.2 },
            placeholders = new[]
            {
                new { slotId = "slot-1", shelfId = "BackShelf_1", position = new[] { -3.0, 1.35, -3.2 }, rotation = new[] { 0.0, 0.0, 0.0 }, scale = new[] { 0.35, 0.4, 0.3 }, pickupPosition = new[] { -3.0, 0.0, -2.3 } },
                new { slotId = "slot-2", shelfId = "BackShelf_1", position = new[] { -2.2, 1.35, -3.2 }, rotation = new[] { 0.0, 0.0, 0.0 }, scale = new[] { 0.35, 0.4, 0.3 }, pickupPosition = new[] { -2.2, 0.0, -2.3 } },
                new { slotId = "slot-3", shelfId = "BackShelf_1", position = new[] { -1.4, 1.35, -3.2 }, rotation = new[] { 0.0, 0.0, 0.0 }, scale = new[] { 0.35, 0.4, 0.3 }, pickupPosition = new[] { -1.4, 0.0, -2.3 } },
                new { slotId = "slot-4", shelfId = "BackShelf_2", position = new[] { 1.4, 1.35, -3.2 }, rotation = new[] { 0.0, 0.0, 0.0 }, scale = new[] { 0.35, 0.4, 0.3 }, pickupPosition = new[] { 1.4, 0.0, -2.3 } },
                new { slotId = "slot-5", shelfId = "BackShelf_2", position = new[] { 2.2, 1.35, -3.2 }, rotation = new[] { 0.0, 0.0, 0.0 }, scale = new[] { 0.35, 0.4, 0.3 }, pickupPosition = new[] { 2.2, 0.0, -2.3 } },
                new { slotId = "slot-6", shelfId = "BackShelf_2", position = new[] { 3.0, 1.35, -3.2 }, rotation = new[] { 0.0, 0.0, 0.3 }, scale = new[] { 0.35, 0.4, 0.3 }, pickupPosition = new[] { 3.0, 0.0, -2.3 } }
            }
        });
}
