using ImmersiveIndia.Api.DTOs.Auth;
using MongoDB.Bson;

namespace ImmersiveIndia.Api.Services.Interfaces;

public interface IAuthService
{
    Task<UserResponse> RegisterAsync(RegisterRequest request, CancellationToken cancellationToken = default);
    Task<LoginResponse> LoginAsync(LoginRequest request, CancellationToken cancellationToken = default);
    Task<UserResponse> GetMeAsync(ObjectId userId, CancellationToken cancellationToken = default);
}
