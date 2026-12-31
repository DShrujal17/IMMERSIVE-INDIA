using ImmersiveIndia.Api.DTOs.ShopRequests;
using ImmersiveIndia.Api.Authorization;
using ImmersiveIndia.Api.Exceptions;
using ImmersiveIndia.Api.Services.Interfaces;
using Microsoft.AspNetCore.Authorization;
using Microsoft.AspNetCore.Mvc;
using MongoDB.Bson;

namespace ImmersiveIndia.Api.Controllers;

[ApiController]
[Route("api/v1/admin/shop-requests")]
[Authorize(Policy = "Admin")]
[Produces("application/json")]
public sealed class AdminShopRequestsController(IAdminShopRequestService requests) : ControllerBase
{
    [HttpGet]
    [ProducesResponseType(typeof(AdminShopRequestListResponse), StatusCodes.Status200OK)]
    [ProducesResponseType(typeof(ProblemDetails), StatusCodes.Status400BadRequest)]
    [ProducesResponseType(typeof(ProblemDetails), StatusCodes.Status401Unauthorized)]
    [ProducesResponseType(typeof(ProblemDetails), StatusCodes.Status403Forbidden)]
    [ProducesResponseType(typeof(ProblemDetails), StatusCodes.Status503ServiceUnavailable)]
    public async Task<ActionResult<AdminShopRequestListResponse>> GetQueue(
        [FromQuery] string? status = null,
        [FromQuery] int page = 1,
        [FromQuery] int pageSize = 20,
        CancellationToken cancellationToken = default) =>
        Ok(await requests.GetQueueAsync(status, page, pageSize, cancellationToken));

    [HttpGet("{requestId}")]
    [ProducesResponseType(typeof(AdminShopRequestDetailResponse), StatusCodes.Status200OK)]
    [ProducesResponseType(typeof(ProblemDetails), StatusCodes.Status400BadRequest)]
    [ProducesResponseType(typeof(ProblemDetails), StatusCodes.Status401Unauthorized)]
    [ProducesResponseType(typeof(ProblemDetails), StatusCodes.Status403Forbidden)]
    [ProducesResponseType(typeof(ProblemDetails), StatusCodes.Status404NotFound)]
    [ProducesResponseType(typeof(ProblemDetails), StatusCodes.Status503ServiceUnavailable)]
    public async Task<ActionResult<AdminShopRequestDetailResponse>> GetById(
        string requestId, CancellationToken cancellationToken)
    {
        if (!ObjectId.TryParse(requestId, out var id))
        {
            throw new BadRequestAppException("Invalid requestId.");
        }

        return Ok(await requests.GetByIdAsync(id, cancellationToken));
    }

    [HttpPost("{requestId}/accept")]
    public async Task<ActionResult<AdminShopRequestDetailResponse>> Accept(string requestId, CancellationToken cancellationToken)
    {
        if (!ObjectId.TryParse(requestId, out var id)) throw new BadRequestAppException("Invalid requestId.");
        return Ok(await requests.AcceptAsync(id, User.GetAuthenticatedUserId(), cancellationToken));
    }

    [HttpPost("{requestId}/assign")]
    public async Task<ActionResult<AdminShopRequestDetailResponse>> Assign(string requestId, CancellationToken cancellationToken)
    {
        if (!ObjectId.TryParse(requestId, out var id)) throw new BadRequestAppException("Invalid requestId.");
        return Ok(await requests.AssignAsync(id, User.GetAuthenticatedUserId(), cancellationToken));
    }

    [HttpPost("{requestId}/approve")]
    public async Task<ActionResult<AdminShopRequestDetailResponse>> Approve(string requestId, CancellationToken cancellationToken)
    {
        if (!ObjectId.TryParse(requestId, out var id)) throw new BadRequestAppException("Invalid requestId.");
        return Ok(await requests.ApproveAsync(id, User.GetAuthenticatedUserId(), cancellationToken));
    }

    [HttpPost("{requestId}/reject")]
    public async Task<ActionResult<AdminShopRequestDetailResponse>> Reject(string requestId, RejectShopRequestInput input, CancellationToken cancellationToken)
    {
        if (!ObjectId.TryParse(requestId, out var id)) throw new BadRequestAppException("Invalid requestId.");
        return Ok(await requests.RejectAsync(id, User.GetAuthenticatedUserId(), input.Reason, cancellationToken));
    }
}
