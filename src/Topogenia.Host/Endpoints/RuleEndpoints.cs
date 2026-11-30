// RuleEndpoints.cs
// The HTTP entry points of the rule set of a project: read, preview a file, load it, remove it (plan 3.5, ADR 118, ADR 125).

using Microsoft.AspNetCore.Mvc;
using Topogenia.Host.Api.Rules;

namespace Topogenia.Host.Endpoints;

/// <summary>
/// `/api/projects/{id}/rules`: each route reads the request and calls its handler (spec 3.2). The preview and the load
/// receive the file as their raw body (`application/octet-stream`), 6 MiB at most, refused before it is read; the load
/// and the removal read the version of the project in `If-Match`; the name of the file comes in `X-File-Name`, never in
/// the address that the logs of IIS write.
/// </summary>
public static class RuleEndpoints
{
    public static void MapRuleRoutes(this IEndpointRouteBuilder routes)
    {
        ArgumentNullException.ThrowIfNull(routes);
        var projects = routes.MapGroup("/api/projects").WithTags("Rules");
        var limit = new RequestSizeLimitAttribute(RuleApi.BodyLimit);
        projects.MapGet("/{id:guid}/rules", async (Guid id, string? language, RuleApi api, CancellationToken token) =>
            TypedResults.Ok(await api.GetAsync(id, language, token)));
        projects.MapPost("/{id:guid}/rules/preview",
            async (Guid id, HttpRequest request, [FromHeader(Name = RuleApi.FileNameHeader)] string? fileName, RuleApi api, CancellationToken token) =>
                TypedResults.Ok(await api.PreviewAsync(id, request, fileName, token)))
            .WithMetadata(limit).Accepts<Stream>("application/octet-stream");
        projects.MapPut("/{id:guid}/rules",
            async (Guid id, HttpRequest request, [FromHeader(Name = RuleApi.FileNameHeader)] string? fileName,
                [FromHeader(Name = "If-Match")] string? ifMatch, string? language, RuleApi api, CancellationToken token) =>
                TypedResults.Ok(await api.LoadAsync(id, request, fileName, ifMatch, language, token)))
            .WithMetadata(limit).Accepts<Stream>("application/octet-stream");
        projects.MapDelete("/{id:guid}/rules",
            async (Guid id, [FromHeader(Name = "If-Match")] string? ifMatch, string? language, RuleApi api, CancellationToken token) =>
                TypedResults.Ok(await api.RemoveAsync(id, ifMatch, language, token)));
    }
}
