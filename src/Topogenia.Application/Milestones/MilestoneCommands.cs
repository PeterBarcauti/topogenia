// MilestoneCommands.cs
// Set, rename and list the milestones of a project (3.5, ADR 120 and 127, point 3): one write of the template all or nothing, the content frozen beside the core after the header, outside the operation log, audited without a text; the list says whether "before and after" is offered.

using System.Text.Json;
using Topogenia.Application.Audit;
using Topogenia.Application.Authorization;
using Topogenia.Application.Commands;
using Topogenia.Application.Ports;
using Topogenia.Application.Presentation;
using Topogenia.Application.Queries;
using Topogenia.Domain.Milestones;
using Topogenia.Domain.Model;
using Topogenia.Domain.Snapshots;
using Topogenia.Domain.Values;
using Topogenia.Domain.Workspace;

namespace Topogenia.Application.Milestones;

/// <summary>
/// Whether "before and after" is offered (contract D, 1.2): on the milestone of origin alone (ADR 120, point 5), never on
/// the link to a source; the reason when it is not: `not_a_target_state`, or `target_without_origin` for a target state
/// created before 3.5.
/// </summary>
public sealed record BeforeAfterView(bool Offered, Guid? OriginId, string? Reason)
{
    public const string NotATargetState = "not_a_target_state";
    public const string TargetWithoutOrigin = "target_without_origin";

    public static BeforeAfterView Of(ProjectWorkspace workspace)
    {
        ArgumentNullException.ThrowIfNull(workspace);
        if (MilestoneRules.OriginOf(workspace) is { } origin)
            return new(true, origin.Id, null);
        // A target state names its source, or keeps its reference photo, which survives an import elsewhere.
        var isTarget = workspace.Project.BaselineProjectId is not null || SnapshotRules.BaselineOf(workspace) is not null;
        return new(false, null, isTarget ? TargetWithoutOrigin : NotATargetState);
    }
}

/// <summary>
/// The milestones of a project in the order they were set, their bounds, and "before and after" (contract D, 1.2). The
/// count and the bounds are given to every member; the place the contents take, each and in all, only to a role that
/// reads the drafts they freeze (<see cref="MilestoneView.WeighedFor"/>), null to any other.
/// </summary>
public sealed record MilestonesView(IReadOnlyList<MilestoneView> Milestones, int Count, int Max, long? ContentBytes, long ContentBytesMax,
    BeforeAfterView BeforeAfter)
{
    public static MilestonesView Of(ProjectWorkspace workspace, MemberRole role)
    {
        var milestones = MilestoneRules.Of(workspace);
        long? used = MilestoneView.WeighedFor(role) ? milestones.Sum(milestone => milestone.ContentBytes) : null;
        return new([.. milestones.Select(milestone => MilestoneView.Of(milestone, role))], milestones.Count, MilestoneRules.MaxPerProject, used,
            MilestoneRules.ContentBytesMax, BeforeAfterView.Of(workspace));
    }
}

/// <summary>`GET /api/projects/{id}/milestones` (reader): every member reads the list, the notes included.</summary>
[RequiresRole(MemberRole.Reader)]
public sealed class MilestonesQuery(Guid projectId) : ProjectQuery<MilestonesView>(AccessTarget.Project(projectId))
{
    /// <summary>The headers only; the photos, which tell a target state, are loaded with every workspace.</summary>
    public override WorkspaceContent Content => WorkspaceContent.Milestones;

    public override MilestonesView Read(ProjectWorkspace workspace, QueryContext context)
    {
        ArgumentNullException.ThrowIfNull(context);
        return MilestonesView.Of(workspace, context.Role);
    }
}

/// <summary>
/// `POST /api/projects/{id}/milestones` (facilitator): a milestone set on what an export without the people and without
/// the milestones writes now, whoever sets it (ADR 127, point 3). Under the lock, once the workspace is loaded: the name
/// and the note checked by the very calls of the rule, then the room for one more, **before** any content is made; then
/// the comments of the live steps and flows and the voices, read as the export reads them, the content frozen and its
/// mark computed. The core sets the header (texts, bound, volume, in its order); the rows of the content are written after
/// it in the same unit, and a failure there writes no header. Outside the operation log: Ctrl+Z never undoes it.
/// </summary>
[RequiresRole(MemberRole.Facilitator)]
public sealed class SetMilestoneCommand(MilestonePorts ports, Guid projectId, string? name, string? note) : ProjectCommand<Guid>(AccessTarget.Project(projectId))
{
    private FrozenContent? content;
    private ContentMark mark;
    private Guid? set;

