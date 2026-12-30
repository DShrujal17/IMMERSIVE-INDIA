using ImmersiveIndia.Api.Infrastructure.MongoDB;
using ImmersiveIndia.Api.Models;
using ImmersiveIndia.Api.Repositories.Interfaces;
using MongoDB.Bson;
using MongoDB.Driver;

namespace ImmersiveIndia.Api.Repositories.Implementations;

public sealed class ShopRequestRepository(IMongoDbContext context) : IShopRequestRepository
{
    public const string CollectionName = "shopRequests";

    private IMongoCollection<ShopRequest> Collection =>
        context.GetCollection<ShopRequest>(CollectionName);

    public Task InsertAsync(ShopRequest request, CancellationToken cancellationToken = default) =>
        Collection.InsertOneAsync(request, cancellationToken: cancellationToken);

    public async Task<IReadOnlyList<ShopRequest>> GetByOwnerIdAsync(
        ObjectId ownerId, CancellationToken cancellationToken = default) =>
        await Collection.Find(request => request.OwnerId == ownerId)
            .SortByDescending(request => request.CreatedAt)
            .ToListAsync(cancellationToken);

    public async Task<ShopRequest?> GetByIdAndOwnerIdAsync(
        ObjectId requestId, ObjectId ownerId, CancellationToken cancellationToken = default) =>
        await Collection.Find(request => request.Id == requestId && request.OwnerId == ownerId)
            .FirstOrDefaultAsync(cancellationToken);

    public async Task<ShopRequest?> GetByIdAsync(
        ObjectId requestId, CancellationToken cancellationToken = default) =>
        await Collection.Find(request => request.Id == requestId).FirstOrDefaultAsync(cancellationToken);

    public async Task<(IReadOnlyList<ShopRequest> Items, long TotalCount)> GetForAdminAsync(
        string? status, int page, int pageSize, CancellationToken cancellationToken = default)
    {
        var filter = status is null
            ? Builders<ShopRequest>.Filter.Empty
            : Builders<ShopRequest>.Filter.Eq(request => request.Status, status);
        var totalCount = await Collection.CountDocumentsAsync(filter, cancellationToken: cancellationToken);
        var items = await Collection.Find(filter)
            .SortByDescending(request => request.CreatedAt)
            .Skip((page - 1) * pageSize)
            .Limit(pageSize)
            .ToListAsync(cancellationToken);
        return (items, totalCount);
    }

    public async Task<ShopRequest?> ResubmitIfRejectedAsync(
        ShopRequest request, CancellationToken cancellationToken = default)
    {
        var filter = Builders<ShopRequest>.Filter.Where(existing =>
            existing.Id == request.Id && existing.OwnerId == request.OwnerId &&
            existing.Status == ShopRequestStatuses.Rejected);
        var update = Builders<ShopRequest>.Update
            .Set(existing => existing.ShopName, request.ShopName)
            .Set(existing => existing.Description, request.Description)
            .Set(existing => existing.Address, request.Address)
            .Set(existing => existing.ContactNumber, request.ContactNumber)
            .Set(existing => existing.PhotoAssetIds, request.PhotoAssetIds)
            .Set(existing => existing.Status, ShopRequestStatuses.Pending)
            .Set(existing => existing.ReviewedBy, null)
            .Set(existing => existing.ReviewedAt, null)
            .Set(existing => existing.RejectionReason, null)
            .Set(existing => existing.ApprovedShopId, null)
            .Set(existing => existing.UpdatedAt, request.UpdatedAt);
        return await Collection.FindOneAndUpdateAsync(filter, update,
            new FindOneAndUpdateOptions<ShopRequest> { ReturnDocument = ReturnDocument.After },
            cancellationToken);
    }

    public async Task<ShopRequest?> RejectPendingAsync(ObjectId id, ObjectId adminId, string reason, CancellationToken cancellationToken = default)
    {
        var now = DateTime.UtcNow;
        var filter = Builders<ShopRequest>.Filter.Where(r => r.Id == id && r.Status == ShopRequestStatuses.Pending);
        var update = Builders<ShopRequest>.Update.Set(r => r.Status, ShopRequestStatuses.Rejected)
            .Set(r => r.ReviewedBy, adminId).Set(r => r.ReviewedAt, now)
            .Set(r => r.RejectionReason, reason).Set(r => r.UpdatedAt, now);
        return await Collection.FindOneAndUpdateAsync(filter, update,
            new FindOneAndUpdateOptions<ShopRequest> { ReturnDocument = ReturnDocument.After }, cancellationToken);
    }

    public async Task<ShopRequest?> ApprovePendingAsync(ObjectId id, ObjectId adminId, CancellationToken cancellationToken = default)
    {
        using var session = await context.Database.Client.StartSessionAsync(cancellationToken: cancellationToken);
        session.StartTransaction();
        try
        {
            var request = await Collection.Find(session, r => r.Id == id && r.Status == ShopRequestStatuses.Pending)
                .FirstOrDefaultAsync(cancellationToken);
            if (request is null) { await session.AbortTransactionAsync(cancellationToken); return null; }
            var now = DateTime.UtcNow;
            var shop = new Shop { Id = ObjectId.GenerateNewId(), OwnerId = request.OwnerId, ShopRequestId = request.Id,
                PilotSlot = "pilot-1", Name = request.ShopName, Description = request.Description, Address = request.Address,
                ContactNumber = request.ContactNumber, PhotoAssetIds = request.PhotoAssetIds, IsActive = true,
                IsProfileVisible = true, CreatedAt = now, UpdatedAt = now };
            await context.GetCollection<Shop>("shops").InsertOneAsync(session, shop, cancellationToken: cancellationToken);
            var update = Builders<ShopRequest>.Update.Set(r => r.Status, ShopRequestStatuses.Approved)
                .Set(r => r.ReviewedBy, adminId).Set(r => r.ReviewedAt, now).Set(r => r.ApprovedShopId, shop.Id)
                .Set(r => r.RejectionReason, null).Set(r => r.UpdatedAt, now);
            var result = await Collection.UpdateOneAsync(session,
                r => r.Id == id && r.Status == ShopRequestStatuses.Pending, update, cancellationToken: cancellationToken);
            if (result.ModifiedCount != 1) { await session.AbortTransactionAsync(cancellationToken); return null; }
            await session.CommitTransactionAsync(cancellationToken);
            return await Collection.Find(r => r.Id == id).FirstOrDefaultAsync(cancellationToken);
        }
        catch (MongoWriteException ex) when (ex.WriteError.Category == ServerErrorCategory.DuplicateKey)
        { if (session.IsInTransaction) await session.AbortTransactionAsync(cancellationToken); throw new InvalidOperationException("Pilot slot or request already exists.", ex); }
        catch { if (session.IsInTransaction) await session.AbortTransactionAsync(cancellationToken); throw; }
    }
}
