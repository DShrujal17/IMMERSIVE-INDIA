using ImmersiveIndia.Api.Models;
using MongoDB.Bson;

namespace ImmersiveIndia.Api.Repositories.Interfaces;

public interface IProductRepository
{
    Task<(IReadOnlyList<Product> Items, long TotalCount)> GetByShopIdAsync(
        ObjectId shopId, string? search, string? normalizedCategory,
        int page, int pageSize, CancellationToken cancellationToken = default);

    Task<Product?> GetByIdAndShopIdAsync(
        ObjectId productId, ObjectId shopId, CancellationToken cancellationToken = default);
}
