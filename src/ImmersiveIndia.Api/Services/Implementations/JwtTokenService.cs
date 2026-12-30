using System.IdentityModel.Tokens.Jwt;
using System.Security.Claims;
using System.Text;
using ImmersiveIndia.Api.Configuration;
using ImmersiveIndia.Api.Models;
using ImmersiveIndia.Api.Services.Interfaces;
using Microsoft.IdentityModel.Tokens;

namespace ImmersiveIndia.Api.Services.Implementations;

public sealed class JwtTokenService(JwtSettings settings) : IJwtTokenService
{
    public (string Token, DateTime ExpiresAt) CreateAccessToken(User user)
    {
        settings.Validate();
        var now = DateTime.UtcNow;
        var expiresAt = now.AddMinutes(settings.AccessTokenMinutes);
        var signingKey = new SymmetricSecurityKey(Encoding.UTF8.GetBytes(settings.Key));
        var token = new JwtSecurityToken(
            issuer: settings.Issuer,
            audience: settings.Audience,
            claims:
            [
                new Claim(JwtRegisteredClaimNames.Sub, user.Id.ToString()),
                new Claim("role", user.Role),
                new Claim(JwtRegisteredClaimNames.Jti, Guid.NewGuid().ToString("N"))
            ],
            notBefore: now,
            expires: expiresAt,
            signingCredentials: new SigningCredentials(signingKey, SecurityAlgorithms.HmacSha256));

        return (new JwtSecurityTokenHandler().WriteToken(token), expiresAt);
    }
}
