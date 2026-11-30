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
/// (`ImportedProjects.KeepClassification`; neutral audit of the 3.5, CONF-01). The milestone and its project do not
/// change. A content that no longer reads, or that the import refuses as a package (values, structure), is
/// JALON_ILLISIBLE; a language of origin this installation no longer offers stays LANGUE_INVALIDE, the milestone
/// staying comparable. One unit of work, all or nothing.
/// </summary>
[RequiresAdmin]
public sealed class OpenMilestoneCommand(MilestonePorts ports, IPackageImporter importer, Guid projectId, Guid milestoneId, string? code, string? name)
    : UserRequest<ImportedProject>
{
    public override AccessTarget? Target => AccessTarget.Project(projectId);

    public override bool InUnitOfWork => true;

    public override async Task<ImportedProject> RunAsync(UserScope scope, CancellationToken cancellationToken)
    {
        ArgumentNullException.ThrowIfNull(scope);
        ArgumentNullException.ThrowIfNull(ports);
        ArgumentNullException.ThrowIfNull(importer);
        var chosen = TextRules.Optional(name, "name", ProjectCreation.NameMax);
        var source = await scope.Ports.Store.LoadAsync(scope.Project, WorkspaceContent.Milestones, cancellationToken) ?? throw DomainException.NotFound();
        var header = source.Find<Milestone>(Milestone.KeyOf(milestoneId)) is { } found && found.ProjectId == source.ProjectId
            ? found
            : throw DomainException.NotFound();
        var content = await ports.Contents.ReadAsync(header.Id, cancellationToken) ?? throw MilestoneErrors.UnreadableOf(header.Id);
        var package = MilestoneErrors.Readable(header.Id, () => ports.Format.Read(content, new ContentMark(header.ContentSha256, header.ContentBytes)));
        var target = ProjectCode.Parse(code);
        ProjectCodeRules.EnsureFree(target, await scope.Ports.Projects.CodesAsync(target.Value, cancellationToken));
        var prepared = await PrepareAsync(scope, header.Id, package, target.Value, cancellationToken);
        var kept = ImportedProjects.KeepClassification(prepared.Project, source.Project);
        var project = chosen is null ? kept : kept with { Name = chosen };
        var details = JsonSerializer.Serialize(new { mode = "milestone", source = source.ProjectId, milestone = header.Id });
        var audit = AuditTrail.Event(scope.Operation, AuditKinds.ProjectImported, scope.User.Id, project.Id, details);
        // A frozen content holds no milestone; none would be carried if it did.
        var changes = prepared.NewUsers.Select(user => new RecordChange(ChangeKind.Created, null, user))
            .Concat(prepared.Changes.Where(change => change.After is not Milestone)
                .Select(change => change.After is Project ? change with { After = project } : change))
            .Append(new RecordChange(ChangeKind.Created, null, audit));
        await scope.Ports.Store.SaveAsync(new ChangeSet([.. changes]), cancellationToken);
        await scope.Ports.Comments.AddAsync(prepared.Comments, cancellationToken);
        await scope.Ports.FlowComments.AddAsync(prepared.FlowComments, cancellationToken);
        await scope.Ports.Voices.AddAsync(prepared.Voices, cancellationToken);
        return new ImportedProject(project.Id, project.Code, prepared.RootMapId, null, [.. prepared.NewUsers.Select(user => user.Id)]);
    }

    /// <summary>
    /// The import of the content read, without members: a value or a structure it refuses as a package (PAQUET_INVALIDE)
    /// is a damaged milestone of this base, never a file received; every other refusal (the language, the code) stays.
    /// </summary>
    private async Task<PreparedImport> PrepareAsync(UserScope scope, Guid milestone, IReadPackage package, string code, CancellationToken cancellationToken)
    {
        try
        {
            return await ImportPreparation.PrepareAsync(scope, importer, package, code, false, null, cancellationToken);
        }
        catch (DomainException refusal) when (refusal.Code == ErrorCodes.InvalidPackage)
        {
            throw MilestoneErrors.UnreadableOf(milestone, refusal);
        }
    }
}
