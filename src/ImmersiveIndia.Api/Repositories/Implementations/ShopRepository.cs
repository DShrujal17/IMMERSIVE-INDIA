using ImmersiveIndia.Api.Infrastructure.MongoDB;
using ImmersiveIndia.Api.Models;
using ImmersiveIndia.Api.Repositories.Interfaces;
using MongoDB.Bson;
using MongoDB.Driver;

namespace ImmersiveIndia.Api.Repositories.Implementations;

// Read-only queries adapted from the teammate's shop repository. Index creation belongs to approval work.
public sealed class ShopRepository(IMongoDbContext context) : IShopRepository
{
    public const string CollectionName = "shops";

    private IMongoCollection<Shop> Collection => context.GetCollection<Shop>(CollectionName);

    public async Task<IReadOnlyList<Shop>> GetPublicShopsAsync(CancellationToken cancellationToken = default)
    {
        var filter = Builders<Shop>.Filter.And(
            Builders<Shop>.Filter.Eq(shop => shop.IsActive, true),
            Builders<Shop>.Filter.Eq(shop => shop.IsProfileVisible, true));

        return await Collection.Find(filter)
            .SortByDescending(shop => shop.CreatedAt)
            .ToListAsync(cancellationToken);
    }

    public async Task<Shop?> GetByIdAsync(ObjectId shopId, CancellationToken cancellationToken = default) =>
        await Collection.Find(shop => shop.Id == shopId).FirstOrDefaultAsync(cancellationToken);

    public async Task<bool> IsPublicPhotoAsync(ObjectId assetId, CancellationToken cancellationToken = default)
    {
        var shops = await Collection.Find(shop => shop.IsActive && shop.IsProfileVisible &&
            shop.PhotoAssetIds.Contains(assetId)).ToListAsync(cancellationToken);
        var requests = context.GetCollection<ShopRequest>(ShopRequestCollectionName);
        foreach (var shop in shops)
        {
            if (await requests.Find(request => request.Id == shop.ShopRequestId &&
                request.Status == ShopRequestStatuses.Approved && request.ApprovedShopId == shop.Id)
                .AnyAsync(cancellationToken))
                return true;
        }
        return false;
    }

    private const string ShopRequestCollectionName = "shopRequests";

    public async Task<IReadOnlyList<Shop>> GetByOwnerIdAsync(
        ObjectId ownerId, CancellationToken cancellationToken = default) =>
        await Collection.Find(shop => shop.OwnerId == ownerId)
            .SortByDescending(shop => shop.CreatedAt)
            .ToListAsync(cancellationToken);

    public async Task UpdateScenePublicationAsync(
        ObjectId shopId,
        ObjectId? startSceneId,
        bool isPublished,
        ObjectId? publishedBy,
        DateTime? publishedAt,
        CancellationToken cancellationToken = default)
    {
        var update = Builders<Shop>.Update
            .Set(shop => shop.StartSceneId, startSceneId)
            .Set(shop => shop.IsPublished, isPublished)
            .Set(shop => shop.PublishedBy, publishedBy)
            .Set(shop => shop.PublishedAt, publishedAt)
            .Set(shop => shop.UpdatedAt, DateTime.UtcNow);
        await Collection.UpdateOneAsync(shop => shop.Id == shopId, update, cancellationToken: cancellationToken);
    }
}
