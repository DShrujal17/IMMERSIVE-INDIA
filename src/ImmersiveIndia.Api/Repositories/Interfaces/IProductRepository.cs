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
    Task<Product?> GetByIdAsync(ObjectId productId, CancellationToken cancellationToken = default);
    Task<IReadOnlyList<Product>> GetByIdsAsync(IReadOnlyList<ObjectId> ids, CancellationToken cancellationToken = default);
    Task InsertAsync(Product product, CancellationToken cancellationToken = default);
    Task<Product?> UpdateAsync(Product product, UpdateProductFields fields, CancellationToken cancellationToken = default);
    Task<bool> DeleteAsync(ObjectId productId, ObjectId shopId, CancellationToken cancellationToken = default);
}

public sealed record UpdateProductFields(
    bool Name,
    bool Brand,
    bool Category,
    bool PackageSize,
    bool Description,
    bool Price,
    bool IsAvailable,
    bool AvailableQuantity = false,
    bool DiscountPercent = false,
    bool OfferLabel = false,
    bool Assets = false);
