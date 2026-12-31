using ImmersiveIndia.Api.DTOs.Shops;
using ImmersiveIndia.Api.Exceptions;
using ImmersiveIndia.Api.Models;
using ImmersiveIndia.Api.Repositories.Interfaces;
using ImmersiveIndia.Api.Services.Interfaces;
using MongoDB.Bson;

namespace ImmersiveIndia.Api.Services.Implementations;

// Response mapping and access checks adapted from the teammate's shop service.
public sealed class ShopService(IShopRepository shops) : IShopService
{
    public async Task<ShopListResponse<ShopPublicResponse>> GetPublicShopsAsync(
        CancellationToken cancellationToken = default)
    {
        var results = await shops.GetPublicShopsAsync(cancellationToken);
        return new ShopListResponse<ShopPublicResponse>
        {
            Items = results.Select(MapToPublicResponse).ToList()
        };
    }

    public async Task<ShopPublicResponse> GetPublicShopByIdAsync(
        ObjectId shopId, CancellationToken cancellationToken = default)
    {
        var shop = await shops.GetByIdAsync(shopId, cancellationToken);
        if (shop is null || !shop.IsActive || !shop.IsProfileVisible)
        {
            throw new NotFoundAppException($"Shop '{shopId}' was not found.");
        }

        return MapToPublicResponse(shop);
    }

    public async Task<ShopListResponse<ShopOwnerResponse>> GetOwnerShopsAsync(
        ObjectId ownerId, CancellationToken cancellationToken = default)
    {
        var results = await shops.GetByOwnerIdAsync(ownerId, cancellationToken);
        return new ShopListResponse<ShopOwnerResponse>
        {
            Items = results.Select(MapToOwnerResponse).ToList()
        };
    }

    public async Task<ShopOwnerResponse> GetOwnerShopByIdAsync(
        ObjectId ownerId, ObjectId shopId, CancellationToken cancellationToken = default)
    {
        var shop = await shops.GetByIdAsync(shopId, cancellationToken);
        if (shop is null)
        {
            throw new NotFoundAppException($"Shop '{shopId}' was not found.");
        }

        if (shop.OwnerId != ownerId)
        {
            throw new ForbiddenAppException("You do not have permission to access this shop.");
        }

        return MapToOwnerResponse(shop);
    }

    private static ShopPublicResponse MapToPublicResponse(Shop shop) => new()
    {
        Id = shop.Id.ToString(),
        Name = shop.Name,
        Description = shop.Description,
        Address = MapAddress(shop.Address),
        PhotoAssetIds = shop.PhotoAssetIds.Select(id => id.ToString()).ToList(),
        IsPublished = shop.IsPublished,
        CreatedAt = shop.CreatedAt
    };

    private static ShopOwnerResponse MapToOwnerResponse(Shop shop) => new()
    {
        Id = shop.Id.ToString(),
        OwnerId = shop.OwnerId.ToString(),
        ShopRequestId = shop.ShopRequestId.ToString(),
        Name = shop.Name,
        Description = shop.Description,
        Address = MapAddress(shop.Address),
        ContactNumber = shop.ContactNumber,
        PhotoAssetIds = shop.PhotoAssetIds.Select(id => id.ToString()).ToList(),
        IsActive = shop.IsActive,
        IsProfileVisible = shop.IsProfileVisible,
        IsPublished = shop.IsPublished,
        StartSceneId = shop.StartSceneId?.ToString(),
        PublishedBy = shop.PublishedBy?.ToString(),
        PublishedAt = shop.PublishedAt,
        CreatedAt = shop.CreatedAt,
        UpdatedAt = shop.UpdatedAt
    };

    private static ShopAddressDto MapAddress(ShopAddress address) => new()
    {
        Street = address.Street,
        City = address.City,
        State = address.State,
        PostalCode = address.PostalCode,
        Country = address.Country
    };
}
