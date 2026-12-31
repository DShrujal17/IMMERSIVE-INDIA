using ImmersiveIndia.Api.Models;
using MongoDB.Bson;

namespace ImmersiveIndia.Api.Repositories.Interfaces;

public interface IShopRepository
{
    Task<IReadOnlyList<Shop>> GetPublicShopsAsync(CancellationToken cancellationToken = default);
    Task<Shop?> GetByIdAsync(ObjectId shopId, CancellationToken cancellationToken = default);
    Task<bool> IsPublicPhotoAsync(ObjectId assetId, CancellationToken cancellationToken = default);
    Task<IReadOnlyList<Shop>> GetByOwnerIdAsync(ObjectId ownerId, CancellationToken cancellationToken = default);
    Task UpdateScenePublicationAsync(
        ObjectId shopId,
        ObjectId? startSceneId,
        bool isPublished,
        ObjectId? publishedBy,
        DateTime? publishedAt,
        CancellationToken cancellationToken = default);
}
