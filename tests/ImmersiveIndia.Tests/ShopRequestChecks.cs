using System.Reflection;
using ImmersiveIndia.Api.Controllers;
using ImmersiveIndia.Api.DTOs.ShopRequests;
using ImmersiveIndia.Api.Exceptions;
using ImmersiveIndia.Api.Models;
using ImmersiveIndia.Api.Repositories.Interfaces;
using ImmersiveIndia.Api.Services.Implementations;
using Microsoft.AspNetCore.Authorization;
using MongoDB.Bson;

internal static class ShopRequestChecks
{
    public static async Task RunAsync()
    {
        var ownerPolicy = typeof(ShopRequestsController).GetCustomAttribute<AuthorizeAttribute>();
        Check(ownerPolicy?.Policy == "Owner", "Shop requests are not restricted to Owners.");

        var ownerId = ObjectId.GenerateNewId();
        var otherOwnerId = ObjectId.GenerateNewId();
        var photos = Enumerable.Range(0, 6).Select(_ => new Asset
        {
            Id = ObjectId.GenerateNewId(), UploadedBy = ownerId,
            Kind = AssetKinds.ShopPhoto, Status = AssetStatuses.Ready
        }).ToList();
        var assets = new FakeAssetRepository(photos);
        var requests = new FakeShopRequestRepository();
        var service = new ShopRequestService(requests, assets);

        var input = MakeInput(photos.Select(photo => photo.Id));
        var created = await service.CreateAsync(ownerId, input);
        Check(created.Status == ShopRequestStatuses.Pending && created.PhotoAssetIds.Count == 6 &&
              created.ShopName == "Test shop" && requests.All.Single().OwnerId == ownerId,
            "Creation did not keep the Owner or photos from multiple upload batches.");
        Check(created.RejectionReason is null && created.ApprovedShopId is null,
            "A new request has review results.");
        var requestId = requests.All.Single().Id;
        Check((await service.GetMineAsync(ownerId)).Items.Single().Id == requestId.ToString() &&
              (await service.GetMineAsync(otherOwnerId)).Items.Count == 0,
            "Owner request list leaked another Owner's request.");
        await ExpectAsync<NotFoundAppException>(() => service.GetMineByIdAsync(otherOwnerId, requestId));
        await ExpectAsync<NotFoundAppException>(() => service.ResubmitAsync(otherOwnerId, requestId, input));
        await ExpectAsync<ConflictAppException>(() => service.ResubmitAsync(ownerId, requestId, input));

        var rejected = requests.All.Single();
        rejected.Status = ShopRequestStatuses.Rejected;
        rejected.ReviewedBy = ObjectId.GenerateNewId();
        rejected.ReviewedAt = DateTime.UtcNow;
        rejected.RejectionReason = "Please improve the description.";
        var resubmitted = await service.ResubmitAsync(ownerId, requestId,
            MakeInput([photos[0].Id, photos[1].Id], "Revised shop"));
        Check(resubmitted.Id == created.Id && resubmitted.ShopName == "Revised shop" &&
              resubmitted.Status == ShopRequestStatuses.Pending &&
              resubmitted.RejectionReason is null && resubmitted.ApprovedShopId is null &&
              requests.All.Single().ReviewedBy is null && requests.All.Single().ReviewedAt is null &&
              resubmitted.CreatedAt == created.CreatedAt,
            "Resubmission did not preserve the ID or clear review details.");
        await ExpectAsync<ConflictAppException>(() => service.ResubmitAsync(ownerId, requestId, input));
        requests.All.Single().Status = ShopRequestStatuses.Approved;
        await ExpectAsync<ConflictAppException>(() => service.ResubmitAsync(ownerId, requestId, input));

        var foreign = new Asset { Id = ObjectId.GenerateNewId(), UploadedBy = otherOwnerId,
            Kind = AssetKinds.ShopPhoto, Status = AssetStatuses.Ready };
        assets.All.Add(foreign);
        await ExpectAsync<BadRequestAppException>(() => service.CreateAsync(ownerId, MakeInput([foreign.Id])));
        await ExpectAsync<BadRequestAppException>(() => service.CreateAsync(ownerId,
            MakeInput([ObjectId.GenerateNewId()])));
        await ExpectAsync<BadRequestAppException>(() => service.CreateAsync(ownerId,
            MakeInput([photos[0].Id, photos[0].Id])));
        var notReady = new Asset { Id = ObjectId.GenerateNewId(), UploadedBy = ownerId,
            Kind = AssetKinds.ShopPhoto, Status = "Pending" };
        assets.All.Add(notReady);
        await ExpectAsync<BadRequestAppException>(() => service.CreateAsync(ownerId, MakeInput([notReady.Id])));
        var wrongKind = new Asset { Id = ObjectId.GenerateNewId(), UploadedBy = ownerId,
            Kind = AssetKinds.SceneModel, Status = AssetStatuses.Ready };
        assets.All.Add(wrongKind);
        await ExpectAsync<BadRequestAppException>(() => service.CreateAsync(ownerId, MakeInput([wrongKind.Id])));
        Check(requests.All.Count == 1, "Invalid photos created a shop request.");

        requests.All.Single().Status = ShopRequestStatuses.Rejected;
        requests.FailNextResubmit = true;
        await ExpectAsync<ConflictAppException>(() => service.ResubmitAsync(ownerId, requestId, input));

        Console.WriteLine("API-11 Owner shop request checks passed without database access.");
    }

