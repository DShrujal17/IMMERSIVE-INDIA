using System.Reflection;
using System.Security.Claims;
using System.Text.Json;
using ImmersiveIndia.Api.Controllers;
using ImmersiveIndia.Api.Exceptions;
using ImmersiveIndia.Api.Models;
using ImmersiveIndia.Api.Repositories.Interfaces;
using ImmersiveIndia.Api.Services.Implementations;
using ImmersiveIndia.Api.Services.Interfaces;
using Microsoft.AspNetCore.Authorization;
using MongoDB.Bson;

internal static class AdminReviewChecks
{
    public static async Task RunAsync()
    {
        var policy = typeof(AdminShopRequestsController).GetCustomAttribute<AuthorizeAttribute>();
        Check(policy?.Policy == "Admin", "Review routes are not Admin-only.");

        var ownerId = ObjectId.GenerateNewId();
        var photoId = ObjectId.GenerateNewId();
        var photo = new Asset
        {
            Id = photoId, UploadedBy = ownerId, Kind = AssetKinds.ShopPhoto,
            Status = AssetStatuses.Ready, OriginalFileName = "shop.png",
            ContentType = "image/png", SizeBytes = 8,
            StorageKey = Guid.NewGuid().ToString("N")
        };
        var first = MakeRequest(ownerId, photoId, ShopRequestStatuses.Pending);
        var approved = MakeRequest(ownerId, photoId, ShopRequestStatuses.Approved);
        approved.ApprovedShopId = ObjectId.GenerateNewId();
        var second = MakeRequest(ObjectId.GenerateNewId(), photoId, ShopRequestStatuses.Pending);
        var rejected = MakeRequest(ownerId, photoId, ShopRequestStatuses.Rejected);
        var requests = new FakeShopRequestRepository([first, second, rejected]);
        var otherOwnerId = ObjectId.GenerateNewId();
        var otherPhotoId = ObjectId.GenerateNewId();
        var otherPhoto = new Asset
        {
            Id = otherPhotoId, UploadedBy = otherOwnerId, Kind = AssetKinds.ShopPhoto,
            Status = AssetStatuses.Ready, OriginalFileName = "other.png",
            ContentType = "image/png", SizeBytes = 8, StorageKey = Guid.NewGuid().ToString("N")
        };
        var assets = new FakeAssetRepository([photo, otherPhoto]);
        var shop = new Shop
        {
            Id = ObjectId.GenerateNewId(), OwnerId = ownerId,
            ShopRequestId = first.Id, PhotoAssetIds = [photoId],
            IsActive = false, IsProfileVisible = false, IsPublished = false
        };
        shop.ShopRequestId = approved.Id;
        shop.Id = approved.ApprovedShopId.Value;
        var shops = new FakeShopRepository([shop], [approved]);
        var storage = new FakeFileStorage(photo.StorageKey, [137, 80, 78, 71, 13, 10, 26, 10]);
        var review = new AdminShopRequestService(requests, assets);
        var content = new ShopPhotoContentService(assets, shops, storage);

        var queue = await review.GetQueueAsync(" pending ", 1, 1);
        Check(queue.Items.Count == 1 && queue.TotalCount == 2 && queue.TotalPages == 2 &&
              queue.PageSize == 1 && requests.LastStatus == ShopRequestStatuses.Pending,
            "Admin queue status filtering or pagination is incorrect.");
        var detail = await review.GetByIdAsync(first.Id);
        Check(detail.OwnerId == ownerId.ToString() && detail.Photos.Single().AssetId == photoId.ToString() &&
              detail.Photos.Single().ContentUrl == $"/api/v1/assets/{photoId}/content",
            "Admin detail does not include the Owner and reviewable photo reference.");
        var json = JsonSerializer.Serialize(detail);
        Check(!json.Contains("StorageKey", StringComparison.OrdinalIgnoreCase) &&
              !json.Contains(photo.StorageKey, StringComparison.Ordinal),
            "Admin detail exposed a private storage key.");
        await ExpectAsync<BadRequestAppException>(() => review.GetQueueAsync("unknown", 1, 20));
        await ExpectAsync<BadRequestAppException>(() => review.GetQueueAsync(null, 0, 20));
        await ExpectAsync<NotFoundAppException>(() => review.GetByIdAsync(ObjectId.GenerateNewId()));

        var admin = Principal(UserRoles.Admin, ObjectId.GenerateNewId());
        var owner = Principal(UserRoles.Owner, ownerId);
        var otherOwner = Principal(UserRoles.Owner, ObjectId.GenerateNewId());
        var customer = Principal(UserRoles.Customer, ObjectId.GenerateNewId());
        var anonymous = new ClaimsPrincipal(new ClaimsIdentity());
        var pendingDecision = MakeRequest(ownerId, photoId, ShopRequestStatuses.Pending);
        requests.Add(pendingDecision);
        var adminId = ObjectId.GenerateNewId();
        var approval = await review.ApproveAsync(pendingDecision.Id, adminId);
        Check(approval.Status == ShopRequestStatuses.Approved && approval.ApprovedShopId is not null &&
              requests.All.Single(r => r.Id == pendingDecision.Id).ReviewedBy == adminId,
            "Admin approval did not update the request and return the created shop reference.");
        await ExpectAsync<ConflictAppException>(() => review.ApproveAsync(pendingDecision.Id, adminId));
        await ExpectAsync<ConflictAppException>(() => review.RejectAsync(pendingDecision.Id, adminId, "late"));
        var approvedIds = new HashSet<string?> { approval.ApprovedShopId };
        foreach (var independent in new[] { MakeRequest(ownerId, photoId, ShopRequestStatuses.Pending),
                     MakeRequest(otherOwnerId, otherPhotoId, ShopRequestStatuses.Pending) })
        {
            requests.Add(independent);
            var result = await review.ApproveAsync(independent.Id, adminId);
            Check(result.Status == ShopRequestStatuses.Approved && result.ApprovedShopId is not null &&
                  approvedIds.Add(result.ApprovedShopId),
                "An independent request did not receive a distinct shop.");
        }

        var rejectMe = MakeRequest(ownerId, photoId, ShopRequestStatuses.Pending);
        requests.Add(rejectMe);
        await ExpectAsync<BadRequestAppException>(() => review.RejectAsync(rejectMe.Id, adminId, "  "));
        var rejection = await review.RejectAsync(rejectMe.Id, adminId, "Photos need revision");
        Check(rejection.Status == ShopRequestStatuses.Rejected && rejection.RejectionReason == "Photos need revision" &&
              rejection.ReviewedBy == adminId.ToString(), "Admin rejection reason or review fields were not recorded.");
        await ExpectAsync<ConflictAppException>(() => review.RejectAsync(rejectMe.Id, adminId, "again"));
        var failing = MakeRequest(ownerId, photoId, ShopRequestStatuses.Pending);
        requests.Add(failing);
        requests.FailNextApproval = true;
        await ExpectAsync<ConflictAppException>(() => review.ApproveAsync(failing.Id, adminId));
        Check(requests.All.Single(r => r.Id == failing.Id).Status == ShopRequestStatuses.Pending,
            "Repository failure changed the pending request.");
        await CheckContentAsync(content, photoId, admin);
        await CheckContentAsync(content, photoId, owner);
        await ExpectAsync<NotFoundAppException>(() => content.OpenAsync(photoId, otherOwner));
        await ExpectAsync<NotFoundAppException>(() => content.OpenAsync(photoId, customer));
        await ExpectAsync<NotFoundAppException>(() => content.OpenAsync(photoId, anonymous));

        await ExpectAsync<NotFoundAppException>(() => content.OpenAsync(photoId, anonymous));
        approved.Status = ShopRequestStatuses.Rejected;
        await ExpectAsync<NotFoundAppException>(() => content.OpenAsync(photoId, anonymous));
        approved.Status = ShopRequestStatuses.Approved;
        shop.IsActive = true;
        shop.IsProfileVisible = true;
        await CheckContentAsync(content, photoId, anonymous);
        await CheckContentAsync(content, photoId, customer);
        Check(!shop.IsPublished, "The public photo test should not require 3D publication.");
        shop.IsActive = false;
        await ExpectAsync<NotFoundAppException>(() => content.OpenAsync(photoId, anonymous));
        shop.IsActive = true;
        shop.IsProfileVisible = false;
        await ExpectAsync<NotFoundAppException>(() => content.OpenAsync(photoId, anonymous));

        photo.Kind = AssetKinds.SceneModel;
        await ExpectAsync<NotFoundAppException>(() => content.OpenAsync(photoId, anonymous));
        await CheckContentAsync(content, photoId, admin);
        photo.Kind = AssetKinds.Texture;
        await ExpectAsync<NotFoundAppException>(() => content.OpenAsync(photoId, admin));
        photo.Kind = AssetKinds.ShopPhoto;
        storage.Missing = true;
        await ExpectAsync<NotFoundAppException>(() => content.OpenAsync(photoId, owner));

        Console.WriteLine("API-11 Admin review and photo access checks passed without database access.");
    }

