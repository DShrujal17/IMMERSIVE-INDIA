using ImmersiveIndia.Api.DTOs.Scenes;
using ImmersiveIndia.Api.Exceptions;
using ImmersiveIndia.Api.Services.Interfaces;
using Microsoft.AspNetCore.Authorization;
using Microsoft.AspNetCore.Mvc;
using MongoDB.Bson;

namespace ImmersiveIndia.Api.Controllers;

[ApiController]
[Route("api/v1/shops/{shopId}/scenes")]
[Produces("application/json")]
public sealed class ScenesController(IAdminSceneService scenes) : ControllerBase
{
    [HttpGet]
    [AllowAnonymous]
    [ProducesResponseType(typeof(ShopSceneResponse), StatusCodes.Status200OK)]
    [ProducesResponseType(typeof(ProblemDetails), StatusCodes.Status404NotFound)]
    public async Task<ActionResult<ShopSceneResponse>> GetShopScene(
        string shopId, CancellationToken cancellationToken)
    {
        if (!ObjectId.TryParse(shopId, out var id))
        {
            throw new BadRequestAppException("Invalid shopId.");
        }

        return Ok(await scenes.GetShopSceneAsync(id, User, cancellationToken));
    }
}
