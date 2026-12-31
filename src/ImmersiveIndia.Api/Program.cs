using System.IdentityModel.Tokens.Jwt;
using System.Security.Claims;
using System.Text;
using ImmersiveIndia.Api.Authorization;
using ImmersiveIndia.Api.Configuration;
using ImmersiveIndia.Api.HealthChecks;
using ImmersiveIndia.Api.Infrastructure.MongoDB;
using ImmersiveIndia.Api.Middleware;
using ImmersiveIndia.Api.Models;
using ImmersiveIndia.Api.Repositories.Implementations;
using ImmersiveIndia.Api.Repositories.Interfaces;
using ImmersiveIndia.Api.Services.Implementations;
using ImmersiveIndia.Api.Services.Interfaces;
using Microsoft.AspNetCore.Authentication.JwtBearer;
using Microsoft.AspNetCore.Authorization;
using Microsoft.AspNetCore.Identity;
using Microsoft.IdentityModel.Tokens;
using Microsoft.OpenApi;
using MongoDB.Bson;

LoadRootDotEnv();

var bootstrapAdmin = args.Contains("--bootstrap-admin", StringComparer.Ordinal);
var inspectUserIndex = args.Contains("--inspect-user-email-index", StringComparer.Ordinal);
var ensureUserIndex = args.Contains("--ensure-user-email-index", StringComparer.Ordinal);
var ensureBackendIndexes = args.Contains("--ensure-backend-indexes", StringComparer.Ordinal);
if (new[] { bootstrapAdmin, inspectUserIndex, ensureUserIndex, ensureBackendIndexes }.Count(selected => selected) > 1)
{
    throw new InvalidOperationException("Choose only one maintenance command.");
}

var hostArgs = args.Where(arg => arg is not (
    "--bootstrap-admin" or "--inspect-user-email-index" or "--ensure-user-email-index" or
    "--ensure-backend-indexes")).ToArray();
var builder = WebApplication.CreateBuilder(hostArgs);

var jwtSettings = builder.Configuration.GetSection(JwtSettings.SectionName).Get<JwtSettings>() ?? new();
if (!bootstrapAdmin && !inspectUserIndex && !ensureUserIndex && !ensureBackendIndexes)
{
    jwtSettings.Validate();
}

var adminSettings = builder.Configuration.GetSection(AdminBootstrapSettings.SectionName)
    .Get<AdminBootstrapSettings>() ?? new();

builder.Services.AddSingleton(jwtSettings);
builder.Services.AddSingleton(adminSettings);
builder.Services.Configure<MongoDbSettings>(builder.Configuration.GetSection(MongoDbSettings.SectionName));
builder.Services.Configure<FileStorageSettings>(builder.Configuration.GetSection(FileStorageSettings.SectionName));
builder.Services.Configure<ReconstructionSettings>(builder.Configuration.GetSection(ReconstructionSettings.SectionName));
builder.Services.AddHttpClient("Reconstruction", (sp, client) =>
{
    var settings = sp.GetRequiredService<Microsoft.Extensions.Options.IOptions<ReconstructionSettings>>().Value;
    client.Timeout = TimeSpan.FromSeconds(Math.Max(10, settings.TimeoutSeconds));
});
builder.Services.AddSingleton<IMongoDbContext, MongoDbContext>();
builder.Services.AddHttpClient("Cloudinary", client =>
{
    client.Timeout = TimeSpan.FromSeconds(60);
});
var storageProvider = builder.Configuration.GetValue<string>("FileStorage:Provider");
if (string.Equals(storageProvider, "Cloudinary", StringComparison.OrdinalIgnoreCase))
{
    builder.Services.AddSingleton<IFileStorage, CloudinaryFileStorage>();
}
else if (string.Equals(storageProvider, "S3", StringComparison.OrdinalIgnoreCase))
{
    builder.Services.AddSingleton<IFileStorage, S3FileStorage>();
}
else
{
    builder.Services.AddSingleton<IFileStorage, VolumeFileStorage>();
}
builder.Services.AddScoped<UserEmailIndexProvisioner>();
builder.Services.AddScoped<BackendIndexProvisioner>();
builder.Services.AddScoped<IUserRepository, UserRepository>();
builder.Services.AddScoped<IShopRepository, ShopRepository>();
builder.Services.AddScoped<IProductRepository, ProductRepository>();
builder.Services.AddScoped<IAssetRepository, AssetRepository>();
builder.Services.AddScoped<ISceneRepository, SceneRepository>();
builder.Services.AddScoped<IHotspotRepository, HotspotRepository>();
builder.Services.AddScoped<IShopRequestRepository, ShopRequestRepository>();
builder.Services.AddScoped<IAuthService, AuthService>();
builder.Services.AddScoped<IShopService, ShopService>();
builder.Services.AddScoped<IProductCatalogueService, ProductCatalogueService>();
builder.Services.AddScoped<IOwnerProductService, OwnerProductService>();
builder.Services.AddScoped<IProduct3dService, Product3dService>();
builder.Services.AddScoped<IShopPhotoService, ShopPhotoService>();
builder.Services.AddScoped<IShopRequestService, ShopRequestService>();
builder.Services.AddScoped<IAdminShopRequestService, AdminShopRequestService>();
builder.Services.AddScoped<IAdminSceneService, AdminSceneService>();
builder.Services.AddScoped<IShopPhotoContentService, ShopPhotoContentService>();
builder.Services.AddScoped<IAdminBootstrapService, AdminBootstrapService>();
builder.Services.AddSingleton<IJwtTokenService, JwtTokenService>();
builder.Services.AddSingleton<IPasswordHasher<User>, PasswordHasher<User>>();

