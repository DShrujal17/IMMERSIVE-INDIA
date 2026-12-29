using System.ComponentModel.DataAnnotations;
using MongoDB.Bson;
using MongoDB.Bson.Serialization.Attributes;

namespace ImmersiveIndia.Api.Models;

public static class UserRoles
{
    public const string Customer = "Customer";
    public const string Owner = "Owner";
    public const string Admin = "Admin";
}

[BsonIgnoreExtraElements]
public sealed class User : IValidatableObject
{
    [BsonId]
    public ObjectId Id { get; set; }

    [BsonElement("fullName")]
    [Required]
    public string FullName { get; set; } = string.Empty;

    [BsonElement("email")]
    [Required, EmailAddress]
    public string Email { get; set; } = string.Empty;

    [BsonElement("passwordHash")]
    [Required]
    public string PasswordHash { get; set; } = string.Empty;

    [BsonElement("phoneNumber")]
    [Required]
    public string PhoneNumber { get; set; } = string.Empty;

    [BsonElement("role")]
    [Required]
    public string Role { get; set; } = string.Empty;

    [BsonElement("isActive")]
    public bool IsActive { get; set; } = true;

    [BsonElement("createdAt")]
    public DateTime CreatedAt { get; set; }

    [BsonElement("updatedAt")]
    public DateTime UpdatedAt { get; set; }

    public IEnumerable<ValidationResult> Validate(ValidationContext validationContext)
    {
        if (Email != Email.Trim().ToLowerInvariant())
        {
            yield return new ValidationResult("Email must be normalized.", [nameof(Email)]);
        }

        if (Role is not (UserRoles.Customer or UserRoles.Owner or UserRoles.Admin))
        {
            yield return new ValidationResult("Role must be Customer, Owner, or Admin.", [nameof(Role)]);
        }
    }
}
