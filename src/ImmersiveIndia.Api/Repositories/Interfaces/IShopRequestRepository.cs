using ImmersiveIndia.Api.Models;
using MongoDB.Bson;

namespace ImmersiveIndia.Api.Repositories.Interfaces;

public interface IShopRequestRepository
{
    Task InsertAsync(ShopRequest request, CancellationToken cancellationToken = default);
    Task<IReadOnlyList<ShopRequest>> GetByOwnerIdAsync(
        ObjectId ownerId, CancellationToken cancellationToken = default);
    Task<ShopRequest?> GetByIdAndOwnerIdAsync(
        ObjectId requestId, ObjectId ownerId, CancellationToken cancellationToken = default);
    Task<ShopRequest?> GetByIdAsync(
        ObjectId requestId, CancellationToken cancellationToken = default);
    Task<(IReadOnlyList<ShopRequest> Items, long TotalCount)> GetForAdminAsync(
        string? status, int page, int pageSize, CancellationToken cancellationToken = default);
    Task<ShopRequest?> ResubmitIfRejectedAsync(
        ShopRequest request, CancellationToken cancellationToken = default);
    Task<ShopRequest?> RejectPendingAsync(ObjectId id, ObjectId adminId, string reason, CancellationToken cancellationToken = default);
    Task<ShopRequest?> AcceptPendingAsync(ObjectId id, ObjectId adminId, CancellationToken cancellationToken = default);
    Task SetDraftSceneAsync(ObjectId id, ObjectId sceneId, CancellationToken cancellationToken = default);
    Task<ShopRequest?> AssignAcceptedAsync(ObjectId id, ObjectId adminId, CancellationToken cancellationToken = default);
    Task<ShopRequest?> ApprovePendingAsync(ObjectId id, ObjectId adminId, CancellationToken cancellationToken = default);
}