builder.Services.AddProblemDetails();
builder.Services.AddExceptionHandler<GlobalExceptionHandler>();
builder.Services.AddControllers();
builder.Services.AddSwaggerGen(options =>
{
    options.AddSecurityDefinition("Bearer", new OpenApiSecurityScheme
    {
        Type = SecuritySchemeType.Http,
        Scheme = "bearer",
        BearerFormat = "JWT",
        Description = "JWT access token"
    });
    options.AddSecurityRequirement(document => new OpenApiSecurityRequirement
    {
        [new OpenApiSecuritySchemeReference("Bearer", document)] = []
    });
    options.OperationFilter<BearerSecurityOperationFilter>();
});

builder.Services.AddAuthentication(JwtBearerDefaults.AuthenticationScheme)
    .AddJwtBearer(options =>
    {
        options.MapInboundClaims = false;
        options.TokenValidationParameters = new TokenValidationParameters
        {
            ValidateIssuer = true,
            ValidIssuer = jwtSettings.Issuer,
            ValidateAudience = true,
            ValidAudience = jwtSettings.Audience,
            ValidateLifetime = true,
            RequireExpirationTime = true,
            RequireSignedTokens = true,
            ValidateIssuerSigningKey = true,
            IssuerSigningKey = new SymmetricSecurityKey(Encoding.UTF8.GetBytes(jwtSettings.Key)),
            ValidAlgorithms = [SecurityAlgorithms.HmacSha256],
            NameClaimType = JwtRegisteredClaimNames.Sub,
            RoleClaimType = "role",
            ClockSkew = TimeSpan.FromSeconds(30)
        };
        options.Events = new JwtBearerEvents
        {
            OnChallenge = context =>
            {
                context.HandleResponse();
                context.Response.Headers.WWWAuthenticate = "Bearer";
                return AuthFailureResponse.WriteAsync(context.HttpContext, StatusCodes.Status401Unauthorized);
            },
            OnForbidden = context =>
                AuthFailureResponse.WriteAsync(context.HttpContext, StatusCodes.Status403Forbidden),
            OnTokenValidated = async context =>
            {
                var subject = context.Principal?.FindFirstValue(JwtRegisteredClaimNames.Sub);
                var role = context.Principal?.FindFirstValue("role");
                if (!ObjectId.TryParse(subject, out var userId) ||
                    role is not (UserRoles.Customer or UserRoles.Owner or UserRoles.Admin))
                {
                    context.Fail("Invalid user identity.");
                    return;
                }

                var repository = context.HttpContext.RequestServices.GetRequiredService<IUserRepository>();
                var user = await repository.GetByIdAsync(userId, context.HttpContext.RequestAborted);
                if (user is null || !user.IsActive || user.Role != role)
                {
                    context.Fail("Inactive or invalid user identity.");
                }
            }
        };
    });
