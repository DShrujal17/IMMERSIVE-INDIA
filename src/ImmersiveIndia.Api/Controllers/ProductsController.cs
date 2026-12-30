using ImmersiveIndia.Api.DTOs.Products;
using ImmersiveIndia.Api.Exceptions;
using ImmersiveIndia.Api.Services.Interfaces;
using Microsoft.AspNetCore.Authorization;
using Microsoft.AspNetCore.Mvc;
using MongoDB.Bson;

namespace ImmersiveIndia.Api.Controllers;

// Catalogue routes adapted from the teammate's controller; management routes belong to API-11.
[ApiController]
[Route("api/v1/shops/{shopId}/products")]
[Authorize]
[Produces("application/json")]
public sealed class ProductsController(IProductCatalogueService catalogue) : ControllerBase
{
    [HttpGet]
    [ProducesResponseType(typeof(ProductListResponse), StatusCodes.Status200OK)]
    [ProducesResponseType(typeof(ProblemDetails), StatusCodes.Status400BadRequest)]
    [ProducesResponseType(typeof(ProblemDetails), StatusCodes.Status401Unauthorized)]
    [ProducesResponseType(typeof(ProblemDetails), StatusCodes.Status404NotFound)]
    [ProducesResponseType(typeof(ProblemDetails), StatusCodes.Status503ServiceUnavailable)]
    public async Task<ActionResult<ProductListResponse>> GetCatalogue(
        string shopId,
        [FromQuery] string? search = null,
        [FromQuery] string? category = null,
        [FromQuery] int page = 1,
        [FromQuery] int pageSize = 10,
        CancellationToken cancellationToken = default)
    {
        var query = new ProductCatalogueQuery
        {
            Search = search,
            Category = category,
            Page = page,
            PageSize = pageSize
        };
        return Ok(await catalogue.GetCatalogueAsync(ParseId(shopId, "shopId"), query, cancellationToken));
    }

    [HttpGet("{productId}")]
    [ProducesResponseType(typeof(ProductResponse), StatusCodes.Status200OK)]
    [ProducesResponseType(typeof(ProblemDetails), StatusCodes.Status400BadRequest)]
    [ProducesResponseType(typeof(ProblemDetails), StatusCodes.Status401Unauthorized)]
    [ProducesResponseType(typeof(ProblemDetails), StatusCodes.Status404NotFound)]
    [ProducesResponseType(typeof(ProblemDetails), StatusCodes.Status503ServiceUnavailable)]
    public async Task<ActionResult<ProductResponse>> GetProductById(
        string shopId, string productId, CancellationToken cancellationToken) =>
        Ok(await catalogue.GetProductByIdAsync(
            ParseId(shopId, "shopId"), ParseId(productId, "productId"), cancellationToken));

    private static ObjectId ParseId(string value, string fieldName) =>
        ObjectId.TryParse(value, out var parsed)
            ? parsed
            : throw new BadRequestAppException($"Invalid {fieldName}.");
}
