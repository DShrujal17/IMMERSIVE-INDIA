using System.ComponentModel.DataAnnotations;
using MongoDB.Bson;
using MongoDB.Bson.Serialization.Attributes;

namespace ImmersiveIndia.Api.Models;

// Adapted from the teammate's Shop model; pilotSlot is the approved MVP addition.
[BsonIgnoreExtraElements]
public sealed class Shop : IValidatableObject
{
    [BsonId]
    public ObjectId Id { get; set; }

    [BsonElement("ownerId")]
    [RequiredObjectId]
    public ObjectId OwnerId { get; set; }

    [BsonElement("shopRequestId")]
    [RequiredObjectId]
    public ObjectId ShopRequestId { get; set; }
    // Internal approval slot; the unique partial index reserves the pilot shop atomically.
    [BsonElement("pilotSlot")]
    [BsonIgnoreIfNull]
    public string? PilotSlot { get; set; }

    [BsonElement("name")]
    [Required]
    public string Name { get; set; } = string.Empty;

    [BsonElement("description")]
    [Required]
    public string Description { get; set; } = string.Empty;

    [BsonElement("address")]
    [Required]
    public ShopAddress Address { get; set; } = new();

    [BsonElement("contactNumber")]
    [Required]
    public string ContactNumber { get; set; } = string.Empty;

    [BsonElement("photoAssetIds")]
    [Required, MinLength(1)]
    public List<ObjectId> PhotoAssetIds { get; set; } = [];

    [BsonElement("isActive")]
    public bool IsActive { get; set; } = true;

    [BsonElement("isProfileVisible")]
    public bool IsProfileVisible { get; set; }

    [BsonElement("isPublished")]
    public bool IsPublished { get; set; }

    [BsonElement("startSceneId")]
    public ObjectId? StartSceneId { get; set; }

    [BsonElement("publishedBy")]
    public ObjectId? PublishedBy { get; set; }

    [BsonElement("publishedAt")]
    public DateTime? PublishedAt { get; set; }

    [BsonElement("createdAt")]
    public DateTime CreatedAt { get; set; }

    [BsonElement("updatedAt")]
    public DateTime UpdatedAt { get; set; }

    public IEnumerable<ValidationResult> Validate(ValidationContext validationContext)
    {
        if (Address is null)
        {
            yield return new ValidationResult("Address is required.", [nameof(Address)]);
        }
        else
        {
            foreach (var error in ShopAddress.Validate(Address))
            {
                yield return error;
            }
        }

        if (PhotoAssetIds is not null && PhotoAssetIds.Any(id => id == ObjectId.Empty))
        {
            yield return new ValidationResult("Photo asset IDs must be valid.", [nameof(PhotoAssetIds)]);
        }
    }
}

[BsonIgnoreExtraElements]
public sealed class ShopAddress
{
    [BsonElement("street")]
    [Required]
    public string Street { get; set; } = string.Empty;

    [BsonElement("city")]
    [Required]
    public string City { get; set; } = string.Empty;

    [BsonElement("state")]
    [Required]
    public string State { get; set; } = string.Empty;

    [BsonElement("postalCode")]
    [Required]
    public string PostalCode { get; set; } = string.Empty;

    [BsonElement("country")]
    [Required]
    public string Country { get; set; } = string.Empty;

    public static IEnumerable<ValidationResult> Validate(ShopAddress address)
    {
        if (string.IsNullOrWhiteSpace(address.Street))
            yield return new ValidationResult("Street is required.", [nameof(Street)]);
        if (string.IsNullOrWhiteSpace(address.City))
            yield return new ValidationResult("City is required.", [nameof(City)]);
        if (string.IsNullOrWhiteSpace(address.State))
            yield return new ValidationResult("State is required.", [nameof(State)]);
        if (string.IsNullOrWhiteSpace(address.PostalCode))
            yield return new ValidationResult("Postal code is required.", [nameof(PostalCode)]);
        if (string.IsNullOrWhiteSpace(address.Country))
            yield return new ValidationResult("Country is required.", [nameof(Country)]);
    }
}
