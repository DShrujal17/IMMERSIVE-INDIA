using System.Security.Claims;
using ImmersiveIndia.Api.DTOs.Scenes;
using MongoDB.Bson;

namespace ImmersiveIndia.Api.Services.Interfaces;

public interface IAdminSceneService
{
    Task<ShopSceneResponse> ReconstructRequestSceneAsync(ObjectId requestId, ObjectId adminId, CancellationToken cancellationToken = default);
    Task<ShopSceneResponse> UploadRequestGlbAsync(ObjectId requestId, ObjectId adminId, IFormFile file, CancellationToken cancellationToken = default);
    Task<ShopSceneResponse> GetRequestSceneAsync(ObjectId requestId, CancellationToken cancellationToken = default);
    Task<ShopSceneResponse> ReconstructShopSceneAsync(ObjectId shopId, ObjectId adminId, CancellationToken cancellationToken = default);
    Task<ShopSceneResponse> UploadShopGlbAsync(ObjectId shopId, ObjectId adminId, IFormFile file, CancellationToken cancellationToken = default);
    Task<PublishShopResponse> PublishShopAsync(ObjectId shopId, ObjectId adminId, bool publish, CancellationToken cancellationToken = default);
    Task<ShopSceneResponse> GetShopSceneAsync(ObjectId shopId, ClaimsPrincipal principal, CancellationToken cancellationToken = default);
}
