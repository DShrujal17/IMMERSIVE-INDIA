using System.Diagnostics;
using ImmersiveIndia.Api.Exceptions;
using Microsoft.AspNetCore.Diagnostics;
using Microsoft.AspNetCore.Mvc;
using MongoDB.Driver;

namespace ImmersiveIndia.Api.Middleware;

// Adapted from the teammate's handler; server errors are logged without exception text.
public sealed class GlobalExceptionHandler(ILogger<GlobalExceptionHandler> logger) : IExceptionHandler
{
    public async ValueTask<bool> TryHandleAsync(
        HttpContext context, Exception exception, CancellationToken cancellationToken)
    {
        var (status, title, detail) = exception switch
        {
            AppException known => (known.StatusCode, known.Title, known.Message),
            MongoException or TimeoutException => (
                StatusCodes.Status503ServiceUnavailable,
                "Service unavailable",
                "The database is currently unavailable."),
            _ => (
                StatusCodes.Status500InternalServerError,
                "Internal server error",
                "An unexpected error occurred.")
        };

        var traceId = Activity.Current?.Id ?? context.TraceIdentifier;
        logger.Log(status >= 500 ? LogLevel.Error : LogLevel.Warning,
            "Request failed: {ExceptionType}, {StatusCode}, {TraceId}",
            exception.GetType().Name, status, traceId);

        context.Response.StatusCode = status;
        context.Response.ContentType = "application/problem+json";
        await context.Response.WriteAsJsonAsync(new ProblemDetails
        {
            Status = status,
            Title = title,
            Detail = detail,
            Instance = context.Request.Path,
            Extensions = { ["traceId"] = traceId }
        }, options: null, contentType: "application/problem+json", cancellationToken: cancellationToken);
        return true;
    }
}
