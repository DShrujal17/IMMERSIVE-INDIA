using ImmersiveIndia.Api.Models;
using MongoDB.Bson;

namespace ImmersiveIndia.Api.Repositories.Interfaces;

public interface IAssetRepository
{
    Task<Asset?> GetByIdAsync(ObjectId id, CancellationToken cancellationToken = default);
    Task<IReadOnlyList<Asset>> GetByIdsAsync(IReadOnlyList<ObjectId> ids,
        CancellationToken cancellationToken = default);
    Task InsertManyAsync(IReadOnlyList<Asset> assets, CancellationToken cancellationToken = default);
    Task DeleteByIdsAsync(IReadOnlyList<ObjectId> ids, CancellationToken cancellationToken = default);
}
