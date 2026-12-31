using ImmersiveIndia.Api.Models;
using MongoDB.Bson;

namespace ImmersiveIndia.Api.Repositories.Interfaces;

public interface ISceneRepository
{
    Task<Scene?> GetByShopIdAsync(ObjectId shopId, CancellationToken cancellationToken = default);
    Task<Scene?> GetByShopRequestIdAsync(ObjectId shopRequestId, CancellationToken cancellationToken = default);
    Task<Scene?> GetByIdAsync(ObjectId sceneId, CancellationToken cancellationToken = default);
    Task InsertAsync(Scene scene, CancellationToken cancellationToken = default);
    Task ReplaceAsync(Scene scene, CancellationToken cancellationToken = default);
}
