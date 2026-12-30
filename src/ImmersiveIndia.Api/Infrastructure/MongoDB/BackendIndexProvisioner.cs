using MongoDB.Bson;
using MongoDB.Driver;

namespace ImmersiveIndia.Api.Infrastructure.MongoDB;

// Only invoked by the explicit maintenance command.
public sealed class BackendIndexProvisioner(IMongoDbContext context, UserEmailIndexProvisioner emailIndexes)
{
    public async Task<int> EnsureAsync(CancellationToken cancellationToken = default)
    {
        // Preflight every collection before attempting any writes.
        await emailIndexes.InspectAsync(cancellationToken);
        var missing = new List<BackendIndexDefinition>();
        foreach (var definition in BackendIndexDefinition.Required)
        {
            var indexes = await ReadIndexesAsync(definition.Collection, cancellationToken);
            var existing = indexes.Where(definition.TargetsField).ToList();
            if (existing.Any(index => !definition.IsEquivalent(index)) ||
                indexes.Any(index => index.GetValue("name", "").AsString == definition.Name &&
                                     !definition.IsEquivalent(index)))
                throw new UserEmailIndexPreflightException(
                    $"Conflicting index on {definition.Collection}.{definition.Field}. No writes attempted.");

            await CheckDataAsync(definition, cancellationToken);
            if (existing.Count == 0)
                missing.Add(definition);
        }

        var created = 0;
        foreach (var definition in missing)
        {
            if (definition.Collection == "users")
            {
                if (await emailIndexes.EnsureAsync(cancellationToken)) created++;
                continue;
            }

            var collection = context.GetCollection<BsonDocument>(definition.Collection);
            var options = new CreateIndexOptions<BsonDocument> { Name = definition.Name, Unique = true };
            if (definition.StringPartial)
                options.PartialFilterExpression = new BsonDocumentFilterDefinition<BsonDocument>(
                    new BsonDocument(definition.Field, new BsonDocument("$type", "string")));
            var keys = new BsonDocumentIndexKeysDefinition<BsonDocument>(new BsonDocument(definition.Field, 1));
            await collection.Indexes.CreateOneAsync(new CreateIndexModel<BsonDocument>(keys, options),
                cancellationToken: cancellationToken);
            created++;
        }

        foreach (var definition in BackendIndexDefinition.Required)
            if (!(await ReadIndexesAsync(definition.Collection, cancellationToken)).Any(definition.IsEquivalent))
                throw new InvalidOperationException("Required index verification failed.");
        return created;
    }

    private async Task<IReadOnlyList<BsonDocument>> ReadIndexesAsync(string name, CancellationToken cancellationToken)
    {
        try
        {
            using var cursor = await context.GetCollection<BsonDocument>(name).Indexes.ListAsync(cancellationToken);
            return await cursor.ToListAsync(cancellationToken);
        }
        catch (MongoCommandException exception) when (exception.Code == 26)
        {
            return [];
        }
    }

    private async Task CheckDataAsync(BackendIndexDefinition definition, CancellationToken cancellationToken)
    {
        var collection = context.GetCollection<BsonDocument>(definition.Collection);
        var field = definition.Field;
        var type = field == "shopRequestId" ? "objectId" : "string";
        // Pilot slots may be absent. Other indexed fields must have a valid scalar value.
        var validTypes = definition.StringPartial ? new BsonArray { "missing", "string" } : new BsonArray { type };
        var typeCheck = new BsonDocument("$in", new BsonArray
        {
            new BsonDocument("$type", "$" + field), validTypes
        });
        var invalid = new BsonDocument("$expr", new BsonDocument("$not", new BsonArray { typeCheck }));
        if (field == "storageKey")
            invalid = new BsonDocument("$or", new BsonArray { invalid, new BsonDocument(field, "") });
        if (await collection.CountDocumentsAsync(invalid, new CountOptions { Limit = 1 }, cancellationToken) > 0)
            throw new UserEmailIndexPreflightException(
                $"Invalid {definition.Collection}.{field} values. No writes attempted.");

        var filter = definition.StringPartial
            ? new BsonDocument(field, new BsonDocument("$type", "string"))
            : new BsonDocument();
        var pipeline = new[]
        {
            new BsonDocument("$match", filter),
            new BsonDocument("$group", new BsonDocument
            {
                ["_id"] = "$" + field, ["count"] = new BsonDocument("$sum", 1)
            }),
            new BsonDocument("$match", new BsonDocument("count", new BsonDocument("$gt", 1))),
            new BsonDocument("$limit", 1)
        };
        using var duplicates = await collection.AggregateAsync<BsonDocument>(pipeline, cancellationToken: cancellationToken);
        if ((await duplicates.ToListAsync(cancellationToken)).Count > 0)
            throw new UserEmailIndexPreflightException(
                $"Duplicate {definition.Collection}.{field} values. No writes attempted.");
    }
}
