using ImmersiveIndia.Api.Infrastructure.MongoDB;
using Microsoft.Extensions.Diagnostics.HealthChecks;

namespace ImmersiveIndia.Api.HealthChecks;

public sealed class MongoDbHealthCheck(IMongoDbContext mongoDbContext) : IHealthCheck
{
    public async Task<HealthCheckResult> CheckHealthAsync(
        HealthCheckContext context,
        CancellationToken cancellationToken = default)
    {
        return await mongoDbContext.PingAsync(cancellationToken)
            ? HealthCheckResult.Healthy()
            : HealthCheckResult.Unhealthy("MongoDB is unavailable or not configured.");
    }
}
