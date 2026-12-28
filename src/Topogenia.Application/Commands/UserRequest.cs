// UserRequest.cs
// A request of a user that names no existing project, or acts on one outside the command template: what it names and does (spec 3.4).

using Topogenia.Application.Ports;
using Topogenia.Domain.Errors;
using Topogenia.Domain.Model;
using Topogenia.Domain.Values;
using Topogenia.Domain.Workspace;

namespace Topogenia.Application.Commands;

/// <summary>
/// One request run by <see cref="UserRunner"/>: the creation of a project, the lists of the projects and of the trash, the
/// profile, the immediate purge of a project in the trash. Like a command, it declares its right with one attribute of
/// <see cref="Authorization.AccessRequirementAttribute"/> (`RequiresAuthenticated`, `RequiresAdmin`, or a role when it
/// names a project) and holds no rule: it reads through the ports of its scope, calls the domain and writes its change set.
/// </summary>
/// <typeparam name="TResult">The reply.</typeparam>
public abstract class UserRequest<TResult>
{
    /// <summary>
    /// The project named by the route, for a request that acts on one project without the lock of the command template
    /// (the purge runs its own short transactions, the last project opened writes the user only); null otherwise.
    /// </summary>
    public virtual AccessTarget? Target => null;

    /// <summary>True when the target must be in the trash (annex A 1, `Droits.cs:20`).</summary>
    public virtual bool TargetsTrash => false;

    /// <summary>
    /// True for a request that writes: it runs whole in one unit of work, run again from the start after a deadlock or a
    /// creation lost on a natural key (ADR 030, 033). False for a read (each port call is one consistent read, spec 3.4)
    /// and for the purge, whose port runs its own short transactions (spec 4.1).
    /// </summary>
    public virtual bool InUnitOfWork => false;

    /// <summary>
    /// True for a read that puts together the answers of several ports: its right and all it reads are of one consistent
    /// read (<see cref="IReadSnapshot"/>, ADR 164), never the map of one instant with the comments of the next. It writes
    /// nothing, so it runs outside a unit of work, and may run again whole when the engine asks for it (a busy base).
    /// </summary>
    public virtual bool ReadsInSnapshot => false;

    /// <summary>
    /// True for a request that rewrites its target project outside the command template (the replacement by an import,
    /// ADR 052): the template locks the project (spec 4.7) once the right is granted and before the request reads it, so
    /// that no command of the project interleaves with it. It needs a unit of work.
    /// </summary>
    public virtual bool LocksTarget => false;

    /// <summary>
    /// True for a request that writes after it read a project it does not lock: the source of a duplication, of a target
    /// state, of a reference read again, the map of origin of a proposal, the project of a milestone opened. A lock would
    /// change that project (its structure version moves on) for a request that only reads it, and inside a unit of SQL
    /// Server each statement sees the last state committed: read there, the source could come out torn, its steps of one
    /// instant and its flows of the next. <see cref="PrepareAsync"/> reads it before the unit begins, in one
    /// <see cref="IReadSnapshot"/>. It needs a unit of work.
    /// </summary>
    public virtual bool PreparesInSnapshot => false;

    /// <summary>
    /// Reads what <see cref="RunAsync"/> writes from, in one consistent read ended before the unit of work begins; its right
    /// is checked first, on its own scope. It writes nothing, and may run again whole when the engine asks for it (a busy
    /// base): the request keeps what the last run read. The unit then checks the right again and reads again what it
    /// decides on (a free code, the source still live): the source may have changed, or gone, since.
    /// </summary>
    public virtual Task PrepareAsync(UserScope scope, CancellationToken cancellationToken) => Task.CompletedTask;

    /// <summary>Does the work; inside a unit of work, it runs again whole on a retry, from what was prepared once: it never changes it.</summary>
    public abstract Task<TResult> RunAsync(UserScope scope, CancellationToken cancellationToken);
}

/// <summary>The ports a user request reads and writes through.</summary>
public sealed record UserPorts(
    IUserReader Users,
    IProjectReader Projects,
    IWorkspaceStore Store,
    IUserDirectory Directory,
    IAdministrators Administrators,
    ITrashPurge Purge,
    IAuditStore Audit,
    AssistantPorts Assistant,
    Presentation.IPresentationCommentStore Comments,
    Presentation.IFlowPresentationCommentStore FlowComments,
    Presentation.IPresentationVoiceStore Voices,
    Milestones.IMilestoneContentStore Milestones);

/// <summary>
/// What a user request knows: the user, the project of its target once the right is granted (null without a target),
/// the projects he may see in a list, the context of the operation (new on each attempt of a unit), the ports and the settings.
/// </summary>
public sealed record UserScope(
    CurrentUser User,
    Guid? ProjectId,
    ProjectVisibility Visibility,
    OperationContext Operation,
    UserPorts Ports,
    LanguageSettings Languages,
    AppSettings Settings)
{
    /// <summary>The project of the target; a programming error for a request that names none.</summary>
    public Guid Project => ProjectId ?? throw new InvalidOperationException("The request names no project.");
}

/// <summary>
/// The If-Match of a record that belongs to no project (the profile, AR-07): the version the client read, checked on the
/// record read in the unit, with the author and time of its last change (the details of <see cref="VersionCheck"/>).
/// </summary>
public static class RecordVersion
{
    /// <summary>Nothing to check without a version read; CONFLIT_VERSION when the record moved on.</summary>
    public static void Ensure(IVersionedRecord record, int? expected)
    {
        ArgumentNullException.ThrowIfNull(record);
        if (expected is not { } read || record.Version == read)
            return;
        throw DomainException.Conflict(ErrorCodes.VersionConflict, new Dictionary<string, object?>
        {
            ["object"] = record.Key.Type,
            ["updated_by"] = record.UpdatedBy ?? (record as ICreationAudited)?.CreatedBy,
            ["updated_at"] = record.UpdatedAt ?? (record as ICreationAudited)?.CreatedAt,
        });
    }

    /// <summary>
    /// The If-Match of a line kept beside the closed core, which is no record of the domain (a line of a comment of
    /// presentation, the voice of a project for a language): nothing to check without a version read; CONFLIT_VERSION
    /// when the version kept (0 for no line) is no longer the one read, on the type of object given, with the author and
    /// the time of the line kept.
    /// </summary>
    public static void EnsureLine(int? versionRead, int versionKept, string objectType, Guid? updatedBy, DateTime? updatedAt)
    {
        if (versionRead is not { } read || read == versionKept)
            return;
        throw DomainException.Conflict(ErrorCodes.VersionConflict, new Dictionary<string, object?>
        {
            ["object"] = objectType, ["updated_by"] = updatedBy, ["updated_at"] = updatedAt,
        });
    }
}
