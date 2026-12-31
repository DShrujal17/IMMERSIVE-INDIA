using System.ComponentModel.DataAnnotations;
using MongoDB.Bson;
using MongoDB.Bson.Serialization.Attributes;

namespace ImmersiveIndia.Api.Models;

[BsonIgnoreExtraElements]
public sealed class Hotspot
{
    [BsonId]
    public ObjectId Id { get; set; }

    [BsonElement("shopId")]
    [RequiredObjectId]
    public ObjectId ShopId { get; set; }

    [BsonElement("sceneId")]
    [RequiredObjectId]
    public ObjectId SceneId { get; set; }

    [BsonElement("sceneVersion")]
    public int SceneVersion { get; set; }

    [BsonElement("slotId")]
    [Required]
    public string SlotId { get; set; } = string.Empty;

    [BsonElement("shelfId")]
    public string ShelfId { get; set; } = string.Empty;

    [BsonElement("slotKind")]
    public string SlotKind { get; set; } = "empty_slot";

    [BsonElement("meshPrefix")]
    public string? MeshPrefix { get; set; }

    [BsonElement("replacesDefaultMesh")]
    public bool ReplacesDefaultMesh { get; set; }

    [BsonElement("productId")]
    [RequiredObjectId]
    public ObjectId ProductId { get; set; }

    [BsonElement("position")]
    public double[] Position { get; set; } = [0, 0, 0];

    [BsonElement("rotation")]
    public double[] Rotation { get; set; } = [0, 0, 0];

    [BsonElement("scale")]
    public double[] Scale { get; set; } = [1, 1, 1];

    [BsonElement("pickupPosition")]
    public double[] PickupPosition { get; set; } = [0, 0, 0];

    [BsonElement("createdAt")]
    public DateTime CreatedAt { get; set; }

    [BsonElement("updatedAt")]
    public DateTime UpdatedAt { get; set; }
}
