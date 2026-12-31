using System.Globalization;
using ImmersiveIndia.Api.DTOs.Products;
using ImmersiveIndia.Api.Exceptions;
using ImmersiveIndia.Api.Models;
using ImmersiveIndia.Api.Repositories.Interfaces;
using ImmersiveIndia.Api.Services.Interfaces;
using MongoDB.Bson;

namespace ImmersiveIndia.Api.Services.Implementations;

// Adapted from the teammate's product service. Ownership is derived from the parent shop.
public sealed class OwnerProductService(IProductRepository products, IShopRepository shops) : IOwnerProductService
{
    public async Task<ProductResponse> CreateAsync(ObjectId ownerId, ObjectId shopId,
        CreateProductRequest request, CancellationToken cancellationToken = default)
    {
        await RequireShopAsync(ownerId, shopId, true, cancellationToken);
        var now = DateTime.UtcNow;
        var product = new Product
        {
            Id = ObjectId.GenerateNewId(), ShopId = shopId,
            Name = RequiredText(request.Name), Brand = RequiredText(request.Brand),
            Category = RequiredText(request.Category).ToLowerInvariant(),
            PackageSize = RequiredText(request.PackageSize), Description = RequiredText(request.Description),
            Price = ParsePrice(request.Price), IsAvailable = request.IsAvailable
                ?? throw new BadRequestAppException("Availability is required."),
            AvailableQuantity = request.AvailableQuantity ?? 0,
            DiscountPercent = request.DiscountPercent ?? 0m,
            OfferLabel = string.IsNullOrWhiteSpace(request.OfferLabel) ? null : request.OfferLabel.Trim(),
            CreatedAt = now, UpdatedAt = now
        };
        await products.InsertAsync(product, cancellationToken);
        return ProductCatalogueService.MapToResponse(product);
    }

    public async Task<ProductListResponse> ListAsync(ObjectId ownerId, ObjectId shopId, int page,
        int pageSize, CancellationToken cancellationToken = default)
    {
        await RequireShopAsync(ownerId, shopId, false, cancellationToken);
        if (page < 1 || pageSize < 1) throw new BadRequestAppException("Page and pageSize must be positive.");
        pageSize = Math.Min(pageSize, 100);
        if (((long)page - 1) * pageSize > int.MaxValue) throw new BadRequestAppException("Page is too large.");
        var (items, count) = await products.GetByShopIdAsync(shopId, null, null, page, pageSize, cancellationToken);
        return new ProductListResponse
        {
            Items = items.Select(ProductCatalogueService.MapToResponse).ToList(),
            Page = page, PageSize = pageSize, TotalCount = count,
            TotalPages = count == 0 ? 0 : (int)Math.Ceiling(count / (double)pageSize)
        };
    }

    public async Task<ProductResponse> GetAsync(ObjectId ownerId, ObjectId productId,
        CancellationToken cancellationToken = default)
    {
        var product = await RequireProductAsync(ownerId, productId, false, cancellationToken);
        return ProductCatalogueService.MapToResponse(product);
    }

    public async Task<ProductResponse> UpdateAsync(ObjectId ownerId, ObjectId productId,
        UpdateProductRequest request, CancellationToken cancellationToken = default)
    {
        var product = await RequireProductAsync(ownerId, productId, true, cancellationToken);
        var fields = new UpdateProductFields(request.Name is not null, request.Brand is not null,
            request.Category is not null, request.PackageSize is not null, request.Description is not null,
            request.Price is not null, request.IsAvailable.HasValue,
            request.AvailableQuantity.HasValue, request.DiscountPercent.HasValue, request.OfferLabel is not null);
        if (!fields.Name && !fields.Brand && !fields.Category && !fields.PackageSize &&
            !fields.Description && !fields.Price && !fields.IsAvailable &&
            !fields.AvailableQuantity && !fields.DiscountPercent && !fields.OfferLabel)
            throw new BadRequestAppException("At least one updatable field is required.");

        if (fields.Name) product.Name = RequiredText(request.Name);
        if (fields.Brand) product.Brand = RequiredText(request.Brand);
        if (fields.Category) product.Category = RequiredText(request.Category).ToLowerInvariant();
        if (fields.PackageSize) product.PackageSize = RequiredText(request.PackageSize);
        if (fields.Description) product.Description = RequiredText(request.Description);
        if (fields.Price) product.Price = ParsePrice(request.Price);
        if (fields.IsAvailable) product.IsAvailable = request.IsAvailable!.Value;
        if (fields.AvailableQuantity) product.AvailableQuantity = request.AvailableQuantity!.Value;
        if (fields.DiscountPercent) product.DiscountPercent = request.DiscountPercent!.Value;
        if (fields.OfferLabel) product.OfferLabel = string.IsNullOrWhiteSpace(request.OfferLabel) ? null : request.OfferLabel.Trim();
        product.UpdatedAt = DateTime.UtcNow;
        var updated = await products.UpdateAsync(product, fields, cancellationToken)
            ?? throw new NotFoundAppException("Product was not found.");
        return ProductCatalogueService.MapToResponse(updated);
    }

    private async Task<Product> RequireProductAsync(ObjectId ownerId, ObjectId productId, bool write,
        CancellationToken cancellationToken)
    {
        var product = await products.GetByIdAsync(productId, cancellationToken)
            ?? throw new NotFoundAppException("Product was not found.");
        await RequireShopAsync(ownerId, product.ShopId, write, cancellationToken);
        return product;
    }

    private async Task RequireShopAsync(ObjectId ownerId, ObjectId shopId, bool write, CancellationToken cancellationToken)
    {
        var shop = await shops.GetByIdAsync(shopId, cancellationToken)
            ?? throw new NotFoundAppException("Shop was not found.");
        if (shop.OwnerId != ownerId) throw new ForbiddenAppException("This shop belongs to another Owner.");
        if (write && !shop.IsActive) throw new ForbiddenAppException("Inactive shops are read-only.");
    }

    private static string RequiredText(string? value) =>
        !string.IsNullOrWhiteSpace(value) ? value.Trim() : throw new BadRequestAppException("Product text fields cannot be empty.");

    private static decimal ParsePrice(string? value)
    {
        if (value is null || !decimal.TryParse(value, NumberStyles.AllowLeadingSign | NumberStyles.AllowDecimalPoint,
                CultureInfo.InvariantCulture, out var price) || price < 0)
            throw new BadRequestAppException("Price must be a nonnegative decimal string.");
        return price;
    }
}
