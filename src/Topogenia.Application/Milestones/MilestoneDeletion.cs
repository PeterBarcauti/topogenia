// MilestoneDeletion.cs
// The deletion of a milestone (3.5, ADR 120 and 127, point 4): checked on the version of the milestone, its frozen content erased beside the core before its header goes, outside the operation log, audited without a text.

using System.Text.Json;
using Topogenia.Application.Audit;
using Topogenia.Application.Authorization;
using Topogenia.Application.Commands;
using Topogenia.Application.Ports;
using Topogenia.Domain.Milestones;
using Topogenia.Domain.Model;
using Topogenia.Domain.Values;
using Topogenia.Domain.Workspace;

namespace Topogenia.Application.Milestones;

/// <summary>
/// `DELETE /api/projects/{id}/milestones/{milestoneId}` (facilitator): a milestone goes with its frozen content, never one
/// without the other. The core removes the header (<see cref="MilestoneRules.Delete"/>: an unknown milestone is not found,
/// the origin is VALEUR_INVALIDE on `kind`); the hook of the template erases the rows of every removed header before the
/// change set is written, in the same unit, since the foreign key of the content has no cascade. Checked on the version
/// of the milestone the client read (If-Match), not on the version of the project (ADR 120, point 2); a milestone already
/// gone is not found, never a success. It touches no map: outside the operation log, so Ctrl+Z never undoes it.
/// </summary>
[RequiresRole(MemberRole.Facilitator)]
public sealed class DeleteMilestoneCommand(MilestonePorts ports, Guid projectId, Guid milestoneId) : ProjectCommand<Guid>(AccessTarget.Project(projectId))
{
    /// <summary>The headers of the milestones, which the rule reads; their contents are never loaded with the workspace.</summary>
    public override WorkspaceContent Content => WorkspaceContent.Milestones;

    public override string? AuditKind => AuditKinds.MilestoneDeleted;

    /// <summary>The milestone deleted, by identifier: never its name, its note nor a text of its content.</summary>
    public override string? AuditDetails(ChangeSet changes)
    {
        ArgumentNullException.ThrowIfNull(changes);
        return changes.Removed<Milestone>().Select(gone => JsonSerializer.Serialize(new { milestone = gone.Id })).SingleOrDefault();
    }

    /// <summary>A milestone touches no map: no view of a map in the reply, nothing in the operation log.</summary>
    public override Guid? MapOf(ProjectWorkspace workspace) => null;

    public override Guid Execute(ProjectWorkspace workspace, OperationContext context)
    {
        ArgumentNullException.ThrowIfNull(workspace);
        return MilestoneRules.Delete(workspace, milestoneId).Id;
    }

    /// <summary>The rows of the content of every header removed, erased before the headers are written away.</summary>
    public override async Task EraseBesideAsync(ChangeSet changes, CancellationToken cancellationToken)
    {
        ArgumentNullException.ThrowIfNull(changes);
        ArgumentNullException.ThrowIfNull(ports);
        var removed = changes.Removed<Milestone>().Select(gone => gone.Id).ToList();
        if (removed.Count > 0)
            await ports.Contents.EraseAsync(removed, cancellationToken);
    }

    /// <summary>The If-Match of the request on the milestone: a stale version is CONFLIT_VERSION, before anything is erased.</summary>
    public static DeleteMilestoneCommand WithVersion(MilestonePorts ports, Guid projectId, Guid milestoneId, int? version) =>
        new(ports, projectId, milestoneId) { Versions = MilestoneVersion.Of(milestoneId, version) };
}

/// <summary>The version of a milestone the client read, the one a renaming and a deletion are checked on (ADR 120, point 2).</summary>
public static class MilestoneVersion
{
    public static IReadOnlyList<VersionCheck> Of(Guid milestoneId, int? version) =>
        version is { } read ? [VersionCheck.Of<Milestone>(Milestone.KeyOf(milestoneId), read)] : [];
}
