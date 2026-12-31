using MongoDB.Bson;

namespace ImmersiveIndia.Api.Infrastructure.MongoDB;

public sealed record BackendIndexDefinition(string Collection, string Field, string Name)
{
    public static IReadOnlyList<BackendIndexDefinition> Required { get; } =
    [
        new("users", "email", UserEmailIndexDefinition.Name),
        new("assets", "storageKey", "ux_assets_storageKey"),
        new("shops", "ownerId", "ux_shops_ownerId"),
        new("shops", "shopRequestId", "ux_shops_shopRequestId")
    ];

    public bool TargetsField(BsonDocument index) =>
        index.TryGetValue("key", out var key) && key.IsBsonDocument &&
        key.AsBsonDocument.ElementCount == 1 && key.AsBsonDocument.Contains(Field);

    public bool IsEquivalent(BsonDocument index)
    {
        if (!TargetsField(index) || !index["key"].AsBsonDocument[Field].Equals(new BsonInt32(1)) ||
            !index.TryGetValue("unique", out var unique) || !unique.IsBoolean || !unique.AsBoolean ||
            index.Contains("sparse") || index.Contains("collation"))
            return false;

        return !index.Contains("partialFilterExpression");
    }
}
