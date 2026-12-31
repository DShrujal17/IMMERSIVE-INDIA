using System.Reflection;
using ImmersiveIndia.Api.Configuration;
using ImmersiveIndia.Api.Controllers;
using ImmersiveIndia.Api.Exceptions;
using ImmersiveIndia.Api.Models;
using ImmersiveIndia.Api.Repositories.Interfaces;
using ImmersiveIndia.Api.Services.Implementations;
using Microsoft.AspNetCore.Http;
using Microsoft.AspNetCore.Authorization;
using Microsoft.Extensions.Logging.Abstractions;
using Microsoft.Extensions.Options;
using MongoDB.Bson;

internal static class ShopPhotoChecks
{
    private static readonly byte[] Png = [137, 80, 78, 71, 13, 10, 26, 10, 1, 2, 3];
    private static readonly byte[] Jpeg = [255, 216, 255, 224, 1, 2, 3, 4, 5];

    public static async Task RunAsync()
    {
        var ownerPolicy = typeof(ShopPhotosController).GetCustomAttribute<AuthorizeAttribute>();
        Check(ownerPolicy?.Policy == "Owner", "Shop photo uploads are not restricted to Owners.");

        var root = Path.Combine(Path.GetTempPath(), "ImmersiveIndiaPhotoChecks-" + Guid.NewGuid().ToString("N"));
        Directory.CreateDirectory(root);
        try
        {
            var storage = new VolumeFileStorage(
                Options.Create(new FileStorageSettings { RootPath = root }),
                NullLogger<VolumeFileStorage>.Instance);
            var repository = new FakeAssetRepository();
            var service = new ShopPhotoService(repository, storage, NullLogger<ShopPhotoService>.Instance);
            var ownerId = ObjectId.GenerateNewId();

            var result = await service.UploadAsync(ownerId,
                [MakeFile(Png, "folder/shop.png", "application/octet-stream"),
                 MakeFile(Jpeg, "shop.jpg", "image/jpeg")]);
            Check(result.Assets.Count == 2 && repository.All.Count == 2,
                "Valid shop photos were not saved.");
            Check(repository.All.All(asset => asset.UploadedBy == ownerId &&
                asset.Kind == AssetKinds.ShopPhoto && asset.Status == AssetStatuses.Ready &&
                asset.ShopId is null && Guid.TryParseExact(asset.StorageKey, "N", out _)),
                "Shop photo metadata is incorrect.");
            Check(repository.All[0].OriginalFileName == "shop.png" &&
                  repository.All[0].ContentType == "image/png" &&
                  repository.All[1].ContentType == "image/jpeg",
                "The filename or detected content type is incorrect.");
            Check(File.ReadAllBytes(Path.Combine(root, repository.All[0].StorageKey)).SequenceEqual(Png) &&
                  File.ReadAllBytes(Path.Combine(root, repository.All[1].StorageKey)).SequenceEqual(Jpeg),
                "Stored photo bytes are incorrect.");

            var secondBatch = Enumerable.Range(0, 4)
                .Select(index => MakeFile(Png, $"batch-{index}.png", "image/png")).ToList();
            var secondResult = await service.UploadAsync(ownerId, secondBatch);
            Check(secondResult.Assets.Count == 4 && repository.All.Count == 6 &&
                  Directory.EnumerateFiles(root).Count() == 6,
                "Separate upload batches were incorrectly treated as one five-file limit.");

            await ExpectAsync<BadRequestAppException>(() => service.UploadAsync(ownerId,
                [MakeFile(Png, "good.png", "image/png"),
                 MakeFile([1, 2, 3, 4, 5, 6, 7, 8], "bad.png", "image/png")]));
            Check(repository.All.Count == 6 && Directory.EnumerateFiles(root).Count() == 6,
                "An invalid second photo left a file or metadata record.");
            await ExpectAsync<BadRequestAppException>(() => service.UploadAsync(ownerId,
                [MakeFile(new byte[ShopPhotoService.MaxFileBytes + 1], "large.png", "image/png")]));
            await ExpectAsync<BadRequestAppException>(() => service.UploadAsync(ownerId, []));
            Check(Directory.EnumerateFiles(root).Count() == 6,
                "A rejected upload wrote a file.");

            var failingRepository = new FakeAssetRepository { FailAfterFirstInsert = true };
            var failingService = new ShopPhotoService(failingRepository, storage,
                NullLogger<ShopPhotoService>.Instance);
            await ExpectAsync<InvalidOperationException>(() => failingService.UploadAsync(ownerId,
                [MakeFile(Png, "retry.png", "image/png")]));
            Check(failingRepository.All.Count == 0 && Directory.EnumerateFiles(root).Count() == 6,
                "Failed metadata insertion was not compensated.");

            using var cancellation = new CancellationTokenSource();
            var cancellingRepository = new FakeAssetRepository { CancelDuringInsert = cancellation };
            var cancellingService = new ShopPhotoService(cancellingRepository, storage,
                NullLogger<ShopPhotoService>.Instance);
            await ExpectAsync<OperationCanceledException>(() => cancellingService.UploadAsync(ownerId,
                [MakeFile(Png, "cancelled.png", "image/png")], cancellation.Token));
            Check(cancellation.IsCancellationRequested && cancellingRepository.All.Count == 0 &&
                  Directory.EnumerateFiles(root).Count() == 6,
                "A cancelled upload did not attempt metadata and file cleanup.");

            await ExpectAsync<BadRequestAppException>(() => storage.WriteAsync(
                Guid.NewGuid().ToString("N"), new MemoryStream(new byte[ShopPhotoService.MaxFileBytes + 1]),
                ReadOnlyMemory<byte>.Empty, ShopPhotoService.MaxFileBytes));
            Check(Directory.EnumerateFiles(root).Count() == 6,
                "Stream size enforcement left a partial file.");

            var repositoryRootStorage = new VolumeFileStorage(
                Options.Create(new FileStorageSettings { RootPath = AppContext.BaseDirectory }),
                NullLogger<VolumeFileStorage>.Instance);
            await ExpectAsync<DependencyUnavailableAppException>(() => repositoryRootStorage.WriteAsync(
                Guid.NewGuid().ToString("N"), new MemoryStream(Png),
                ReadOnlyMemory<byte>.Empty, ShopPhotoService.MaxFileBytes));
            var unconfiguredStorage = new VolumeFileStorage(
                Options.Create(new FileStorageSettings()), NullLogger<VolumeFileStorage>.Instance);
            await ExpectAsync<DependencyUnavailableAppException>(() => unconfiguredStorage.WriteAsync(
                Guid.NewGuid().ToString("N"), new MemoryStream(Png),
                ReadOnlyMemory<byte>.Empty, ShopPhotoService.MaxFileBytes));

            Console.WriteLine("API-11 shop photo checks passed with temporary storage and no database access.");
        }
        finally
        {
            var tempRoot = Path.GetFullPath(Path.GetTempPath()).TrimEnd(Path.DirectorySeparatorChar)
                + Path.DirectorySeparatorChar;
            var target = Path.GetFullPath(root);
            if (!target.StartsWith(tempRoot, StringComparison.OrdinalIgnoreCase))
            {
                throw new InvalidOperationException("Refusing to delete a test directory outside the temp root.");
            }

            Directory.Delete(target, recursive: true);
        }
    }

