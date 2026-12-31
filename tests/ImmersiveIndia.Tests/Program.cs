using System.IdentityModel.Tokens.Jwt;
using System.Security.Cryptography;
using System.Text;
using ImmersiveIndia.Api.Configuration;
using ImmersiveIndia.Api.DTOs.Auth;
using ImmersiveIndia.Api.Exceptions;
using ImmersiveIndia.Api.Infrastructure.MongoDB;
using ImmersiveIndia.Api.Models;
using ImmersiveIndia.Api.Repositories.Interfaces;
using ImmersiveIndia.Api.Services.Implementations;
using Microsoft.AspNetCore.Identity;
using Microsoft.IdentityModel.Tokens;
using MongoDB.Bson;

if (args.Contains("--atlas-auth-check", StringComparer.Ordinal))
{
    await AtlasAuthIntegration.RunAsync();
    return;
}

if (args.Contains("--multi-shop-integration", StringComparer.Ordinal))
{
    try { await MultiShopIntegration.RunAsync(); }
    catch (Exception exception)
    {
        Console.Error.WriteLine($"Local multi-shop test failed ({exception.GetType().Name}). Review fixture cleanup before retrying.");
        Environment.ExitCode = 1;
    }
    return;
}

var users = new FakeUserRepository();
var hasher = new PasswordHasher<User>();
var jwt = new JwtSettings
{
    Issuer = "ImmersiveIndia.Tests",
    Audience = "ImmersiveIndia.Tests.Client",
    Key = Convert.ToBase64String(RandomNumberGenerator.GetBytes(32)),
    AccessTokenMinutes = 30
};
var auth = new AuthService(users, hasher, new JwtTokenService(jwt));

await ExpectAsync<BadRequestAppException>(() => auth.RegisterAsync(new RegisterRequest
{
    FullName = "Test Admin", Email = "admin@example.test", PhoneNumber = "12345678",
    Password = "sample-pass", Role = UserRoles.Admin
}));
Check(users.All.Count == 0, "Public Admin registration inserted a user.");
await ExpectAsync<BadRequestAppException>(() => auth.RegisterAsync(new RegisterRequest
{
    FullName = "Test Owner", Email = "owner@example.test", PhoneNumber = "12345678",
    Password = "short7!", Role = UserRoles.Owner
}));
Check(users.All.Count == 0, "A short password was accepted.");

users.HasIndex = false;
await ExpectAsync<DependencyUnavailableAppException>(() => auth.RegisterAsync(new RegisterRequest
{
    FullName = "Test Owner", Email = "owner@example.test", PhoneNumber = "12345678",
    Password = "sample-pass", Role = UserRoles.Owner
}));
Check(users.All.Count == 0, "Registration wrote without the unique email index.");
users.HasIndex = true;

var registered = await auth.RegisterAsync(new RegisterRequest
{
    FullName = "Test Owner", Email = " OWNER@EXAMPLE.TEST ", PhoneNumber = "12345678",
    Password = "sample-pass", Role = UserRoles.Owner
});
Check(registered.Role == UserRoles.Owner && registered.FullName == "Test Owner", "Registration response is wrong.");
var stored = users.All.Single();
Check(stored.Email == "owner@example.test", "Email was not normalized.");
Check(stored.PasswordHash != "sample-pass", "Password was stored in plain text.");
Check(hasher.VerifyHashedPassword(stored, stored.PasswordHash, "sample-pass") != PasswordVerificationResult.Failed,
    "Stored password hash cannot be verified.");
await ExpectAsync<ConflictAppException>(() => auth.RegisterAsync(new RegisterRequest
{
    FullName = "Second Owner", Email = "owner@example.test", PhoneNumber = "12345678",
    Password = "sample-pass", Role = UserRoles.Owner
}));
await ExpectAsync<UnauthorizedAppException>(() => auth.LoginAsync(new LoginRequest
{
    Email = stored.Email, Password = "incorrect"
}));

var login = await auth.LoginAsync(new LoginRequest { Email = stored.Email, Password = "sample-pass" });
Check(login.User.Id == stored.Id.ToString() && login.ExpiresAt > DateTime.UtcNow,
    "Login response is wrong.");
