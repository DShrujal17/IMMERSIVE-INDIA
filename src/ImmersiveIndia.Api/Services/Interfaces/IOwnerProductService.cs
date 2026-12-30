using ImmersiveIndia.Api.DTOs.Products;
using MongoDB.Bson;

namespace ImmersiveIndia.Api.Services.Interfaces;

public interface IOwnerProductService
{
    Task<ProductResponse> CreateAsync(ObjectId ownerId, ObjectId shopId, CreateProductRequest request, CancellationToken cancellationToken = default);
    Task<ProductListResponse> ListAsync(ObjectId ownerId, ObjectId shopId, int page, int pageSize, CancellationToken cancellationToken = default);
    Task<ProductResponse> GetAsync(ObjectId ownerId, ObjectId productId, CancellationToken cancellationToken = default);
    Task<ProductResponse> UpdateAsync(ObjectId ownerId, ObjectId productId, UpdateProductRequest request, CancellationToken cancellationToken = default);
}
