using System.Net;
using System.Net.Http.Json;
using System.Security.Cryptography;
using System.Text.Json;
using ImmersiveIndia.Api.DTOs.Auth;
using ImmersiveIndia.Api.Models;
using MongoDB.Bson;
using MongoDB.Driver;

internal static class AtlasAuthIntegration
{
    public static async Task RunAsync()
    {
        var connectionString = Environment.GetEnvironmentVariable("IMMERSIVE_AUTH_TEST_MONGO_URI");
        if (string.IsNullOrWhiteSpace(connectionString))
        {
            throw new InvalidOperationException("The integration test needs its process-only MongoDB URI.");
        }

        var databaseName = Environment.GetEnvironmentVariable("IMMERSIVE_AUTH_TEST_DBNAME") ?? "immersive_india";
        if (databaseName != "immersive_india")
        {
            throw new InvalidOperationException("Unexpected database name; no test accounts were created.");
        }

        var suffix = Guid.NewGuid().ToString("N");
        var customerEmail = $"api10-customer-{suffix}@example.invalid";
        var ownerEmail = $"api10-owner-{suffix}@example.invalid";
        var password = Convert.ToBase64String(RandomNumberGenerator.GetBytes(24));
        var accounts = new Dictionary<string, ObjectId?>
        {
            [customerEmail] = null,
            [ownerEmail] = null
        };

        var mongoSettings = MongoClientSettings.FromConnectionString(connectionString);
        mongoSettings.ServerSelectionTimeout = TimeSpan.FromSeconds(10);
        var collection = new MongoClient(mongoSettings).GetDatabase(databaseName).GetCollection<User>("users");
        using var handler = new HttpClientHandler { UseProxy = false };
        using var http = new HttpClient(handler) { Timeout = TimeSpan.FromSeconds(10) };
        var baseUrl = "http://127.0.0.1:5187";

        try
        {
            await WaitForApiAsync(http, baseUrl);
            await CheckAccountAsync(http, baseUrl, customerEmail, password, UserRoles.Customer, accounts);
            await CheckAccountAsync(http, baseUrl, ownerEmail, password, UserRoles.Owner, accounts);
            Console.WriteLine("Atlas HTTP registration, login, and current-user checks passed for Customer and Owner.");
        }
        finally
        {
            var cleanupFailures = new List<string>();
            foreach (var (email, id) in accounts)
            {
                try
                {
                    var filter = Builders<User>.Filter.Eq(user => user.Email, email);
                    if (id is not null)
                    {
                        filter &= Builders<User>.Filter.Eq(user => user.Id, id.Value);
                    }

                    await collection.DeleteOneAsync(filter);
                    if (await collection.Find(user => user.Email == email).AnyAsync())
                    {
                        cleanupFailures.Add(email);
                    }
                }
                catch (Exception)
                {
                    cleanupFailures.Add(email);
                }
            }

            if (cleanupFailures.Count > 0)
            {
                throw new InvalidOperationException(
                    $"Exact test account cleanup needs manual review: {string.Join(", ", cleanupFailures)}.");
            }

            Console.WriteLine("Exact generated test accounts removed and cleanup verified.");
        }
    }

    private static async Task WaitForApiAsync(HttpClient http, string baseUrl)
    {
        for (var attempt = 0; attempt < 20; attempt++)
        {
            try
            {
                var response = await http.GetAsync($"{baseUrl}/health/live");
                if (response.StatusCode == HttpStatusCode.OK) return;
            }
            catch (HttpRequestException) { }
            await Task.Delay(250);
        }

        throw new InvalidOperationException("The local API did not become ready; no test accounts were created.");
    }

    private static async Task CheckAccountAsync(
        HttpClient http, string baseUrl, string email, string password, string role,
        IDictionary<string, ObjectId?> accounts)
    {
        var registration = await http.PostAsJsonAsync($"{baseUrl}/api/v1/auth/register", new RegisterRequest
        {
            FullName = $"API-10 {role} Test",
            Email = email,
            PhoneNumber = "0000000000",
            Password = password,
            Role = role
        });
        if (registration.StatusCode != HttpStatusCode.Created)
        {
            throw new InvalidOperationException($"{role} registration returned {(int)registration.StatusCode}.");
        }

        var registrationJson = await registration.Content.ReadAsStringAsync();
        using (var document = JsonDocument.Parse(registrationJson))
        {
            var root = document.RootElement;
            if (root.TryGetProperty("passwordHash", out _) || root.TryGetProperty("phoneNumber", out _) ||
                root.TryGetProperty("email", out _) || root.TryGetProperty("accessToken", out _))
            {
                throw new InvalidOperationException("Registration exposed a private field or token.");
            }
        }

        var created = JsonSerializer.Deserialize<UserResponse>(registrationJson, JsonSerializerOptions.Web);
        if (created is null || created.Role != role || !ObjectId.TryParse(created.Id, out var userId))
        {
            throw new InvalidOperationException("Registration returned an invalid safe profile.");
        }
        accounts[email] = userId;

        var login = await http.PostAsJsonAsync($"{baseUrl}/api/v1/auth/login", new LoginRequest
        {
            Email = email,
            Password = password
        });
        if (login.StatusCode != HttpStatusCode.OK)
        {
            throw new InvalidOperationException($"{role} login returned {(int)login.StatusCode}.");
        }

        var token = await login.Content.ReadFromJsonAsync<LoginResponse>();
        if (token is null || token.User.Id != created.Id || token.User.Role != role ||
            string.IsNullOrWhiteSpace(token.AccessToken) || token.ExpiresAt <= DateTime.UtcNow)
        {
            throw new InvalidOperationException("Login returned an invalid token response.");
        }

        using var meRequest = new HttpRequestMessage(HttpMethod.Get, $"{baseUrl}/api/v1/auth/me");
        meRequest.Headers.Authorization = new System.Net.Http.Headers.AuthenticationHeaderValue("Bearer", token.AccessToken);
        var me = await http.SendAsync(meRequest);
        if (me.StatusCode != HttpStatusCode.OK)
        {
            throw new InvalidOperationException($"{role} current-user lookup returned {(int)me.StatusCode}.");
        }

        var profile = await me.Content.ReadFromJsonAsync<UserResponse>();
        if (profile?.Id != created.Id || profile.Role != role)
        {
            throw new InvalidOperationException("Current-user profile did not match the registered account.");
        }
    }
}
