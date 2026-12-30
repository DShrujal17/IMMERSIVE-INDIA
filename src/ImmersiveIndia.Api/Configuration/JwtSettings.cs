using System.Text;

namespace ImmersiveIndia.Api.Configuration;

public sealed class JwtSettings
{
    public const string SectionName = "Jwt";

    public string Issuer { get; set; } = string.Empty;
    public string Audience { get; set; } = string.Empty;
    public string Key { get; set; } = string.Empty;
    public int AccessTokenMinutes { get; set; }

    public void Validate()
    {
        if (string.IsNullOrWhiteSpace(Issuer) || string.IsNullOrWhiteSpace(Audience) ||
            string.IsNullOrEmpty(Key) || Encoding.UTF8.GetByteCount(Key) < 32 ||
            AccessTokenMinutes is < 1 or > 120)
        {
            throw new InvalidOperationException(
                "JWT configuration is incomplete. Set issuer, audience, a key of at least 32 bytes, and an access-token lifetime of 1–120 minutes using User Secrets or environment variables.");
        }
    }
}
