// CommandRunner.cs
// The command template: right, unit of work and lock, workspace, If-Match, domain, writing, log, view (spec 3.4).

using Topogenia.Application.Audit;
using Topogenia.Application.Authorization;
using Topogenia.Application.OperationLog;
using Topogenia.Application.Ports;
using Topogenia.Domain.Errors;
using Topogenia.Domain.Model;
using Topogenia.Domain.Values;
using Topogenia.Domain.Workspace;

namespace Topogenia.Application.Commands;

/// <summary>
/// Runs every write command in the same order (spec 3.4), so that no handler can skip or reorder a step:
/// <list type="number">
/// <item>the user must be authenticated (NON_AUTHENTIFIE) and the declared right is applied to the project of the target,
/// read inside the transaction (INTROUVABLE for a non-member, ACCES_REFUSE for a weaker role);</item>
/// <item>the unit of work runs the whole request and the project is locked (`structure_version + 1`, spec 4.7; the same
/// lock without the move for a command that writes only a cache beside the core,
/// <see cref="ProjectCommand{TResult}.MovesStructureVersion"/>);</item>
/// <item>the workspace of the project is loaded with what the command needs, and what the view needs for a command that
/// may render one (<see cref="ProjectCommand{TResult}.ReadsMapView"/>, F-148);</item>
/// <item>the right to fill a sheet, then the right on the object a command names
/// (<see cref="ProjectCommand{TResult}.EnsureAccess"/>), are checked on it, before any version: a conflict names the version,
/// the author and the date of a record, which whoever may not touch it never learns (review of the routes of the lot 13);</item>
/// <item>the versions read by the client (If-Match) are checked; a request that lacks the version its mode requires is
/// refused there, VERSION_REQUISE (<see cref="IVersionRequirement"/>);</item>
/// <item>the command reads what it needs of the records kept beside the closed core
/// (<see cref="ProjectCommand{TResult}.ReadBesideAsync"/>, ADR 099 revised: the comments of presentation);</item>
/// <item>the domain runs, the workspace is committed, the command erases beside the core what the removed records still
/// name (<see cref="ProjectCommand{TResult}.EraseBesideAsync"/>, ADR 127: the content of a deleted milestone, before its
/// header), and the change set is written with the audit event of the command
/// (spec 5.5), the command writes the records beside the core in the same unit
/// (<see cref="ProjectCommand{TResult}.WriteBesideAsync"/>), then the operation log (spec 4.6: a new entry for an
/// operation that can be undone; undo and redo their own entries; every entry of the project removed by a command that
/// changes the texts of the whole project outside the log, <see cref="ProjectCommand{TResult}.ForgetsOperations"/>,
/// ADR 100 revised);</item>
/// <item>the reply carries the result, the operation, the warnings, the view of the map built from the same workspace and
/// the history of the user on the map.</item>
/// </list>
/// A refusal of the domain may be turned by the command into the refusal its route owes, reading in the unit the access of
/// the objects it names besides its target (AR-71).
/// The unit may run the work again after a deadlock or a busy database (ADR 030): the work does nothing outside the
/// database and builds a new operation context, with new identifiers, on each attempt. A refusal that the command must
/// still log (AR-05, a refused undo or redo) is logged in a second unit under the lock, after the first is rolled back;
/// never for a command that leaves the structure version, which that lock would move.
/// </summary>
public sealed class CommandRunner
{
    private readonly IUnitOfWork unitOfWork;
    private readonly IAccessReader access;
    private readonly IWorkspaceStore store;
    private readonly IOperationLog log;
    private readonly IMapViewBuilder views;
    private readonly ICurrentUser currentUser;
    private readonly IClock clock;
    private readonly AppSettings settings;
    private readonly IVersionRequirement versions;
    private readonly Presentation.BesidePorts beside;

    public CommandRunner(
        IUnitOfWork unitOfWork, IAccessReader access, IWorkspaceStore store, IOperationLog log, IMapViewBuilder views,
        ICurrentUser currentUser, IClock clock, AppSettings settings, IVersionRequirement versions, Presentation.BesidePorts beside)
    {
        this.beside = beside;
        this.versions = versions;
        this.unitOfWork = unitOfWork;
        this.access = access;
        this.store = store;
        this.log = log;
        this.views = views;
        this.currentUser = currentUser;
        this.clock = clock;
        this.settings = settings;
    }

