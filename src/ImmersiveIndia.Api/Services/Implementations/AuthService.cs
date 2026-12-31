using System.ComponentModel.DataAnnotations;
using ImmersiveIndia.Api.DTOs.Auth;
using ImmersiveIndia.Api.Exceptions;
using ImmersiveIndia.Api.Models;
using ImmersiveIndia.Api.Repositories.Interfaces;
using ImmersiveIndia.Api.Services.Interfaces;
using Microsoft.AspNetCore.Identity;
using MongoDB.Bson;
using MongoDB.Driver;

namespace ImmersiveIndia.Api.Services.Implementations;

public sealed class AuthService(
    IUserRepository users,
    IPasswordHasher<User> passwordHasher,
    IJwtTokenService tokens) : IAuthService
{
    public async Task<UserResponse> RegisterAsync(RegisterRequest request, CancellationToken cancellationToken = default)
    {
        if (request.Role is not (UserRoles.Customer or UserRoles.Owner))
        {
            throw new BadRequestAppException("Public registration supports Customer and Owner only.");
        }

        if (request.Password.Length < 8)
        {
            throw new BadRequestAppException("Password must have at least 8 characters.");
        }

        await RequireUniqueEmailIndexAsync(cancellationToken);
        var email = NormalizeEmail(request.Email);
        if (await users.GetByEmailAsync(email, cancellationToken) is not null)
        {
            throw new ConflictAppException("An account with this email already exists.");
        }

        var now = DateTime.UtcNow;
        var user = new User
        {
            Id = ObjectId.GenerateNewId(),
            FullName = request.FullName.Trim(),
            Email = email,
            PhoneNumber = request.PhoneNumber.Trim(),
            Role = request.Role,
            CreatedAt = now,
            UpdatedAt = now
        };
        user.PasswordHash = passwordHasher.HashPassword(user, request.Password);
        ValidateModel(user);

        try
        {
            await users.InsertAsync(user, cancellationToken);
        }
        catch (MongoWriteException exception) when (exception.WriteError.Category == ServerErrorCategory.DuplicateKey)
        {
            throw new ConflictAppException("An account with this email already exists.");
        }

        return ToResponse(user);
    }

    public async Task<LoginResponse> LoginAsync(LoginRequest request, CancellationToken cancellationToken = default)
    {
        await RequireUniqueEmailIndexAsync(cancellationToken);
        var user = await users.GetByEmailAsync(NormalizeEmail(request.Email), cancellationToken);
        if (user is null || !user.IsActive ||
            passwordHasher.VerifyHashedPassword(user, user.PasswordHash, request.Password) == PasswordVerificationResult.Failed)
        {
            throw new UnauthorizedAppException("Invalid email or password.");
        }

        var (token, expiresAt) = tokens.CreateAccessToken(user);
        return new LoginResponse
        {
            AccessToken = token,
            ExpiresAt = expiresAt,
            User = ToResponse(user)
        };
    }

    public async Task<UserResponse> GetMeAsync(ObjectId userId, CancellationToken cancellationToken = default)
    {
        var user = await users.GetByIdAsync(userId, cancellationToken);
        if (user is null || !user.IsActive)
        {
            throw new UnauthorizedAppException("A valid user identity is required.");
        }

        return ToResponse(user);
    }

    private async Task RequireUniqueEmailIndexAsync(CancellationToken cancellationToken)
    {
        if (!await users.HasUniqueEmailIndexAsync(cancellationToken))
        {
            throw new DependencyUnavailableAppException("Account access is unavailable until the unique email index is provisioned.");
        }
    }

    private static string NormalizeEmail(string email) => email.Trim().ToLowerInvariant();

    private static UserResponse ToResponse(User user) => new()
    {
        Id = user.Id.ToString(),
        FullName = user.FullName,
        Role = user.Role
    };

    private static void ValidateModel(User user)
    {
        var errors = new List<ValidationResult>();
        if (!Validator.TryValidateObject(user, new ValidationContext(user), errors, validateAllProperties: true))
        {
            throw new BadRequestAppException("Registration fields are invalid.");
        }
    }
}
