using ImmersiveIndia.Api.Infrastructure.MongoDB;
using ImmersiveIndia.Api.Models;
using ImmersiveIndia.Api.Repositories.Interfaces;
using MongoDB.Bson;
using MongoDB.Driver;

namespace ImmersiveIndia.Api.Repositories.Implementations;

public sealed class UserRepository(IMongoDbContext context) : IUserRepository
{
    public const string CollectionName = "users";

    private IMongoCollection<User> Collection => context.GetCollection<User>(CollectionName);

    // Read-only check: registration must fail closed until the approved index is provisioned.
    public async Task<bool> HasUniqueEmailIndexAsync(CancellationToken cancellationToken = default)
    {
        using var cursor = await Collection.Indexes.ListAsync(cancellationToken);
        var indexes = await cursor.ToListAsync(cancellationToken);
        return indexes.Any(UserEmailIndexDefinition.IsEquivalent);
    }

    public async Task<User?> GetByEmailAsync(string email, CancellationToken cancellationToken = default) =>
        await Collection.Find(user => user.Email == email).FirstOrDefaultAsync(cancellationToken);

    public async Task<User?> GetByIdAsync(ObjectId id, CancellationToken cancellationToken = default) =>
        await Collection.Find(user => user.Id == id).FirstOrDefaultAsync(cancellationToken);

    public async Task<User?> GetAnyAdminAsync(CancellationToken cancellationToken = default) =>
        await Collection.Find(user => user.Role == UserRoles.Admin).FirstOrDefaultAsync(cancellationToken);

    public Task InsertAsync(User user, CancellationToken cancellationToken = default) =>
        Collection.InsertOneAsync(user, cancellationToken: cancellationToken);
}