    public async Task<CommandOutcome<TResult>> RunAsync<TResult>(ProjectCommand<TResult> command, CancellationToken cancellationToken)
    {
        ArgumentNullException.ThrowIfNull(command);
        var user = currentUser.User ?? throw new DomainException(ErrorCodes.NotAuthenticated, RefusalKind.Forbidden);
        var requirement = AccessPolicy.RequirementOf(command.GetType());
        if (requirement is RequiresSheetFillAttribute && command.SheetStepId is null)
            throw new InvalidOperationException($"The command {command.GetType().Name} requires the right to fill without naming its step.");
        AccessPolicy.DemandUser(requirement, user);
        Guid? lockedProject = null;
        try
        {
            return await unitOfWork.RunAsync(async token =>
            {
                var found = await access.FindAsync(command.Target, user.Id, token);
                var role = AccessPolicy.Demand(requirement, user, found, command.TargetsTrash);
                lockedProject = found!.ProjectId;
                return await RunUnitAsync(command, user, requirement, role, found.ProjectId, token);
            }, cancellationToken);
        }
        catch (DomainException refusal) when (lockedProject is { } projectId && command.MovesStructureVersion && command.LogsRefusal(refusal))
        {
            // AR-05: the refused unit is rolled back; what the log keeps of the refusal is written in a unit of its own. That
            // unit locks the project, which moves its version, and writes the journal: a command that leaves the version
            // (3.7, lot A) never comes here, whatever it says of its refusals.
            await unitOfWork.RunAsync(async token =>
            {
                await unitOfWork.LockProjectAsync(projectId, token);
                await command.LogRefusalAsync(log, user.Id, token);
                return true;
            }, cancellationToken);
            throw;
        }
    }

    private async Task<CommandOutcome<TResult>> RunUnitAsync<TResult>(ProjectCommand<TResult> command, CurrentUser user,
        AccessRequirementAttribute requirement, MemberRole role, Guid projectId, CancellationToken cancellationToken)
    {
        command.ActAs(role);
        var structureVersion = command.MovesStructureVersion
            ? await unitOfWork.LockProjectAsync(projectId, cancellationToken)
            : await unitOfWork.HoldProjectAsync(projectId, cancellationToken);
        await command.PrepareAsync(log, user.Id, cancellationToken);
        var content = command.ReadsMapView ? command.Content | views.Content : command.Content;
        var workspace = await store.LoadAsync(projectId, content, cancellationToken)
            ?? throw DomainException.NotFound();
        if (requirement is RequiresSheetFillAttribute)
            AccessPolicy.DemandSheetFill(workspace, command.SheetStepId!.Value, role, user.Id);
        command.EnsureAccess(workspace, user.Id);
        VersionCheck.EnsureRead(versions);
        foreach (var check in command.Versions)
            check.Ensure(workspace);
        var mapId = command.MapOf(workspace);
        if (mapId is not null && !command.ReadsMapView)
            throw new InvalidOperationException($"The command {command.GetType().Name} names a map yet says it reads no view of a map.");
        await command.ReadBesideAsync(workspace, beside, cancellationToken);
        var context = new OperationContext(user.Id, clock.UtcNow, user.Language, settings);
        TResult result;
        try
        {
            result = command.Execute(workspace, context);
        }
        catch (DomainException refusal)
        {
            throw await command.TranslateRefusalAsync(refusal, new RefusalContext(access, user, projectId), cancellationToken);
        }
        var changes = workspace.Commit(context);
        if (!command.MovesStructureVersion && (!changes.IsEmpty || mapId is not null || command.AuditKind is not null || command.ForgetsOperations))
            throw new InvalidOperationException($"The command {command.GetType().Name} leaves the structure version yet changes a record, names a map, declares an audit event or forgets the operations.");
        await command.EraseBesideAsync(changes, cancellationToken);
        if (!changes.IsEmpty)
            await store.SaveAsync(changes, cancellationToken);
        if (command.AuditKind is { } kind && AuditTrail.OfChange(context, kind, projectId, changes, command.AuditDetails(changes)) is { } audit)
            await store.SaveAsync(new ChangeSet([new RecordChange(ChangeKind.Created, null, audit)]), cancellationToken);
        await command.WriteBesideAsync(beside, cancellationToken);
        if (command.ForgetsOperations)
            await log.RemoveOfProjectAsync(projectId, cancellationToken);
        var operationId = mapId is { } loggedMap
            ? await command.LogAsync(log, context, projectId, loggedMap, changes, cancellationToken)
            : null;
        if (mapId is not { } viewed)
            return new CommandOutcome<TResult>(result, operationId, structureVersion, command.WarningsOf(result), null, null);
        var view = views.Build(workspace, viewed, new MapViewer(user.Id, role));
        // The thumbnails are kept beside the core (3.7, lot A): the view says which images have one, as the read of the map does.
        var thumbnails = await Attachments.AttachmentViews.ThumbnailsOfMapAsync(workspace, viewed, beside.Thumbnails, cancellationToken);
        view = view with { Attachments = Attachments.AttachmentViews.Marked(view.Attachments, workspace, thumbnails) };
        var history = OperationStack.History(await log.EntriesAsync(viewed, user.Id, cancellationToken));
        return new CommandOutcome<TResult>(result, operationId, structureVersion, command.WarningsOf(result), view, history);
    }
}
