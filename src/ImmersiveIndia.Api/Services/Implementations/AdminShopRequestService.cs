using ImmersiveIndia.Api.DTOs.ShopRequests;
using ImmersiveIndia.Api.Exceptions;
using ImmersiveIndia.Api.Models;
using ImmersiveIndia.Api.Repositories.Interfaces;
using ImmersiveIndia.Api.Services.Interfaces;
using MongoDB.Bson;

namespace ImmersiveIndia.Api.Services.Implementations;

public sealed class AdminShopRequestService(
    IShopRequestRepository requests,
    IAssetRepository assets) : IAdminShopRequestService
{
    public async Task<AdminShopRequestDetailResponse> AcceptAsync(ObjectId id, ObjectId adminId, CancellationToken cancellationToken = default)
    {
        _ = await requests.AcceptPendingAsync(id, adminId, cancellationToken)
            ?? throw new ConflictAppException("Only a pending request can be accepted.");
        return await GetByIdAsync(id, cancellationToken);
    }

    public async Task<AdminShopRequestDetailResponse> AssignAsync(ObjectId id, ObjectId adminId, CancellationToken cancellationToken = default)
    {
        try
        {
            _ = await requests.AssignAcceptedAsync(id, adminId, cancellationToken)
                ?? throw new ConflictAppException("Only an accepted request with a generated 3D shop can be assigned.");
        }
        catch (InvalidOperationException ex)
        {
            throw new ConflictAppException(ex.Message);
        }
        return await GetByIdAsync(id, cancellationToken);
    }

    public async Task<AdminShopRequestDetailResponse> ApproveAsync(ObjectId id, ObjectId adminId, CancellationToken cancellationToken = default)
    {
        _ = await requests.ApprovePendingAsync(id, adminId, cancellationToken)
            ?? throw new ConflictAppException("Only a pending request can be approved.");
        return await GetByIdAsync(id, cancellationToken);
    }

    public async Task<AdminShopRequestDetailResponse> RejectAsync(ObjectId id, ObjectId adminId, string reason, CancellationToken cancellationToken = default)
    {
        if (string.IsNullOrWhiteSpace(reason)) throw new BadRequestAppException("A rejection reason is required.");
        _ = await requests.RejectPendingAsync(id, adminId, reason.Trim(), cancellationToken)
            ?? throw new ConflictAppException("Only a pending request can be rejected.");
        return await GetByIdAsync(id, cancellationToken);
    }

    private const int MaxPageSize = 100;

    public async Task<AdminShopRequestListResponse> GetQueueAsync(
        string? status, int page, int pageSize, CancellationToken cancellationToken = default)
    {
        if (page < 1 || pageSize < 1)
        {
            throw new BadRequestAppException("Page and pageSize must be at least 1.");
        }

        var boundedPageSize = Math.Min(pageSize, MaxPageSize);
        if (((long)page - 1) * boundedPageSize > int.MaxValue)
        {
            throw new BadRequestAppException("Page is too large.");
        }

        var normalizedStatus = NormalizeStatus(status);
        var (items, totalCount) = await requests.GetForAdminAsync(
            normalizedStatus, page, boundedPageSize, cancellationToken);
        return new AdminShopRequestListResponse
        {
            Items = items.Select(request => new AdminShopRequestSummary
            {
                Id = request.Id.ToString(),
                OwnerId = request.OwnerId.ToString(),
                ShopName = request.ShopName,
                Status = request.Status,
                PhotoCount = request.PhotoAssetIds.Count,
                CreatedAt = request.CreatedAt,
                UpdatedAt = request.UpdatedAt
            }).ToList(),
            Page = page,
            PageSize = boundedPageSize,
            TotalCount = totalCount,
            TotalPages = totalCount == 0 ? 0 : (int)Math.Ceiling(totalCount / (double)boundedPageSize)
        };
    }

    public async Task<AdminShopRequestDetailResponse> GetByIdAsync(
        ObjectId requestId, CancellationToken cancellationToken = default)
    {
        var request = await requests.GetByIdAsync(requestId, cancellationToken)
            ?? throw new NotFoundAppException("Shop request was not found.");
        var photos = await assets.GetByIdsAsync(request.PhotoAssetIds, cancellationToken);
        if (photos.Count != request.PhotoAssetIds.Count || photos.Any(asset =>
                asset.UploadedBy != request.OwnerId || asset.Kind != AssetKinds.ShopPhoto ||
                asset.Status != AssetStatuses.Ready))
        {
            throw new DependencyUnavailableAppException("Shop photo metadata is unavailable for review.");
        }

        var byId = photos.ToDictionary(asset => asset.Id);
        return new AdminShopRequestDetailResponse
        {
            Id = request.Id.ToString(),
            OwnerId = request.OwnerId.ToString(),
            ShopName = request.ShopName,
            Description = request.Description,
            Address = new ShopRequestAddressDto
            {
                Street = request.Address.Street,
                City = request.Address.City,
                State = request.Address.State,
                PostalCode = request.Address.PostalCode,
                Country = request.Address.Country
            },
            ContactNumber = request.ContactNumber,
            Photos = request.PhotoAssetIds.Select(id => byId[id]).Select(asset => new AdminPhotoAssetResponse
            {
                AssetId = asset.Id.ToString(),
                OriginalFileName = asset.OriginalFileName,
                ContentType = asset.ContentType,
                SizeBytes = asset.SizeBytes,
                ContentUrl = $"/api/v1/assets/{asset.Id}/content"
            }).ToList(),
            Status = request.Status,
            ReviewedBy = request.ReviewedBy?.ToString(),
            ReviewedAt = request.ReviewedAt,
            RejectionReason = request.RejectionReason,
            ApprovedShopId = request.ApprovedShopId?.ToString(),
            CreatedAt = request.CreatedAt,
            UpdatedAt = request.UpdatedAt
        };
    }

    private static string? NormalizeStatus(string? status)
    {
        if (string.IsNullOrWhiteSpace(status))
        {
            return null;
        }

        var value = status.Trim();
        foreach (var allowed in new[]
                 { ShopRequestStatuses.Pending, ShopRequestStatuses.Accepted, ShopRequestStatuses.Approved, ShopRequestStatuses.Rejected })
        {
            if (string.Equals(value, allowed, StringComparison.OrdinalIgnoreCase))
            {
                return allowed;
            }
        }

        throw new BadRequestAppException("Status must be Pending, Approved, or Rejected.");
    }
}
