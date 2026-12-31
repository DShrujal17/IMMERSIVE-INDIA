using ImmersiveIndia.Api.Models;
using MongoDB.Bson;

namespace ImmersiveIndia.Api.Repositories.Interfaces;

public interface IHotspotRepository
{
    Task<IReadOnlyList<Hotspot>> GetBySceneVersionAsync(ObjectId sceneId, int sceneVersion, CancellationToken cancellationToken = default);
    Task<Hotspot?> GetByIdAsync(ObjectId hotspotId, CancellationToken cancellationToken = default);
    Task<Hotspot?> GetBySlotAsync(ObjectId sceneId, int sceneVersion, string slotId, CancellationToken cancellationToken = default);
    Task InsertAsync(Hotspot hotspot, CancellationToken cancellationToken = default);
    Task ReplaceAsync(Hotspot hotspot, CancellationToken cancellationToken = default);
    Task<bool> DeleteAsync(ObjectId hotspotId, CancellationToken cancellationToken = default);
    Task DeleteByProductIdAsync(ObjectId productId, CancellationToken cancellationToken = default);
}
