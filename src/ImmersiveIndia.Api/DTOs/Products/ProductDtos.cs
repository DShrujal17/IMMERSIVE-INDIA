namespace ImmersiveIndia.Api.DTOs.Products;

// Read contracts adapted from the teammate's product DTOs. Write contracts belong to API-11.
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
