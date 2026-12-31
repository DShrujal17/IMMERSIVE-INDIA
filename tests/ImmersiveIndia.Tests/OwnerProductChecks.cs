using System.Text.Json;
using ImmersiveIndia.Api.DTOs.Products;
using ImmersiveIndia.Api.Exceptions;
using ImmersiveIndia.Api.Models;
using ImmersiveIndia.Api.Repositories.Interfaces;
using ImmersiveIndia.Api.Services.Implementations;
using MongoDB.Bson;

internal static class OwnerProductChecks
{
    public static async Task RunAsync()
    {
        var owner = ObjectId.GenerateNewId();
        var shop = new Shop { Id = ObjectId.GenerateNewId(), OwnerId = owner, IsActive = true, IsPublished = false };
        var otherOwner = ObjectId.GenerateNewId();
        var otherShop = new Shop { Id = ObjectId.GenerateNewId(), OwnerId = otherOwner, IsActive = true };
        var shops = new Shops(shop, otherShop);
        var products = new Products();
        var service = new OwnerProductService(products, shops);
        var input = new CreateProductRequest
        {
            Name = " Rice ", Brand = " Test ", Category = " GRAIN ", PackageSize = "1 kg",
            Description = "Rice", Price = "85.25", IsAvailable = false
        };

        var created = await service.CreateAsync(owner, shop.Id, input);
        var id = ObjectId.Parse(created.Id);
        Check(created.Category == "grain" && created.Price == "85.25" && !created.IsAvailable,
            "Creation did not normalize product fields.");
        Check(products.All.Single().ToBsonDocument()["price"].BsonType == BsonType.Decimal128,
            "Price was not stored as Decimal128.");
        Check(JsonSerializer.Serialize(created, new JsonSerializerOptions(JsonSerializerDefaults.Web))
            .Contains("\"price\":\"85.25\""), "Price was not serialized as a string.");
        Check((await service.ListAsync(owner, shop.Id, 1, 20)).TotalCount == 1, "Owner list is incorrect.");
        Check((await service.GetAsync(owner, id)).Id == created.Id, "Owner detail is incorrect.");
        await Expect<ForbiddenAppException>(() => service.GetAsync(ObjectId.GenerateNewId(), id));
        await Expect<ForbiddenAppException>(() => service.CreateAsync(ObjectId.GenerateNewId(), shop.Id, input));
        await Expect<BadRequestAppException>(() => service.UpdateAsync(owner, id, new UpdateProductRequest()));
        await Expect<BadRequestAppException>(() => service.UpdateAsync(owner, id, new UpdateProductRequest { Price = "-1" }));
        await Expect<BadRequestAppException>(() => service.UpdateAsync(owner, id, new UpdateProductRequest { Name = " " }));
        await Expect<BadRequestAppException>(() => service.CreateAsync(owner, shop.Id, new CreateProductRequest
        {
            Name = "Rice", Brand = "Test", Category = "grain", PackageSize = "1 kg",
            Description = "Rice", Price = "1.00"
        }));
        var updated = await service.UpdateAsync(owner, id, new UpdateProductRequest { IsAvailable = true, Price = "90.00" });
        Check(updated.IsAvailable && updated.Price == "90.00" && updated.Name == "Rice", "Partial update failed.");
        var otherProduct = await service.CreateAsync(otherOwner, otherShop.Id, input);
        Check((await service.GetAsync(otherOwner, ObjectId.Parse(otherProduct.Id))).ShopId == otherShop.Id.ToString(),
            "Second Owner cannot read their product.");
        await Expect<ForbiddenAppException>(() => service.UpdateAsync(owner, ObjectId.Parse(otherProduct.Id),
            new UpdateProductRequest { IsAvailable = false }));
        await Expect<ForbiddenAppException>(() => service.ListAsync(otherOwner, shop.Id, 1, 20));
        shop.IsActive = false;
        Check((await service.GetAsync(owner, id)).Id == created.Id, "Inactive shop should remain readable.");
        Check((await service.ListAsync(owner, shop.Id, 1, 20)).TotalCount == 1, "Inactive shop list failed.");
        await Expect<ForbiddenAppException>(() => service.UpdateAsync(owner, id, new UpdateProductRequest { IsAvailable = false }));
        await Expect<ForbiddenAppException>(() => service.CreateAsync(owner, shop.Id, input));
        Console.WriteLine("API-11 Owner product checks passed without database access.");
    }

    private static void Check(bool condition, string message)
    {
        if (!condition) throw new InvalidOperationException(message);
    }

    private static async Task Expect<T>(Func<Task> action) where T : Exception
    {
        try { await action(); }
        catch (T) { return; }
        throw new InvalidOperationException($"Expected {typeof(T).Name}.");
    }

    private sealed class Shops(params Shop[] shops) : IShopRepository
    {
        public Task<Shop?> GetByIdAsync(ObjectId id, CancellationToken cancellationToken = default) =>
            Task.FromResult(shops.FirstOrDefault(shop => id == shop.Id));
        public Task<IReadOnlyList<Shop>> GetPublicShopsAsync(CancellationToken cancellationToken = default) => throw new NotSupportedException();
        public Task<IReadOnlyList<Shop>> GetByOwnerIdAsync(ObjectId id, CancellationToken cancellationToken = default) => throw new NotSupportedException();
        public Task<bool> IsPublicPhotoAsync(ObjectId id, CancellationToken cancellationToken = default) => throw new NotSupportedException();
        public Task UpdateScenePublicationAsync(ObjectId shopId, ObjectId? startSceneId, bool isPublished, ObjectId? publishedBy, DateTime? publishedAt, CancellationToken cancellationToken = default) => throw new NotSupportedException();
    }

    private sealed class Products : IProductRepository
    {
        public List<Product> All { get; } = [];
        public Task<Product?> GetByIdAsync(ObjectId id, CancellationToken cancellationToken = default) =>
            Task.FromResult(All.FirstOrDefault(p => p.Id == id));
        public Task<IReadOnlyList<Product>> GetByIdsAsync(IReadOnlyList<ObjectId> ids, CancellationToken cancellationToken = default) =>
            Task.FromResult<IReadOnlyList<Product>>(All.Where(p => ids.Contains(p.Id)).ToList());
        public Task InsertAsync(Product product, CancellationToken cancellationToken = default)
        {
            All.Add(product);
            return Task.CompletedTask;
        }
        public Task<Product?> UpdateAsync(Product product, UpdateProductFields fields, CancellationToken cancellationToken = default) =>
            Task.FromResult<Product?>(product);
        public Task<bool> DeleteAsync(ObjectId productId, ObjectId shopId, CancellationToken cancellationToken = default) =>
            Task.FromResult(All.RemoveAll(p => p.Id == productId && p.ShopId == shopId) > 0);
        public Task<Product?> GetByIdAndShopIdAsync(ObjectId id, ObjectId shopId, CancellationToken cancellationToken = default) =>
            Task.FromResult(All.FirstOrDefault(p => p.Id == id && p.ShopId == shopId));
        public Task<(IReadOnlyList<Product> Items, long TotalCount)> GetByShopIdAsync(ObjectId shopId,
            string? search, string? normalizedCategory, int page, int pageSize, CancellationToken cancellationToken = default)
        {
            var items = All.Where(p => p.ShopId == shopId).ToList();
            return Task.FromResult<(IReadOnlyList<Product>, long)>((items.Skip((page - 1) * pageSize).Take(pageSize).ToList(), items.Count));
        }
    }
}
