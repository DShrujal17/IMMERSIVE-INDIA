using ImmersiveIndia.Api.Authorization;
using ImmersiveIndia.Api.DTOs.Products;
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
public sealed class OwnerProductsController(IOwnerProductService products) : ControllerBase
{
    [HttpPost("shops/{shopId}/products")]
    [ProducesResponseType(typeof(ProductResponse), StatusCodes.Status201Created)]
    [ProducesResponseType(typeof(ProblemDetails), StatusCodes.Status400BadRequest)]
    [ProducesResponseType(typeof(ProblemDetails), StatusCodes.Status401Unauthorized)]
    [ProducesResponseType(typeof(ProblemDetails), StatusCodes.Status403Forbidden)]
    [ProducesResponseType(typeof(ProblemDetails), StatusCodes.Status404NotFound)]
    [ProducesResponseType(typeof(ProblemDetails), StatusCodes.Status503ServiceUnavailable)]
    public async Task<ActionResult<ProductResponse>> Create(string shopId, CreateProductRequest request,
        CancellationToken cancellationToken)
    {
        var result = await products.CreateAsync(User.GetAuthenticatedUserId(), ParseId(shopId, "shopId"),
            request, cancellationToken);
        return CreatedAtAction(nameof(Get), new { productId = result.Id }, result);
    }

    [HttpGet("shops/{shopId}/products")]
    [ProducesResponseType(typeof(ProductListResponse), StatusCodes.Status200OK)]
    [ProducesResponseType(typeof(ProblemDetails), StatusCodes.Status400BadRequest)]
    [ProducesResponseType(typeof(ProblemDetails), StatusCodes.Status401Unauthorized)]
    [ProducesResponseType(typeof(ProblemDetails), StatusCodes.Status403Forbidden)]
    [ProducesResponseType(typeof(ProblemDetails), StatusCodes.Status404NotFound)]
    [ProducesResponseType(typeof(ProblemDetails), StatusCodes.Status503ServiceUnavailable)]
    public async Task<ActionResult<ProductListResponse>> List(string shopId, [FromQuery] int page = 1,
        [FromQuery] int pageSize = 20, CancellationToken cancellationToken = default) =>
        Ok(await products.ListAsync(User.GetAuthenticatedUserId(), ParseId(shopId, "shopId"),
            page, pageSize, cancellationToken));

    [HttpGet("products/{productId}")]
    [ProducesResponseType(typeof(ProductResponse), StatusCodes.Status200OK)]
    [ProducesResponseType(typeof(ProblemDetails), StatusCodes.Status400BadRequest)]
    [ProducesResponseType(typeof(ProblemDetails), StatusCodes.Status401Unauthorized)]
    [ProducesResponseType(typeof(ProblemDetails), StatusCodes.Status403Forbidden)]
    [ProducesResponseType(typeof(ProblemDetails), StatusCodes.Status404NotFound)]
    [ProducesResponseType(typeof(ProblemDetails), StatusCodes.Status503ServiceUnavailable)]
    public async Task<ActionResult<ProductResponse>> Get(string productId, CancellationToken cancellationToken) =>
        Ok(await products.GetAsync(User.GetAuthenticatedUserId(), ParseId(productId, "productId"), cancellationToken));

    [HttpPatch("products/{productId}")]
    [ProducesResponseType(typeof(ProductResponse), StatusCodes.Status200OK)]
    [ProducesResponseType(typeof(ProblemDetails), StatusCodes.Status400BadRequest)]
    [ProducesResponseType(typeof(ProblemDetails), StatusCodes.Status401Unauthorized)]
    [ProducesResponseType(typeof(ProblemDetails), StatusCodes.Status403Forbidden)]
    [ProducesResponseType(typeof(ProblemDetails), StatusCodes.Status404NotFound)]
    [ProducesResponseType(typeof(ProblemDetails), StatusCodes.Status503ServiceUnavailable)]
    public async Task<ActionResult<ProductResponse>> Update(string productId, UpdateProductRequest request,
        CancellationToken cancellationToken) =>
        Ok(await products.UpdateAsync(User.GetAuthenticatedUserId(), ParseId(productId, "productId"),
            request, cancellationToken));

    private static ObjectId ParseId(string value, string field) =>
        ObjectId.TryParse(value, out var id) ? id : throw new BadRequestAppException($"Invalid {field}.");
}
