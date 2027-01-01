// ProjectCommand.cs
// A write request on one project, run by the command template: what it names, needs, checks and does (spec 3.4).

using Topogenia.Application.Ports;
using Topogenia.Domain.Errors;
using Topogenia.Domain.Values;
using Topogenia.Domain.Workspace;

namespace Topogenia.Application.Commands;

/// <summary>
/// One write request on a project. A concrete command declares its right with one attribute of
/// <see cref="Authorization.AccessRequirementAttribute"/> and says what it needs; <see cref="CommandRunner"/> does the
/// rest in the same order for every command (spec 3.4): right, unit of work and lock of the project, workspace, If-Match,
/// domain, writing, operation log, reply with the view of the map. A command holds no rule: it calls the domain.
/// </summary>
/// <typeparam name="TResult">What the domain returns (identifiers, codes, warnings).</typeparam>
public abstract class ProjectCommand<TResult>
{
    protected ProjectCommand(AccessTarget target)
    {
        Target = target;
    }

    /// <summary>The object named by the route, whose project is locked and loaded.</summary>
    public AccessTarget Target { get; }

    /// <summary>
    /// The effective role the user acts with in the project of the target, an administrator as facilitator: given by the
    /// template once the declared right is granted, on every run of the unit, before the command is asked anything (3.6,
    /// lot 13: the rights on a note and on a translation depend on the role and on the object, so the domain receives
    /// the role). Null before the template ran the command: no rule grants anything to it.
    /// </summary>
    public MemberRole? Role { get; private set; }

    /// <summary>The template alone says with which role the command acts.</summary>
    internal void ActAs(MemberRole role) => Role = role;

    /// <summary>True for the commands of the trash, which act on a project in the trash (annex A 1, `Droits.cs:20`).</summary>
    public virtual bool TargetsTrash => false;

    /// <summary>
    /// False for a command that writes only a cache kept beside the core, which no record, no file and no view of the
    /// structure carries (3.7, lot A: the thumbnail of an image): the template then takes the lock of the project and
    /// leaves its structure version, so that nobody who reads the version sees a change where there is none (a shared file
    /// told as modified, a preview out of date). Such a command changes no record, enters no operation log, declares no
    /// audit event (<see cref="AuditKind"/>) and forgets no operation (<see cref="ForgetsOperations"/>): the template
    /// refuses it otherwise, as a mistake of its code.
    /// </summary>
    public virtual bool MovesStructureVersion => true;

    /// <summary>The groups of records the domain needs besides the structure.</summary>
    public virtual WorkspaceContent Content => WorkspaceContent.None;

    /// <summary>
    /// The kind written in the operation log (the codes of the 1.x `historique.action.*`, spec 4.6); null for a command
    /// that cannot be undone (sheets, documents, members, translations...).
    /// </summary>
    public virtual string? LogKind => null;

    /// <summary>
    /// The kind of the audit event of the command (spec 5.5: members, trash, restore), written with its changes in the same
    /// unit of work; null for a command the audit does not trace. A command that changes nothing leaves no event.
    /// </summary>
    public virtual string? AuditKind => null;

    /// <summary>The details of the audit event, identifiers and counts only (<see cref="Audit.AuditTrail"/>).</summary>
    public virtual string? AuditDetails(ChangeSet changes) => null;

    /// <summary>The versions read by the client (`If-Match`), checked before the domain runs.</summary>
    public IReadOnlyList<VersionCheck> Versions { get; init; } = [];

    /// <summary>The step whose sheet the command fills, for a command that requires the right to fill.</summary>
    public virtual Guid? SheetStepId => null;

    /// <summary>
    /// The right of the user on the object the command names, for a command whose declared right does not settle it (a note,
    /// the text of a sheet, the document of another step): refuses ACCES_REFUSE, or INTROUVABLE for an object that is not
    /// there. The template asks it on the workspace, with the <see cref="Role"/> it acts with, BEFORE the versions: the
    /// refusal is then the same whatever version is sent, and says nothing of the record. Nothing by default.
    /// </summary>
    public virtual void EnsureAccess(ProjectWorkspace workspace, Guid userId)
    {
    }

    /// <summary>
    /// The map whose view the reply carries and on which the operation is logged, read on the workspace before the domain
    /// runs; null for a command that touches no map (members, project settings).
    /// </summary>
    public abstract Guid? MapOf(ProjectWorkspace workspace);

    /// <summary>
    /// True when the command may render the view of a map: the workspace then holds what the view reads besides
    /// <see cref="Content"/>. A command that never names a map (project settings, trash) says false and loads its own
    /// content only, as a query says it with its own flag (F-148); one that says false and names a map is refused.
    /// </summary>
    public virtual bool ReadsMapView => true;

