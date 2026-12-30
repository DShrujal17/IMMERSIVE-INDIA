using MongoDB.Bson;

namespace ImmersiveIndia.Api.Infrastructure.MongoDB;

public sealed record BackendIndexDefinition(string Collection, string Field, string Name, bool StringPartial = false)
{
    public static IReadOnlyList<BackendIndexDefinition> Required { get; } =
    [
        new("users", "email", UserEmailIndexDefinition.Name),
        new("assets", "storageKey", "ux_assets_storageKey"),
        new("shops", "pilotSlot", "ux_shops_pilotSlot", true),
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

        if (!StringPartial)
            return !index.Contains("partialFilterExpression");

        if (!index.TryGetValue("partialFilterExpression", out var partial) || !partial.IsBsonDocument)
            return false;
        var filter = partial.AsBsonDocument;
        if (filter.ElementCount != 1 || !filter.TryGetValue(Field, out var field) || !field.IsBsonDocument)
            return false;
        var condition = field.AsBsonDocument;
        return condition.ElementCount == 1 && condition.TryGetValue("$type", out var type) &&
            ((type.IsString && type.AsString == "string") || (type.IsInt32 && type.AsInt32 == 2));
    }
}
