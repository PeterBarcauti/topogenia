// MilestoneApi.cs
// The routes of the milestones of a project and of the comparison of two of its states turned into their requests (3.5, ADR 127, contract D section 2): each write answers the list read again.

using Topogenia.Application.Commands;
using Topogenia.Application.Exchange;
using Topogenia.Application.Milestones;
using Topogenia.Application.Ports;
using Topogenia.Application.Queries;

namespace Topogenia.Host.Api.Milestones;

/// <summary>`POST /api/projects/{id}/milestones`: the name and the note of the milestone set (no note: none).</summary>
public sealed record SetMilestoneBody(string? Name, string? Note);

/// <summary>`PUT /api/projects/{id}/milestones/{milestoneId}`: the name and the note that replace those of the milestone (no note: none).</summary>
public sealed record RenameMilestoneBody(string? Name, string? Note);

/// <summary>`POST /api/projects/{id}/milestones/{milestoneId}/open`: the free code of the new project, and its name (none: the one the milestone keeps).</summary>
public sealed record OpenMilestoneBody(string? Code, string? Name);

/// <summary>
/// Reads the bodies, the If-Match and the query strings of the routes of the milestones and runs their requests, with the
/// ports of the milestones resolved by the host. No route takes a role: the role is always that of the person. The
/// If-Match of a renaming or a deletion is the version of the milestone read (ADR 120, point 2), never that of the
/// project. The parameters of a comparison and of the map of a state go to the request as the query string gave them:
/// the application refuses them before anything is loaded (contract D, section 5).
/// </summary>
public sealed class MilestoneApi(QueryRunner queries, CommandRunner commands, UserRunner users, MilestonePorts ports, IPackageImporter importer)
{
    public Task<MilestonesView> ReadAsync(Guid projectId, CancellationToken cancellationToken) =>
        queries.RunAsync(new MilestonesQuery(projectId), cancellationToken);

    public async Task<MilestonesView> SetAsync(Guid projectId, SetMilestoneBody body, CancellationToken cancellationToken)
    {
        ArgumentNullException.ThrowIfNull(body);
        await commands.RunAsync(new SetMilestoneCommand(ports, projectId, body.Name, body.Note), cancellationToken);
        return await ReadAsync(projectId, cancellationToken);
    }

    public async Task<MilestonesView> RenameAsync(Guid projectId, Guid milestoneId, RenameMilestoneBody body, string? ifMatch, CancellationToken cancellationToken)
    {
        ArgumentNullException.ThrowIfNull(body);
        var version = ApiInput.Version(ifMatch);
        await commands.RunAsync(RenameMilestoneCommand.WithVersion(projectId, milestoneId, body.Name, body.Note, version), cancellationToken);
        return await ReadAsync(projectId, cancellationToken);
    }

    public async Task<MilestonesView> DeleteAsync(Guid projectId, Guid milestoneId, string? ifMatch, CancellationToken cancellationToken)
    {
        var version = ApiInput.Version(ifMatch);
        await commands.RunAsync(DeleteMilestoneCommand.WithVersion(ports, projectId, milestoneId, version), cancellationToken);
        return await ReadAsync(projectId, cancellationToken);
    }

    /// <summary>The administrator alone; the new project as an import answers it (201, its address in Location).</summary>
    public Task<ImportedProject> OpenAsync(Guid projectId, Guid milestoneId, OpenMilestoneBody body, CancellationToken cancellationToken)
    {
        ArgumentNullException.ThrowIfNull(body);
        return users.RunAsync(new OpenMilestoneCommand(ports, importer, projectId, milestoneId, body.Code, body.Name), cancellationToken);
    }

    public Task<StateComparisonView> CompareAsync(Guid projectId, string? before, string? after, string? indicators, CancellationToken cancellationToken) =>
        queries.RunAsync(new CompareStatesQuery(ports, projectId, before, after, indicators), cancellationToken);

    public Task<StateMapView> MapAsync(Guid projectId, string? state, string? parentStep, CancellationToken cancellationToken) =>
        queries.RunAsync(new StateMapQuery(ports, projectId, state, parentStep), cancellationToken);
}