    private static IFormFile MakeFile(byte[] bytes, string name, string contentType)
    {
        var file = new FormFile(new MemoryStream(bytes), 0, bytes.Length, "files", name)
        {
            Headers = new HeaderDictionary(),
            ContentType = contentType
        };
        return file;
    }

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

    private sealed class FakeAssetRepository : IAssetRepository
    {
        public List<Asset> All { get; } = [];
        public bool FailAfterFirstInsert { get; init; }
        public CancellationTokenSource? CancelDuringInsert { get; init; }

        public Task<Asset?> GetByIdAsync(ObjectId id, CancellationToken cancellationToken = default) =>
            Task.FromResult(All.FirstOrDefault(asset => asset.Id == id));

        public Task<IReadOnlyList<Asset>> GetByIdsAsync(
            IReadOnlyList<ObjectId> ids, CancellationToken cancellationToken = default) =>
            Task.FromResult<IReadOnlyList<Asset>>(All.Where(asset => ids.Contains(asset.Id)).ToList());

        public Task InsertManyAsync(IReadOnlyList<Asset> assets, CancellationToken cancellationToken = default)
        {
            if (FailAfterFirstInsert)
            {
                All.Add(assets[0]);
                throw new InvalidOperationException("Simulated partial insert failure.");
            }

            if (CancelDuringInsert is not null)
            {
                All.Add(assets[0]);
                CancelDuringInsert.Cancel();
                throw new OperationCanceledException(cancellationToken);
            }

            All.AddRange(assets);
            return Task.CompletedTask;
        }

        public Task DeleteByIdsAsync(IReadOnlyList<ObjectId> ids, CancellationToken cancellationToken = default)
        {
            cancellationToken.ThrowIfCancellationRequested();
            All.RemoveAll(asset => ids.Contains(asset.Id));
            return Task.CompletedTask;
        }
    }
}
