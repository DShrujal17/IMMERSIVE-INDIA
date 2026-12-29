using Microsoft.AspNetCore.Mvc;

namespace ImmersiveIndia.Api.Controllers;

[ApiController]
[Route("health")]
public sealed class HealthController : ControllerBase
{
    [HttpGet("live")]
    public IActionResult Live() => Ok(new { status = "Healthy" });
}
