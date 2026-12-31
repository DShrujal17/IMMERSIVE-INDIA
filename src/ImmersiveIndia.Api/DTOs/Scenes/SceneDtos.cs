using System.Text.Json;

namespace ImmersiveIndia.Api.DTOs.Scenes;

public sealed class ShopSceneResponse
{
    public string? ShopId { get; set; }
    public string? ShopRequestId { get; set; }
    public string SceneId { get; set; } = string.Empty;
    public string Name { get; set; } = string.Empty;
    public int ActiveVersion { get; set; }
    public bool IsPublished { get; set; }
    public string ModelAssetId { get; set; } = string.Empty;
    public string ModelUrl { get; set; } = string.Empty;
    public string Engine { get; set; } = string.Empty;
    public JsonElement Metadata { get; set; }
    public DateTime UpdatedAt { get; set; }
}

public sealed class PublishShopResponse
{
    public string ShopId { get; set; } = string.Empty;
    public bool IsPublished { get; set; }
    public string? StartSceneId { get; set; }
    public DateTime? PublishedAt { get; set; }
}
