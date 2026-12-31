namespace ImmersiveIndia.Api.Services.Interfaces;

public interface IAdminBootstrapService
{
    Task<bool> BootstrapAsync(CancellationToken cancellationToken = default);
}
