using System.Security.Claims;
using System.Security.Cryptography;
using System.Text;
using System.Text.Json;
using Microsoft.AspNetCore.Authentication;
using Microsoft.AspNetCore.Authentication.Cookies;
using Microsoft.AspNetCore.Authorization;
using Microsoft.AspNetCore.Mvc;
using Microsoft.AspNetCore.RateLimiting;

namespace Samator.Api.Controllers;

[ApiController]
[Route("api/auth")]
[ResponseCache(NoStore = true, Location = ResponseCacheLocation.None)]
public sealed class AuthController(IConfiguration configuration) : ControllerBase
{
    [Authorize]
    [HttpGet("session")]
    public IActionResult Session() => Ok(new { username = User.Identity!.Name });

    [EnableRateLimiting("login")]
    [RequestSizeLimit(4096)]
    [Consumes("application/json")]
    [HttpPost("login")]
    public async Task<IActionResult> Login(LoginRequest request)
    {
        var username = configuration["Auth:Username"];
        var password = configuration["Auth:Password"];
        if (string.IsNullOrWhiteSpace(username) || string.IsNullOrWhiteSpace(password))
            return Problem(statusCode: 503, title: "The demo account is not configured.");

        var passwordMatches = CryptographicOperations.FixedTimeEquals(
            SHA256.HashData(Encoding.UTF8.GetBytes(password)),
            SHA256.HashData(Encoding.UTF8.GetBytes(request.Password ?? "")));
        if (!passwordMatches || !string.Equals(request.Username, username, StringComparison.Ordinal))
            return Problem(statusCode: 401, title: "Incorrect username or password.");

        var scheme = CookieAuthenticationDefaults.AuthenticationScheme;
        await HttpContext.SignInAsync(scheme, new ClaimsPrincipal(
            new ClaimsIdentity([new Claim(ClaimTypes.Name, username)], scheme)));
        return Ok(new { username });
    }

    [Authorize]
    [Consumes("application/json")]
    [HttpPost("logout")]
    public async Task<IActionResult> Logout([FromBody] JsonElement _)
    {
        await HttpContext.SignOutAsync();
        return NoContent();
    }

    public sealed record LoginRequest(string? Username, string? Password);
}
