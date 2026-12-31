using System.ComponentModel.DataAnnotations;
using MongoDB.Bson;
using MongoDB.Bson.Serialization.Attributes;

namespace ImmersiveIndia.Api.Models;

[BsonIgnoreExtraElements]
public sealed class Scene
{
    [BsonId]
    public ObjectId Id { get; set; }

    [BsonElement("shopId")]
    public ObjectId? ShopId { get; set; }

    [BsonElement("shopRequestId")]
    public ObjectId? ShopRequestId { get; set; }

    [BsonElement("name")]
    [Required]
    public string Name { get; set; } = string.Empty;

    [BsonElement("activeVersion")]
    public int ActiveVersion { get; set; }

    [BsonElement("versions")]
    public List<SceneVersion> Versions { get; set; } = [];

    [BsonElement("createdBy")]
    [RequiredObjectId]
    public ObjectId CreatedBy { get; set; }

    [BsonElement("createdAt")]
    public DateTime CreatedAt { get; set; }

    [BsonElement("updatedAt")]
    public DateTime UpdatedAt { get; set; }
}

[BsonIgnoreExtraElements]
public sealed class SceneVersion
{
    [BsonElement("version")]
    public int Version { get; set; }

    [BsonElement("modelAssetId")]
    [RequiredObjectId]
    public ObjectId ModelAssetId { get; set; }

    [BsonElement("engine")]
    public string Engine { get; set; } = string.Empty;

    [BsonElement("metadataJson")]
    public string MetadataJson { get; set; } = "{}";

    [BsonElement("createdBy")]
    [RequiredObjectId]
    public ObjectId CreatedBy { get; set; }

    [BsonElement("createdAt")]
    public DateTime CreatedAt { get; set; }
}
