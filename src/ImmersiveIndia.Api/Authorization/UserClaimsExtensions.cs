using System.Security.Claims;
using ImmersiveIndia.Api.Exceptions;
using MongoDB.Bson;

namespace ImmersiveIndia.Api.Authorization;

// Adapted from the teammate's claim helper to use the issuer's single subject claim.
public static class UserClaimsExtensions
{
    public static ObjectId GetAuthenticatedUserId(this ClaimsPrincipal principal)
    {
        var subject = principal.FindFirstValue("sub");
        if (!ObjectId.TryParse(subject, out var userId))
        {
            throw new UnauthorizedAppException("A valid user identity is required.");
        }

        return userId;
    }
}
