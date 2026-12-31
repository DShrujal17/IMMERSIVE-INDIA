using System.Text.Json;
using ImmersiveIndia.Api.DTOs.Shops;
using ImmersiveIndia.Api.Exceptions;
using ImmersiveIndia.Api.Models;
using ImmersiveIndia.Api.Repositories.Interfaces;
using ImmersiveIndia.Api.Services.Implementations;
using MongoDB.Bson;
using MongoDB.Bson.Serialization;

internal static class ShopServiceChecks
{
    public static async Task RunAsync()
    {
        var ownerId = ObjectId.GenerateNewId();
        var otherOwnerId = ObjectId.GenerateNewId();
        var visible = MakeShop(ownerId, isActive: true, isProfileVisible: true);
        var hidden = MakeShop(ownerId, isActive: true, isProfileVisible: false);
        var inactive = MakeShop(ownerId, isActive: false, isProfileVisible: true);
        var other = MakeShop(otherOwnerId, isActive: true, isProfileVisible: true);
        var legacy = visible.ToBsonDocument();
        legacy["pilotSlot"] = "pilot-1";
        var readLegacy = BsonSerializer.Deserialize<Shop>(legacy);
        Check(readLegacy.Id == visible.Id && !readLegacy.ToBsonDocument().Contains("pilotSlot"),
            "Legacy pilot slot should be readable and omitted from new shop documents.");
        var service = new ShopService(new FakeShopRepository([visible, hidden, inactive, other]));

        var publicList = await service.GetPublicShopsAsync();
        Check(publicList.Items.Count == 2, "Public shop list exposed a hidden or inactive shop.");
        CheckListEnvelope(publicList);
        var publicShop = await service.GetPublicShopByIdAsync(visible.Id);
        Check(publicShop.Id == visible.Id.ToString() && !publicShop.IsPublished,
            "A visible approved shop should be public before 3D publication.");
        Check(publicShop.PhotoAssetIds.Single() == visible.PhotoAssetIds.Single().ToString(),
            "Public shop photos were not mapped.");
        var publicJson = JsonSerializer.Serialize(publicShop, new JsonSerializerOptions(JsonSerializerDefaults.Web));
        Check(!publicJson.Contains("contactNumber", StringComparison.OrdinalIgnoreCase) &&
              !publicJson.Contains("ownerId", StringComparison.OrdinalIgnoreCase) &&
              !publicJson.Contains("shopRequestId", StringComparison.OrdinalIgnoreCase) &&
              !publicJson.Contains("pilotSlot", StringComparison.OrdinalIgnoreCase),
            "Public shop response exposed internal or private fields.");
        await ExpectAsync<NotFoundAppException>(() => service.GetPublicShopByIdAsync(hidden.Id));
        await ExpectAsync<NotFoundAppException>(() => service.GetPublicShopByIdAsync(inactive.Id));

        var ownerList = await service.GetOwnerShopsAsync(ownerId);
        Check(ownerList.Items.Count == 3 && ownerList.Items.All(shop => shop.OwnerId == ownerId.ToString()),
            "Owner list included another owner's shop or omitted an inactive owned shop.");
        CheckListEnvelope(ownerList);
        var ownerShop = await service.GetOwnerShopByIdAsync(ownerId, inactive.Id);
        Check(!ownerShop.IsActive && ownerShop.ContactNumber == inactive.ContactNumber,
            "Owner could not view their inactive approved shop details.");
        await ExpectAsync<ForbiddenAppException>(() => service.GetOwnerShopByIdAsync(otherOwnerId, visible.Id));
        await ExpectAsync<NotFoundAppException>(() => service.GetOwnerShopByIdAsync(ownerId, ObjectId.GenerateNewId()));

        Check(typeof(ShopPublicResponse).GetProperty(nameof(ShopOwnerResponse.ContactNumber)) is null,
            "Public DTO gained a business contact field.");
        Console.WriteLine("API-05 shop retrieval checks passed without database access.");
    }

    private static Shop MakeShop(ObjectId ownerId, bool isActive, bool isProfileVisible) => new()
    {
        Id = ObjectId.GenerateNewId(),
        OwnerId = ownerId,
        ShopRequestId = ObjectId.GenerateNewId(),
        Name = "Test shop",
        Description = "Test description",
        Address = new ShopAddress
        {
            Street = "Market Road", City = "Pune", State = "Maharashtra",
            PostalCode = "411001", Country = "India"
        },
        ContactNumber = "0000000000",
        PhotoAssetIds = [ObjectId.GenerateNewId()],
        IsActive = isActive,
        IsProfileVisible = isProfileVisible,
        IsPublished = false,
        CreatedAt = DateTime.UtcNow
    };

    private static void Check(bool condition, string message)
    {
        if (!condition) throw new InvalidOperationException(message);
    }

    private static void CheckListEnvelope<T>(ShopListResponse<T> response)
    {
        using var json = JsonDocument.Parse(JsonSerializer.Serialize(
            response, new JsonSerializerOptions(JsonSerializerDefaults.Web)));
        Check(json.RootElement.EnumerateObject().Count() == 1 &&
              json.RootElement.TryGetProperty("items", out var items) &&
              items.ValueKind == JsonValueKind.Array,
            "Shop list response does not use the approved items envelope.");
    }

    private static async Task ExpectAsync<T>(Func<Task> action) where T : Exception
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

    private sealed class FakeShopRepository(IReadOnlyList<Shop> shops) : IShopRepository
    {
        public Task<bool> IsPublicPhotoAsync(ObjectId assetId, CancellationToken cancellationToken = default) =>
            Task.FromResult(shops.Any(shop => shop.IsActive && shop.IsProfileVisible &&
                shop.PhotoAssetIds.Contains(assetId)));

        public Task<IReadOnlyList<Shop>> GetPublicShopsAsync(CancellationToken cancellationToken = default) =>
            Task.FromResult<IReadOnlyList<Shop>>(shops.Where(shop => shop.IsActive && shop.IsProfileVisible).ToList());

        public Task<Shop?> GetByIdAsync(ObjectId shopId, CancellationToken cancellationToken = default) =>
            Task.FromResult(shops.FirstOrDefault(shop => shop.Id == shopId));

        public Task<IReadOnlyList<Shop>> GetByOwnerIdAsync(
            ObjectId ownerId, CancellationToken cancellationToken = default) =>
            Task.FromResult<IReadOnlyList<Shop>>(shops.Where(shop => shop.OwnerId == ownerId).ToList());

        public Task UpdateScenePublicationAsync(
            ObjectId shopId, ObjectId? startSceneId, bool isPublished, ObjectId? publishedBy,
            DateTime? publishedAt, CancellationToken cancellationToken = default) =>
            throw new NotSupportedException();
    }
}
