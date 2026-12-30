using ImmersiveIndia.Api.Models;
using ImmersiveIndia.Api.Repositories.Implementations;
using MongoDB.Bson;
using MongoDB.Driver;

namespace ImmersiveIndia.Api.Infrastructure.MongoDB;

public sealed class UserEmailIndexPreflightException(string message) : Exception(message);

public sealed class UserEmailIndexProvisioner(IMongoDbContext context)
{
    private IMongoCollection<User> Collection => context.GetCollection<User>(UserRepository.CollectionName);

    public async Task<(bool Exists, int UserCount)> InspectAsync(CancellationToken cancellationToken = default)
    {
        var indexes = await ReadIndexesAsync(cancellationToken);
        if (indexes.Any(index => UserEmailIndexDefinition.TargetsEmail(index) &&
                                 !UserEmailIndexDefinition.IsEquivalent(index)))
        {
            throw new UserEmailIndexPreflightException("A conflicting email index already exists. No database changes were made.");
        }

        var emails = await Collection.Find(Builders<User>.Filter.Empty)
            .Project(user => user.Email)
            .ToListAsync(cancellationToken);
        var normalized = new HashSet<string>(StringComparer.Ordinal);
        foreach (var email in emails)
        {
            if (string.IsNullOrWhiteSpace(email) || email != email.Trim().ToLowerInvariant() ||
                !normalized.Add(email))
            {
                throw new UserEmailIndexPreflightException(
                    "Existing user emails are invalid, unnormalized, or duplicated. No database changes were made.");
            }
        }

        return (indexes.Any(UserEmailIndexDefinition.IsEquivalent), emails.Count);
    }

    public async Task<bool> EnsureAsync(CancellationToken cancellationToken = default)
    {
        var inspection = await InspectAsync(cancellationToken);
        if (inspection.Exists)
        {
            return false;
        }

        await Collection.Indexes.CreateOneAsync(new CreateIndexModel<User>(
            Builders<User>.IndexKeys.Ascending(user => user.Email),
            new CreateIndexOptions { Name = UserEmailIndexDefinition.Name, Unique = true }),
            cancellationToken: cancellationToken);
        if (!(await InspectAsync(cancellationToken)).Exists)
        {
            throw new InvalidOperationException("Unique email index verification failed.");
        }

        return true;
    }

    private async Task<IReadOnlyList<BsonDocument>> ReadIndexesAsync(CancellationToken cancellationToken)
    {
        try
        {
            using var cursor = await Collection.Indexes.ListAsync(cancellationToken);
            return await cursor.ToListAsync(cancellationToken);
        }
        catch (MongoCommandException exception) when (exception.Code == 26)
        {
            // NamespaceNotFound: an empty users collection has no indexes yet.
            return [];
        }
    }
}
