namespace ImmersiveIndia.Api.DTOs.ShopRequests;

public sealed class RejectShopRequestInput { public string Reason { get; init; } = string.Empty; }

public sealed class AdminShopRequestSummary
{
    public string Id { get; init; } = string.Empty;
    public string OwnerId { get; init; } = string.Empty;
    public string ShopName { get; init; } = string.Empty;
    public string Status { get; init; } = string.Empty;
    public int PhotoCount { get; init; }
    public DateTime CreatedAt { get; init; }
    public DateTime UpdatedAt { get; init; }
}

public sealed class AdminShopRequestListResponse
{
    public IReadOnlyList<AdminShopRequestSummary> Items { get; init; } = [];
    public int Page { get; init; }
    public int PageSize { get; init; }
    public long TotalCount { get; init; }
    public int TotalPages { get; init; }
}

public sealed class AdminPhotoAssetResponse
{
    public string AssetId { get; init; } = string.Empty;
    public string OriginalFileName { get; init; } = string.Empty;
    public string ContentType { get; init; } = string.Empty;
    public long SizeBytes { get; init; }
    public string ContentUrl { get; init; } = string.Empty;
}

public sealed class AdminShopRequestDetailResponse
{
    public string Id { get; init; } = string.Empty;
    public string OwnerId { get; init; } = string.Empty;
    public string ShopName { get; init; } = string.Empty;
    public string Description { get; init; } = string.Empty;
    public ShopRequestAddressDto Address { get; init; } = new();
    public string ContactNumber { get; init; } = string.Empty;
    public IReadOnlyList<AdminPhotoAssetResponse> Photos { get; init; } = [];
    public string Status { get; init; } = string.Empty;
    public string? ReviewedBy { get; init; }
    public DateTime? ReviewedAt { get; init; }
    public string? RejectionReason { get; init; }
    public string? ApprovedShopId { get; init; }
    public DateTime CreatedAt { get; init; }
    public DateTime UpdatedAt { get; init; }
}
