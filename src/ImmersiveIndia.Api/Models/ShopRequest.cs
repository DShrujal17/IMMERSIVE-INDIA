using System.ComponentModel.DataAnnotations;
using MongoDB.Bson;
using MongoDB.Bson.Serialization.Attributes;

namespace ImmersiveIndia.Api.Models;

public static class ShopRequestStatuses
{
    public const string Pending = "Pending";
    public const string Accepted = "Accepted";
    public const string Approved = "Approved";
    public const string Rejected = "Rejected";
}

[BsonIgnoreExtraElements]
public sealed class ShopRequest : IValidatableObject
{
    [BsonId]
    public ObjectId Id { get; set; }

    [BsonElement("ownerId")]
    [RequiredObjectId]
    public ObjectId OwnerId { get; set; }

    [BsonElement("shopName")]
    [Required]
    public string ShopName { get; set; } = string.Empty;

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

    [BsonElement("status")]
    [Required]
    public string Status { get; set; } = ShopRequestStatuses.Pending;

    [BsonElement("reviewedBy")]
    public ObjectId? ReviewedBy { get; set; }

    [BsonElement("reviewedAt")]
    public DateTime? ReviewedAt { get; set; }

    [BsonElement("rejectionReason")]
    public string? RejectionReason { get; set; }

    [BsonElement("approvedShopId")]
    public ObjectId? ApprovedShopId { get; set; }

    [BsonElement("draftSceneId")]
    public ObjectId? DraftSceneId { get; set; }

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

        if (Status is not (ShopRequestStatuses.Pending or ShopRequestStatuses.Accepted or ShopRequestStatuses.Approved or ShopRequestStatuses.Rejected))
        {
            yield return new ValidationResult("Unknown shop request status.", [nameof(Status)]);
        }

        if (Status == ShopRequestStatuses.Pending &&
            (ReviewedBy is not null || ReviewedAt is not null || RejectionReason is not null || ApprovedShopId is not null))
        {
            yield return new ValidationResult("Pending requests must not have review results.", [nameof(Status)]);
        }

        if (Status == ShopRequestStatuses.Approved &&
            (ReviewedBy is null || ReviewedBy == ObjectId.Empty || ReviewedAt is null ||
             ApprovedShopId is null || ApprovedShopId == ObjectId.Empty || RejectionReason is not null))
        {
            yield return new ValidationResult("Approved requests require review and shop IDs, without a rejection reason.", [nameof(Status)]);
        }

        if (Status == ShopRequestStatuses.Rejected &&
            (ReviewedBy is null || ReviewedBy == ObjectId.Empty || ReviewedAt is null ||
             string.IsNullOrWhiteSpace(RejectionReason) || ApprovedShopId is not null))
        {
            yield return new ValidationResult("Rejected requests require review details and a reason, without a shop ID.", [nameof(Status)]);
        }
    }
}
