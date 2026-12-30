using System.Text.RegularExpressions;
using ImmersiveIndia.Api.Infrastructure.MongoDB;
using ImmersiveIndia.Api.Models;
using ImmersiveIndia.Api.Repositories.Interfaces;
using MongoDB.Bson;
using MongoDB.Driver;

namespace ImmersiveIndia.Api.Repositories.Implementations;

// Read-only queries adapted from the teammate's repository. Product writes and indexes belong to later tasks.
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
}
