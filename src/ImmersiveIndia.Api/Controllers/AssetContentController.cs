using ImmersiveIndia.Api.Exceptions;
using ImmersiveIndia.Api.Services.Interfaces;
using Microsoft.AspNetCore.Authorization;
using Microsoft.AspNetCore.Mvc;
using MongoDB.Bson;

namespace ImmersiveIndia.Api.Controllers;

[ApiController]
[Route("api/v1/assets")]
public sealed class AssetContentController(IShopPhotoContentService photos) : ControllerBase
{
    [HttpGet("{assetId}/content")]
    [AllowAnonymous]
    [Produces("image/jpeg", "image/png")]
    [ProducesResponseType(typeof(FileStreamResult), StatusCodes.Status200OK)]
    [ProducesResponseType(typeof(ProblemDetails), StatusCodes.Status400BadRequest)]
    [ProducesResponseType(typeof(ProblemDetails), StatusCodes.Status404NotFound)]
    [ProducesResponseType(typeof(ProblemDetails), StatusCodes.Status503ServiceUnavailable)]
    public async Task<IActionResult> GetShopPhoto(
        string assetId, CancellationToken cancellationToken)
    {
        if (!ObjectId.TryParse(assetId, out var id))
        {
            throw new BadRequestAppException("Invalid assetId.");
        }

        var content = await photos.OpenAsync(id, User, cancellationToken);
        Response.Headers.CacheControl = "no-store";
        Response.Headers["X-Content-Type-Options"] = "nosniff";
        return File(content.Content, content.ContentType);
    }
}
