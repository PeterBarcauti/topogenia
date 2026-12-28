// PackageExport.cs
// `POST /api/projects/{id}/export`: the exchange package of a project, for its facilitator, traced in the audit (spec 7, 5.5), with its milestones unless told not to (3.5, ADR 127) and the bytes of its attachments (3.6, lot 13).

using Topogenia.Application.Audit;
using Topogenia.Application.Authorization;
using Topogenia.Application.Milestones;
using Topogenia.Application.Ports;
using Topogenia.Application.Presentation;
using Topogenia.Application.Queries;
using Topogenia.Domain.Errors;
using Topogenia.Domain.Milestones;
using Topogenia.Domain.Values;
using Topogenia.Domain.Workspace;

namespace Topogenia.Application.Exchange;

/// <summary>The package of a project and the name of its file.</summary>
public sealed record ExportedPackage(string FileName, byte[] Content)
{
    /// <summary>
    /// The content fingerprint of the package (lot 7, ADR 129 point 4), the one the preview of these bytes gives,
    /// computed once by the writer; null when the writer does not compute it.
    /// </summary>
    public string? ContentSha256 { get; init; }

    /// <summary>
    /// The translations the format of the package does not carry, left out by the writer (<see cref="WrittenPackage.LeftOutTranslations"/>,
    /// lot 13), for a message to the person who exports; none by default.
    /// </summary>
    public int LeftOutTranslations { get; init; }

    /// <summary>The version of the format the package follows: the oldest that holds its content (lot 13, cadrage 5.2).</summary>
    public string? FormatVersion { get; init; }

    /// <summary>What an export « compatible 3.5 » left out, counted by kind (<see cref="WrittenPackage.LeftOut"/>); nothing for the standard export.</summary>
    public PackageLeftOut LeftOut { get; init; } = PackageLeftOut.None;
}

/// <summary>
/// What the person who exports chooses: without the people, with the milestones (the default, ADR 127), and « compatible
/// 3.5 » (lot 13, cadrage 5.2), which writes a package the version 3.5 reads and counts what it leaves out.
/// </summary>
public sealed record ExportChoices(bool WithoutPeople, bool WithMilestones = true, bool Compatible35 = false);

/// <summary>
/// What an export would leave out, said before it is confirmed (lot 13, Q4): the version of the format its package would
/// follow and the exact count of each kind and of all of them, zero everywhere for the standard export.
/// </summary>
public sealed record ExportLeftOutView(string? FormatVersion, PackageLeftOut LeftOut);

/// <summary>
/// The read of a project for its package: every group of records, in one consistent read (ADR 031). Reserved to the
/// facilitator (AR-113): the package carries the whole project, the drafts of the sheets that only the facilitator and
/// the one who fills may read (spec 5.6-1), and the members; a reader takes a `.pmap` copy.
/// </summary>
[RequiresRole(MemberRole.Facilitator)]
public sealed class ExportPackageQuery(Guid projectId) : ProjectQuery<ProjectWorkspace>(AccessTarget.Project(projectId))
{
    public override WorkspaceContent Content => WorkspaceContent.All;

    public override ProjectWorkspace Read(ProjectWorkspace workspace, QueryContext context) => workspace;
}

