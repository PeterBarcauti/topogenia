// TargetStateCommands.cs
// The target state of a project (Makigami M6, ADR 095): a new project made by the export then the import of the complete package of its source, linked to it, with the reference photo of its indicators; that reference read again.

using System.Text.Json;
using Topogenia.Application.Audit;
using Topogenia.Application.Authorization;
using Topogenia.Application.Commands;
using Topogenia.Application.Exchange;
using Topogenia.Application.Milestones;
using Topogenia.Application.Ports;
using Topogenia.Application.Presentation;
using Topogenia.Domain.Errors;
using Topogenia.Domain.Milestones;
using Topogenia.Domain.Model;
using Topogenia.Domain.Projects;
using Topogenia.Domain.Snapshots;
using Topogenia.Domain.Values;
using Topogenia.Domain.ValueStreams;
using Topogenia.Domain.Workspace;

namespace Topogenia.Application.Snapshots;

/// <summary>
/// The ports a target state needs: the package written and read again in memory, by the path every import takes, and the
/// formats of a frozen content, which freeze the target itself as its milestone of origin (3.5, ADR 127, point 9).
/// </summary>
public sealed record TargetStatePorts(IPackageExporter Exporter, IPackageImporter Importer, IFrozenContents Format);

/// <summary>
/// `POST /api/projects/{id}/target` (administrator, as « Dupliquer »): the complete package of the source (sheets,
/// documents, pain points, summaries, translations, people) written and imported again in memory, then written in one unit
/// of work, under a free code and its name; the new project names its source (`baseline_project_id`) and keeps the indicators of
/// the source now as its reference photo, under its label, and none of the photos of the source (P3d). The event of audit
/// is the one of an import, with its source. In the same unit, once the copy, its comments and its voices are written, the
/// target keeps its own state of origin (ADR 127, point 9): read again, frozen without the people under its own code,
/// marked, set as its milestone of origin named by the label of the reference, then its content; no milestone of the
/// source goes with it. A content too large refuses the whole creation (JALONS_VOLUME, all or nothing). The attachments
/// the target receives keep their contents: the bytes are copied from the source beside the core (3.6, lot 13), one at a
/// time, once every other copy of them is let go (<see cref="CopyOfAsync"/>): the writes never hold the volume of the photos
/// (M-DD-2). A content the source lost, or that goes while the target is made, is a conflict (<see cref="CitedContents"/>).
/// The source is read whole, with everything its package carries, in one consistent read before the unit (ADR 164): the
/// target, its reference and its milestone of origin are the source of that instant, whatever a workshop writes there
/// meanwhile. In the unit, the source must still be live, and the code still free.
/// </summary>
[RequiresAdmin]
public sealed class CreateTargetStateCommand(TargetStatePorts ports, Guid projectId, string? code, string? name, string? label) : UserRequest<ImportedProject>
{
    /// <summary>The source as one read gave it: its project, its indicators, its records ready to be written for the target (no byte of an attachment), the label of the reference.</summary>
    private sealed record Copied(Project Source, StreamIndicators Indicators, PreparedImport Import, string Reference);

    private Copied? copied;

    public override AccessTarget? Target => AccessTarget.Project(projectId);

    public override bool InUnitOfWork => true;

    public override bool PreparesInSnapshot => true;

    public override async Task PrepareAsync(UserScope scope, CancellationToken cancellationToken)
    {
        ArgumentNullException.ThrowIfNull(scope);
        var chosenName = TextRules.Required(name, "name", ProjectCreation.NameMax);
        var reference = TextRules.Required(label, SnapshotRules.LabelField, SnapshotRules.LabelMax);
        var source = await scope.Ports.Store.LoadAsync(scope.Project, WorkspaceContent.All, cancellationToken) ?? throw DomainException.NotFound();
        var indicators = ProjectIndicators.Of(source, new MapViewer(scope.User.Id, MemberRole.Facilitator));
        copied = new Copied(source.Project, indicators, await CopyOfAsync(scope, source, chosenName, cancellationToken), reference);
    }

