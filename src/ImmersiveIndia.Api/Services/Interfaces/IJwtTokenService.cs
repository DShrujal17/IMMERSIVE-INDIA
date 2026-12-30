using ImmersiveIndia.Api.Models;

namespace ImmersiveIndia.Api.Services.Interfaces;

public interface IJwtTokenService
{
    (string Token, DateTime ExpiresAt) CreateAccessToken(User user);
}
