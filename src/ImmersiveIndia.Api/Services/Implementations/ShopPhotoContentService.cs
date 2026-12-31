using System.Security.Claims;
using ImmersiveIndia.Api.Exceptions;
using ImmersiveIndia.Api.Models;
using ImmersiveIndia.Api.Repositories.Interfaces;
using ImmersiveIndia.Api.Services.Interfaces;
using MongoDB.Bson;

namespace ImmersiveIndia.Api.Services.Implementations;

public sealed class ShopPhotoContentService(
    IAssetRepository assets,
    IShopRepository shops,
    IFileStorage storage) : IShopPhotoContentService
{
    public async Task<ShopPhotoContent> OpenAsync(
        ObjectId assetId, ClaimsPrincipal principal, CancellationToken cancellationToken = default)
    {
        var asset = await assets.GetByIdAsync(assetId, cancellationToken);
        if (asset is null ||
            asset.Kind is not (AssetKinds.ShopPhoto or AssetKinds.SceneModel or AssetKinds.ProductImage or AssetKinds.ProductModelGlb) ||
            asset.Status != AssetStatuses.Ready)
        {
            throw new NotFoundAppException("Asset was not found.");
        }

        var isAdmin = principal.Identity?.IsAuthenticated == true && principal.IsInRole(UserRoles.Admin);
        if (asset.Kind == AssetKinds.ShopPhoto)
        {
            var isOwner = principal.Identity?.IsAuthenticated == true &&
                principal.IsInRole(UserRoles.Owner) &&
                ObjectId.TryParse(principal.FindFirstValue("sub"), out var ownerId) &&
                ownerId == asset.UploadedBy;
            if (!isAdmin && !isOwner && !await shops.IsPublicPhotoAsync(assetId, cancellationToken))
            {
                throw new NotFoundAppException("Shop photo was not found.");
            }
        }
        else if (!isAdmin)
        {
            var shop = asset.ShopId is ObjectId shopId
                ? await shops.GetByIdAsync(shopId, cancellationToken)
                : null;
            var isShopOwner = shop is not null &&
                principal.Identity?.IsAuthenticated == true &&
                principal.IsInRole(UserRoles.Owner) &&
                ObjectId.TryParse(principal.FindFirstValue("sub"), out var ownerId) &&
                ownerId == shop.OwnerId;
            var isPubliclyReadable = shop is not null && shop.IsActive &&
                (asset.Kind == AssetKinds.ProductImage ? shop.IsProfileVisible : shop.IsPublished);
            if (!isShopOwner && !isPubliclyReadable)
            {
                throw new NotFoundAppException("Asset was not found.");
            }
        }

        try
        {
            var content = await storage.OpenReadAsync(asset.StorageKey, cancellationToken);
            return new ShopPhotoContent(content, asset.ContentType);
        }
        catch (FileNotFoundException)
        {
            throw new NotFoundAppException("Shop photo content was not found.");
        }
        catch (DirectoryNotFoundException)
        {
            throw new NotFoundAppException("Shop photo content was not found.");
        }
        catch (IOException)
        {
            throw new DependencyUnavailableAppException("Shop photo storage is unavailable.");
        }
        catch (UnauthorizedAccessException)
        {
            throw new DependencyUnavailableAppException("Shop photo storage is unavailable.");
        }
    }
}