    public override async Task<ImportedProject> RunAsync(UserScope scope, CancellationToken cancellationToken)
    {
        ArgumentNullException.ThrowIfNull(scope);
        var (source, indicators, prepared, reference) = copied ?? throw new InvalidOperationException("The source is read before the unit of work.");
        // The code was free when the source was read; the unit that writes it decides.
        await FreeCodeAsync(scope, cancellationToken);
        var project = await SourceBirth.ClassifyAsync(scope.Ports.Projects, prepared.Project, source, cancellationToken) with { BaselineProjectId = source.Id };
        var baseline = indicators.On(new StreamSnapshot(scope.Operation.NewId(), project.Id, reference, SnapshotOrigin.Baseline, scope.Operation.Now,
            scope.User.Id, null, null, 1));
        var details = JsonSerializer.Serialize(new { mode = "target", source = source.Id });
        var audit = AuditTrail.Event(scope.Operation, AuditKinds.ProjectImported, scope.User.Id, project.Id, details);
        // The photos of the source, which its package carries since the format 2.3, stay with the source: the target keeps
        // only its reference (ADR 095). Their authors are users of this installation, never created here. No milestone of
        // the source goes with it, nor the links of its milestones to the contents of attachments (3.6).
        var kept = prepared.Changes.Where(change => change.After is not StreamSnapshot and not Milestone and not MilestoneAttachment).ToList();
        var changes = prepared.NewUsers.Select(user => new RecordChange(ChangeKind.Created, null, user))
            .Concat(kept.Select(change => change.After is Project ? change with { After = project } : change))
            .Append(new RecordChange(ChangeKind.Created, null, baseline))
            .Append(new RecordChange(ChangeKind.Created, null, audit));
        await scope.Ports.Store.SaveAsync(new ChangeSet([.. changes]), cancellationToken);
        // The bytes of the contents the attachments of the target cite, copied from the source beside the core once the
        // target is written, before its milestone of origin cites them (lot 13, cadrage 2.10; review of thread B, M4).
        var contents = kept.Select(change => change.After).OfType<MapAttachment>().Select(attachment => attachment.ContentSha256)
            .Distinct(StringComparer.Ordinal).ToList();
        if (contents.Count > 0)
            await CopyContentsAsync(scope, source.Id, project.Id, contents, cancellationToken);
        await scope.Ports.Comments.AddAsync(prepared.Comments, cancellationToken);
        await scope.Ports.FlowComments.AddAsync(prepared.FlowComments, cancellationToken);
        await scope.Ports.Voices.AddAsync(prepared.Voices, cancellationToken);
        await SetOriginAsync(scope, project.Id, reference, cancellationToken);
        return new ImportedProject(project.Id, project.Code, prepared.RootMapId, null, [.. prepared.NewUsers.Select(user => user.Id)]);
    }

    /// <summary>
    /// The records of the target, by the package of its source written then read again in memory. Its bytes are read back
    /// by the reader alone, which checks them: the target takes its contents from the source, so what this method gives
    /// holds none of them, and the package dies with it.
    /// </summary>
    private async Task<PreparedImport> CopyOfAsync(UserScope scope, ProjectWorkspace source, string chosenName, CancellationToken cancellationToken)
    {
        var package = ports.Importer.Read(await PackageOfAsync(scope, source, cancellationToken));
        var target = await FreeCodeAsync(scope, cancellationToken);
        // Under its own name, the target keeps no translation of the name of its source (A-2.17-39).
        var prepared = await ImportPreparation.PrepareAsync(scope, ports.Importer, package, target.Value, chosenName, true, null, cancellationToken);
        return prepared with { AttachmentContents = PackageRequest.NoContents };
    }

    /// <summary>The code of the target, free now.</summary>
    private async Task<ProjectCode> FreeCodeAsync(UserScope scope, CancellationToken cancellationToken)
    {
        var target = ProjectCode.Parse(code);
        ProjectCodeRules.EnsureFree(target, await scope.Ports.Projects.CodesAsync(target.Value, cancellationToken));
        return target;
    }

