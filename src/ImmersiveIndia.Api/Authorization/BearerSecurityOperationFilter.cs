using Microsoft.AspNetCore.Authorization;
using Microsoft.OpenApi;
using Swashbuckle.AspNetCore.SwaggerGen;

namespace ImmersiveIndia.Api.Authorization;

public sealed class BearerSecurityOperationFilter : IOperationFilter
{
    public void Apply(OpenApiOperation operation, OperationFilterContext context)
    {
        var method = context.MethodInfo;
        var anonymous = method.IsDefined(typeof(AllowAnonymousAttribute), inherit: true) ||
            method.DeclaringType?.IsDefined(typeof(AllowAnonymousAttribute), inherit: true) == true;
        if (anonymous)
        {
            // An empty operation requirement overrides the document's Bearer default.
            operation.Security = [];
        }
    }
}
