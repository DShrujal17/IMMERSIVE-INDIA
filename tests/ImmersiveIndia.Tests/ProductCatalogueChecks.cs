using System.Text.Json;
using ImmersiveIndia.Api.DTOs.Products;
using ImmersiveIndia.Api.Exceptions;
using ImmersiveIndia.Api.Models;
using ImmersiveIndia.Api.Repositories.Interfaces;
using ImmersiveIndia.Api.Services.Implementations;
using MongoDB.Bson;

internal static class ProductCatalogueChecks
{
    public static async Task RunAsync()
    {
        var visible = MakeShop(isActive: true, isProfileVisible: true);
        var hidden = MakeShop(isActive: true, isProfileVisible: false);
        var inactive = MakeShop(isActive: false, isProfileVisible: true);
        var milk = MakeProduct(visible.Id, "Milk", "dairy", 120.00m, isAvailable: false);
        var rice = MakeProduct(visible.Id, "Rice", "grain", 85.25m, isAvailable: true);
        var other = MakeProduct(hidden.Id, "Hidden item", "dairy", 90m, isAvailable: true);
        var products = new FakeProductRepository([milk, rice, other]);
        var service = new ProductCatalogueService(products,
            new FakeShopRepository([visible, hidden, inactive]));

        var list = await service.GetCatalogueAsync(visible.Id, new ProductCatalogueQuery { PageSize = 1 });
        Check(list.Items.Count == 1 && list.TotalCount == 2 && list.TotalPages == 2 &&
              list.Page == 1 && list.PageSize == 1,
            "Catalogue pagination or shop scoping is incorrect.");
        var filtered = await service.GetCatalogueAsync(visible.Id, new ProductCatalogueQuery
        {
            Search = " milk ", Category = " DAIRY ", PageSize = 200
        });
        Check(filtered.Items.Count == 1 && filtered.Items[0].Id == milk.Id.ToString() &&
              filtered.PageSize == 100 && products.LastCategory == "dairy",
            "Catalogue search, normalized category, or maximum page size is incorrect.");
        Check(!filtered.Items[0].IsAvailable && !visible.IsPublished,
            "An unavailable product should remain visible before 3D publication.");

        var item = await service.GetProductByIdAsync(visible.Id, milk.Id);
        var json = JsonSerializer.Serialize(item, new JsonSerializerOptions(JsonSerializerDefaults.Web));
        Check(json.Contains("\"price\":\"120.00\"", StringComparison.Ordinal) &&
              json.Contains("\"currency\":\"INR\"", StringComparison.Ordinal),
            "Product price or currency response is incorrect.");
        await ExpectAsync<NotFoundAppException>(() => service.GetCatalogueAsync(hidden.Id, new ProductCatalogueQuery()));
        await ExpectAsync<NotFoundAppException>(() => service.GetCatalogueAsync(inactive.Id, new ProductCatalogueQuery()));
        await ExpectAsync<NotFoundAppException>(() => service.GetProductByIdAsync(visible.Id, other.Id));
        await ExpectAsync<BadRequestAppException>(() => service.GetCatalogueAsync(visible.Id,
            new ProductCatalogueQuery { Page = 0 }));
        await ExpectAsync<BadRequestAppException>(() => service.GetCatalogueAsync(visible.Id,
            new ProductCatalogueQuery { PageSize = 0 }));
        await ExpectAsync<BadRequestAppException>(() => service.GetCatalogueAsync(visible.Id,
            new ProductCatalogueQuery { Page = int.MaxValue, PageSize = 100 }));

        Console.WriteLine("API-07 catalogue checks passed without database access.");
    }

    private static Shop MakeShop(bool isActive, bool isProfileVisible) => new()
    {
        Id = ObjectId.GenerateNewId(),
        OwnerId = ObjectId.GenerateNewId(),
        ShopRequestId = ObjectId.GenerateNewId(),
        Name = "Test shop",
        Description = "Test description",
        Address = new ShopAddress { Street = "Road", City = "Pune", State = "Maharashtra",
            PostalCode = "411001", Country = "India" },
        ContactNumber = "0000000000",
        PhotoAssetIds = [ObjectId.GenerateNewId()],
        IsActive = isActive,
        IsProfileVisible = isProfileVisible,
        IsPublished = false
    };

    private static Product MakeProduct(
        ObjectId shopId, string name, string category, decimal price, bool isAvailable) => new()
    {
        Id = ObjectId.GenerateNewId(),
        ShopId = shopId,
        Name = name,
        Brand = "Test brand",
        Category = category,
        PackageSize = "1 unit",
        Description = "Test product",
        Price = price,
        IsAvailable = isAvailable
    };

    private static void Check(bool condition, string message)
    {
        if (!condition) throw new InvalidOperationException(message);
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

    private sealed class FakeProductRepository(IReadOnlyList<Product> products) : IProductRepository
    {
        public string? LastCategory { get; private set; }
        public Task<Product?> GetByIdAsync(ObjectId productId, CancellationToken cancellationToken = default) =>
            Task.FromResult(products.FirstOrDefault(p => p.Id == productId));
        public Task<IReadOnlyList<Product>> GetByIdsAsync(IReadOnlyList<ObjectId> ids, CancellationToken cancellationToken = default) =>
            Task.FromResult<IReadOnlyList<Product>>(products.Where(p => ids.Contains(p.Id)).ToList());
        public Task InsertAsync(Product product, CancellationToken cancellationToken = default) =>
            throw new NotSupportedException();
        public Task<Product?> UpdateAsync(Product product, UpdateProductFields fields,
            CancellationToken cancellationToken = default) => throw new NotSupportedException();
        public Task<bool> DeleteAsync(ObjectId productId, ObjectId shopId, CancellationToken cancellationToken = default) =>
            throw new NotSupportedException();

        public Task<(IReadOnlyList<Product> Items, long TotalCount)> GetByShopIdAsync(
            ObjectId shopId, string? search, string? normalizedCategory,
            int page, int pageSize, CancellationToken cancellationToken = default)
        {
            LastCategory = normalizedCategory;
            var matching = products.Where(product => product.ShopId == shopId &&
                (normalizedCategory is null || product.Category == normalizedCategory) &&
                (string.IsNullOrWhiteSpace(search) || product.Name.Contains(search.Trim(), StringComparison.OrdinalIgnoreCase)))
                .OrderBy(product => product.Name).ToList();
            return Task.FromResult<(IReadOnlyList<Product>, long)>(
                (matching.Skip((page - 1) * pageSize).Take(pageSize).ToList(), matching.Count));
        }

        public Task<Product?> GetByIdAndShopIdAsync(
            ObjectId productId, ObjectId shopId, CancellationToken cancellationToken = default) =>
            Task.FromResult(products.FirstOrDefault(product => product.Id == productId && product.ShopId == shopId));
    }
}
