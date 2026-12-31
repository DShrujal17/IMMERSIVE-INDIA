using ImmersiveIndia.Api.Configuration;
using ImmersiveIndia.Api.Exceptions;
using ImmersiveIndia.Api.Infrastructure.MongoDB;
using ImmersiveIndia.Api.Models;
using ImmersiveIndia.Api.Repositories.Implementations;
using Microsoft.Extensions.Logging.Abstractions;
using Microsoft.Extensions.Options;
using MongoDB.Bson;
using MongoDB.Driver;

// Explicit opt-in for a dedicated local replica set. Never targets Atlas.
internal static class MultiShopIntegration
{
    public static async Task RunAsync()
    {
        const string databaseName = "immersive_india_multi_shop_test";
        var uri = Environment.GetEnvironmentVariable("IMMERSIVE_MULTI_SHOP_TEST_URI");
        if (Environment.GetEnvironmentVariable("IMMERSIVE_MULTI_SHOP_TEST_ALLOW_WRITES") != databaseName ||
            string.IsNullOrWhiteSpace(uri))
            throw new InvalidOperationException("Explicit local test database write approval is required.");

        if (!uri.StartsWith("mongodb://", StringComparison.OrdinalIgnoreCase))
            throw new InvalidOperationException("A local MongoDB replica set URI is required.");
        var url = new MongoUrl(uri);
        if (url.Servers.Count() != 1 || url.Servers.Any(s => !IsLoopback(s.Host)) ||
            !string.IsNullOrEmpty(url.DatabaseName) ||
            !uri.Contains("directConnection=true", StringComparison.OrdinalIgnoreCase))
            throw new InvalidOperationException("Use one loopback host, directConnection=true, and no database name.");

        var context = new MongoDbContext(Options.Create(new MongoDbSettings
        {
            ConnectionString = uri, DatabaseName = databaseName
        }), NullLogger<MongoDbContext>.Instance);
        var shops = context.GetCollection<Shop>("shops");
        using (var cursor = await shops.Indexes.ListAsync())
        {
            var indexes = await cursor.ToListAsync();
            var required = BackendIndexDefinition.Required.Single(d => d.Collection == "shops");
            if (!indexes.Any(required.IsEquivalent))
                throw new InvalidOperationException("Initialize the unique shop request index in the local test database first.");
        }

        var requests = context.GetCollection<ShopRequest>("shopRequests");
        var ids = Enumerable.Range(0, 5).Select(_ => ObjectId.GenerateNewId()).ToArray();
        var repository = new ShopRequestRepository(context);
        var admin = ObjectId.GenerateNewId();
        try
        {
            foreach (var id in ids)
                await requests.InsertOneAsync(new ShopRequest
                {
                    Id = id, OwnerId = ObjectId.GenerateNewId(), ShopName = "Integration shop",
                    Description = "Disposable fixture", ContactNumber = "0000000000",
                    Address = new ShopAddress { Street = "Test", City = "Test", State = "Test",
                        PostalCode = "000000", Country = "Test" },
                    PhotoAssetIds = [ObjectId.GenerateNewId()], CreatedAt = DateTime.UtcNow,
                    UpdatedAt = DateTime.UtcNow
                });

            // Simulate a legacy document without altering any existing records.
            var legacyId = ObjectId.GenerateNewId();
            await context.GetCollection<BsonDocument>("shops").InsertOneAsync(new BsonDocument
            {
                ["_id"] = legacyId, ["ownerId"] = ObjectId.GenerateNewId(), ["shopRequestId"] = ids[4],
                ["pilotSlot"] = "legacy-" + legacyId, ["name"] = "Legacy fixture"
            });
            var legacy = await shops.Find(s => s.Id == legacyId).FirstOrDefaultAsync();
            Check(legacy is not null, "Legacy shop could not be read.");

            var independent = await Task.WhenAll(ids.Take(3).Select(id => repository.ApprovePendingAsync(id, admin)));
            Check(independent.All(r => r?.Status == ShopRequestStatuses.Approved), "Independent approvals failed.");
            var races = await Task.WhenAll(Enumerable.Range(0, 8).Select(async _ =>
            {
                try { return await repository.ApprovePendingAsync(ids[3], admin); }
                catch (ConflictAppException) { return null; }
            }));
            Check(races.Count(r => r is not null) == 1, "Same-request race did not produce exactly one approval.");
            Check(await repository.ApprovePendingAsync(ids[0], admin) is null, "Repeated approval succeeded.");
            Check(await shops.CountDocumentsAsync(s => ids.Contains(s.ShopRequestId)) == 5,
                "Duplicate or missing shop documents.");
            var newShops = await context.GetCollection<BsonDocument>("shops")
                .Find(Builders<BsonDocument>.Filter.In("shopRequestId", ids.Take(4))).ToListAsync();
            Check(newShops.Count == 4 && newShops.All(s => !s.Contains("pilotSlot")),
                "New shops must not contain a pilot slot.");
            Console.WriteLine("Local MongoDB multi-shop transaction checks passed.");
        }
        finally
        {
            // Delete only the fixture IDs generated by this invocation.
            await shops.DeleteManyAsync(s => ids.Contains(s.ShopRequestId));
            await requests.DeleteManyAsync(r => ids.Contains(r.Id));
        }
    }

    private static bool IsLoopback(string host) =>
        host is "localhost" or "127.0.0.1" or "::1" or "[::1]";

    private static void Check(bool condition, string message)
    {
        if (!condition) throw new InvalidOperationException(message);
    }
}
