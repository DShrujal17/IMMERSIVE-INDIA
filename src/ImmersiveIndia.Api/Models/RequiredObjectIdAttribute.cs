using System.ComponentModel.DataAnnotations;
using MongoDB.Bson;

namespace ImmersiveIndia.Api.Models;

[AttributeUsage(AttributeTargets.Property)]
public sealed class RequiredObjectIdAttribute : ValidationAttribute
{
    public RequiredObjectIdAttribute()
    {
        ErrorMessage = "A valid object ID is required.";
    }

    public override bool IsValid(object? value) => value is ObjectId id && id != ObjectId.Empty;
}
