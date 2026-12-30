namespace ImmersiveIndia.Api.DTOs.Assets;

public sealed class ShopPhotoUploadRequest
{
    public List<IFormFile> Files { get; set; } = [];
}

public sealed class ShopPhotoAssetResponse
{
    public string AssetId { get; init; } = string.Empty;
    public string Kind { get; init; } = string.Empty;
    public string Status { get; init; } = string.Empty;
}

public sealed class ShopPhotoUploadResponse
{
    public IReadOnlyList<ShopPhotoAssetResponse> Assets { get; init; } = [];
}
