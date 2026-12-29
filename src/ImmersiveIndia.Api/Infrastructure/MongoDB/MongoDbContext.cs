using ImmersiveIndia.Api.Configuration;
using Microsoft.Extensions.Options;
using MongoDB.Bson;
using MongoDB.Driver;

namespace ImmersiveIndia.Api.Infrastructure.MongoDB;

public interface IMongoDbContext
{
    IMongoDatabase Database { get; }
    IMongoCollection<T> GetCollection<T>(string collectionName);
    Task<bool> PingAsync(CancellationToken cancellationToken = default);
}

public sealed class MongoDbContext : IMongoDbContext
{
    private readonly MongoDbSettings _settings;
    private readonly Lazy<IMongoDatabase> _database;
    private readonly ILogger<MongoDbContext> _logger;

    public MongoDbContext(IOptions<MongoDbSettings> options, ILogger<MongoDbContext> logger)
    {
        _settings = options.Value;
        _logger = logger;
        _database = new Lazy<IMongoDatabase>(CreateDatabase);
    }

    public IMongoDatabase Database => _database.Value;

    public IMongoCollection<T> GetCollection<T>(string collectionName) =>
        Database.GetCollection<T>(collectionName);

    public async Task<bool> PingAsync(CancellationToken cancellationToken = default)
    {
        if (string.IsNullOrWhiteSpace(_settings.ConnectionString) ||
            string.IsNullOrWhiteSpace(_settings.DatabaseName))
        {
            return false;
        }

        try
        {
            await Database.RunCommandAsync<BsonDocument>(
                new BsonDocument("ping", 1),
                cancellationToken: cancellationToken);
            return true;
        }
        catch (OperationCanceledException) when (cancellationToken.IsCancellationRequested)
        {
            throw;
        }
        catch (Exception exception)
        {
            _logger.LogWarning("MongoDB readiness ping failed: {ExceptionType}", exception.GetType().Name);
            return false;
        }
    }

    private IMongoDatabase CreateDatabase()
    {
        if (string.IsNullOrWhiteSpace(_settings.ConnectionString) ||
            string.IsNullOrWhiteSpace(_settings.DatabaseName))
        {
            throw new InvalidOperationException("MongoDB configuration is incomplete.");
        }

        var clientSettings = MongoClientSettings.FromConnectionString(_settings.ConnectionString);
        clientSettings.ServerApi = new ServerApi(ServerApiVersion.V1);
        clientSettings.ConnectTimeout = TimeSpan.FromSeconds(10);
        clientSettings.ServerSelectionTimeout = TimeSpan.FromSeconds(10);

        return new MongoClient(clientSettings).GetDatabase(_settings.DatabaseName);
    }
}