    public override WorkspaceContent Content => WorkspaceContent.All;

    public override string? AuditKind => AuditKinds.MilestoneSet;

    /// <summary>The milestone, its kind and the size of its content: never its name, its note nor a text of its content.</summary>
    public override string? AuditDetails(ChangeSet changes) => MilestoneAudit.SetDetails(changes);

    public override Guid? MapOf(ProjectWorkspace workspace) => null;

    public override async Task ReadBesideAsync(ProjectWorkspace workspace, BesidePorts beside, CancellationToken cancellationToken)
    {
        ArgumentNullException.ThrowIfNull(workspace);
        ArgumentNullException.ThrowIfNull(beside);
        ArgumentNullException.ThrowIfNull(ports);
        _ = TextRules.Required(name, MilestoneRules.NameField, MilestoneRules.NameMax);
        _ = TextRules.Optional(note, MilestoneRules.NoteField, MilestoneRules.NoteMax);
        MilestoneRules.EnsureRoom(workspace);
        var comments = await PresentationCommentRules.OfLiveStepsAsync(beside.Comments, workspace, cancellationToken);
        var flowComments = await FlowPresentationCommentRules.OfLiveFlowsAsync(beside.FlowComments, workspace, cancellationToken);
        var voices = await ports.Voices.OfProjectAsync(workspace.ProjectId, cancellationToken);
        content = ports.Format.Freeze(new FreezeRequest(workspace, comments, flowComments, voices));
        mark = ports.Format.Mark(content);
    }

    public override Guid Execute(ProjectWorkspace workspace, OperationContext context)
    {
        set = MilestoneRules.Set(workspace, context, name, note, mark);
        return set.Value;
    }

    /// <summary>The rows of the content, after the header the change set wrote (the foreign key).</summary>
    public override Task WriteBesideAsync(BesidePorts beside, CancellationToken cancellationToken) =>
        ports.Contents.AddAsync(set ?? throw new InvalidOperationException("The milestone is set before its content is written."),
            content ?? throw new InvalidOperationException("The content is frozen before the milestone is set."), cancellationToken);
}

/// <summary>
/// `PUT /api/projects/{id}/milestones/{milestoneId}` (facilitator): the name and the note of a milestone of either kind
/// replaced (a note null or absent is erased); its kind and its mark stay. Checked on the version of the milestone
/// (If-Match). The same values change nothing: no new version, no audit event. Outside the operation log.
/// </summary>
[RequiresRole(MemberRole.Facilitator)]
public sealed class RenameMilestoneCommand(Guid projectId, Guid milestoneId, string? name, string? note) : ProjectCommand<Guid>(AccessTarget.Project(projectId))
{
    public override WorkspaceContent Content => WorkspaceContent.Milestones;

    public override string? AuditKind => AuditKinds.MilestoneRenamed;

    /// <summary>The milestone renamed, by identifier.</summary>
    public override string? AuditDetails(ChangeSet changes)
    {
        ArgumentNullException.ThrowIfNull(changes);
        return changes.Modified<Milestone>().Select(change => JsonSerializer.Serialize(new { milestone = change.After.Id })).SingleOrDefault();
    }

    public override Guid? MapOf(ProjectWorkspace workspace) => null;

    public override Guid Execute(ProjectWorkspace workspace, OperationContext context)
    {
        MilestoneRules.Rename(workspace, milestoneId, name, note);
        return milestoneId;
    }

    /// <summary>The If-Match of the request on the milestone.</summary>
    public static RenameMilestoneCommand WithVersion(Guid projectId, Guid milestoneId, string? name, string? note, int? version) =>
        new(projectId, milestoneId, name, note) { Versions = MilestoneVersion.Of(milestoneId, version) };
}

/// <summary>The details of the audit of a milestone set, read on what was written (ADR 127, point 8).</summary>
public static class MilestoneAudit
{
    /// <summary>The milestone set, its kind and the size of its content; null when no milestone was set.</summary>
    public static string? SetDetails(ChangeSet changes)
    {
        ArgumentNullException.ThrowIfNull(changes);
        return changes.Created<Milestone>().Select(Of).SingleOrDefault();
    }

    /// <summary>The details of a milestone set: identifier, kind, size.</summary>
    public static string Of(Milestone milestone)
    {
        ArgumentNullException.ThrowIfNull(milestone);
        return JsonSerializer.Serialize(new { milestone = milestone.Id, kind = Codes.Of(milestone.Kind), content_bytes = milestone.ContentBytes });
    }
}
