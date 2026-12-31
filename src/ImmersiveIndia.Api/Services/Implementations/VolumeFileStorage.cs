using ImmersiveIndia.Api.Configuration;
using ImmersiveIndia.Api.Exceptions;
using ImmersiveIndia.Api.Services.Interfaces;
using Microsoft.Extensions.Options;

namespace ImmersiveIndia.Api.Services.Implementations;

public sealed class VolumeFileStorage(
    IOptions<FileStorageSettings> settings,
    ILogger<VolumeFileStorage> logger) : IFileStorage
{
    private string GetRootPath()
    {
        var configured = settings.Value.RootPath;
        if (string.IsNullOrWhiteSpace(configured) || !Path.IsPathFullyQualified(configured))
        {
            throw new DependencyUnavailableAppException("File storage requires an absolute root path.");
        }

        var root = Path.GetFullPath(configured);
        for (var directory = new DirectoryInfo(root); directory is not null; directory = directory.Parent)
        {
            var gitMarker = Path.Combine(directory.FullName, ".git");
            if (Directory.Exists(gitMarker) || File.Exists(gitMarker))
            {
                throw new DependencyUnavailableAppException("File storage must be outside the repository.");
            }
        }

        return root;
    }

    private string ResolvePath(string key)
    {
        if (string.IsNullOrWhiteSpace(key) ||
            key.StartsWith('/') ||
            key.Contains('\\') ||
            key.Contains("..", StringComparison.Ordinal) ||
            key.Any(char.IsControl))
        {
            throw new ArgumentException("Invalid storage key.", nameof(key));
        }

        var root = GetRootPath();
        var combined = Path.GetFullPath(Path.Combine(root, key.Replace('/', Path.DirectorySeparatorChar)));
        if (!combined.StartsWith(root + Path.DirectorySeparatorChar, StringComparison.OrdinalIgnoreCase) &&
            !string.Equals(combined, root, StringComparison.OrdinalIgnoreCase))
        {
            throw new ArgumentException("Invalid storage key.", nameof(key));
        }

        return combined;
    }

    public Task<Stream> OpenReadAsync(string key, CancellationToken cancellationToken = default)
    {
        cancellationToken.ThrowIfCancellationRequested();
        Stream source = new FileStream(ResolvePath(key), FileMode.Open, FileAccess.Read,
            FileShare.Read, bufferSize: 81920, useAsync: true);
        return Task.FromResult(source);
    }

    public async Task<long> WriteAsync(string key, Stream source, ReadOnlyMemory<byte> prefix,
        long maxBytes, CancellationToken cancellationToken = default)
    {
        var path = ResolvePath(key);
        long size = prefix.Length;
        if (size > maxBytes)
        {
            throw new BadRequestAppException("A shop photo exceeds the file size limit.");
        }

        var created = false;
        try
        {
            Directory.CreateDirectory(Path.GetDirectoryName(path)!);
            await using var target = new FileStream(path, FileMode.CreateNew, FileAccess.Write,
                FileShare.None, bufferSize: 81920, useAsync: true);
            created = true;
            await target.WriteAsync(prefix, cancellationToken);
            var buffer = new byte[81920];
            int read;
            while ((read = await source.ReadAsync(buffer, cancellationToken)) > 0)
            {
                size += read;
                if (size > maxBytes)
                {
                    throw new BadRequestAppException("A shop photo exceeds the file size limit.");
                }

                await target.WriteAsync(buffer.AsMemory(0, read), cancellationToken);
            }

            return size;
        }
        catch
        {
            try
            {
                if (created)
                {
                    File.Delete(path);
                }
            }
            catch (Exception cleanupException)
            {
                logger.LogError("Could not remove an incomplete upload: {ExceptionType}",
                    cleanupException.GetType().Name);
            }

            throw;
        }
    }

    public Task DeleteAsync(string key, CancellationToken cancellationToken = default)
    {
        cancellationToken.ThrowIfCancellationRequested();
        File.Delete(ResolvePath(key));
        return Task.CompletedTask;
    }
}
