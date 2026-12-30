using ImmersiveIndia.Api.Models;
using MongoDB.Bson;

namespace ImmersiveIndia.Api.Repositories.Interfaces;

public interface IAssetRepository
{
    Task InsertManyAsync(IReadOnlyList<Asset> assets, CancellationToken cancellationToken = default);
    Task DeleteByIdsAsync(IReadOnlyList<ObjectId> ids, CancellationToken cancellationToken = default);
}
