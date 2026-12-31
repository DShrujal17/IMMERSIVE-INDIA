using ImmersiveIndia.Api.DTOs.Hotspots;
using ImmersiveIndia.Api.Exceptions;
using ImmersiveIndia.Api.Services.Interfaces;
using Microsoft.AspNetCore.Authorization;
using Microsoft.AspNetCore.Mvc;
using MongoDB.Bson;

namespace ImmersiveIndia.Api.Controllers;

[ApiController]
[Route("api/v1/scenes/{sceneId}/hotspots")]
[Produces("application/json")]
public sealed class HotspotsController(IProduct3dService product3d) : ControllerBase
{
    [HttpGet]
    [AllowAnonymous]
    [ProducesResponseType(typeof(SceneHotspotsResponse), StatusCodes.Status200OK)]
    [ProducesResponseType(typeof(ProblemDetails), StatusCodes.Status404NotFound)]
    [ProducesResponseType(typeof(ProblemDetails), StatusCodes.Status409Conflict)]
    public async Task<ActionResult<SceneHotspotsResponse>> GetHotspots(
        string sceneId, [FromQuery] int? version = null, CancellationToken cancellationToken = default)
    {
        if (!ObjectId.TryParse(sceneId, out var id))
        {
            throw new BadRequestAppException("Invalid sceneId.");
        }

        return Ok(await product3d.GetSceneHotspotsAsync(id, version, User, cancellationToken));
    }
}
