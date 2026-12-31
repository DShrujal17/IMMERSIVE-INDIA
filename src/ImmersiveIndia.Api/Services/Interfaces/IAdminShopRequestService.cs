using ImmersiveIndia.Api.DTOs.ShopRequests;
using MongoDB.Bson;

namespace ImmersiveIndia.Api.Services.Interfaces;

public interface IAdminShopRequestService
{
    Task<AdminShopRequestListResponse> GetQueueAsync(
        string? status, int page, int pageSize, CancellationToken cancellationToken = default);
    Task<AdminShopRequestDetailResponse> GetByIdAsync(
        ObjectId requestId, CancellationToken cancellationToken = default);
    Task<AdminShopRequestDetailResponse> AcceptAsync(ObjectId id, ObjectId adminId, CancellationToken cancellationToken = default);
    Task<AdminShopRequestDetailResponse> AssignAsync(ObjectId id, ObjectId adminId, CancellationToken cancellationToken = default);
    Task<AdminShopRequestDetailResponse> ApproveAsync(ObjectId id, ObjectId adminId, CancellationToken cancellationToken = default);
    Task<AdminShopRequestDetailResponse> RejectAsync(ObjectId id, ObjectId adminId, string reason, CancellationToken cancellationToken = default);
}