    /// <summary>
    /// Reads what the domain needs besides the workspace, under the lock of the project and before the loading (undo and
    /// redo read their entry of the operation log). Runs again with the whole unit on a retry.
    /// </summary>
    public virtual Task PrepareAsync(IOperationLog log, Guid userId, CancellationToken cancellationToken) => Task.CompletedTask;

    /// <summary>
    /// Reads what the command needs of the records kept beside the closed core (the comments of presentation, ADR 099
    /// revised), in the unit of work and under the lock of the project, once the workspace is loaded and the versions
    /// are checked, before the domain runs; the command keeps what it read, as <see cref="PrepareAsync"/> does. Runs
    /// again with the whole unit on a retry. Nothing by default.
    /// </summary>
    public virtual Task ReadBesideAsync(ProjectWorkspace workspace, Presentation.BesidePorts beside, CancellationToken cancellationToken) => Task.CompletedTask;

    /// <summary>Calls the domain on the workspace; the template commits the workspace afterwards.</summary>
    public abstract TResult Execute(ProjectWorkspace workspace, OperationContext context);

    /// <summary>
    /// Erases the records kept beside the closed core that the records the domain removed still name (the frozen content
    /// of a deleted milestone, ADR 127, point 4), in the same unit of work, once the workspace is committed and before its
    /// change set is written: the foreign keys have no cascade, so the rows beside a record go before it. A failure here
    /// rolls the whole command back. Not called when the domain refuses. Nothing by default; the command reaches its
    /// stores by its own ports.
    /// </summary>
    public virtual Task EraseBesideAsync(ChangeSet changes, CancellationToken cancellationToken) => Task.CompletedTask;

    /// <summary>
    /// Writes the records kept beside the closed core that the command changes, in the same unit of work as its change
    /// set and after it: a failure here rolls the whole command back, so that the two are never written apart. Nothing
    /// by default.
    /// </summary>
    public virtual Task WriteBesideAsync(Presentation.BesidePorts beside, CancellationToken cancellationToken) => Task.CompletedTask;

    /// <summary>
    /// True for a command that changes the texts of the whole project outside the operation log (ADR 100, the change of
    /// the language of origin): once it is written, the undo and redo stacks of every map of the project are emptied,
    /// for everyone, so that no operation of before it is replayed over texts it did not know. False by default.
    /// </summary>
    public virtual bool ForgetsOperations => false;

    /// <summary>
    /// Writes the operation log once the changes are written, and returns the identifier of the logged operation: by
    /// default, a new entry for a command of a <see cref="LogKind"/> that changed something (spec 4.6); undo and redo
    /// write their own entries.
    /// </summary>
    public virtual async Task<Guid?> LogAsync(IOperationLog log, OperationContext context, Guid projectId, Guid mapId, ChangeSet changes,
        CancellationToken cancellationToken)
    {
        ArgumentNullException.ThrowIfNull(changes);
        if (LogKind is not { } kind || changes.IsEmpty)
            return null;
        return await OperationLog.OperationRecorder.RecordAsync(log, context, projectId, mapId, kind, changes, cancellationToken);
    }

    /// <summary>
    /// True when a refusal of the domain must still change the log, in a unit of its own after the refused one is rolled
    /// back (AR-05: a refused undo or redo clears the stacks of the user on the map).
    /// </summary>
    public virtual bool LogsRefusal(DomainException refusal) => false;

    /// <summary>What the log keeps of a refusal for which <see cref="LogsRefusal"/> is true, under the lock of the project.</summary>
    public virtual Task LogRefusalAsync(IOperationLog log, Guid userId, CancellationToken cancellationToken) => Task.CompletedTask;

    /// <summary>
    /// The refusal the route owes for a refusal of the domain, read in the unit of work before it is rolled back: by
    /// default the refusal itself. The workspace holds one project only (ADR 015), so an object of another project named
    /// by the request is absent from it and the domain answers INTROUVABLE; a command whose route has its own code for
    /// that case reads the access of the objects it names (AR-71: TRANSFERT_HORS_PROJET).
    /// </summary>
    public virtual Task<DomainException> TranslateRefusalAsync(DomainException refusal, RefusalContext context, CancellationToken cancellationToken) =>
        Task.FromResult(refusal);

    /// <summary>The warnings of the operation itself (codes); the warnings of the layout are in the view of the map.</summary>
    public virtual IReadOnlyList<string> WarningsOf(TResult result) => [];
}

/// <summary>What a command reads to translate a refusal of the domain: the access of other objects, the user, the locked project.</summary>
public sealed record RefusalContext(IAccessReader Access, CurrentUser User, Guid ProjectId);