var handler = new JwtSecurityTokenHandler { MapInboundClaims = false };
var principal = handler.ValidateToken(login.AccessToken, new TokenValidationParameters
{
    ValidateIssuer = true,
    ValidIssuer = jwt.Issuer,
    ValidateAudience = true,
    ValidAudience = jwt.Audience,
    ValidateLifetime = true,
    ValidateIssuerSigningKey = true,
    IssuerSigningKey = new SymmetricSecurityKey(Encoding.UTF8.GetBytes(jwt.Key)),
    ValidAlgorithms = [SecurityAlgorithms.HmacSha256],
    NameClaimType = "sub",
    RoleClaimType = "role"
}, out _);
Check(principal.FindFirst("sub")?.Value == stored.Id.ToString() && principal.IsInRole(UserRoles.Owner),
    "JWT subject or Owner role claim is wrong.");
await ExpectAsync<SecurityTokenInvalidAudienceException>(() => Task.Run(() =>
    handler.ValidateToken(login.AccessToken, new TokenValidationParameters
    {
        ValidateIssuer = true,
        ValidIssuer = jwt.Issuer,
        ValidateAudience = true,
        ValidAudience = "wrong-audience",
        ValidateIssuerSigningKey = true,
        IssuerSigningKey = new SymmetricSecurityKey(Encoding.UTF8.GetBytes(jwt.Key)),
        ValidAlgorithms = [SecurityAlgorithms.HmacSha256]
    }, out _)));

Check((await auth.GetMeAsync(stored.Id)).Id == stored.Id.ToString(), "The current-user response is wrong.");
stored.IsActive = false;
await ExpectAsync<UnauthorizedAppException>(() => auth.LoginAsync(new LoginRequest
{
    Email = stored.Email, Password = "sample-pass"
}));
await ExpectAsync<UnauthorizedAppException>(() => auth.GetMeAsync(stored.Id));

var bootstrap = new AdminBootstrapService(users, hasher, new AdminBootstrapSettings
{
    FullName = "Test Administrator", Email = " ADMIN@EXAMPLE.TEST ",
    PhoneNumber = "12345678", Password = "sample-pass"
});
Check(await bootstrap.BootstrapAsync(), "First Admin bootstrap did not create an Admin.");
Check(!await bootstrap.BootstrapAsync(), "Repeated Admin bootstrap made changes.");
Check(users.All.Count(user => user.Role == UserRoles.Admin) == 1, "Admin bootstrap duplicated the Admin.");
var admin = users.All.Single(user => user.Role == UserRoles.Admin);
Check(admin.Email == "admin@example.test" && admin.PasswordHash != "sample-pass",
    "Admin credentials were not normalized and hashed.");

var uniqueEmailIndex = new BsonDocument
{
    ["key"] = new BsonDocument("email", 1),
    ["unique"] = true
};
Check(UserEmailIndexDefinition.IsEquivalent(uniqueEmailIndex), "Unique email index was not recognized.");
uniqueEmailIndex["partialFilterExpression"] = new BsonDocument("role", UserRoles.Admin);
Check(!UserEmailIndexDefinition.IsEquivalent(uniqueEmailIndex), "A partial email index was accepted.");

Console.WriteLine("API-10 auth checks passed without database access.");
BackendIndexChecks.Run();
await ShopServiceChecks.RunAsync();
await ProductCatalogueChecks.RunAsync();
await OwnerProductChecks.RunAsync();
await ShopPhotoChecks.RunAsync();
await ShopRequestChecks.RunAsync();
await AdminReviewChecks.RunAsync();

static void Check(bool condition, string message)
{
    if (!condition) throw new InvalidOperationException(message);
}

static async Task ExpectAsync<T>(Func<Task> action) where T : Exception
{
    try
    {
        await action();
    }
    catch (T)
    {
        return;
    }

    throw new InvalidOperationException($"Expected {typeof(T).Name}.");
}

internal sealed class FakeUserRepository : IUserRepository
{
    public List<User> All { get; } = [];
    public bool HasIndex { get; set; } = true;

    public Task<bool> HasUniqueEmailIndexAsync(CancellationToken cancellationToken = default) =>
        Task.FromResult(HasIndex);

    public Task<User?> GetByEmailAsync(string email, CancellationToken cancellationToken = default) =>
        Task.FromResult(All.FirstOrDefault(user => user.Email == email));

    public Task<User?> GetByIdAsync(ObjectId id, CancellationToken cancellationToken = default) =>
        Task.FromResult(All.FirstOrDefault(user => user.Id == id));

    public Task<User?> GetAnyAdminAsync(CancellationToken cancellationToken = default) =>
        Task.FromResult(All.FirstOrDefault(user => user.Role == UserRoles.Admin));

    public Task InsertAsync(User user, CancellationToken cancellationToken = default)
    {
        All.Add(user);
        return Task.CompletedTask;
    }
}
