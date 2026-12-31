using System.ComponentModel.DataAnnotations;
using ImmersiveIndia.Api.DTOs.ShopRequests;
using ImmersiveIndia.Api.Exceptions;
using ImmersiveIndia.Api.Models;
using ImmersiveIndia.Api.Repositories.Interfaces;
using ImmersiveIndia.Api.Services.Interfaces;
using MongoDB.Bson;

namespace ImmersiveIndia.Api.Services.Implementations;

public sealed class ShopRequestService(
    IShopRequestRepository requests,
    IAssetRepository assets) : IShopRequestService
{
    public async Task<ShopRequestResponse> CreateAsync(
        ObjectId ownerId, ShopRequestInput input, CancellationToken cancellationToken = default)
    {
        var photoIds = await ValidateInputAsync(ownerId, input, cancellationToken);
        var now = DateTime.UtcNow;
        var request = BuildPendingRequest(ObjectId.GenerateNewId(), ownerId, input, photoIds, now, now);
        await requests.InsertAsync(request, cancellationToken);
        return ToResponse(request);
    }

    public async Task<ShopRequestListResponse> GetMineAsync(
        ObjectId ownerId, CancellationToken cancellationToken = default)
    {
        var matches = await requests.GetByOwnerIdAsync(ownerId, cancellationToken);
        return new ShopRequestListResponse { Items = matches.Select(ToResponse).ToList() };
    }

    public async Task<ShopRequestResponse> GetMineByIdAsync(
        ObjectId ownerId, ObjectId requestId, CancellationToken cancellationToken = default)
    {
        var request = await requests.GetByIdAndOwnerIdAsync(requestId, ownerId, cancellationToken)
            ?? throw new NotFoundAppException("Shop request was not found.");
        return ToResponse(request);
    }

    public async Task<ShopRequestResponse> ResubmitAsync(
        ObjectId ownerId, ObjectId requestId, ShopRequestInput input,
        CancellationToken cancellationToken = default)
    {
        var existing = await requests.GetByIdAndOwnerIdAsync(requestId, ownerId, cancellationToken)
            ?? throw new NotFoundAppException("Shop request was not found.");
        if (existing.Status != ShopRequestStatuses.Rejected)
        {
            throw new ConflictAppException("Only a rejected shop request can be resubmitted.");
        }

        var photoIds = await ValidateInputAsync(ownerId, input, cancellationToken);
        var pending = BuildPendingRequest(existing.Id, ownerId, input, photoIds,
            existing.CreatedAt, DateTime.UtcNow);
        var updated = await requests.ResubmitIfRejectedAsync(pending, cancellationToken)
            ?? throw new ConflictAppException("The shop request changed before resubmission.");
        return ToResponse(updated);
    }

    private async Task<List<ObjectId>> ValidateInputAsync(
        ObjectId ownerId, ShopRequestInput input, CancellationToken cancellationToken)
    {
        if (ownerId == ObjectId.Empty || input is null || input.Address is null ||
            string.IsNullOrWhiteSpace(input.ShopName) ||
            string.IsNullOrWhiteSpace(input.Description) ||
            string.IsNullOrWhiteSpace(input.ContactNumber) ||
            string.IsNullOrWhiteSpace(input.Address.Street) ||
            string.IsNullOrWhiteSpace(input.Address.City) ||
            string.IsNullOrWhiteSpace(input.Address.State) ||
            string.IsNullOrWhiteSpace(input.Address.PostalCode) ||
            string.IsNullOrWhiteSpace(input.Address.Country) ||
            input.PhotoAssetIds is null || input.PhotoAssetIds.Count == 0)
        {
            throw new BadRequestAppException("Shop request fields are incomplete.");
        }

        var photoIds = new List<ObjectId>(input.PhotoAssetIds.Count);
        var uniqueIds = new HashSet<ObjectId>();
        foreach (var value in input.PhotoAssetIds)
        {
            if (!ObjectId.TryParse(value, out var id) || id == ObjectId.Empty || !uniqueIds.Add(id))
            {
                throw new BadRequestAppException("Photo asset IDs must be valid and unique.");
            }

            photoIds.Add(id);
        }

        var matches = await assets.GetByIdsAsync(photoIds, cancellationToken);
        if (matches.Count != photoIds.Count || matches.Any(asset =>
                asset.UploadedBy != ownerId || asset.Kind != AssetKinds.ShopPhoto ||
                asset.Status != AssetStatuses.Ready))
        {
            throw new BadRequestAppException("Photos must be ready shop photos uploaded by this Owner.");
        }

        return photoIds;
    }

    private static ShopRequest BuildPendingRequest(
        ObjectId id, ObjectId ownerId, ShopRequestInput input, List<ObjectId> photoIds,
        DateTime createdAt, DateTime updatedAt)
    {
        var request = new ShopRequest
        {
            Id = id,
            OwnerId = ownerId,
            ShopName = input.ShopName.Trim(),
            Description = input.Description.Trim(),
            Address = new ShopAddress
            {
                Street = input.Address.Street.Trim(),
                City = input.Address.City.Trim(),
                State = input.Address.State.Trim(),
                PostalCode = input.Address.PostalCode.Trim(),
                Country = input.Address.Country.Trim()
            },
            ContactNumber = input.ContactNumber.Trim(),
            PhotoAssetIds = photoIds,
            Status = ShopRequestStatuses.Pending,
            CreatedAt = createdAt,
            UpdatedAt = updatedAt
        };
        if (!Validator.TryValidateObject(request, new ValidationContext(request), [],
            validateAllProperties: true))
        {
            throw new BadRequestAppException("Shop request fields are invalid.");
        }

        return request;
    }

    private static ShopRequestResponse ToResponse(ShopRequest request) => new()
    {
        Id = request.Id.ToString(),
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
        PhotoAssetIds = request.PhotoAssetIds.Select(id => id.ToString()).ToList(),
        Status = request.Status,
        RejectionReason = request.RejectionReason,
        ApprovedShopId = request.ApprovedShopId?.ToString(),
        CreatedAt = request.CreatedAt,
        UpdatedAt = request.UpdatedAt
    };
}