    private static ShopRequestInput MakeInput(IEnumerable<ObjectId> photoIds, string name = "Test shop") => new()
    {
        ShopName = name,
        Description = "A shop description",
        Address = new ShopRequestAddressDto
        {
            Street = "Market Road", City = "Pune", State = "Maharashtra",
            PostalCode = "411001", Country = "India"
        },
        ContactNumber = "0000000000",
        PhotoAssetIds = photoIds.Select(id => id.ToString()).ToList()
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

    private sealed class FakeAssetRepository(IEnumerable<Asset> assets) : IAssetRepository
    {
        public List<Asset> All { get; } = assets.ToList();

        public Task<Asset?> GetByIdAsync(ObjectId id, CancellationToken cancellationToken = default) =>
            Task.FromResult(All.FirstOrDefault(asset => asset.Id == id));

        public Task<IReadOnlyList<Asset>> GetByIdsAsync(
            IReadOnlyList<ObjectId> ids, CancellationToken cancellationToken = default) =>
            Task.FromResult<IReadOnlyList<Asset>>(All.Where(asset => ids.Contains(asset.Id)).ToList());

        public Task InsertManyAsync(IReadOnlyList<Asset> documents, CancellationToken cancellationToken = default)
        {
            All.AddRange(documents);
            return Task.CompletedTask;
        }

        public Task DeleteByIdsAsync(IReadOnlyList<ObjectId> ids, CancellationToken cancellationToken = default)
        {
            All.RemoveAll(asset => ids.Contains(asset.Id));
            return Task.CompletedTask;
        }
    }

    private sealed class FakeShopRequestRepository : IShopRequestRepository
    {
        public List<ShopRequest> All { get; } = [];
        public bool FailNextResubmit { get; set; }

        public Task<ShopRequest?> GetByIdAsync(
            ObjectId requestId, CancellationToken cancellationToken = default) =>
            Task.FromResult(All.FirstOrDefault(request => request.Id == requestId));

        public Task<(IReadOnlyList<ShopRequest> Items, long TotalCount)> GetForAdminAsync(
            string? status, int page, int pageSize, CancellationToken cancellationToken = default)
        {
            var matching = All.Where(request => status is null || request.Status == status)
                .OrderByDescending(request => request.CreatedAt).ToList();
            return Task.FromResult<(IReadOnlyList<ShopRequest>, long)>(
                (matching.Skip((page - 1) * pageSize).Take(pageSize).ToList(), matching.Count));
        }

        public Task InsertAsync(ShopRequest request, CancellationToken cancellationToken = default)
        {
            All.Add(request);
            return Task.CompletedTask;
        }

        public Task<IReadOnlyList<ShopRequest>> GetByOwnerIdAsync(
            ObjectId ownerId, CancellationToken cancellationToken = default) =>
            Task.FromResult<IReadOnlyList<ShopRequest>>(All.Where(request => request.OwnerId == ownerId).ToList());

        public Task<ShopRequest?> GetByIdAndOwnerIdAsync(
            ObjectId requestId, ObjectId ownerId, CancellationToken cancellationToken = default) =>
            Task.FromResult(All.FirstOrDefault(request => request.Id == requestId && request.OwnerId == ownerId));

        public Task<ShopRequest?> ResubmitIfRejectedAsync(
            ShopRequest request, CancellationToken cancellationToken = default)
        {
            if (FailNextResubmit)
            {
                FailNextResubmit = false;
                return Task.FromResult<ShopRequest?>(null);
            }

            var index = All.FindIndex(existing => existing.Id == request.Id &&
                existing.OwnerId == request.OwnerId && existing.Status == ShopRequestStatuses.Rejected);
            if (index < 0) return Task.FromResult<ShopRequest?>(null);
            All[index] = request;
            return Task.FromResult<ShopRequest?>(request);
        }

        public Task<ShopRequest?> RejectPendingAsync(ObjectId id, ObjectId adminId, string reason, CancellationToken cancellationToken = default) => throw new NotSupportedException();
        public Task<ShopRequest?> AcceptPendingAsync(ObjectId id, ObjectId adminId, CancellationToken cancellationToken = default) => throw new NotSupportedException();
        public Task SetDraftSceneAsync(ObjectId id, ObjectId sceneId, CancellationToken cancellationToken = default) => throw new NotSupportedException();
        public Task<ShopRequest?> AssignAcceptedAsync(ObjectId id, ObjectId adminId, CancellationToken cancellationToken = default) => throw new NotSupportedException();
        public Task<ShopRequest?> ApprovePendingAsync(ObjectId id, ObjectId adminId, CancellationToken cancellationToken = default) => throw new NotSupportedException();
    }
}
