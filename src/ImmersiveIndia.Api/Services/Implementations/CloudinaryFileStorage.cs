using System.Net;
using System.Net.Http.Headers;
using System.Security.Cryptography;
using System.Text;
using ImmersiveIndia.Api.Configuration;
using ImmersiveIndia.Api.Exceptions;
using ImmersiveIndia.Api.Services.Interfaces;
using Microsoft.Extensions.Options;

namespace ImmersiveIndia.Api.Services.Implementations;

public sealed class CloudinaryFileStorage(
    IOptions<FileStorageSettings> settings,
    IHttpClientFactory httpClientFactory,
    ILogger<CloudinaryFileStorage> logger) : IFileStorage
{
    private FileStorageSettings Options => settings.Value;

    private void ValidateConfig()
    {
        if (string.IsNullOrWhiteSpace(Options.CloudinaryCloudName) ||
            string.IsNullOrWhiteSpace(Options.CloudinaryApiKey) ||
            string.IsNullOrWhiteSpace(Options.CloudinaryApiSecret))
        {
            throw new DependencyUnavailableAppException("Cloudinary file storage is not configured.");
        }
    }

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

    private string BuildPublicId(string key, bool isRaw)
    {
        var folder = string.IsNullOrWhiteSpace(Options.CloudinaryFolder)
            ? "immersive-india"
            : Options.CloudinaryFolder.Trim().Trim('/');

        var cleanKey = key;
        if (!isRaw)
        {
            var lastSlash = key.LastIndexOf('/');
            var lastDot = key.LastIndexOf('.');
            if (lastDot > lastSlash)
            {
                cleanKey = key[..lastDot];
            }
        }

        return $"{folder}/{cleanKey}";
    }

    private static bool IsRawAsset(string key) =>
        key.EndsWith(".glb", StringComparison.OrdinalIgnoreCase);

    private string Sign(string paramsWithoutSecret)
    {
        var toSign = paramsWithoutSecret + Options.CloudinaryApiSecret.Trim();
        var hash = SHA1.HashData(Encoding.UTF8.GetBytes(toSign));
        return Convert.ToHexStringLower(hash);
    }

    public async Task<Stream> OpenReadAsync(string key, CancellationToken cancellationToken = default)
    {
        ValidateConfig();
        var normalizedKey = ValidateKey(key);
        var isRaw = IsRawAsset(normalizedKey);
        var resourceType = isRaw ? "raw" : "image";
        var publicId = BuildPublicId(normalizedKey, isRaw);
        var encodedPublicId = string.Join("/", publicId.Split('/').Select(Uri.EscapeDataString));

        var cloudName = Uri.EscapeDataString(Options.CloudinaryCloudName.Trim());
        var client = httpClientFactory.CreateClient("Cloudinary");
        var url = $"https://res.cloudinary.com/{cloudName}/{resourceType}/upload/{encodedPublicId}";

        var response = await client.GetAsync(url, HttpCompletionOption.ResponseHeadersRead, cancellationToken);
        if (response.StatusCode == HttpStatusCode.NotFound && !isRaw)
        {
            response.Dispose();
            var rawPublicId = BuildPublicId(normalizedKey, isRaw: true);
            var encodedRawId = string.Join("/", rawPublicId.Split('/').Select(Uri.EscapeDataString));
            url = $"https://res.cloudinary.com/{cloudName}/raw/upload/{encodedRawId}";
            response = await client.GetAsync(url, HttpCompletionOption.ResponseHeadersRead, cancellationToken);
        }

        if (response.StatusCode == HttpStatusCode.NotFound)
        {
            response.Dispose();
            throw new FileNotFoundException("Stored asset was not found in Cloudinary.", normalizedKey);
        }

        if (!response.IsSuccessStatusCode)
        {
            var status = (int)response.StatusCode;
            response.Dispose();
            logger.LogWarning("Cloudinary read failed with status {StatusCode} for {Key}", status, normalizedKey);
            throw new DependencyUnavailableAppException("Cloud asset storage is currently unavailable.");
        }

        return new HttpResponseStreamWrapper(response, await response.Content.ReadAsStreamAsync(cancellationToken));
    }

    public async Task<long> WriteAsync(
        string key, Stream source, ReadOnlyMemory<byte> prefix,
        long maxBytes, CancellationToken cancellationToken = default)
    {
        ValidateConfig();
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

        var isRaw = IsRawAsset(normalizedKey);
        var resourceType = isRaw ? "raw" : "image";
        var publicId = BuildPublicId(normalizedKey, isRaw);
        var timestamp = DateTimeOffset.UtcNow.ToUnixTimeSeconds().ToString();
        var signature = Sign($"overwrite=true&public_id={publicId}&timestamp={timestamp}");

        bufferStream.Position = 0;
        using var form = new MultipartFormDataContent();
        form.Add(new StringContent(Options.CloudinaryApiKey.Trim()), "api_key");
        form.Add(new StringContent(timestamp), "timestamp");
        form.Add(new StringContent(publicId), "public_id");
        form.Add(new StringContent("true"), "overwrite");
        form.Add(new StringContent(signature), "signature");

        var fileContent = new StreamContent(bufferStream);
        fileContent.Headers.ContentType = new MediaTypeHeaderValue(
            isRaw ? "model/gltf-binary" : "application/octet-stream");
        form.Add(fileContent, "file", normalizedKey.Split('/').Last());

        var cloudName = Uri.EscapeDataString(Options.CloudinaryCloudName.Trim());
        var client = httpClientFactory.CreateClient("Cloudinary");
        var response = await client.PostAsync(
            $"https://api.cloudinary.com/v1_1/{cloudName}/{resourceType}/upload",
            form,
            cancellationToken);

        if (!response.IsSuccessStatusCode)
        {
            var body = await response.Content.ReadAsStringAsync(cancellationToken);
            logger.LogError("Cloudinary upload failed ({Status}): {Body}", (int)response.StatusCode, body);
            throw new DependencyUnavailableAppException("Cloud asset storage is currently unavailable.");
        }

        return size;
    }

    public async Task DeleteAsync(string key, CancellationToken cancellationToken = default)
    {
        ValidateConfig();
        var normalizedKey = ValidateKey(key);
        var isRaw = IsRawAsset(normalizedKey);
        var resourceType = isRaw ? "raw" : "image";
        var publicId = BuildPublicId(normalizedKey, isRaw);
        var timestamp = DateTimeOffset.UtcNow.ToUnixTimeSeconds().ToString();
        var signature = Sign($"public_id={publicId}&timestamp={timestamp}");

        using var form = new FormUrlEncodedContent(new Dictionary<string, string>
        {
            ["api_key"] = Options.CloudinaryApiKey.Trim(),
            ["timestamp"] = timestamp,
            ["public_id"] = publicId,
            ["signature"] = signature
        });

        var cloudName = Uri.EscapeDataString(Options.CloudinaryCloudName.Trim());
        var client = httpClientFactory.CreateClient("Cloudinary");
        await client.PostAsync(
            $"https://api.cloudinary.com/v1_1/{cloudName}/{resourceType}/destroy",
            form,
            cancellationToken);
    }

    private sealed class HttpResponseStreamWrapper(HttpResponseMessage response, Stream inner) : Stream
    {
        public override bool CanRead => inner.CanRead;
        public override bool CanSeek => inner.CanSeek;
        public override bool CanWrite => false;
        public override long Length => inner.Length;
        public override long Position { get => inner.Position; set => inner.Position = value; }
        public override void Flush() => inner.Flush();
        public override int Read(byte[] buffer, int offset, int count) => inner.Read(buffer, offset, count);
        public override Task<int> ReadAsync(byte[] buffer, int offset, int count, CancellationToken cancellationToken) =>
            inner.ReadAsync(buffer, offset, count, cancellationToken);
        public override ValueTask<int> ReadAsync(Memory<byte> buffer, CancellationToken cancellationToken = default) =>
            inner.ReadAsync(buffer, cancellationToken);
        public override long Seek(long offset, SeekOrigin origin) => inner.Seek(offset, origin);
        public override void SetLength(long value) => throw new NotSupportedException();
        public override void Write(byte[] buffer, int offset, int count) => throw new NotSupportedException();

        protected override void Dispose(bool disposing)
        {
            if (disposing)
            {
                inner.Dispose();
                response.Dispose();
            }
            base.Dispose(disposing);
        }

        public override async ValueTask DisposeAsync()
        {
            await inner.DisposeAsync();
            response.Dispose();
            await base.DisposeAsync();
        }
    }
}
