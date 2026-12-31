using ImmersiveIndia.Api.Authorization;
using ImmersiveIndia.Api.DTOs.ShopRequests;
using ImmersiveIndia.Api.Exceptions;
using ImmersiveIndia.Api.Services.Interfaces;
using Microsoft.AspNetCore.Authorization;
using Microsoft.AspNetCore.Mvc;
using MongoDB.Bson;

namespace ImmersiveIndia.Api.Controllers;

[ApiController]
[Route("api/v1/owner/shop-requests")]
[Authorize(Policy = "Owner")]
[Produces("application/json")]
public sealed class ShopRequestsController(IShopRequestService requests) : ControllerBase
{
    [HttpPost]
    [ProducesResponseType(typeof(ShopRequestResponse), StatusCodes.Status201Created)]
    [ProducesResponseType(typeof(ProblemDetails), StatusCodes.Status400BadRequest)]
    [ProducesResponseType(typeof(ProblemDetails), StatusCodes.Status401Unauthorized)]
    [ProducesResponseType(typeof(ProblemDetails), StatusCodes.Status403Forbidden)]
    [ProducesResponseType(typeof(ProblemDetails), StatusCodes.Status503ServiceUnavailable)]
    public async Task<ActionResult<ShopRequestResponse>> Create(
        ShopRequestInput input, CancellationToken cancellationToken)
    {
        var response = await requests.CreateAsync(User.GetAuthenticatedUserId(), input, cancellationToken);
        return StatusCode(StatusCodes.Status201Created, response);
    }

    [HttpGet]
    [ProducesResponseType(typeof(ShopRequestListResponse), StatusCodes.Status200OK)]
    [ProducesResponseType(typeof(ProblemDetails), StatusCodes.Status401Unauthorized)]
    [ProducesResponseType(typeof(ProblemDetails), StatusCodes.Status403Forbidden)]
    [ProducesResponseType(typeof(ProblemDetails), StatusCodes.Status503ServiceUnavailable)]
    public async Task<ActionResult<ShopRequestListResponse>> GetMine(CancellationToken cancellationToken) =>
        Ok(await requests.GetMineAsync(User.GetAuthenticatedUserId(), cancellationToken));

    [HttpGet("{requestId}")]
    [ProducesResponseType(typeof(ShopRequestResponse), StatusCodes.Status200OK)]
    [ProducesResponseType(typeof(ProblemDetails), StatusCodes.Status400BadRequest)]
    [ProducesResponseType(typeof(ProblemDetails), StatusCodes.Status401Unauthorized)]
    [ProducesResponseType(typeof(ProblemDetails), StatusCodes.Status403Forbidden)]
    [ProducesResponseType(typeof(ProblemDetails), StatusCodes.Status404NotFound)]
    [ProducesResponseType(typeof(ProblemDetails), StatusCodes.Status503ServiceUnavailable)]
    public async Task<ActionResult<ShopRequestResponse>> GetMineById(
        string requestId, CancellationToken cancellationToken) =>
        Ok(await requests.GetMineByIdAsync(User.GetAuthenticatedUserId(),
            ParseId(requestId), cancellationToken));

    [HttpPut("{requestId}/resubmit")]
    [ProducesResponseType(typeof(ShopRequestResponse), StatusCodes.Status200OK)]
    [ProducesResponseType(typeof(ProblemDetails), StatusCodes.Status400BadRequest)]
    [ProducesResponseType(typeof(ProblemDetails), StatusCodes.Status401Unauthorized)]
    [ProducesResponseType(typeof(ProblemDetails), StatusCodes.Status403Forbidden)]
    [ProducesResponseType(typeof(ProblemDetails), StatusCodes.Status404NotFound)]
    [ProducesResponseType(typeof(ProblemDetails), StatusCodes.Status409Conflict)]
    [ProducesResponseType(typeof(ProblemDetails), StatusCodes.Status503ServiceUnavailable)]
    public async Task<ActionResult<ShopRequestResponse>> Resubmit(
        string requestId, ShopRequestInput input, CancellationToken cancellationToken) =>
        Ok(await requests.ResubmitAsync(User.GetAuthenticatedUserId(),
            ParseId(requestId), input, cancellationToken));

    private static ObjectId ParseId(string value) =>
        ObjectId.TryParse(value, out var id)
            ? id
            : throw new BadRequestAppException("Invalid requestId.");
}
