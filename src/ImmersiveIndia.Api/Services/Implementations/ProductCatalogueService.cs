using System.Globalization;
using ImmersiveIndia.Api.DTOs.Products;
using ImmersiveIndia.Api.Exceptions;
using ImmersiveIndia.Api.Models;
using ImmersiveIndia.Api.Repositories.Interfaces;
using ImmersiveIndia.Api.Services.Interfaces;
using MongoDB.Bson;

namespace ImmersiveIndia.Api.Services.Implementations;

// Catalogue reads adapted from the teammate's product service, with V3 access for any authenticated role.
public sealed class ProductCatalogueService(IProductRepository products, IShopRepository shops)
    : IProductCatalogueService
{
    private const int MaxPageSize = 100;

    public async Task<ProductListResponse> GetCatalogueAsync(
        ObjectId shopId, ProductCatalogueQuery query, CancellationToken cancellationToken = default)
    {
        if (query.Page < 1 || query.PageSize < 1)
        {
            throw new BadRequestAppException("Page and pageSize must be greater than or equal to 1.");
        }

        var pageSize = Math.Min(query.PageSize, MaxPageSize);
        if (((long)query.Page - 1) * pageSize > int.MaxValue)
        {
            throw new BadRequestAppException("Page is too large.");
        }

        await RequireVisibleShopAsync(shopId, cancellationToken);

        var category = string.IsNullOrWhiteSpace(query.Category)
            ? null
            : query.Category.Trim().ToLowerInvariant();
        var (items, totalCount) = await products.GetByShopIdAsync(
            shopId, query.Search, category, query.Page, pageSize, cancellationToken);
        return new ProductListResponse
        {
            Items = items.Select(MapToResponse).ToList(),
            Page = query.Page,
            PageSize = pageSize,
            TotalCount = totalCount,
            TotalPages = totalCount == 0 ? 0 : (int)Math.Ceiling(totalCount / (double)pageSize)
        };
    }

    public async Task<ProductResponse> GetProductByIdAsync(
        ObjectId shopId, ObjectId productId, CancellationToken cancellationToken = default)
    {
        await RequireVisibleShopAsync(shopId, cancellationToken);
        var product = await products.GetByIdAndShopIdAsync(productId, shopId, cancellationToken)
            ?? throw new NotFoundAppException("Product was not found in this shop.");
        return MapToResponse(product);
    }

    private async Task RequireVisibleShopAsync(ObjectId shopId, CancellationToken cancellationToken)
    {
        var shop = await shops.GetByIdAsync(shopId, cancellationToken);
        if (shop is null || !shop.IsActive || !shop.IsProfileVisible)
        {
            throw new NotFoundAppException("Shop was not found.");
        }
    }

    internal static ProductResponse MapToResponse(Product product) => new()
    {
        Id = product.Id.ToString(),
        ShopId = product.ShopId.ToString(),
        Name = product.Name,
        Brand = product.Brand,
        Category = product.Category,
        PackageSize = product.PackageSize,
        Description = product.Description,
        Price = product.Price.ToString("0.00##########################", CultureInfo.InvariantCulture),
        IsAvailable = product.IsAvailable,
        AvailableQuantity = product.AvailableQuantity,
        DiscountPercent = product.DiscountPercent,
        OfferLabel = product.OfferLabel,
        FrontImageUrl = product.FrontImageAssetId is ObjectId fId ? $"/api/v1/assets/{fId}/content" : null,
        BackImageUrl = product.BackImageAssetId is ObjectId bId ? $"/api/v1/assets/{bId}/content" : null,
        SideImageUrl = product.SideImageAssetId is ObjectId sId ? $"/api/v1/assets/{sId}/content" : null,
        ModelUrl = product.ModelAssetId is ObjectId mId ? $"/api/v1/assets/{mId}/content" : null,
        CreatedAt = product.CreatedAt,
        UpdatedAt = product.UpdatedAt
    };
}