    /// <summary>
    /// The package of the source, in memory. The source of the target is the project itself, linked by the caller: the
    /// package does not name its own source. The comments of presentation of its steps and of its flows go with them (ADR
    /// 099), the voices it keeps too (ADR 103), and the bytes of its attachments, which the format 2.6 carries (lot 13).
    /// </summary>
    private async Task<byte[]> PackageOfAsync(UserScope scope, ProjectWorkspace source, CancellationToken cancellationToken)
    {
        var named = ports.Exporter.UsersNamedBy(source);
        var logins = (await scope.Ports.Users.FindManyAsync([.. named], cancellationToken)).ToDictionary(user => user.Id, user => user.Login);
        var said = await PresentationCommentRules.OfLiveStepsAsync(scope.Ports.Comments, source, cancellationToken);
        var saidOnFlows = await FlowPresentationCommentRules.OfLiveFlowsAsync(scope.Ports.FlowComments, source, cancellationToken);
        var voices = await scope.Ports.Voices.OfProjectAsync(source.ProjectId, cancellationToken);
        var images = await scope.Ports.Milestones.ReadAttachmentsAsync(source.ProjectId, PackageContents.MarksOf(source, null), cancellationToken);
        return CitedContents.Written(source, null, () => ports.Exporter.Write(new PackageRequest(source, logins, false, scope.Operation.Now, scope.User.Login, null)
        {
            Comments = said, FlowComments = saidOnFlows, Voices = voices, AttachmentContents = images,
        }));
    }

    /// <summary>The contents copied from the source to the target; one that went from the source since its package was written is a conflict, never an internal error.</summary>
    private static async Task CopyContentsAsync(UserScope scope, Guid sourceId, Guid targetId, IReadOnlyCollection<string> marks, CancellationToken cancellationToken)
    {
        try
        {
            await scope.Ports.Milestones.CopyAttachmentsAsync(sourceId, targetId, marks, cancellationToken);
        }
        catch (Exception lost) when (lost is AttachmentContentMissingException or AttachmentContentDamagedException)
        {
            throw CitedContents.ChangedMeanwhile();
        }
    }

    /// <summary>
    /// The milestone of origin of the target just written (ADR 127, point 9): the target read again with every group, its
    /// comments and its voices as an export reads them, frozen and marked, the header set by the core (only the volume can
    /// refuse a new project: the whole unit is then rolled back), its audit event, then the rows of its content after it.
    /// </summary>
    private async Task SetOriginAsync(UserScope scope, Guid targetId, string reference, CancellationToken cancellationToken)
    {
        var target = await scope.Ports.Store.LoadAsync(targetId, WorkspaceContent.All, cancellationToken) ?? throw DomainException.NotFound();
        var said = await PresentationCommentRules.OfLiveStepsAsync(scope.Ports.Comments, target, cancellationToken);
        var saidOnFlows = await FlowPresentationCommentRules.OfLiveFlowsAsync(scope.Ports.FlowComments, target, cancellationToken);
        var voices = await scope.Ports.Voices.OfProjectAsync(targetId, cancellationToken);
        var content = ports.Format.Freeze(new FreezeRequest(target, said, saidOnFlows, voices));
        var origin = MilestoneRules.SetOrigin(target, scope.Operation, reference, null, ports.Format.Mark(content));
        var changes = target.Commit(scope.Operation);
        var header = changes.Created<Milestone>().Single(milestone => milestone.Id == origin);
        var audit = AuditTrail.Event(scope.Operation, AuditKinds.MilestoneSet, scope.User.Id, targetId, MilestoneAudit.Of(header));
        await scope.Ports.Store.SaveAsync(new ChangeSet([.. changes.Changes, new RecordChange(ChangeKind.Created, null, audit)]), cancellationToken);
        await scope.Ports.Milestones.AddAsync(origin, content, cancellationToken);
    }
}

/// <summary>
/// `POST /api/projects/{id}/baseline` (facilitator of the target state, choice of the client of 07/11/2026: the one who
/// leads the workshop): the reference read again on its source, the indicators of the source as the person sees them
/// there, by their role on it. A target without source, or whose source is gone, is VALEUR_INVALIDE on
/// `baseline_project_id`; a source out of the projects of the person is ACCES_REFUSE (an administrator sees every one).
/// It writes the target state outside the command template, so it takes the lock of the target: its structure version
/// moves on, as after any command, and a reader of the detail of the project learns that it changed.
/// <para>
/// The source, which no lock holds, is read whole in one consistent read before the unit (ADR 164). In the unit, the
/// target, locked, must still name that source, live and among the projects of the person: a source replaced by an import
/// (F-108), deleted or closed to the person since is CONFLIT_INTEGRITE, and the page read again says where it stands.
/// </para>
/// </summary>
[RequiresRole(MemberRole.Facilitator)]
public sealed class RefreshBaselineCommand(Guid projectId, string? label) : UserRequest<Guid>
{
    /// <summary>The source named by the target and its indicators, as one read gave them.</summary>
    private (Guid SourceId, StreamIndicators Indicators)? seen;