/// <summary>
/// Exports a project: the workspace read by <see cref="ExportPackageQuery"/>, with the logins of the users it names, the
/// comments of presentation of its steps and of its flows (ADR 099), the voices it keeps (ADR 103), the bytes of its
/// attachments and, unless told not to, the frozen contents of its milestones (ADR 127, point 10), all in one consistent
/// read (<see cref="IReadSnapshot"/>, M-DD-2): a milestone or a photo deleted meanwhile is whole in the package, or absent
/// from it, never half there. Once the read is over the package is written by the interchange, and the event
/// <see cref="AuditKinds.ProjectExported"/> written before the bytes are handed out (spec 5.5): no package leaves without
/// its trace. A content the base lost is a conflict that names it (<see cref="CitedContents"/>).
/// </summary>
public sealed class PackageExport(QueryRunner queries, IPackageExporter exporter, IUserReader users, IProjectReader projects, IAuditStore audit,
    IClock clock, ICurrentUser currentUser, IPresentationCommentStore comments, IFlowPresentationCommentStore flowComments, IPresentationVoiceStore voices,
    IMilestoneContentStore milestones, IFrozenContents frozen, IReadSnapshot snapshot)
{
    /// <summary>What the export read in one state of the base: the project, and what is kept beside its records.</summary>
    private sealed record ExportRead(ProjectWorkspace Workspace, CurrentUser User, IReadOnlyDictionary<Guid, string> Logins, string? Source,
        IReadOnlyList<PresentationComment> Comments, IReadOnlyList<FlowPresentationComment> FlowComments, IReadOnlyList<PresentationVoice> Voices,
        IReadOnlyDictionary<Guid, FrozenContent>? Milestones, IReadOnlyDictionary<string, byte[]> Attachments);

    /// <summary>The package with its milestones, the default of the export (ADR 127).</summary>
    public Task<ExportedPackage> RunAsync(Guid projectId, bool withoutPeople, CancellationToken cancellationToken) =>
        RunAsync(projectId, withoutPeople, true, cancellationToken);

    public Task<ExportedPackage> RunAsync(Guid projectId, bool withoutPeople, bool withMilestones, CancellationToken cancellationToken) =>
        RunAsync(projectId, new ExportChoices(withoutPeople, withMilestones), cancellationToken);

    public async Task<ExportedPackage> RunAsync(Guid projectId, ExportChoices choices, CancellationToken cancellationToken)
    {
        ArgumentNullException.ThrowIfNull(choices);
        var now = clock.UtcNow;
        var (read, written) = await WriteAsync(projectId, choices, now, cancellationToken);
        var (workspace, user) = (read.Workspace, read.User);
        await audit.AppendAsync(AuditTrail.OfExport(now, user.Id, workspace.ProjectId, choices.WithoutPeople, choices.WithMilestones), cancellationToken);
        return new ExportedPackage(exporter.FileName(workspace.Project, now), written.Content)
        {
            ContentSha256 = written.ContentSha256, LeftOutTranslations = written.LeftOutTranslations, FormatVersion = written.FormatVersion,
            LeftOut = written.LeftOut,
        };
    }

    /// <summary>
    /// What the export of these choices would leave out: the package is written as <see cref="RunAsync(Guid, ExportChoices, CancellationToken)"/>
    /// writes it, so that the count is the one of the file and its refusals the same, then dropped. Nothing leaves: no event.
    /// </summary>
    public async Task<ExportLeftOutView> LeftOutAsync(Guid projectId, ExportChoices choices, CancellationToken cancellationToken)
    {
        ArgumentNullException.ThrowIfNull(choices);
        var (_, written) = await WriteAsync(projectId, choices, clock.UtcNow, cancellationToken);
        return new ExportLeftOutView(written.FormatVersion, written.LeftOut);
    }

    /// <summary>The project read in one state of the base and its package, whose trace is still to write.</summary>
    private async Task<(ExportRead Read, WrittenPackage Written)> WriteAsync(Guid projectId, ExportChoices choices, DateTime now, CancellationToken cancellationToken)
    {
        var read = await snapshot.RunAsync(token => ReadAsync(projectId, choices, token), cancellationToken);
        EnsureWhole(read.Workspace, read.Milestones);
        return (read, CitedContents.Written(read.Workspace, read.Milestones?.Keys, () => exporter.WriteWithFingerprint(
            new PackageRequest(read.Workspace, read.Logins, choices.WithoutPeople, now, read.User.Login, read.Source)
            {
                Comments = read.Comments, FlowComments = read.FlowComments, Voices = read.Voices, MilestoneContents = read.Milestones,
                AttachmentContents = read.Attachments, Compatible35 = choices.Compatible35,
            })));
    }

    /// <summary>Every read of the export, in the one state of the base given by the snapshot: only reads, which may run again from the start.</summary>
    private async Task<ExportRead> ReadAsync(Guid projectId, ExportChoices choices, CancellationToken cancellationToken)
    {
        var workspace = await queries.RunAsync(new ExportPackageQuery(projectId), cancellationToken);
        var user = currentUser.User ?? throw new DomainException(ErrorCodes.NotAuthenticated, RefusalKind.Forbidden);
        IReadOnlyDictionary<Guid, string> logins = new Dictionary<Guid, string>();
        if (!choices.WithoutPeople)
        {
            var named = exporter.UsersNamedBy(workspace);
            logins = (await users.FindManyAsync([.. named], cancellationToken)).ToDictionary(found => found.Id, found => found.Login);
        }
        // A target state names its source by code (ADR 095): only a live source that the exporter may see.
        var source = workspace.Project.BaselineProjectId is { } sourceId
            ? await projects.LiveCodeAsync(sourceId, new ProjectVisibility(user.Id, user.IsAdmin), cancellationToken)
            : null;
        // The comments of presentation of its steps and of its flows (ADR 099), kept beside the workspace.
        var said = await PresentationCommentRules.OfLiveStepsAsync(comments, workspace, cancellationToken);
        var saidOnFlows = await FlowPresentationCommentRules.OfLiveFlowsAsync(flowComments, workspace, cancellationToken);
        // The voices it keeps (ADR 103) go with it, with or without the people: a voice is no person.
        var kept = await voices.OfProjectAsync(workspace.ProjectId, cancellationToken);
        var carried = choices.WithMilestones ? await MilestonesOfAsync(workspace, cancellationToken) : null;
        // The bytes of the attachments (format 2.6), kept beside the core as the comments: those of the live headers and
        // those the milestones carried cite. An export « compatible 3.5 » writes none.
        var contents = choices.Compatible35
            ? PackageRequest.NoContents
            : await milestones.ReadAttachmentsAsync(workspace.ProjectId, PackageContents.MarksOf(workspace, carried?.Keys), cancellationToken);
        return new ExportRead(workspace, user, logins, source, said, saidOnFlows, kept, carried, contents);
    }

    /// <summary>The frozen contents of the milestones loaded: a complete pair only (a header without rows is left out, rows without a header are never asked).</summary>
    private async Task<IReadOnlyDictionary<Guid, FrozenContent>> MilestonesOfAsync(ProjectWorkspace workspace, CancellationToken cancellationToken)
    {
        var headers = MilestoneRules.Of(workspace);
        var found = await milestones.OfMilestonesAsync([.. headers.Select(header => header.Id)], cancellationToken);
        return headers.Where(header => found.ContainsKey(header.Id)).ToDictionary(header => header.Id, header => found[header.Id]);
    }

    /// <summary>
    /// Each frozen content the package carries, marked again on its texts, must be the one its header names: otherwise
    /// JALON_ILLISIBLE on that milestone, and no package is written. Computed once the read is over: it holds no transaction.
    /// </summary>
    private void EnsureWhole(ProjectWorkspace workspace, IReadOnlyDictionary<Guid, FrozenContent>? carried)
    {
        foreach (var header in MilestoneRules.Of(workspace))
        {
            if (carried is null || !carried.TryGetValue(header.Id, out var content))
                continue;
            var mark = MilestoneErrors.Readable(header.Id, () => frozen.Mark(content));
            if (mark != new ContentMark(header.ContentSha256, header.ContentBytes))
                throw MilestoneErrors.UnreadableOf(header.Id);
        }
    }
}
