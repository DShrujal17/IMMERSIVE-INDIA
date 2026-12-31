namespace ImmersiveIndia.Api.Services.Interfaces;

public interface IFileStorage
{
    Task<Stream> OpenReadAsync(string key, CancellationToken cancellationToken = default);
    Task<long> WriteAsync(string key, Stream source, ReadOnlyMemory<byte> prefix,
        long maxBytes, CancellationToken cancellationToken = default);

    Task DeleteAsync(string key, CancellationToken cancellationToken = default);
}
