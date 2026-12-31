using System.Security.Claims;
using MongoDB.Bson;

namespace ImmersiveIndia.Api.Services.Interfaces;

public sealed record ShopPhotoContent(Stream Content, string ContentType);

public interface IShopPhotoContentService
{
    Task<ShopPhotoContent> OpenAsync(ObjectId assetId, ClaimsPrincipal principal,
        CancellationToken cancellationToken = default);
}
