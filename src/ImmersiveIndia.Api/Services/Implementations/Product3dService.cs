using System.Globalization;
using System.Net.Http.Headers;
using System.Security.Claims;
using System.Text.Json;
using ImmersiveIndia.Api.Configuration;
using ImmersiveIndia.Api.DTOs.Hotspots;
using ImmersiveIndia.Api.Exceptions;
using ImmersiveIndia.Api.Models;
using ImmersiveIndia.Api.Repositories.Interfaces;
using ImmersiveIndia.Api.Services.Interfaces;
using Microsoft.Extensions.Options;
using MongoDB.Bson;

namespace ImmersiveIndia.Api.Services.Implementations;

public sealed class Product3dService(
    IShopRepository shops,
    ISceneRepository scenes,
    IProductRepository products,
    IHotspotRepository hotspots,
    IAssetRepository assets,
    IFileStorage storage,
    IHttpClientFactory httpClientFactory,
    IOptions<ReconstructionSettings> reconstructionSettings,
    ILogger<Product3dService> logger) : IProduct3dService
{
    public const long MaxImageBytes = 5L * 1024 * 1024;
    public const long MaxGlbBytes = 20L * 1024 * 1024;
    private static readonly byte[] PngSignature = [137, 80, 78, 71, 13, 10, 26, 10];
    private static readonly byte[] GlbMagic = [(byte)'g', (byte)'l', (byte)'T', (byte)'F'];

    public async Task<HotspotItemResponse> PlaceOrUpdateProduct3dAsync(
        ObjectId ownerId,
        ObjectId shopId,
        PlaceProduct3dForm form,
        CancellationToken cancellationToken = default)
    {
        var shop = await shops.GetByIdAsync(shopId, cancellationToken)
            ?? throw new NotFoundAppException("Shop was not found.");
        if (shop.OwnerId != ownerId)
        {
            throw new ForbiddenAppException("This shop belongs to another Owner.");
        }
        if (!shop.IsActive)
        {
            throw new ForbiddenAppException("Inactive shops are read-only.");
        }

        if (!ObjectId.TryParse(form.SceneId, out var sceneId))
        {
            throw new BadRequestAppException("Invalid sceneId.");
        }

        var scene = await scenes.GetByIdAsync(sceneId, cancellationToken)
            ?? throw new NotFoundAppException("3D scene was not found.");
        if (scene.ShopId != shop.Id)
        {
            throw new ForbiddenAppException("Scene does not belong to this shop.");
        }
        if (form.SceneVersion != scene.ActiveVersion)
        {
            throw new ConflictAppException("Scene version is stale. Refresh the 3D editor and try again.");
        }

        var slotId = RequiredText(form.SlotId, "SlotId");
        var name = RequiredText(form.Name, "Product Name");
        var brand = string.IsNullOrWhiteSpace(form.Brand) ? shop.Name : form.Brand.Trim();
        var category = string.IsNullOrWhiteSpace(form.Category) ? "general" : form.Category.Trim().ToLowerInvariant();
        var packageSize = string.IsNullOrWhiteSpace(form.PackageSize) ? "1 unit" : form.PackageSize.Trim();
        var description = RequiredText(form.Description, "Description");
        var price = ParsePrice(form.Price);

        if (form.AvailableQuantity < 0)
        {
            throw new BadRequestAppException("Available quantity cannot be negative.");
        }
        if (form.DiscountPercent is < 0 or > 100)
        {
            throw new BadRequestAppException("Discount percent must be between 0 and 100.");
        }

        Product? existingProduct = null;
        if (!string.IsNullOrWhiteSpace(form.ProductId))
        {
            if (!ObjectId.TryParse(form.ProductId, out var pid))
            {
                throw new BadRequestAppException("Invalid productId.");
            }
            existingProduct = await products.GetByIdAndShopIdAsync(pid, shop.Id, cancellationToken)
                ?? throw new NotFoundAppException("Product was not found.");
        }

        var existingSlot = await hotspots.GetBySlotAsync(scene.Id, scene.ActiveVersion, slotId, cancellationToken);
        if (existingSlot is not null && (existingProduct is null || existingSlot.ProductId != existingProduct.Id))
        {
            throw new ConflictAppException("This shelf slot is already occupied. Delete the existing product first.");
        }

        var isDefaultProductSlot = string.Equals(form.SlotKind, "default_product", StringComparison.OrdinalIgnoreCase);
        if (existingProduct is null && form.FrontImage is null && !isDefaultProductSlot)
        {
            throw new BadRequestAppException("Front product image is required to generate the 3D product model.");
        }

        var productId = existingProduct?.Id ?? ObjectId.GenerateNewId();
        var now = DateTime.UtcNow;

        ObjectId? frontAssetId = existingProduct?.FrontImageAssetId;
        ObjectId? backAssetId = existingProduct?.BackImageAssetId;
        ObjectId? sideAssetId = existingProduct?.SideImageAssetId;
        ObjectId? modelAssetId = existingProduct?.ModelAssetId;

        byte[]? frontBytes = null;
        byte[]? backBytes = null;
        byte[]? sideBytes = null;

        if (form.FrontImage is not null)
        {
            var (asset, bytes) = await SaveProductImageAsync(ownerId, shop.Id, productId, "front", form.FrontImage, cancellationToken);
            frontAssetId = asset.Id;
            frontBytes = bytes;
        }
        if (form.BackImage is not null)
        {
            var (asset, bytes) = await SaveProductImageAsync(ownerId, shop.Id, productId, "back", form.BackImage, cancellationToken);
            backAssetId = asset.Id;
            backBytes = bytes;
        }
        if (form.SideImage is not null)
        {
            var (asset, bytes) = await SaveProductImageAsync(ownerId, shop.Id, productId, "side", form.SideImage, cancellationToken);
            sideAssetId = asset.Id;
            sideBytes = bytes;
        }

        // Regenerate 3D product GLB when new images are uploaded, or when an empty_slot has no model yet.
        // For default_product slots with no uploaded images, keep the existing 3D mesh in shop.glb!
        var shouldGenerateModel = frontBytes is not null || (modelAssetId is null && !isDefaultProductSlot);
        if (shouldGenerateModel)
        {
            if (frontBytes is null && frontAssetId is ObjectId existingFrontId)
            {
                var existingFront = await assets.GetByIdAsync(existingFrontId, cancellationToken);
                if (existingFront is not null)
                {
                    await using var s = await storage.OpenReadAsync(existingFront.StorageKey, cancellationToken);
                    using var ms = new MemoryStream();
                    await s.CopyToAsync(ms, cancellationToken);
                    frontBytes = ms.ToArray();
                }
            }

            if (frontBytes is null)
            {
                throw new BadRequestAppException("Front product image is required.");
            }

            var glbBytes = await CallProductReconstructionAsync(name, frontBytes, backBytes, sideBytes, cancellationToken);
            var glbKey = $"{ownerId}/{shop.Id}/products/{productId}/models/product-{DateTimeOffset.UtcNow.ToUnixTimeSeconds()}.glb";
            await using var glbStream = new MemoryStream(glbBytes);
            var glbSize = await storage.WriteAsync(glbKey, glbStream, ReadOnlyMemory<byte>.Empty, MaxGlbBytes, cancellationToken);

            var glbAsset = new Asset
            {
                Id = ObjectId.GenerateNewId(),
                UploadedBy = ownerId,
                ShopId = shop.Id,
                Kind = AssetKinds.ProductModelGlb,
                OriginalFileName = $"{slotId}-product.glb",
                StorageKey = glbKey,
                ContentType = "model/gltf-binary",
                SizeBytes = glbSize,
                Status = AssetStatuses.Ready,
                CreatedAt = now
            };
            await assets.InsertManyAsync([glbAsset], cancellationToken);
            modelAssetId = glbAsset.Id;
        }

        Product savedProduct;
        if (existingProduct is null)
        {
            savedProduct = new Product
            {
                Id = productId,
                ShopId = shop.Id,
                Name = name,
                Brand = brand,
                Category = category,
                PackageSize = packageSize,
                Description = description,
                Price = price,
                IsAvailable = form.IsAvailable,
                AvailableQuantity = form.AvailableQuantity,
                DiscountPercent = form.DiscountPercent,
                OfferLabel = string.IsNullOrWhiteSpace(form.OfferLabel) ? null : form.OfferLabel.Trim(),
                FrontImageAssetId = frontAssetId,
                BackImageAssetId = backAssetId,
                SideImageAssetId = sideAssetId,
                ModelAssetId = modelAssetId,
                CreatedAt = now,
                UpdatedAt = now
            };
            await products.InsertAsync(savedProduct, cancellationToken);
        }
        else
        {
            existingProduct.Name = name;
            existingProduct.Brand = brand;
            existingProduct.Category = category;
            existingProduct.PackageSize = packageSize;
            existingProduct.Description = description;
            existingProduct.Price = price;
            existingProduct.IsAvailable = form.IsAvailable;
            existingProduct.AvailableQuantity = form.AvailableQuantity;
            existingProduct.DiscountPercent = form.DiscountPercent;
            existingProduct.OfferLabel = string.IsNullOrWhiteSpace(form.OfferLabel) ? null : form.OfferLabel.Trim();
            existingProduct.FrontImageAssetId = frontAssetId;
            existingProduct.BackImageAssetId = backAssetId;
            existingProduct.SideImageAssetId = sideAssetId;
            existingProduct.ModelAssetId = modelAssetId;
            existingProduct.UpdatedAt = now;

            var fields = new UpdateProductFields(
                Name: true, Brand: true, Category: true, PackageSize: true,
                Description: true, Price: true, IsAvailable: true,
                AvailableQuantity: true, DiscountPercent: true, OfferLabel: true, Assets: true);
            savedProduct = await products.UpdateAsync(existingProduct, fields, cancellationToken)
                ?? throw new NotFoundAppException("Product was not found.");
        }

        var position = ParseVec3(form.PositionJson, [0, 1.35, -3.2]);
        var rotation = ParseVec3(form.RotationJson, [0, 0, 0]);
        var scale = ParseVec3(form.ScaleJson, [1, 1, 1]);
        var pickup = ParseVec3(form.PickupPositionJson, [position[0], 0, position[2] + 0.85]);

        var replacesDefaultMesh = isDefaultProductSlot && (modelAssetId is not null || (existingSlot?.ReplacesDefaultMesh ?? false));

        Hotspot savedHotspot;
        if (existingSlot is null)
        {
            savedHotspot = new Hotspot
            {
                Id = ObjectId.GenerateNewId(),
                ShopId = shop.Id,
                SceneId = scene.Id,
                SceneVersion = scene.ActiveVersion,
                SlotId = slotId,
                ShelfId = form.ShelfId.Trim(),
                SlotKind = isDefaultProductSlot ? "default_product" : "empty_slot",
                MeshPrefix = string.IsNullOrWhiteSpace(form.MeshPrefix) ? null : form.MeshPrefix.Trim(),
                ReplacesDefaultMesh = replacesDefaultMesh,
                ProductId = savedProduct.Id,
                Position = position,
                Rotation = rotation,
                Scale = scale,
                PickupPosition = pickup,
                CreatedAt = now,
                UpdatedAt = now
            };
            await hotspots.InsertAsync(savedHotspot, cancellationToken);
        }
        else
        {
            existingSlot.ReplacesDefaultMesh = replacesDefaultMesh;
            existingSlot.Position = position;
            existingSlot.Rotation = rotation;
            existingSlot.Scale = scale;
            existingSlot.PickupPosition = pickup;
            existingSlot.UpdatedAt = now;
            await hotspots.ReplaceAsync(existingSlot, cancellationToken);
            savedHotspot = existingSlot;
        }

        return MapHotspot(savedHotspot, savedProduct);
    }

    public async Task DeleteProductAsync(
        ObjectId ownerId, ObjectId productId, CancellationToken cancellationToken = default)
    {
        var product = await products.GetByIdAsync(productId, cancellationToken)
            ?? throw new NotFoundAppException("Product was not found.");
        var shop = await shops.GetByIdAsync(product.ShopId, cancellationToken)
            ?? throw new NotFoundAppException("Shop was not found.");
        if (shop.OwnerId != ownerId)
        {
            throw new ForbiddenAppException("This product belongs to another Owner.");
        }

        await hotspots.DeleteByProductIdAsync(product.Id, cancellationToken);
        await products.DeleteAsync(product.Id, shop.Id, cancellationToken);
    }

    public async Task DeleteHotspotAsync(
        ObjectId ownerId, ObjectId hotspotId, CancellationToken cancellationToken = default)
    {
        var hotspot = await hotspots.GetByIdAsync(hotspotId, cancellationToken)
            ?? throw new NotFoundAppException("Hotspot was not found.");
        var shop = await shops.GetByIdAsync(hotspot.ShopId, cancellationToken)
            ?? throw new NotFoundAppException("Shop was not found.");
        if (shop.OwnerId != ownerId)
        {
            throw new ForbiddenAppException("This hotspot belongs to another Owner.");
        }

        await hotspots.DeleteAsync(hotspot.Id, cancellationToken);
    }

    public async Task<SceneHotspotsResponse> GetSceneHotspotsAsync(
        ObjectId sceneId, int? version, ClaimsPrincipal principal, CancellationToken cancellationToken = default)
    {
        var scene = await scenes.GetByIdAsync(sceneId, cancellationToken)
            ?? throw new NotFoundAppException("Scene was not found.");

        var shop = scene.ShopId is ObjectId shopId
            ? await shops.GetByIdAsync(shopId, cancellationToken)
            : null;

        var isAdmin = principal.Identity?.IsAuthenticated == true && principal.IsInRole(UserRoles.Admin);
        var isOwner = shop is not null &&
            principal.Identity?.IsAuthenticated == true &&
            principal.IsInRole(UserRoles.Owner) &&
            ObjectId.TryParse(principal.FindFirstValue("sub"), out var ownerId) &&
            ownerId == shop.OwnerId;

        if (!isAdmin && !isOwner && (shop is null || !shop.IsActive || !shop.IsPublished))
        {
            throw new NotFoundAppException("Scene hotspots are not available.");
        }

        var targetVersion = version ?? scene.ActiveVersion;
        if (targetVersion != scene.ActiveVersion)
        {
            throw new ConflictAppException("Requested scene version is stale.");
        }

        var list = await hotspots.GetBySceneVersionAsync(scene.Id, targetVersion, cancellationToken);
        var productIds = list.Select(h => h.ProductId).Distinct().ToList();
        var productDocs = await products.GetByIdsAsync(productIds, cancellationToken);
        var byProductId = productDocs.ToDictionary(p => p.Id);

        return new SceneHotspotsResponse
        {
            SceneId = scene.Id.ToString(),
            Version = targetVersion,
            Items = list.Select(h =>
            {
                byProductId.TryGetValue(h.ProductId, out var prod);
                return MapHotspot(h, prod);
            }).ToList()
        };
    }

    private async Task<(Asset Asset, byte[] Bytes)> SaveProductImageAsync(
        ObjectId ownerId, ObjectId shopId, ObjectId productId, string roleName,
        IFormFile file, CancellationToken cancellationToken)
    {
        if (file.Length is < 1 or > MaxImageBytes)
        {
            throw new BadRequestAppException($"Product {roleName} image must be between 1 byte and 5 MiB.");
        }

        await using var stream = file.OpenReadStream();
        using var ms = new MemoryStream();
        await stream.CopyToAsync(ms, cancellationToken);
        var bytes = ms.ToArray();
        var contentType = DetectImageType(bytes);
        var ext = contentType == "image/png" ? "png" : "jpg";
        var key = $"{ownerId}/{shopId}/products/{productId}/images/{roleName}-{DateTimeOffset.UtcNow.ToUnixTimeSeconds()}.{ext}";

        await using var uploadStream = new MemoryStream(bytes);
        await storage.WriteAsync(key, uploadStream, ReadOnlyMemory<byte>.Empty, MaxImageBytes, cancellationToken);

        var asset = new Asset
        {
            Id = ObjectId.GenerateNewId(),
            UploadedBy = ownerId,
            ShopId = shopId,
            Kind = AssetKinds.ProductImage,
            OriginalFileName = Path.GetFileName(file.FileName),
            StorageKey = key,
            ContentType = contentType,
            SizeBytes = bytes.Length,
            Status = AssetStatuses.Ready,
            CreatedAt = DateTime.UtcNow
        };
        await assets.InsertManyAsync([asset], cancellationToken);
        return (asset, bytes);
    }

    private async Task<byte[]> CallProductReconstructionAsync(
        string productName, byte[] front, byte[]? back, byte[]? side, CancellationToken cancellationToken)
    {
        using var form = new MultipartFormDataContent();
        form.Add(new StringContent(productName), "productName");
        form.Add(new ByteArrayContent(front), "front", "front.jpg");
        if (back is not null) form.Add(new ByteArrayContent(back), "back", "back.jpg");
        if (side is not null) form.Add(new ByteArrayContent(side), "side", "side.jpg");

        try
        {
            var client = httpClientFactory.CreateClient("Reconstruction");
            var baseUrl = reconstructionSettings.Value.BaseUrl.TrimEnd('/');
            var response = await client.PostAsync($"{baseUrl}/reconstruct/product", form, cancellationToken);
            if (!response.IsSuccessStatusCode)
            {
                logger.LogWarning("Product 3D reconstruction failed with status {StatusCode}", (int)response.StatusCode);
                throw new DependencyUnavailableAppException("3D product model generation failed.");
            }

            using var doc = await JsonDocument.ParseAsync(
                await response.Content.ReadAsStreamAsync(cancellationToken), cancellationToken: cancellationToken);
            var b64 = doc.RootElement.GetProperty("glbBase64").GetString()
                ?? throw new DependencyUnavailableAppException("Product reconstruction returned no GLB.");
            var bytes = Convert.FromBase64String(b64);
            if (bytes.Length < 4 || !bytes.AsSpan(0, 4).SequenceEqual(GlbMagic))
            {
                throw new DependencyUnavailableAppException("Generated product model is not a valid GLB.");
            }
            return bytes;
        }
        catch (HttpRequestException ex)
        {
            logger.LogError(ex, "Could not reach reconstruction service for product model.");
            throw new DependencyUnavailableAppException("3D reconstruction service is unavailable.");
        }
    }

    private static HotspotItemResponse MapHotspot(Hotspot h, Product? product) => new()
    {
        Id = h.Id.ToString(),
        ShopId = h.ShopId.ToString(),
        SceneId = h.SceneId.ToString(),
        SceneVersion = h.SceneVersion,
        SlotId = h.SlotId,
        ShelfId = h.ShelfId,
        SlotKind = h.SlotKind,
        MeshPrefix = h.MeshPrefix,
        ReplacesDefaultMesh = h.ReplacesDefaultMesh,
        ProductId = h.ProductId.ToString(),
        Position = h.Position,
        Rotation = h.Rotation,
        Scale = h.Scale,
        PickupPosition = h.PickupPosition,
        Product = product is null ? null : ProductCatalogueService.MapToResponse(product)
    };

    private static double[] ParseVec3(string? json, double[] fallback)
    {
        if (string.IsNullOrWhiteSpace(json)) return fallback;
        try
        {
            var parsed = JsonSerializer.Deserialize<double[]>(json);
            return parsed is { Length: 3 } ? parsed : fallback;
        }
        catch
        {
            return fallback;
        }
    }

    private static string RequiredText(string? value, string field) =>
        !string.IsNullOrWhiteSpace(value) ? value.Trim() : throw new BadRequestAppException($"{field} is required.");

    private static decimal ParsePrice(string? value)
    {
        if (string.IsNullOrWhiteSpace(value) ||
            !decimal.TryParse(value, NumberStyles.AllowLeadingSign | NumberStyles.AllowDecimalPoint,
                CultureInfo.InvariantCulture, out var price) || price < 0)
        {
            throw new BadRequestAppException("Price must be a nonnegative decimal string.");
        }
        return price;
    }

    private static string DetectImageType(byte[] bytes)
    {
        if (bytes.Length >= PngSignature.Length && bytes.AsSpan(0, PngSignature.Length).SequenceEqual(PngSignature))
            return "image/png";
        if (bytes.Length >= 3 && bytes[0] == 0xFF && bytes[1] == 0xD8 && bytes[2] == 0xFF)
            return "image/jpeg";
        throw new BadRequestAppException("Only JPEG and PNG product images are supported.");
    }
}
