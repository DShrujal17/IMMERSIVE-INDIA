using ImmersiveIndia.Api.DTOs.ShopRequests;
using MongoDB.Bson;

namespace ImmersiveIndia.Api.Services.Interfaces;

public interface IShopRequestService
{
    Task<ShopRequestResponse> CreateAsync(
        ObjectId ownerId, ShopRequestInput input, CancellationToken cancellationToken = default);
    Task<ShopRequestListResponse> GetMineAsync(
        ObjectId ownerId, CancellationToken cancellationToken = default);
    Task<ShopRequestResponse> GetMineByIdAsync(
        ObjectId ownerId, ObjectId requestId, CancellationToken cancellationToken = default);
    Task<ShopRequestResponse> ResubmitAsync(
        ObjectId ownerId, ObjectId requestId, ShopRequestInput input,
        CancellationToken cancellationToken = default);
}