builder.Services.AddAuthorization(options =>
{
    options.AddPolicy("Owner", policy => policy.RequireRole(UserRoles.Owner));
    options.AddPolicy("Admin", policy => policy.RequireRole(UserRoles.Admin));
    options.FallbackPolicy = new AuthorizationPolicyBuilder()
        .RequireAuthenticatedUser()
        .Build();
});
builder.Services.AddHealthChecks().AddCheck<MongoDbHealthCheck>("mongodb", tags: ["ready"]);

var app = builder.Build();

if (ensureBackendIndexes)
{
    try
    {
        using var scope = app.Services.CreateScope();
        var provisioner = scope.ServiceProvider.GetRequiredService<BackendIndexProvisioner>();
        var created = await provisioner.EnsureAsync();
        Console.WriteLine($"Required backend indexes verified. Created: {created}.");
    }
    catch (UserEmailIndexPreflightException exception)
    {
        Console.Error.WriteLine(exception.Message);
        Environment.ExitCode = 2;
    }
    catch (Exception exception)
    {
        Console.Error.WriteLine($"Index initialization failed: {exception.GetType().Name}. Inspect indexes before retrying.");
        Environment.ExitCode = 1;
    }
    return;
}

if (inspectUserIndex || ensureUserIndex)
{
    try
    {
        using var scope = app.Services.CreateScope();
        var provisioner = scope.ServiceProvider.GetRequiredService<UserEmailIndexProvisioner>();
        if (inspectUserIndex)
        {
            var inspection = await provisioner.InspectAsync();
            Console.WriteLine($"Users inspected: {inspection.UserCount}; unique email index exists: {inspection.Exists}.");
        }
        else
        {
            var created = await provisioner.EnsureAsync();
            Console.WriteLine(created ? "Unique email index created and verified." : "Unique email index already exists; no changes made.");
        }
    }
    catch (UserEmailIndexPreflightException exception)
    {
        Console.Error.WriteLine(exception.Message);
        Environment.ExitCode = 2;
    }
    catch (Exception exception)
    {
        Console.Error.WriteLine($"Index command failed: {exception.GetType().Name}. No further changes attempted.");
        Environment.ExitCode = 1;
    }

    return;
}

if (bootstrapAdmin)
{
    try
    {
        using var scope = app.Services.CreateScope();
        var created = await scope.ServiceProvider.GetRequiredService<IAdminBootstrapService>()
            .BootstrapAsync();
        Console.WriteLine(created ? "Admin account created." : "An Admin account already exists; no changes made.");
    }
    catch (Exception exception)
    {
        Console.Error.WriteLine($"Admin bootstrap failed: {exception.GetType().Name}. No credentials were displayed.");
        Environment.ExitCode = 1;
    }

    return;
}

app.UseExceptionHandler();
if (app.Environment.IsDevelopment())
{
    app.UseSwagger();
    app.UseSwaggerUI();
}

app.UseAuthentication();
app.UseAuthorization();
app.MapControllers();

app.Run();

public partial class Program
{
    private static void LoadRootDotEnv()
    {
        foreach (var startDir in new[] { Directory.GetCurrentDirectory(), AppContext.BaseDirectory })
        {
            for (var dir = new DirectoryInfo(startDir); dir is not null; dir = dir.Parent)
            {
                var envFile = Path.Combine(dir.FullName, ".env");
                if (!File.Exists(envFile)) continue;

                foreach (var rawLine in File.ReadAllLines(envFile))
                {
                    var line = rawLine.Trim();
                    if (string.IsNullOrEmpty(line) || line.StartsWith('#')) continue;
                    var idx = line.IndexOf('=');
                    if (idx <= 0) continue;

                    var key = line[..idx].Trim();
                    var val = line[(idx + 1)..].Trim();
                    if (val.Length >= 2 &&
                        ((val.StartsWith('"') && val.EndsWith('"')) || (val.StartsWith('\'') && val.EndsWith('\''))))
                    {
                        val = val[1..^1];
                    }

                    if (string.IsNullOrEmpty(Environment.GetEnvironmentVariable(key)))
                    {
                        Environment.SetEnvironmentVariable(key, val);
                    }
                }
                return;
            }
        }
    }
}
