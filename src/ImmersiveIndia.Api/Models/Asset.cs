using System.ComponentModel.DataAnnotations;
using MongoDB.Bson;
using MongoDB.Bson.Serialization.Attributes;

namespace ImmersiveIndia.Api.Models;

public static class AssetKinds
{
    public const string ShopPhoto = "ShopPhoto";
    public const string SceneModel = "SceneModel";
    public const string Texture = "Texture";
    public const string ProductImage = "ProductImage";
    public const string ProductModelGlb = "ProductModelGlb";
}

public static class AssetStatuses
{
    public const string Ready = "Ready";
}

[BsonIgnoreExtraElements]
public sealed class Asset
{
    [BsonId]
    public ObjectId Id { get; set; }

    [BsonElement("uploadedBy")]
    [RequiredObjectId]
    public ObjectId UploadedBy { get; set; }

    [BsonElement("shopId")]
    public ObjectId? ShopId { get; set; }

    [BsonElement("kind")]
    [Required]
    public string Kind { get; set; } = string.Empty;

    [BsonElement("originalFileName")]
    [Required]
    public string OriginalFileName { get; set; } = string.Empty;

    [BsonElement("storageKey")]
    [Required]
    public string StorageKey { get; set; } = string.Empty;

    [BsonElement("contentType")]
    [Required]
    public string ContentType { get; set; } = string.Empty;

    [BsonElement("sizeBytes")]
    [Range(1, long.MaxValue)]
    public long SizeBytes { get; set; }

    [BsonElement("status")]
    [Required]
    public string Status { get; set; } = string.Empty;

    [BsonElement("createdAt")]
    public DateTime CreatedAt { get; set; }
}
