using System.ComponentModel.DataAnnotations;

namespace ImmersiveIndia.Api.DTOs.Products;

// Contracts adapted from the teammate's product DTOs.
public sealed class CreateProductRequest
{
    [Required, StringLength(200)] public string Name { get; init; } = string.Empty;
    [Required, StringLength(150)] public string Brand { get; init; } = string.Empty;
    [Required, StringLength(100)] public string Category { get; init; } = string.Empty;
    [Required, StringLength(100)] public string PackageSize { get; init; } = string.Empty;
    [Required, StringLength(2000)] public string Description { get; init; } = string.Empty;
    [Required] public string? Price { get; init; }
    [Required] public bool? IsAvailable { get; init; }
    [Range(0, 100000)] public int? AvailableQuantity { get; init; }
    [Range(0, 100)] public decimal? DiscountPercent { get; init; }
    [StringLength(120)] public string? OfferLabel { get; init; }
}

public sealed class UpdateProductRequest
{
    [StringLength(200)] public string? Name { get; init; }
    [StringLength(150)] public string? Brand { get; init; }
    [StringLength(100)] public string? Category { get; init; }
    [StringLength(100)] public string? PackageSize { get; init; }
    [StringLength(2000)] public string? Description { get; init; }
    public string? Price { get; init; }
    public bool? IsAvailable { get; init; }
    [Range(0, 100000)] public int? AvailableQuantity { get; init; }
    [Range(0, 100)] public decimal? DiscountPercent { get; init; }
    [StringLength(120)] public string? OfferLabel { get; init; }
}

public sealed class ProductResponse
{
    public string Id { get; init; } = string.Empty;
    public string ShopId { get; init; } = string.Empty;
    public string Name { get; init; } = string.Empty;
    public string Brand { get; init; } = string.Empty;
    public string Category { get; init; } = string.Empty;
    public string PackageSize { get; init; } = string.Empty;
    public string Description { get; init; } = string.Empty;

    public string Price { get; init; } = string.Empty;

    public string Currency { get; init; } = "INR";
    public bool IsAvailable { get; init; }
    public int AvailableQuantity { get; init; }
    public decimal DiscountPercent { get; init; }
    public string? OfferLabel { get; init; }
    public string? FrontImageUrl { get; init; }
    public string? BackImageUrl { get; init; }
    public string? SideImageUrl { get; init; }
    public string? ModelUrl { get; init; }
    public DateTime CreatedAt { get; init; }
    public DateTime UpdatedAt { get; init; }
}

public sealed class ProductCatalogueQuery
{
    public string? Search { get; init; }
    public string? Category { get; init; }
    public int Page { get; init; } = 1;
    public int PageSize { get; init; } = 10;
}

public sealed class ProductListResponse
{
    public IReadOnlyList<ProductResponse> Items { get; init; } = [];
    public int Page { get; init; }
    public int PageSize { get; init; }
    public long TotalCount { get; init; }
    public int TotalPages { get; init; }
}
