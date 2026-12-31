using ImmersiveIndia.Api.Authorization;
using ImmersiveIndia.Api.DTOs.Scenes;
using ImmersiveIndia.Api.Exceptions;
using ImmersiveIndia.Api.Services.Interfaces;
using Microsoft.AspNetCore.Authorization;
using Microsoft.AspNetCore.Mvc;
using MongoDB.Bson;

namespace ImmersiveIndia.Api.Controllers;

[ApiController]
[Route("api/v1/admin")]
[Authorize(Policy = "Admin")]
[Produces("application/json")]
public sealed class AdminScenesController(IAdminSceneService scenes) : ControllerBase
{
    [HttpPost("shop-requests/{requestId}/reconstruct")]
    [ProducesResponseType(typeof(ShopSceneResponse), StatusCodes.Status200OK)]
    [ProducesResponseType(typeof(ProblemDetails), StatusCodes.Status409Conflict)]
    public async Task<ActionResult<ShopSceneResponse>> ReconstructRequest(
        string requestId, CancellationToken cancellationToken)
    {
        if (!ObjectId.TryParse(requestId, out var id))
        {
            throw new BadRequestAppException("Invalid requestId.");
        }

        return Ok(await scenes.ReconstructRequestSceneAsync(id, User.GetAuthenticatedUserId(), cancellationToken));
    }

    [HttpPost("shop-requests/{requestId}/assets")]
    [Consumes("multipart/form-data")]
    [RequestSizeLimit(55 * 1024 * 1024)]
    [ProducesResponseType(typeof(ShopSceneResponse), StatusCodes.Status200OK)]
    [ProducesResponseType(typeof(ProblemDetails), StatusCodes.Status409Conflict)]
    public async Task<ActionResult<ShopSceneResponse>> UploadRequestGlb(
        string requestId, IFormFile file, CancellationToken cancellationToken)
    {
        if (!ObjectId.TryParse(requestId, out var id))
        {
            throw new BadRequestAppException("Invalid requestId.");
        }

        return Ok(await scenes.UploadRequestGlbAsync(id, User.GetAuthenticatedUserId(), file, cancellationToken));
    }

    [HttpGet("shop-requests/{requestId}/scene")]
    [ProducesResponseType(typeof(ShopSceneResponse), StatusCodes.Status200OK)]
    [ProducesResponseType(typeof(ProblemDetails), StatusCodes.Status404NotFound)]
    public async Task<ActionResult<ShopSceneResponse>> GetRequestScene(
        string requestId, CancellationToken cancellationToken)
    {
        if (!ObjectId.TryParse(requestId, out var id))
        {
            throw new BadRequestAppException("Invalid requestId.");
        }

        return Ok(await scenes.GetRequestSceneAsync(id, cancellationToken));
    }

    [HttpPost("shops/{shopId}/reconstruct")]
    [ProducesResponseType(typeof(ShopSceneResponse), StatusCodes.Status200OK)]
    [ProducesResponseType(typeof(ProblemDetails), StatusCodes.Status400BadRequest)]
    [ProducesResponseType(typeof(ProblemDetails), StatusCodes.Status404NotFound)]
    [ProducesResponseType(typeof(ProblemDetails), StatusCodes.Status503ServiceUnavailable)]
    public async Task<ActionResult<ShopSceneResponse>> Reconstruct(
        string shopId, CancellationToken cancellationToken)
    {
        if (!ObjectId.TryParse(shopId, out var id))
        {
            throw new BadRequestAppException("Invalid shopId.");
        }

        return Ok(await scenes.ReconstructShopSceneAsync(id, User.GetAuthenticatedUserId(), cancellationToken));
    }

    [HttpPost("shops/{shopId}/assets")]
    [Consumes("multipart/form-data")]
    [RequestSizeLimit(55 * 1024 * 1024)]
    [ProducesResponseType(typeof(ShopSceneResponse), StatusCodes.Status200OK)]
    [ProducesResponseType(typeof(ProblemDetails), StatusCodes.Status400BadRequest)]
    [ProducesResponseType(typeof(ProblemDetails), StatusCodes.Status404NotFound)]
    public async Task<ActionResult<ShopSceneResponse>> UploadGlb(
        string shopId, IFormFile file, CancellationToken cancellationToken)
    {
        if (!ObjectId.TryParse(shopId, out var id))
        {
            throw new BadRequestAppException("Invalid shopId.");
        }

        return Ok(await scenes.UploadShopGlbAsync(id, User.GetAuthenticatedUserId(), file, cancellationToken));
    }

    [HttpPost("shops/{shopId}/publish")]
    [ProducesResponseType(typeof(PublishShopResponse), StatusCodes.Status200OK)]
    [ProducesResponseType(typeof(ProblemDetails), StatusCodes.Status409Conflict)]
    public async Task<ActionResult<PublishShopResponse>> Publish(
        string shopId, CancellationToken cancellationToken)
    {
        if (!ObjectId.TryParse(shopId, out var id))
        {
            throw new BadRequestAppException("Invalid shopId.");
        }

        return Ok(await scenes.PublishShopAsync(id, User.GetAuthenticatedUserId(), publish: true, cancellationToken));
    }

    [HttpPost("shops/{shopId}/unpublish")]
    [ProducesResponseType(typeof(PublishShopResponse), StatusCodes.Status200OK)]
    public async Task<ActionResult<PublishShopResponse>> Unpublish(
        string shopId, CancellationToken cancellationToken)
    {
        if (!ObjectId.TryParse(shopId, out var id))
        {
            throw new BadRequestAppException("Invalid shopId.");
        }

        return Ok(await scenes.PublishShopAsync(id, User.GetAuthenticatedUserId(), publish: false, cancellationToken));
    }
}
