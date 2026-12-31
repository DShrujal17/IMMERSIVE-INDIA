using ImmersiveIndia.Api.Infrastructure.MongoDB;
using ImmersiveIndia.Api.Models;
using ImmersiveIndia.Api.Repositories.Interfaces;
using MongoDB.Bson;
using MongoDB.Driver;

namespace ImmersiveIndia.Api.Repositories.Implementations;

public sealed class SceneRepository(IMongoDbContext context) : ISceneRepository
{
    public const string CollectionName = "scenes";

    private IMongoCollection<Scene> Collection => context.GetCollection<Scene>(CollectionName);

    public async Task<Scene?> GetByShopIdAsync(ObjectId shopId, CancellationToken cancellationToken = default) =>
        await Collection.Find(scene => scene.ShopId == shopId).FirstOrDefaultAsync(cancellationToken);

    public async Task<Scene?> GetByShopRequestIdAsync(ObjectId shopRequestId, CancellationToken cancellationToken = default) =>
        await Collection.Find(scene => scene.ShopRequestId == shopRequestId).FirstOrDefaultAsync(cancellationToken);

    public async Task<Scene?> GetByIdAsync(ObjectId sceneId, CancellationToken cancellationToken = default) =>
        await Collection.Find(scene => scene.Id == sceneId).FirstOrDefaultAsync(cancellationToken);

    public async Task InsertAsync(Scene scene, CancellationToken cancellationToken = default) =>
        await Collection.InsertOneAsync(scene, cancellationToken: cancellationToken);

    public async Task ReplaceAsync(Scene scene, CancellationToken cancellationToken = default) =>
        await Collection.ReplaceOneAsync(existing => existing.Id == scene.Id, scene, cancellationToken: cancellationToken);
}
