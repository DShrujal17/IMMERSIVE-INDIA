using ImmersiveIndia.Api.Infrastructure.MongoDB;
using ImmersiveIndia.Api.Models;
using ImmersiveIndia.Api.Repositories.Interfaces;
using MongoDB.Bson;
using MongoDB.Driver;

namespace ImmersiveIndia.Api.Repositories.Implementations;

public sealed class AssetRepository(IMongoDbContext context) : IAssetRepository
{
    public const string CollectionName = "assets";

    private IMongoCollection<Asset> Collection => context.GetCollection<Asset>(CollectionName);

    public async Task<Asset?> GetByIdAsync(ObjectId id, CancellationToken cancellationToken = default) =>
        await Collection.Find(asset => asset.Id == id).FirstOrDefaultAsync(cancellationToken);

    public async Task<IReadOnlyList<Asset>> GetByIdsAsync(IReadOnlyList<ObjectId> ids,
        CancellationToken cancellationToken = default) =>
        await Collection.Find(asset => ids.Contains(asset.Id)).ToListAsync(cancellationToken);

    public Task InsertManyAsync(IReadOnlyList<Asset> assets, CancellationToken cancellationToken = default) =>
        Collection.InsertManyAsync(assets, cancellationToken: cancellationToken);

    public Task DeleteByIdsAsync(IReadOnlyList<ObjectId> ids, CancellationToken cancellationToken = default) =>
        Collection.DeleteManyAsync(asset => ids.Contains(asset.Id), cancellationToken);
}
