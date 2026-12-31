using ImmersiveIndia.Api.DTOs.Assets;
using MongoDB.Bson;

namespace ImmersiveIndia.Api.Services.Interfaces;

public interface IShopPhotoService
{
    Task<ShopPhotoUploadResponse> UploadAsync(ObjectId ownerId, IReadOnlyList<IFormFile> files,
        CancellationToken cancellationToken = default);
}
