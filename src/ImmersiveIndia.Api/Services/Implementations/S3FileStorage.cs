using System.Net;
using Amazon;
using Amazon.Runtime;
using Amazon.S3;
using Amazon.S3.Model;
using Amazon.S3.Util;
using ImmersiveIndia.Api.Configuration;
using ImmersiveIndia.Api.Exceptions;
using ImmersiveIndia.Api.Services.Interfaces;
using Microsoft.Extensions.Options;

namespace ImmersiveIndia.Api.Services.Implementations;

public sealed class S3FileStorage(
    IOptions<FileStorageSettings> settings,
    ILogger<S3FileStorage> logger) : IFileStorage, IDisposable
{
    private readonly Lazy<AmazonS3Client> _client = new(() => CreateClient(settings.Value));
    private volatile bool _bucketVerified;

    private static AmazonS3Client CreateClient(FileStorageSettings options)
    {
        if (string.IsNullOrWhiteSpace(options.BucketName))
        {
            throw new DependencyUnavailableAppException("S3 file storage requires a configured BucketName.");
        }

        var config = new AmazonS3Config
        {
            ForcePathStyle = options.ForcePathStyle
        };

        if (!string.IsNullOrWhiteSpace(options.Endpoint))
        {
            config.ServiceURL = options.Endpoint.Trim().TrimEnd('/');
            config.AuthenticationRegion = string.IsNullOrWhiteSpace(options.Region) ? "us-east-1" : options.Region.Trim();
        }
        else
        {
            config.RegionEndpoint = RegionEndpoint.GetBySystemName(
                string.IsNullOrWhiteSpace(options.Region) ? "us-east-1" : options.Region.Trim());
        }

        if (!string.IsNullOrWhiteSpace(options.AccessKey) && !string.IsNullOrWhiteSpace(options.SecretKey))
        {
            var credentials = new BasicAWSCredentials(options.AccessKey, options.SecretKey);
            return new AmazonS3Client(credentials, config);
        }

        return new AmazonS3Client(config);
    }

    private string BucketName => settings.Value.BucketName.Trim();

    private static string ValidateKey(string key)
    {
        if (string.IsNullOrWhiteSpace(key) ||
            key.StartsWith('/') ||
            key.Contains('\\') ||
            key.Contains("..", StringComparison.Ordinal) ||
            key.Any(char.IsControl))
        {
            throw new ArgumentException("Invalid storage key.", nameof(key));
        }

        return key;
    }

    private async Task EnsureBucketAsync(CancellationToken cancellationToken)
    {
        if (_bucketVerified)
        {
            return;
        }

        var exists = await AmazonS3Util.DoesS3BucketExistV2Async(_client.Value, BucketName);
        if (!exists)
        {
            await _client.Value.PutBucketAsync(new PutBucketRequest { BucketName = BucketName }, cancellationToken);
        }

        _bucketVerified = true;
    }

    public async Task<Stream> OpenReadAsync(string key, CancellationToken cancellationToken = default)
    {
        var normalizedKey = ValidateKey(key);
        try
        {
            var response = await _client.Value.GetObjectAsync(BucketName, normalizedKey, cancellationToken);
            return new S3ResponseStreamWrapper(response);
        }
        catch (AmazonS3Exception ex) when (ex.StatusCode == HttpStatusCode.NotFound)
        {
            throw new FileNotFoundException("Stored asset was not found.", normalizedKey, ex);
        }
    }

    public async Task<long> WriteAsync(string key, Stream source, ReadOnlyMemory<byte> prefix,
        long maxBytes, CancellationToken cancellationToken = default)
    {
        var normalizedKey = ValidateKey(key);
        long size = prefix.Length;
        if (size > maxBytes)
        {
            throw new BadRequestAppException("Uploaded file exceeds the file size limit.");
        }

        await using var bufferStream = new MemoryStream();
        await bufferStream.WriteAsync(prefix, cancellationToken);

        var chunk = new byte[81920];
        int read;
        while ((read = await source.ReadAsync(chunk, cancellationToken)) > 0)
        {
            size += read;
            if (size > maxBytes)
            {
                throw new BadRequestAppException("Uploaded file exceeds the file size limit.");
            }

            await bufferStream.WriteAsync(chunk.AsMemory(0, read), cancellationToken);
        }

        bufferStream.Position = 0;

        try
        {
            await EnsureBucketAsync(cancellationToken);
            await _client.Value.PutObjectAsync(new PutObjectRequest
            {
                BucketName = BucketName,
                Key = normalizedKey,
                InputStream = bufferStream,
                AutoCloseStream = false
            }, cancellationToken);

            return size;
        }
        catch (Exception ex) when (ex is not AppException && ex is not OperationCanceledException)
        {
            logger.LogError(ex, "S3 upload failed for key {StorageKey}", normalizedKey);
            throw new DependencyUnavailableAppException("Object storage is currently unavailable.");
        }
    }

    public async Task DeleteAsync(string key, CancellationToken cancellationToken = default)
    {
        var normalizedKey = ValidateKey(key);
        await _client.Value.DeleteObjectAsync(BucketName, normalizedKey, cancellationToken);
    }

    public void Dispose()
    {
        if (_client.IsValueCreated)
        {
            _client.Value.Dispose();
        }
    }

    private sealed class S3ResponseStreamWrapper(GetObjectResponse response) : Stream
    {
        private readonly Stream _inner = response.ResponseStream;

        public override bool CanRead => _inner.CanRead;
        public override bool CanSeek => _inner.CanSeek;
        public override bool CanWrite => false;
        public override long Length => _inner.Length;
        public override long Position { get => _inner.Position; set => _inner.Position = value; }
        public override void Flush() => _inner.Flush();
        public override int Read(byte[] buffer, int offset, int count) => _inner.Read(buffer, offset, count);
        public override Task<int> ReadAsync(byte[] buffer, int offset, int count, CancellationToken cancellationToken) =>
            _inner.ReadAsync(buffer, offset, count, cancellationToken);
        public override ValueTask<int> ReadAsync(Memory<byte> buffer, CancellationToken cancellationToken = default) =>
            _inner.ReadAsync(buffer, cancellationToken);
        public override long Seek(long offset, SeekOrigin origin) => _inner.Seek(offset, origin);
        public override void SetLength(long value) => throw new NotSupportedException();
        public override void Write(byte[] buffer, int offset, int count) => throw new NotSupportedException();

        protected override void Dispose(bool disposing)
        {
            if (disposing)
            {
                _inner.Dispose();
                response.Dispose();
            }

            base.Dispose(disposing);
        }

        public override async ValueTask DisposeAsync()
        {
            await _inner.DisposeAsync();
            response.Dispose();
            await base.DisposeAsync();
        }
    }
}
