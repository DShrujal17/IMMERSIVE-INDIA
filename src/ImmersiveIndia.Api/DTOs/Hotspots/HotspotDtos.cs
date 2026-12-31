using ImmersiveIndia.Api.DTOs.Products;

namespace ImmersiveIndia.Api.DTOs.Hotspots;

public sealed class HotspotItemResponse
{
    public string Id { get; init; } = string.Empty;
    public string ShopId { get; init; } = string.Empty;
    public string SceneId { get; init; } = string.Empty;
    public int SceneVersion { get; init; }
    public string SlotId { get; init; } = string.Empty;
    public string ShelfId { get; init; } = string.Empty;
    public string SlotKind { get; init; } = "empty_slot";
    public string? MeshPrefix { get; init; }
    public bool ReplacesDefaultMesh { get; init; }
    public string ProductId { get; init; } = string.Empty;
    public double[] Position { get; init; } = [0, 0, 0];
    public double[] Rotation { get; init; } = [0, 0, 0];
    public double[] Scale { get; init; } = [1, 1, 1];
    public double[] PickupPosition { get; init; } = [0, 0, 0];
    public ProductResponse? Product { get; init; }
}

public sealed class SceneHotspotsResponse
{
    public string SceneId { get; init; } = string.Empty;
    public int Version { get; init; }
    public IReadOnlyList<HotspotItemResponse> Items { get; init; } = [];
}

public sealed class PlaceProduct3dForm
{
    public string? ProductId { get; init; }
    public string Name { get; init; } = string.Empty;
    public string Brand { get; init; } = string.Empty;
    public string Category { get; init; } = string.Empty;
    public string PackageSize { get; init; } = string.Empty;
    public string Description { get; init; } = string.Empty;
    public string Price { get; init; } = "0.00";
    public int AvailableQuantity { get; init; } = 1;
    public decimal DiscountPercent { get; init; }
    public string? OfferLabel { get; init; }
    public bool IsAvailable { get; init; } = true;

    public string SceneId { get; init; } = string.Empty;
    public int SceneVersion { get; init; }
    public string SlotId { get; init; } = string.Empty;
    public string ShelfId { get; init; } = string.Empty;
    public string SlotKind { get; init; } = "empty_slot";
    public string? MeshPrefix { get; init; }
    public string PositionJson { get; init; } = "[0,0,0]";
    public string RotationJson { get; init; } = "[0,0,0]";
    public string ScaleJson { get; init; } = "[1,1,1]";
    public string PickupPositionJson { get; init; } = "[0,0,0]";

    public IFormFile? FrontImage { get; init; }
    public IFormFile? BackImage { get; init; }
    public IFormFile? SideImage { get; init; }
}
