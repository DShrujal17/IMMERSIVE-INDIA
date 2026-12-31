using System.Text.RegularExpressions;
using ImmersiveIndia.Api.Infrastructure.MongoDB;
using ImmersiveIndia.Api.Models;
using ImmersiveIndia.Api.Repositories.Interfaces;
using MongoDB.Bson;
using MongoDB.Driver;

namespace ImmersiveIndia.Api.Repositories.Implementations;

// Queries and field updates adapted from the teammate's repository.
public sealed class ProductRepository(IMongoDbContext context) : IProductRepository
{
    public const string CollectionName = "products";

    private IMongoCollection<Product> Collection => context.GetCollection<Product>(CollectionName);

    public async Task<(IReadOnlyList<Product> Items, long TotalCount)> GetByShopIdAsync(
        ObjectId shopId, string? search, string? normalizedCategory,
        int page, int pageSize, CancellationToken cancellationToken = default)
    {
        var filters = new List<FilterDefinition<Product>>
        {
            Builders<Product>.Filter.Eq(product => product.ShopId, shopId)
        };

        if (!string.IsNullOrWhiteSpace(normalizedCategory))
        {
            filters.Add(Builders<Product>.Filter.Eq(product => product.Category, normalizedCategory));
        }

        if (!string.IsNullOrWhiteSpace(search))
        {
            filters.Add(Builders<Product>.Filter.Regex(product => product.Name,
                new BsonRegularExpression(Regex.Escape(search.Trim()), "i")));
        }

        var filter = Builders<Product>.Filter.And(filters);
        var totalCount = await Collection.CountDocumentsAsync(filter, cancellationToken: cancellationToken);
        var items = await Collection.Find(filter)
            .SortBy(product => product.Name)
            .Skip((page - 1) * pageSize)
            .Limit(pageSize)
            .ToListAsync(cancellationToken);

        return (items, totalCount);
    }

    public async Task<Product?> GetByIdAndShopIdAsync(
        ObjectId productId, ObjectId shopId, CancellationToken cancellationToken = default) =>
        await Collection.Find(product => product.Id == productId && product.ShopId == shopId)
            .FirstOrDefaultAsync(cancellationToken);

    public async Task<Product?> GetByIdAsync(ObjectId productId, CancellationToken cancellationToken = default) =>
        await Collection.Find(product => product.Id == productId).FirstOrDefaultAsync(cancellationToken);

    public async Task<IReadOnlyList<Product>> GetByIdsAsync(
        IReadOnlyList<ObjectId> ids, CancellationToken cancellationToken = default) =>
        ids.Count == 0
            ? []
            : await Collection.Find(product => ids.Contains(product.Id)).ToListAsync(cancellationToken);

    public Task InsertAsync(Product product, CancellationToken cancellationToken = default) =>
        Collection.InsertOneAsync(product, cancellationToken: cancellationToken);

    public async Task<Product?> UpdateAsync(Product product, UpdateProductFields fields,
        CancellationToken cancellationToken = default)
    {
        var updates = new List<UpdateDefinition<Product>>();
        var update = Builders<Product>.Update;
        if (fields.Name) updates.Add(update.Set(p => p.Name, product.Name));
        if (fields.Brand) updates.Add(update.Set(p => p.Brand, product.Brand));
        if (fields.Category) updates.Add(update.Set(p => p.Category, product.Category));
        if (fields.PackageSize) updates.Add(update.Set(p => p.PackageSize, product.PackageSize));
        if (fields.Description) updates.Add(update.Set(p => p.Description, product.Description));
        if (fields.Price) updates.Add(update.Set(p => p.Price, product.Price));
        if (fields.IsAvailable) updates.Add(update.Set(p => p.IsAvailable, product.IsAvailable));
        if (fields.AvailableQuantity) updates.Add(update.Set(p => p.AvailableQuantity, product.AvailableQuantity));
        if (fields.DiscountPercent) updates.Add(update.Set(p => p.DiscountPercent, product.DiscountPercent));
        if (fields.OfferLabel) updates.Add(update.Set(p => p.OfferLabel, product.OfferLabel));
        if (fields.Assets)
        {
            updates.Add(update.Set(p => p.FrontImageAssetId, product.FrontImageAssetId));
            updates.Add(update.Set(p => p.BackImageAssetId, product.BackImageAssetId));
            updates.Add(update.Set(p => p.SideImageAssetId, product.SideImageAssetId));
            updates.Add(update.Set(p => p.ModelAssetId, product.ModelAssetId));
        }
        updates.Add(update.Set(p => p.UpdatedAt, product.UpdatedAt));
        return await Collection.FindOneAndUpdateAsync(
            p => p.Id == product.Id && p.ShopId == product.ShopId, update.Combine(updates),
            new FindOneAndUpdateOptions<Product> { ReturnDocument = ReturnDocument.After }, cancellationToken);
    }

    public async Task<bool> DeleteAsync(
        ObjectId productId, ObjectId shopId, CancellationToken cancellationToken = default)
    {
        var result = await Collection.DeleteOneAsync(
            p => p.Id == productId && p.ShopId == shopId, cancellationToken);
        return result.DeletedCount > 0;
    }
}
