using System.Diagnostics;
using Microsoft.AspNetCore.Mvc;

namespace ImmersiveIndia.Api.Authorization;

public static class AuthFailureResponse
{
    public static Task WriteAsync(HttpContext context, int statusCode)
    {
        context.Response.StatusCode = statusCode;
        context.Response.ContentType = "application/problem+json";
        return context.Response.WriteAsJsonAsync(new ProblemDetails
        {
            Status = statusCode,
            Title = statusCode == StatusCodes.Status401Unauthorized ? "Unauthorized" : "Forbidden",
            Detail = statusCode == StatusCodes.Status401Unauthorized
                ? "Authentication is required."
                : "You do not have permission to access this resource.",
            Instance = context.Request.Path,
            Extensions = { ["traceId"] = Activity.Current?.Id ?? context.TraceIdentifier }
        }, options: null, contentType: "application/problem+json");
    }
}