    public override AccessTarget? Target => AccessTarget.Project(projectId);

    public override bool InUnitOfWork => true;

    public override bool LocksTarget => true;

    public override bool PreparesInSnapshot => true;

    public override async Task PrepareAsync(UserScope scope, CancellationToken cancellationToken)
    {
        ArgumentNullException.ThrowIfNull(scope);
        var target = await scope.Ports.Store.LoadAsync(scope.Project, WorkspaceContent.None, cancellationToken) ?? throw DomainException.NotFound();
        var source = target.Project.BaselineProjectId is { } sourceId ? await scope.Ports.Store.LoadAsync(sourceId, WorkspaceContent.All, cancellationToken) : null;
        if (source is null || source.Project.IsInTrash)
            throw DomainException.InvalidValue("baseline_project_id");
        var role = RoleOn(source, scope.User) ?? throw DomainException.Forbidden();
        seen = (source.ProjectId, ProjectIndicators.Of(source, new MapViewer(scope.User.Id, role)));
    }

    public override async Task<Guid> RunAsync(UserScope scope, CancellationToken cancellationToken)
    {
        ArgumentNullException.ThrowIfNull(scope);
        var (sourceId, indicators) = seen ?? throw new InvalidOperationException("The source is read before the unit of work.");
        var target = await scope.Ports.Store.LoadAsync(scope.Project, WorkspaceContent.All, cancellationToken) ?? throw DomainException.NotFound();
        if (target.Project.BaselineProjectId != sourceId || await scope.Ports.Projects.LiveCodeAsync(sourceId, scope.Visibility, cancellationToken) is null)
            throw CitedContents.ChangedMeanwhile();
        var kept = SnapshotRules.KeepBaseline(target, scope.Operation, label, indicators);
        await scope.Ports.Store.SaveAsync(target.Commit(scope.Operation), cancellationToken);
        return kept;
    }

    /// <summary>The role of the person on the source: an administrator as facilitator (as everywhere), a member by their role, else none.</summary>
    private static MemberRole? RoleOn(ProjectWorkspace source, CurrentUser user) =>
        user.IsAdmin ? MemberRole.Facilitator : source.All<ProjectMember>().FirstOrDefault(member => member.UserId == user.Id)?.Role;
}

/// <summary>Where the source of a target state stands for the person who reads it (P3e).</summary>
public enum BaselineSourceState
{
    /// <summary>Live and among the projects of the person: its code is given.</summary>
    Visible,

    /// <summary>Live, out of the projects of the person: one of its facilitators or an administrator refreshes the reference.</summary>
    Hidden,

    /// <summary>Deleted, in the trash or purged: the reference stays readable and can no longer be refreshed.</summary>
    Missing,
}

/// <summary>The source of a target state as the person sees it, its code when it is visible.</summary>
public sealed record BaselineSource(BaselineSourceState State, string? Code);

/// <summary>
/// `GET /api/projects/{id}/snapshots`, its part on the source of a target state (every member of the target), so that the
/// screen says whether the reference can be refreshed and why not; null for a project that is no target state.
/// </summary>
[RequiresRole(MemberRole.Reader)]
public sealed class BaselineSourceQuery(Guid projectId) : UserRequest<BaselineSource?>
{
    public override AccessTarget? Target => AccessTarget.Project(projectId);

    public override bool ReadsInSnapshot => true;

    public override async Task<BaselineSource?> RunAsync(UserScope scope, CancellationToken cancellationToken)
    {
        ArgumentNullException.ThrowIfNull(scope);
        var target = await scope.Ports.Store.LoadAsync(scope.Project, WorkspaceContent.None, cancellationToken) ?? throw DomainException.NotFound();
        if (target.Project.BaselineProjectId is not { } sourceId)
            return null;
        if (await scope.Ports.Projects.LiveCodeAsync(sourceId, scope.Visibility, cancellationToken) is { } code)
            return new BaselineSource(BaselineSourceState.Visible, code);
        var live = await scope.Ports.Projects.LiveCodeAsync(sourceId, new ProjectVisibility(scope.User.Id, Everything: true), cancellationToken) is not null;
        return new BaselineSource(live ? BaselineSourceState.Hidden : BaselineSourceState.Missing, null);
    }
}
