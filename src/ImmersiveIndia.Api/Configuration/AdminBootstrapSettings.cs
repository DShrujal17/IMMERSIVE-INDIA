using System.ComponentModel.DataAnnotations;

namespace ImmersiveIndia.Api.Configuration;

public sealed class AdminBootstrapSettings
{
    public const string SectionName = "AdminBootstrap";

    public string FullName { get; set; } = string.Empty;
    public string Email { get; set; } = string.Empty;
    public string PhoneNumber { get; set; } = string.Empty;
    public string Password { get; set; } = string.Empty;

    public void Validate()
    {
        if (string.IsNullOrWhiteSpace(FullName) || string.IsNullOrWhiteSpace(PhoneNumber) ||
            !new EmailAddressAttribute().IsValid(Email) || Password is null || Password.Length < 8)
        {
            throw new InvalidOperationException(
                "Admin bootstrap settings are incomplete. Supply full name, email, phone number, and a password of at least 8 characters using User Secrets or environment variables.");
        }
    }
}
