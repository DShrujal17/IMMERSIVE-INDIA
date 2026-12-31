using ImmersiveIndia.Api.Infrastructure.MongoDB;
using ImmersiveIndia.Api.Models;
using ImmersiveIndia.Api.Repositories.Interfaces;
using MongoDB.Bson;
using MongoDB.Driver;

namespace ImmersiveIndia.Api.Repositories.Implementations;

public sealed class HotspotRepository(IMongoDbContext context) : IHotspotRepository
{
    public const string CollectionName = "hotspots";

    private IMongoCollection<Hotspot> Collection => context.GetCollection<Hotspot>(CollectionName);

    public async Task<IReadOnlyList<Hotspot>> GetBySceneVersionAsync(
        ObjectId sceneId, int sceneVersion, CancellationToken cancellationToken = default) =>
        await Collection.Find(h => h.SceneId == sceneId && h.SceneVersion == sceneVersion)
            .ToListAsync(cancellationToken);

    public async Task<Hotspot?> GetByIdAsync(ObjectId hotspotId, CancellationToken cancellationToken = default) =>
        await Collection.Find(h => h.Id == hotspotId).FirstOrDefaultAsync(cancellationToken);

    public async Task<Hotspot?> GetBySlotAsync(
        ObjectId sceneId, int sceneVersion, string slotId, CancellationToken cancellationToken = default) =>
        await Collection.Find(h => h.SceneId == sceneId && h.SceneVersion == sceneVersion && h.SlotId == slotId)
            .FirstOrDefaultAsync(cancellationToken);

    public Task InsertAsync(Hotspot hotspot, CancellationToken cancellationToken = default) =>
        Collection.InsertOneAsync(hotspot, cancellationToken: cancellationToken);

    public Task ReplaceAsync(Hotspot hotspot, CancellationToken cancellationToken = default) =>
        Collection.ReplaceOneAsync(h => h.Id == hotspot.Id, hotspot, cancellationToken: cancellationToken);

    public async Task<bool> DeleteAsync(ObjectId hotspotId, CancellationToken cancellationToken = default)
    {
        var result = await Collection.DeleteOneAsync(h => h.Id == hotspotId, cancellationToken);
        return result.DeletedCount > 0;
    }

    public Task DeleteByProductIdAsync(ObjectId productId, CancellationToken cancellationToken = default) =>
        Collection.DeleteManyAsync(h => h.ProductId == productId, cancellationToken);
}
