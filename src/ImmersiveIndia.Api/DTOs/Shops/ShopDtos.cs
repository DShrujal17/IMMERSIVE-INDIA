namespace ImmersiveIndia.Api.DTOs.Shops;

// Adapted from the teammate's shop response contracts for the shared layered API.
public sealed class ShopAddressDto
{
    public string Street { get; init; } = string.Empty;
    public string City { get; init; } = string.Empty;
    public string State { get; init; } = string.Empty;
    public string PostalCode { get; init; } = string.Empty;
    public string Country { get; init; } = string.Empty;
}

public sealed class ShopPublicResponse
{
    public string Id { get; init; } = string.Empty;
    public string Name { get; init; } = string.Empty;
    public string Description { get; init; } = string.Empty;
    public ShopAddressDto Address { get; init; } = new();
    public IReadOnlyList<string> PhotoAssetIds { get; init; } = [];
    public bool IsPublished { get; init; }
    public DateTime CreatedAt { get; init; }
}

public sealed class ShopOwnerResponse
{
    public string Id { get; init; } = string.Empty;
    public string OwnerId { get; init; } = string.Empty;
    public string ShopRequestId { get; init; } = string.Empty;
    public string Name { get; init; } = string.Empty;
    public string Description { get; init; } = string.Empty;
    public ShopAddressDto Address { get; init; } = new();
    public string ContactNumber { get; init; } = string.Empty;
    public IReadOnlyList<string> PhotoAssetIds { get; init; } = [];
    public bool IsActive { get; init; }
    public bool IsProfileVisible { get; init; }
    public bool IsPublished { get; init; }
    public string? StartSceneId { get; init; }
    public string? PublishedBy { get; init; }
    public DateTime? PublishedAt { get; init; }
    public DateTime CreatedAt { get; init; }
    public DateTime UpdatedAt { get; init; }
}

public sealed class ShopListResponse<T>
{
    public IReadOnlyList<T> Items { get; init; } = [];
}
