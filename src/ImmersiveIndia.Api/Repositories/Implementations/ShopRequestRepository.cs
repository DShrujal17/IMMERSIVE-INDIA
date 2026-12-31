using ImmersiveIndia.Api.Infrastructure.MongoDB;
using ImmersiveIndia.Api.Exceptions;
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
        var shops = context.GetCollection<Shop>(ShopRepository.CollectionName);
        try
        {
            using var indexes = await shops.Indexes.ListAsync(cancellationToken);
            var definitions = await indexes.ToListAsync(cancellationToken);
            var required = BackendIndexDefinition.Required.Single(d => d.Collection == "shops");
            if (!definitions.Any(required.IsEquivalent))
                throw new DependencyUnavailableAppException("Shop approval requires the unique shop request index.");
        }
        catch (MongoCommandException exception) when (exception.Code == 26)
        {
            throw new DependencyUnavailableAppException("Shop approval requires the unique shop request index.");
        }

        using var session = await context.Database.Client.StartSessionAsync(cancellationToken: cancellationToken);
        try
        {
            // The driver retries transient transaction conflicts and uncertain commits.
            return await session.WithTransactionAsync<ShopRequest?>(async (transaction, token) =>
            {
                var request = await Collection.Find(transaction, r => r.Id == id && r.Status == ShopRequestStatuses.Pending)
                    .FirstOrDefaultAsync(token);
                if (request is null) return null;
                var now = DateTime.UtcNow;
                var shop = new Shop { Id = ObjectId.GenerateNewId(), OwnerId = request.OwnerId, ShopRequestId = request.Id,
                    Name = request.ShopName, Description = request.Description, Address = request.Address,
                    ContactNumber = request.ContactNumber, PhotoAssetIds = request.PhotoAssetIds, IsActive = true,
                    IsProfileVisible = true, CreatedAt = now, UpdatedAt = now };
                var update = Builders<ShopRequest>.Update.Set(r => r.Status, ShopRequestStatuses.Approved)
                    .Set(r => r.ReviewedBy, adminId).Set(r => r.ReviewedAt, now).Set(r => r.ApprovedShopId, shop.Id)
                    .Set(r => r.RejectionReason, null).Set(r => r.UpdatedAt, now);
                var updated = await Collection.FindOneAndUpdateAsync(transaction,
                    Builders<ShopRequest>.Filter.Where(r => r.Id == id && r.Status == ShopRequestStatuses.Pending), update,
                    new FindOneAndUpdateOptions<ShopRequest> { ReturnDocument = ReturnDocument.After }, token);
                if (updated is null) return null;
                await shops.InsertOneAsync(transaction, shop, cancellationToken: token);
                return updated;
            }, cancellationToken: cancellationToken);
        }
        catch (MongoWriteException ex) when (ex.WriteError.Category == ServerErrorCategory.DuplicateKey)
        { throw new ConflictAppException("A shop already exists for this request."); }
        catch (MongoCommandException ex) when (ex.Code == 11000)
        { throw new ConflictAppException("A shop already exists for this request."); }
    }
}
