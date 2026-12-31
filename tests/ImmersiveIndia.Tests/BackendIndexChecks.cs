using ImmersiveIndia.Api.Infrastructure.MongoDB;
using MongoDB.Bson;

internal static class BackendIndexChecks
{
    public static void Run()
    {
        foreach (var definition in BackendIndexDefinition.Required)
        {
            var index = new BsonDocument
            {
                ["key"] = new BsonDocument(definition.Field, 1),
                ["unique"] = true
            };
            Check(definition.IsEquivalent(index), "Required index was rejected.");
            index["unique"] = false;
            Check(!definition.IsEquivalent(index), "Nonunique index was accepted.");
            index["unique"] = true;
            index["sparse"] = true;
            Check(!definition.IsEquivalent(index), "Sparse index was accepted.");
            index.Remove("sparse");
            index["partialFilterExpression"] = new BsonDocument(definition.Field,
                new BsonDocument("$type", "number"));
            Check(!definition.IsEquivalent(index), "Incorrect partial filter was accepted.");
        }
        Check(BackendIndexDefinition.Required.Count == 3, "Unexpected index scope.");
        Check(BackendIndexDefinition.Required.Any(d => d.Collection == "shops" && d.Field == "shopRequestId"),
            "Shop request uniqueness is required.");
        Console.WriteLine("Backend index definition checks passed without database access.");
    }

    private static void Check(bool condition, string message)
    {
        if (!condition) throw new InvalidOperationException(message);
    }
}
