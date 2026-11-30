// MilestoneEndpoints.cs
// The HTTP entry points of the milestones of a project and of the comparison of two of its states (3.5, ADR 127, contract D section 2).

using Microsoft.AspNetCore.Mvc;
using Topogenia.Host.Api.Milestones;

namespace Topogenia.Host.Endpoints;

/// <summary>
/// `/api/projects/{id}/milestones` and `/api/projects/{id}/comparison`: list, set, rename, delete, open as a new project,
/// compare two states and read a map of one. The renaming and the deletion read the If-Match of the milestone; setting
/// and opening create their objects. The query strings of the comparison are read as texts, refused by the application.
/// </summary>
public static class MilestoneEndpoints
{
    public static void MapMilestoneRoutes(this IEndpointRouteBuilder routes)
    {
        ArgumentNullException.ThrowIfNull(routes);
        var projects = routes.MapGroup("/api/projects").WithTags("Milestones");
        projects.MapGet("/{id:guid}/milestones", async (Guid id, MilestoneApi api, CancellationToken token) => TypedResults.Ok(await api.ReadAsync(id, token)));
        projects.MapPost("/{id:guid}/milestones", async (Guid id, SetMilestoneBody body, MilestoneApi api, CancellationToken token) =>
            TypedResults.Ok(await api.SetAsync(id, body, token)));
        projects.MapPut("/{id:guid}/milestones/{milestoneId:guid}", async (Guid id, Guid milestoneId, RenameMilestoneBody body,
            [FromHeader(Name = "If-Match")] string? ifMatch, MilestoneApi api, CancellationToken token) =>
            TypedResults.Ok(await api.RenameAsync(id, milestoneId, body, ifMatch, token)));
        projects.MapDelete("/{id:guid}/milestones/{milestoneId:guid}", async (Guid id, Guid milestoneId, [FromHeader(Name = "If-Match")] string? ifMatch,
            MilestoneApi api, CancellationToken token) => TypedResults.Ok(await api.DeleteAsync(id, milestoneId, ifMatch, token)));
        projects.MapPost("/{id:guid}/milestones/{milestoneId:guid}/open", async (Guid id, Guid milestoneId, OpenMilestoneBody body, MilestoneApi api,
            CancellationToken token) =>
        {
            var opened = await api.OpenAsync(id, milestoneId, body, token);
            return TypedResults.Created($"/api/projects/{opened.Id}", opened);
        });
        projects.MapGet("/{id:guid}/comparison", async (Guid id, [FromQuery] string? before, [FromQuery] string? after, [FromQuery] string? indicators,
            MilestoneApi api, CancellationToken token) => TypedResults.Ok(await api.CompareAsync(id, before, after, indicators, token)));
        projects.MapGet("/{id:guid}/comparison/map", async (Guid id, [FromQuery] string? state, [FromQuery(Name = "parent_step")] string? parentStep,
            MilestoneApi api, CancellationToken token) => TypedResults.Ok(await api.MapAsync(id, state, parentStep, token)));
    }
}
