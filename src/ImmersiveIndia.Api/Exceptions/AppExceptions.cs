namespace ImmersiveIndia.Api.Exceptions;

public abstract class AppException(int statusCode, string title, string message) : Exception(message)
{
    public int StatusCode { get; } = statusCode;
    public string Title { get; } = title;
}

public sealed class BadRequestAppException(string message)
    : AppException(StatusCodes.Status400BadRequest, "Validation failed", message);

public sealed class UnauthorizedAppException(string message)
    : AppException(StatusCodes.Status401Unauthorized, "Unauthorized", message);

public sealed class ForbiddenAppException(string message)
    : AppException(StatusCodes.Status403Forbidden, "Forbidden", message);

public sealed class NotFoundAppException(string message)
    : AppException(StatusCodes.Status404NotFound, "Not found", message);

public sealed class ConflictAppException(string message)
    : AppException(StatusCodes.Status409Conflict, "Conflict", message);

public sealed class DependencyUnavailableAppException(string message)
    : AppException(StatusCodes.Status503ServiceUnavailable, "Service unavailable", message);
