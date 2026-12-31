using System.Security.Claims;
using ImmersiveIndia.Api.DTOs.Hotspots;
using MongoDB.Bson;

namespace ImmersiveIndia.Api.Services.Interfaces;

public interface IProduct3dService
{
    Task<HotspotItemResponse> PlaceOrUpdateProduct3dAsync(
        ObjectId ownerId,
        ObjectId shopId,
        PlaceProduct3dForm form,
        CancellationToken cancellationToken = default);

    Task DeleteProductAsync(
        ObjectId ownerId,
        ObjectId productId,
        CancellationToken cancellationToken = default);

    Task DeleteHotspotAsync(
        ObjectId ownerId,
        ObjectId hotspotId,
        CancellationToken cancellationToken = default);

    Task<SceneHotspotsResponse> GetSceneHotspotsAsync(
        ObjectId sceneId,
        int? version,
        ClaimsPrincipal principal,
        CancellationToken cancellationToken = default);
}
