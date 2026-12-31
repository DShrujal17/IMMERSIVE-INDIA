using ImmersiveIndia.Api.DTOs.Shops;
using MongoDB.Bson;

namespace ImmersiveIndia.Api.Services.Interfaces;

public interface IShopService
{
    Task<ShopListResponse<ShopPublicResponse>> GetPublicShopsAsync(CancellationToken cancellationToken = default);
    Task<ShopPublicResponse> GetPublicShopByIdAsync(ObjectId shopId, CancellationToken cancellationToken = default);
    Task<ShopListResponse<ShopOwnerResponse>> GetOwnerShopsAsync(ObjectId ownerId, CancellationToken cancellationToken = default);
    Task<ShopOwnerResponse> GetOwnerShopByIdAsync(
        ObjectId ownerId, ObjectId shopId, CancellationToken cancellationToken = default);
}
