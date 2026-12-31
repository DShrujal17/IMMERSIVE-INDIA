using System.ComponentModel.DataAnnotations;

namespace ImmersiveIndia.Api.DTOs.ShopRequests;

public sealed class ShopRequestAddressDto
{
    [Required]
    public string Street { get; init; } = string.Empty;
    [Required]
    public string City { get; init; } = string.Empty;
    [Required]
    public string State { get; init; } = string.Empty;
    [Required]
    public string PostalCode { get; init; } = string.Empty;
    [Required]
    public string Country { get; init; } = string.Empty;
}

public sealed class ShopRequestInput
{
    [Required]
    public string ShopName { get; init; } = string.Empty;
    [Required]
    public string Description { get; init; } = string.Empty;
    [Required]
    public ShopRequestAddressDto Address { get; init; } = new();
    [Required]
    public string ContactNumber { get; init; } = string.Empty;
    [Required, MinLength(1)]
    public List<string> PhotoAssetIds { get; init; } = [];
}

public sealed class ShopRequestResponse
{
    public string Id { get; init; } = string.Empty;
    public string ShopName { get; init; } = string.Empty;
    public string Description { get; init; } = string.Empty;
    public ShopRequestAddressDto Address { get; init; } = new();
    public string ContactNumber { get; init; } = string.Empty;
    public IReadOnlyList<string> PhotoAssetIds { get; init; } = [];
    public string Status { get; init; } = string.Empty;
    public string? RejectionReason { get; init; }
    public string? ApprovedShopId { get; init; }
    public DateTime CreatedAt { get; init; }
    public DateTime UpdatedAt { get; init; }
}

public sealed class ShopRequestListResponse
{
    public IReadOnlyList<ShopRequestResponse> Items { get; init; } = [];
}
