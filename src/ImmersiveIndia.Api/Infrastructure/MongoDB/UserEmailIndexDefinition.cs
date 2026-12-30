using MongoDB.Bson;

namespace ImmersiveIndia.Api.Infrastructure.MongoDB;

public static class UserEmailIndexDefinition
{
    public const string Name = "ux_users_email";

    public static bool TargetsEmail(BsonDocument index) =>
        index.TryGetValue("key", out var key) && key.IsBsonDocument &&
        key.AsBsonDocument.ElementCount == 1 &&
        key.AsBsonDocument.TryGetValue("email", out var order) &&
        order.IsInt32 && order.AsInt32 == 1;

    public static bool IsEquivalent(BsonDocument index) =>
        TargetsEmail(index) &&
        index.TryGetValue("unique", out var unique) && unique.IsBoolean && unique.AsBoolean &&
        !index.Contains("partialFilterExpression") && !index.Contains("sparse") &&
        !index.Contains("collation");
}
