using System.ComponentModel.DataAnnotations;
using ImmersiveIndia.Api.Configuration;
using ImmersiveIndia.Api.Exceptions;
using ImmersiveIndia.Api.Models;
using ImmersiveIndia.Api.Repositories.Interfaces;
using ImmersiveIndia.Api.Services.Interfaces;
using Microsoft.AspNetCore.Identity;
using MongoDB.Bson;
using MongoDB.Driver;

namespace ImmersiveIndia.Api.Services.Implementations;

public sealed class AdminBootstrapService(
    IUserRepository users,
    IPasswordHasher<User> passwordHasher,
    AdminBootstrapSettings settings) : IAdminBootstrapService
{
    // Invoked only by the explicit --bootstrap-admin command, never during normal startup.
    public async Task<bool> BootstrapAsync(CancellationToken cancellationToken = default)
    {
        if (await users.GetAnyAdminAsync(cancellationToken) is not null)
        {
            return false;
        }

        settings.Validate();
        if (!await users.HasUniqueEmailIndexAsync(cancellationToken))
        {
            throw new DependencyUnavailableAppException("Admin bootstrap requires the unique email index.");
        }

        var email = settings.Email.Trim().ToLowerInvariant();
        if (await users.GetByEmailAsync(email, cancellationToken) is not null)
        {
            throw new ConflictAppException("An account with the configured Admin email already exists.");
        }

        var now = DateTime.UtcNow;
        var admin = new User
        {
            Id = ObjectId.GenerateNewId(),
            FullName = settings.FullName.Trim(),
            Email = email,
            PhoneNumber = settings.PhoneNumber.Trim(),
            Role = UserRoles.Admin,
            CreatedAt = now,
            UpdatedAt = now
        };
        admin.PasswordHash = passwordHasher.HashPassword(admin, settings.Password);
        if (!Validator.TryValidateObject(admin, new ValidationContext(admin), [], validateAllProperties: true))
        {
            throw new InvalidOperationException("Admin bootstrap settings are invalid.");
        }

        try
        {
            await users.InsertAsync(admin, cancellationToken);
        }
        catch (MongoWriteException exception) when (exception.WriteError.Category == ServerErrorCategory.DuplicateKey)
        {
            if (await users.GetAnyAdminAsync(cancellationToken) is not null)
            {
                return false;
            }

            throw new ConflictAppException("The configured Admin email is already used.");
        }

        return true;
    }
}
