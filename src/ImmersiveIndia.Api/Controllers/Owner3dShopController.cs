using ImmersiveIndia.Api.Authorization;
using ImmersiveIndia.Api.DTOs.Hotspots;
using ImmersiveIndia.Api.Exceptions;
using ImmersiveIndia.Api.Services.Interfaces;
using Microsoft.AspNetCore.Authorization;
using Microsoft.AspNetCore.Mvc;
using MongoDB.Bson;

namespace ImmersiveIndia.Api.Controllers;

[ApiController]
[Route("api/v1/owner")]
[Authorize(Policy = "Owner")]
[Produces("application/json")]
public sealed class Owner3dShopController(IProduct3dService product3d) : ControllerBase
{
    [HttpPost("shops/{shopId}/products-3d")]
    [Consumes("multipart/form-data")]
    [RequestSizeLimit(20 * 1024 * 1024)]
    [ProducesResponseType(typeof(HotspotItemResponse), StatusCodes.Status200OK)]
    [ProducesResponseType(typeof(ProblemDetails), StatusCodes.Status400BadRequest)]
    [ProducesResponseType(typeof(ProblemDetails), StatusCodes.Status409Conflict)]
    public async Task<ActionResult<HotspotItemResponse>> PlaceOrUpdateProduct3d(
        string shopId, [FromForm] PlaceProduct3dForm form, CancellationToken cancellationToken)
    {
        if (!ObjectId.TryParse(shopId, out var id))
        {
            throw new BadRequestAppException("Invalid shopId.");
        }

        return Ok(await product3d.PlaceOrUpdateProduct3dAsync(
            User.GetAuthenticatedUserId(), id, form, cancellationToken));
    }

    [HttpDelete("products/{productId}")]
    [ProducesResponseType(StatusCodes.Status204NoContent)]
    public async Task<IActionResult> DeleteProduct(string productId, CancellationToken cancellationToken)
    {
        if (!ObjectId.TryParse(productId, out var id))
        {
            throw new BadRequestAppException("Invalid productId.");
        }

        await product3d.DeleteProductAsync(User.GetAuthenticatedUserId(), id, cancellationToken);
        return NoContent();
    }

    [HttpDelete("hotspots/{hotspotId}")]
    [ProducesResponseType(StatusCodes.Status204NoContent)]
    public async Task<IActionResult> DeleteHotspot(string hotspotId, CancellationToken cancellationToken)
    {
        if (!ObjectId.TryParse(hotspotId, out var id))
        {
            throw new BadRequestAppException("Invalid hotspotId.");
        }

        await product3d.DeleteHotspotAsync(User.GetAuthenticatedUserId(), id, cancellationToken);
        return NoContent();
    }
}
