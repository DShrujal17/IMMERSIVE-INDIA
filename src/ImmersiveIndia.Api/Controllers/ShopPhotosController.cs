using ImmersiveIndia.Api.Authorization;
using ImmersiveIndia.Api.DTOs.Assets;
using ImmersiveIndia.Api.Services.Interfaces;
using Microsoft.AspNetCore.Authorization;
using Microsoft.AspNetCore.Mvc;

namespace ImmersiveIndia.Api.Controllers;

[ApiController]
[Route("api/v1/owner/shop-photos")]
[Authorize(Policy = "Owner")]
[Produces("application/json")]
public sealed class ShopPhotosController(IShopPhotoService photos) : ControllerBase
{
    [HttpPost]
    [Consumes("multipart/form-data")]
    [RequestSizeLimit(26 * 1024 * 1024)]
    [ProducesResponseType(typeof(ShopPhotoUploadResponse), StatusCodes.Status201Created)]
    [ProducesResponseType(typeof(ProblemDetails), StatusCodes.Status400BadRequest)]
    [ProducesResponseType(typeof(ProblemDetails), StatusCodes.Status401Unauthorized)]
    [ProducesResponseType(typeof(ProblemDetails), StatusCodes.Status403Forbidden)]
    [ProducesResponseType(StatusCodes.Status413PayloadTooLarge)]
    [ProducesResponseType(typeof(ProblemDetails), StatusCodes.Status503ServiceUnavailable)]
    public async Task<ActionResult<ShopPhotoUploadResponse>> Upload(
        [FromForm] ShopPhotoUploadRequest request, CancellationToken cancellationToken)
    {
        var result = await photos.UploadAsync(User.GetAuthenticatedUserId(), request.Files, cancellationToken);
        return StatusCode(StatusCodes.Status201Created, result);
    }
}
