using System.ComponentModel.DataAnnotations;
using MongoDB.Bson;
using MongoDB.Bson.Serialization.Attributes;

namespace ImmersiveIndia.Api.Models;

// Adapted from the teammate's Product model; request-level rules belong to later endpoints.
[BsonIgnoreExtraElements]
public sealed class Product : IValidatableObject
{
    [BsonId]
    public ObjectId Id { get; set; }

    [BsonElement("shopId")]
    [RequiredObjectId]
    public ObjectId ShopId { get; set; }

    [BsonElement("name")]
    [Required]
    public string Name { get; set; } = string.Empty;

    [BsonElement("brand")]
    [Required]
    public string Brand { get; set; } = string.Empty;

    [BsonElement("category")]
    [Required]
    public string Category { get; set; } = string.Empty;

    [BsonElement("packageSize")]
    [Required]
    public string PackageSize { get; set; } = string.Empty;

    [BsonElement("description")]
    [Required]
    public string Description { get; set; } = string.Empty;

    [BsonElement("price")]
    [BsonRepresentation(BsonType.Decimal128)]
    public decimal Price { get; set; }

    [BsonElement("isAvailable")]
    public bool IsAvailable { get; set; } = true;

    [BsonElement("createdAt")]
    public DateTime CreatedAt { get; set; }

    [BsonElement("updatedAt")]
    public DateTime UpdatedAt { get; set; }

    public IEnumerable<ValidationResult> Validate(ValidationContext validationContext)
    {
        if (Price < 0)
        {
            yield return new ValidationResult("Price cannot be negative.", [nameof(Price)]);
        }
    }
}
