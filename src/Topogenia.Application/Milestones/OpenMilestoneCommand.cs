// OpenMilestoneCommand.cs
// A milestone opened as a new project (3.5, ADR 127, point 10): administrator only, its kept content read against the mark of its header, then the import of every package under a free code, without members nor milestones, audited as an import of mode milestone.

using System.Text.Json;
using Topogenia.Application.Audit;
using Topogenia.Application.Authorization;
using Topogenia.Application.Commands;
using Topogenia.Application.Exchange;
using Topogenia.Application.Ports;
using Topogenia.Domain.Errors;
using Topogenia.Domain.Milestones;
using Topogenia.Domain.Model;
using Topogenia.Domain.Projects;
using Topogenia.Domain.Values;
using Topogenia.Domain.Workspace;

namespace Topogenia.Application.Milestones;

/// <summary>
/// `POST /api/projects/{id}/milestones/{milestoneId}/open` (administrator, as every creation of a project): the frozen
/// content of a milestone of the project, read against the mark of its header (<see cref="IFrozenContents.Read"/>), goes
/// through the import every package takes (<see cref="ImportPreparation"/>), under a free code given and the name kept
/// unless another is given; no member of origin (the administrator becomes its facilitator), no milestone, no person: its
/// only author is the one who opens it. The new project is never less strict than the content frozen nor than the
/// project that carries the milestone today: it takes the stricter of the two classifications
/// (<see cref="SourceBirth"/>; neutral audit of the 3.5, CONF-01). The milestone and its project do not
/// change. A content that no longer reads, that the import refuses as a package (values, structure), or that cites a
/// photo whose bytes the project no longer keeps, or keeps damaged, is JALON_ILLISIBLE; a language of origin this
/// installation no longer offers stays LANGUE_INVALIDE, the milestone staying comparable. One unit of work, all or nothing.
/// The header and its content are read in one consistent read before the unit (ADR 164): a milestone deleted by another
/// person between the two is never told damaged, it opens as it was, or is not found. In the unit, the project must still
/// be live and the code still free; a photo gone with its milestone since the reading is a conflict of the moment
/// (<see cref="CitedContents.ChangedMeanwhile"/>), never a milestone damaged.
/// </summary>
[RequiresAdmin]
public sealed class OpenMilestoneCommand(MilestonePorts ports, IPackageImporter importer, Guid projectId, Guid milestoneId, string? code, string? name)
    : UserRequest<ImportedProject>
{
    /// <summary>The milestone as one read gave it: the name chosen for the new project, its project, its header, its content read against its mark.</summary>
    private sealed record Kept(string? ChosenName, Project Source, Milestone Header, IReadPackage Package);

    private Kept? read;

    public override AccessTarget? Target => AccessTarget.Project(projectId);

    public override bool InUnitOfWork => true;

    public override bool PreparesInSnapshot => true;

    public override async Task PrepareAsync(UserScope scope, CancellationToken cancellationToken)
    {
        ArgumentNullException.ThrowIfNull(scope);
        ArgumentNullException.ThrowIfNull(ports);
        var chosen = TextRules.Optional(name, "name", ProjectCreation.NameMax);
        var source = await scope.Ports.Store.LoadAsync(scope.Project, WorkspaceContent.Milestones, cancellationToken) ?? throw DomainException.NotFound();
        var header = source.Find<Milestone>(Milestone.KeyOf(milestoneId)) is { } found && found.ProjectId == source.ProjectId
            ? found
            : throw DomainException.NotFound();
        var content = await ports.Contents.ReadAsync(header.Id, cancellationToken) ?? throw MilestoneErrors.UnreadableOf(header.Id);
        var package = MilestoneErrors.Readable(header.Id, () => ports.Format.Read(content, new ContentMark(header.ContentSha256, header.ContentBytes)));
        read = new Kept(chosen, source.Project, header, package);
    }

    public override async Task<ImportedProject> RunAsync(UserScope scope, CancellationToken cancellationToken)
    {
        ArgumentNullException.ThrowIfNull(scope);
        ArgumentNullException.ThrowIfNull(importer);
        var (chosen, source, header, package) = read ?? throw new InvalidOperationException("The milestone is read before the unit of work.");
        var target = ProjectCode.Parse(code);
        ProjectCodeRules.EnsureFree(target, await scope.Ports.Projects.CodesAsync(target.Value, cancellationToken));
        // Under another name, the new project keeps no translation of the name frozen (A-2.17-39).
        var prepared = await ImportOfAsync(scope, header.Id, package, target.Value, chosen, cancellationToken);
        var project = await SourceBirth.ClassifyAsync(scope.Ports.Projects, prepared.Project, source, cancellationToken);
        var details = JsonSerializer.Serialize(new { mode = "milestone", source = source.Id, milestone = header.Id });
        var audit = AuditTrail.Event(scope.Operation, AuditKinds.ProjectImported, scope.User.Id, project.Id, details);
        // A frozen content holds no milestone, nor any link of a milestone to a content; none would be carried if it did.
        var kept = prepared.Changes.Where(change => change.After is not Milestone and not MilestoneAttachment).ToList();
        var changes = prepared.NewUsers.Select(user => new RecordChange(ChangeKind.Created, null, user))
            .Concat(kept.Select(change => change.After is Project ? change with { After = project } : change))
            .Append(new RecordChange(ChangeKind.Created, null, audit));
        await scope.Ports.Store.SaveAsync(new ChangeSet([.. changes]), cancellationToken);
        // The bytes of the contents the attachments frozen cite (format 2.6, lot 13), which the project of the milestone
        // keeps for it, copied beside the new project once it is written.
        var contents = kept.Select(change => change.After).OfType<MapAttachment>().Select(attachment => attachment.ContentSha256)
            .Distinct(StringComparer.Ordinal).ToList();
        if (contents.Count > 0)
            await CopyAsync(header, project.Id, contents, cancellationToken);
        await scope.Ports.Comments.AddAsync(prepared.Comments, cancellationToken);
        await scope.Ports.FlowComments.AddAsync(prepared.FlowComments, cancellationToken);
        await scope.Ports.Voices.AddAsync(prepared.Voices, cancellationToken);
        return new ImportedProject(project.Id, project.Code, prepared.RootMapId, null, [.. prepared.NewUsers.Select(user => user.Id)]);
    }

    /// <summary>
    /// The bytes copied from the project of the milestone to the new one. One that it no longer keeps (a base restored in
    /// part), or whose bytes are no longer those of its mark, is a milestone of this base that does not open whole: refused
    /// as one that does not read, the whole unit going back, never an internal error nor a project that misses a photo it
    /// shows or that its own export would refuse. When the milestone itself is gone since it was read, its photos went with
    /// it: the base changed meanwhile, and the milestone was never damaged.
    /// </summary>
    private async Task CopyAsync(Milestone milestone, Guid targetId, IReadOnlyCollection<string> contents, CancellationToken cancellationToken)
    {
        try
        {
            await ports.Contents.CopyAttachmentsAsync(milestone.ProjectId, targetId, contents, cancellationToken);
        }
        catch (InvalidOperationException unreadable) when (unreadable is AttachmentContentMissingException or AttachmentContentDamagedException)
        {
            if (await ports.Contents.ReadAsync(milestone.Id, cancellationToken) is null)
                throw CitedContents.ChangedMeanwhile();
            throw MilestoneErrors.UnreadableOf(milestone.Id, unreadable);
        }
    }

    /// <summary>
    /// The import of the content read, without members: a value or a structure it refuses as a package (PAQUET_INVALIDE)
    /// is a damaged milestone of this base, never a file received; every other refusal (the language, the code) stays.
    /// </summary>
    private async Task<PreparedImport> ImportOfAsync(UserScope scope, Guid milestone, IReadPackage package, string code, string? name,
        CancellationToken cancellationToken)
    {
        try
        {
            return await ImportPreparation.PrepareAsync(scope, importer, package, code, name, false, null, cancellationToken);
        }
        catch (DomainException refusal) when (refusal.Code == ErrorCodes.InvalidPackage)
        {
            throw MilestoneErrors.UnreadableOf(milestone, refusal);
        }
    }
}
