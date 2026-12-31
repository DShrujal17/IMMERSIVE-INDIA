using ImmersiveIndia.Api.Authorization;
using ImmersiveIndia.Api.DTOs.Shops;
using ImmersiveIndia.Api.Exceptions;
using ImmersiveIndia.Api.Services.Interfaces;
using Microsoft.AspNetCore.Authorization;
using Microsoft.AspNetCore.Mvc;
using MongoDB.Bson;

namespace ImmersiveIndia.Api.Controllers;

// Four retrieval routes adapted from the teammate's controller.
[ApiController]
[Route("api/v1")]
[Produces("application/json")]
public sealed class ShopsController(IShopService shops) : ControllerBase
{
    [HttpGet("shops")]
    [AllowAnonymous]
    [ProducesResponseType(typeof(ShopListResponse<ShopPublicResponse>), StatusCodes.Status200OK)]
    [ProducesResponseType(typeof(ProblemDetails), StatusCodes.Status503ServiceUnavailable)]
    public async Task<ActionResult<ShopListResponse<ShopPublicResponse>>> GetPublicShops(
        CancellationToken cancellationToken) =>
        Ok(await shops.GetPublicShopsAsync(cancellationToken));

    [HttpGet("shops/{shopId}")]
    [AllowAnonymous]
    [ProducesResponseType(typeof(ShopPublicResponse), StatusCodes.Status200OK)]
    [ProducesResponseType(typeof(ProblemDetails), StatusCodes.Status400BadRequest)]
    [ProducesResponseType(typeof(ProblemDetails), StatusCodes.Status404NotFound)]
    [ProducesResponseType(typeof(ProblemDetails), StatusCodes.Status503ServiceUnavailable)]
    public async Task<ActionResult<ShopPublicResponse>> GetPublicShopById(
        string shopId, CancellationToken cancellationToken) =>
        Ok(await shops.GetPublicShopByIdAsync(ParseShopId(shopId), cancellationToken));

    [HttpGet("owner/shops")]
    [Authorize(Policy = "Owner")]
    [ProducesResponseType(typeof(ShopListResponse<ShopOwnerResponse>), StatusCodes.Status200OK)]
    [ProducesResponseType(typeof(ProblemDetails), StatusCodes.Status401Unauthorized)]
    [ProducesResponseType(typeof(ProblemDetails), StatusCodes.Status403Forbidden)]
    [ProducesResponseType(typeof(ProblemDetails), StatusCodes.Status503ServiceUnavailable)]
    public async Task<ActionResult<ShopListResponse<ShopOwnerResponse>>> GetOwnerShops(
        CancellationToken cancellationToken) =>
        Ok(await shops.GetOwnerShopsAsync(User.GetAuthenticatedUserId(), cancellationToken));

    [HttpGet("owner/shops/{shopId}")]
    [Authorize(Policy = "Owner")]
    [ProducesResponseType(typeof(ShopOwnerResponse), StatusCodes.Status200OK)]
    [ProducesResponseType(typeof(ProblemDetails), StatusCodes.Status400BadRequest)]
    [ProducesResponseType(typeof(ProblemDetails), StatusCodes.Status401Unauthorized)]
    [ProducesResponseType(typeof(ProblemDetails), StatusCodes.Status403Forbidden)]
    [ProducesResponseType(typeof(ProblemDetails), StatusCodes.Status404NotFound)]
    [ProducesResponseType(typeof(ProblemDetails), StatusCodes.Status503ServiceUnavailable)]
    public async Task<ActionResult<ShopOwnerResponse>> GetOwnerShopById(
        string shopId, CancellationToken cancellationToken) =>
        Ok(await shops.GetOwnerShopByIdAsync(
            User.GetAuthenticatedUserId(), ParseShopId(shopId), cancellationToken));

    private static ObjectId ParseShopId(string shopId) =>
        ObjectId.TryParse(shopId, out var parsed)
            ? parsed
            : throw new BadRequestAppException("Invalid shopId.");
}