    private static async Task CheckContentAsync(
        ShopPhotoContentService content, ObjectId photoId, ClaimsPrincipal principal)
    {
        var opened = await content.OpenAsync(photoId, principal);
        await using var stream = opened.Content;
        Check(opened.ContentType == "image/png" && stream.Length == 8,
            "Authorized photo content is incorrect.");
    }

    private static ClaimsPrincipal Principal(string role, ObjectId userId) => new(
        new ClaimsIdentity([new Claim("sub", userId.ToString()), new Claim("role", role)],
            "test", "sub", "role"));

    private static ShopRequest MakeRequest(ObjectId ownerId, ObjectId photoId, string status) => new()
    {
        Id = ObjectId.GenerateNewId(), OwnerId = ownerId,
        ShopName = "Review shop", Description = "Review description",
        Address = new ShopAddress { Street = "Road", City = "Pune", State = "Maharashtra",
            PostalCode = "411001", Country = "India" },
        ContactNumber = "0000000000", PhotoAssetIds = [photoId],
        Status = status, CreatedAt = DateTime.UtcNow, UpdatedAt = DateTime.UtcNow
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

    private sealed class FakeShopRequestRepository(List<ShopRequest> requests) : IShopRequestRepository
    {
        public List<ShopRequest> All => requests;
        public bool FailNextApproval { get; set; }
        public void Add(ShopRequest request) => requests.Add(request);
        public string? LastStatus { get; private set; }

        public Task<(IReadOnlyList<ShopRequest> Items, long TotalCount)> GetForAdminAsync(
            string? status, int page, int pageSize, CancellationToken cancellationToken = default)
        {
            LastStatus = status;
            var matching = requests.Where(request => status is null || request.Status == status)
                .OrderByDescending(request => request.CreatedAt).ToList();
            return Task.FromResult<(IReadOnlyList<ShopRequest>, long)>(
                (matching.Skip((page - 1) * pageSize).Take(pageSize).ToList(), matching.Count));
        }

        public Task<ShopRequest?> GetByIdAsync(
            ObjectId requestId, CancellationToken cancellationToken = default) =>
            Task.FromResult(requests.FirstOrDefault(request => request.Id == requestId));

        public Task InsertAsync(ShopRequest request, CancellationToken cancellationToken = default) =>
            throw new NotSupportedException();

        public Task<IReadOnlyList<ShopRequest>> GetByOwnerIdAsync(
            ObjectId ownerId, CancellationToken cancellationToken = default) =>
            throw new NotSupportedException();

        public Task<ShopRequest?> GetByIdAndOwnerIdAsync(
            ObjectId requestId, ObjectId ownerId, CancellationToken cancellationToken = default) =>
            throw new NotSupportedException();

        public Task<ShopRequest?> ResubmitIfRejectedAsync(
            ShopRequest request, CancellationToken cancellationToken = default) =>
            throw new NotSupportedException();
        public Task<ShopRequest?> RejectPendingAsync(ObjectId id, ObjectId adminId, string reason, CancellationToken cancellationToken = default)
        {
            var r = requests.FirstOrDefault(x => x.Id == id && x.Status == ShopRequestStatuses.Pending);
            if (r is not null) { r.Status = ShopRequestStatuses.Rejected; r.RejectionReason = reason; r.ReviewedBy = adminId; r.ReviewedAt = DateTime.UtcNow; }
            return Task.FromResult(r);
        }
        public Task<ShopRequest?> AcceptPendingAsync(ObjectId id, ObjectId adminId, CancellationToken cancellationToken = default) =>
            throw new NotSupportedException();
        public Task SetDraftSceneAsync(ObjectId id, ObjectId sceneId, CancellationToken cancellationToken = default) =>
            throw new NotSupportedException();
        public Task<ShopRequest?> AssignAcceptedAsync(ObjectId id, ObjectId adminId, CancellationToken cancellationToken = default) =>
            throw new NotSupportedException();
        public Task<ShopRequest?> ApprovePendingAsync(ObjectId id, ObjectId adminId, CancellationToken cancellationToken = default)
        {
            if (FailNextApproval) { FailNextApproval = false; throw new ConflictAppException("Simulated repository conflict."); }
            var r = requests.FirstOrDefault(x => x.Id == id && x.Status == ShopRequestStatuses.Pending);
            if (r is not null) { r.Status = ShopRequestStatuses.Approved; r.ReviewedBy = adminId; r.ReviewedAt = DateTime.UtcNow; r.ApprovedShopId = ObjectId.GenerateNewId(); }
            return Task.FromResult(r);
        }
    }

    private sealed class FakeAssetRepository(IReadOnlyList<Asset> assets) : IAssetRepository
    {
        public Task<Asset?> GetByIdAsync(ObjectId id, CancellationToken cancellationToken = default) =>
            Task.FromResult(assets.FirstOrDefault(asset => asset.Id == id));

        public Task<IReadOnlyList<Asset>> GetByIdsAsync(
            IReadOnlyList<ObjectId> ids, CancellationToken cancellationToken = default) =>
            Task.FromResult<IReadOnlyList<Asset>>(assets.Where(asset => ids.Contains(asset.Id)).ToList());

        public Task InsertManyAsync(IReadOnlyList<Asset> documents, CancellationToken cancellationToken = default) =>
            throw new NotSupportedException();

        public Task DeleteByIdsAsync(IReadOnlyList<ObjectId> ids, CancellationToken cancellationToken = default) =>
            throw new NotSupportedException();
    }

    private sealed class FakeShopRepository(IReadOnlyList<Shop> shops, IReadOnlyList<ShopRequest> requests) : IShopRepository
    {
        public Task<bool> IsPublicPhotoAsync(ObjectId assetId, CancellationToken cancellationToken = default) =>
            Task.FromResult(shops.Any(shop => shop.IsActive && shop.IsProfileVisible && shop.PhotoAssetIds.Contains(assetId) &&
                requests.Any(request => request.Id == shop.ShopRequestId && request.Status == ShopRequestStatuses.Approved && request.ApprovedShopId == shop.Id)));

        public Task<IReadOnlyList<Shop>> GetPublicShopsAsync(CancellationToken cancellationToken = default) =>
            throw new NotSupportedException();

        public Task<Shop?> GetByIdAsync(ObjectId shopId, CancellationToken cancellationToken = default) =>
            throw new NotSupportedException();

        public Task<IReadOnlyList<Shop>> GetByOwnerIdAsync(
            ObjectId ownerId, CancellationToken cancellationToken = default) =>
            throw new NotSupportedException();

        public Task UpdateScenePublicationAsync(
            ObjectId shopId, ObjectId? startSceneId, bool isPublished, ObjectId? publishedBy,
            DateTime? publishedAt, CancellationToken cancellationToken = default) =>
            throw new NotSupportedException();
    }

    private sealed class FakeFileStorage(string key, byte[] bytes) : IFileStorage
    {
        public bool Missing { get; set; }

        public Task<Stream> OpenReadAsync(string storageKey, CancellationToken cancellationToken = default) =>
            !Missing && storageKey == key
                ? Task.FromResult<Stream>(new MemoryStream(bytes))
                : throw new FileNotFoundException();

        public Task<long> WriteAsync(string storageKey, Stream source, ReadOnlyMemory<byte> prefix,
            long maxBytes, CancellationToken cancellationToken = default) =>
            throw new NotSupportedException();

        public Task DeleteAsync(string storageKey, CancellationToken cancellationToken = default) =>
            throw new NotSupportedException();
    }
}
