using ImmersiveIndia.Api.DTOs.Products;
using MongoDB.Bson;

namespace ImmersiveIndia.Api.Services.Interfaces;

public interface IProductCatalogueService
{
    Task<ProductListResponse> GetCatalogueAsync(
        ObjectId shopId, ProductCatalogueQuery query, CancellationToken cancellationToken = default);

    Task<ProductResponse> GetProductByIdAsync(
        ObjectId shopId, ObjectId productId, CancellationToken cancellationToken = default);
}
