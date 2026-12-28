// NoteCommands.cs
// The commands of the notes of a map (3.6, lot 13, cadrage 2.7, 2.8, 3.6, Q7): create, change, move, reanchor, rank, delete, take off the mark « to check », file into the sheet.

using Topogenia.Application.Authorization;
using Topogenia.Application.Commands;
using Topogenia.Application.OperationLog;
using Topogenia.Application.Ports;
using Topogenia.Domain.Errors;
using Topogenia.Domain.Model;
using Topogenia.Domain.Notes;
using Topogenia.Domain.Structure;
using Topogenia.Domain.Values;
using Topogenia.Domain.Workspace;

namespace Topogenia.Application.Notes;

/// <summary>
/// What the gestures on a note share. The attribute of each command says who may ask it; the core then says, with the role
/// the template gives, whether this person may do it to this note (a contributor on his own notes only, Q7). A gesture
/// that enters no undo stack (<see cref="NoteRights.EntersUndoStack"/>: the one of a contributor) leaves no entry in the
/// operation log: neither he nor the facilitator finds it among the operations of the map.
///
/// The right on the note is asked before its version (<see cref="EnsureAccess"/>): a contributor who names the note of
/// another is refused the same whatever he sends, never told its version, its author nor its date.
/// </summary>
public abstract class NoteCommand<TResult>(AccessTarget target) : ProjectCommand<TResult>(target)
{
    /// <summary>The translations of a note are dropped or marked « to review » with its text.</summary>
    public override WorkspaceContent Content => WorkspaceContent.Translations;

    /// <summary>What the command does to the note it names, each gesture under its own right; none for a note it creates.</summary>
    protected abstract IReadOnlyList<NoteGesture> Gestures { get; }

    /// <summary>INTROUVABLE for a note absent or in the trash, then ACCES_REFUSE for a gesture the person may not make on it.</summary>
    public override void EnsureAccess(ProjectWorkspace workspace, Guid userId)
    {
        ArgumentNullException.ThrowIfNull(workspace);
        foreach (var gesture in Gestures)
        {
            MapOf(workspace);
            NoteRights.Ensure(Role, userId, workspace.LiveNote(Target.Id), gesture);
        }
    }

    /// <summary>The map the note lies on, read from its anchor before the gesture; INTROUVABLE for a note in the trash.</summary>
    public override Guid? MapOf(ProjectWorkspace workspace)
    {
        ArgumentNullException.ThrowIfNull(workspace);
        return workspace.MapOfNote(workspace.LiveNote(Target.Id)) ?? throw DomainException.NotFound();
    }

    public override Task<Guid?> LogAsync(IOperationLog log, OperationContext context, Guid projectId, Guid mapId, ChangeSet changes,
        CancellationToken cancellationToken) =>
        NoteRights.EntersUndoStack(Role) ? base.LogAsync(log, context, projectId, mapId, changes, cancellationToken) : Task.FromResult<Guid?>(null);

    /// <summary>The If-Match of a request on a note.</summary>
    protected static IReadOnlyList<VersionCheck> VersionOf(Guid noteId, int? version) =>
        version is { } read ? [VersionCheck.Of<MapNote>(MapNote.KeyOf(noteId), read)] : [];
}

/// <summary>What a new note says, on the map named by the route: its step or its flow, the header of the map without either.</summary>
public sealed record NewNote(Guid MapId, Guid? StepId, Guid? FlowId, string? Text, int? OffsetX, int? OffsetY, string? InkColor);

/// <summary>`POST /api/maps/{id}/notes` (new in 3.6, Contributor): a step or a flow of another map is INTROUVABLE, the route names the map.</summary>
[RequiresRole(MemberRole.Contributor)]
public sealed class CreateNoteCommand(NewNote note) : NoteCommand<Guid>(AccessTarget.Map(note.MapId))
{
    public override string? LogKind => OperationKinds.CreateNote;

    protected override IReadOnlyList<NoteGesture> Gestures => [];

    public override Guid? MapOf(ProjectWorkspace workspace) => Target.Id;

    public override Guid Execute(ProjectWorkspace workspace, OperationContext context)
    {
        ArgumentNullException.ThrowIfNull(workspace);
        if ((note.StepId is { } step && workspace.Step(step) is { } found && found.MapId != Target.Id)
            || (note.FlowId is { } flow && workspace.Flow(flow) is { } link && link.MapId != Target.Id))
            throw DomainException.NotFound();
        var header = note.StepId is null && note.FlowId is null ? Target.Id : (Guid?)null;
        return NoteOperations.Create(workspace, context, Role,
            new CreateNoteRequest(header, note.StepId, note.FlowId, note.Text, note.OffsetX, note.OffsetY, note.InkColor)).Id;
    }
}

/// <summary>
/// What a request changes of a note: each part null when the body does not name it. Another anchor is asked by naming one
/// of the map, the step and the flow; an offset with one axis alone keeps the other.
/// </summary>
public sealed record NoteChange(Guid NoteId)
{
    public FieldChange<string?>? Text { get; init; }

    public FieldChange<int?>? OffsetX { get; init; }

    public FieldChange<int?>? OffsetY { get; init; }

    public Guid? MapId { get; init; }

    public Guid? StepId { get; init; }

    public Guid? FlowId { get; init; }

    public bool Reanchors => MapId is not null || StepId is not null || FlowId is not null;

    public bool Moves => OffsetX is not null || OffsetY is not null;
}

/// <summary>
/// `PATCH /api/notes/{id}` with If-Match (new in 3.6, Contributor on his own notes, whose place he does not change): the
/// text, the offset and the anchor of a note, one request one operation. Refused as a whole: the unit is rolled back.
/// </summary>
[RequiresRole(MemberRole.Contributor)]
public sealed class UpdateNoteCommand(NoteChange change) : NoteCommand<Guid>(AccessTarget.Note(change.NoteId))
{
    public override string? LogKind => change.Text is null ? OperationKinds.MoveNote : OperationKinds.UpdateNote;

    /// <summary>Each part named by the body; a body that names none is a change of the text all the same: it is refused to whoever may not make one.</summary>
    protected override IReadOnlyList<NoteGesture> Gestures =>
    [
        .. change.Text is not null || (!change.Reanchors && !change.Moves) ? [NoteGesture.Edit] : Array.Empty<NoteGesture>(),
        .. change.Reanchors ? [NoteGesture.Reanchor] : change.Moves ? [NoteGesture.Move] : Array.Empty<NoteGesture>(),
    ];

    public override Guid Execute(ProjectWorkspace workspace, OperationContext context)
    {
        ArgumentNullException.ThrowIfNull(workspace);
        if (change.Text is { } text)
            NoteOperations.Edit(workspace, context, Role, Target.Id, text.Value);
        if (!change.Reanchors && !change.Moves)
            return Target.Id;
        var note = workspace.LiveNote(Target.Id);
        // The place of a note belongs to its anchor: under another one it starts from the place the drawing chooses.
        var stays = !change.Reanchors || (change.MapId == note.MapId && change.StepId == note.StepId && change.FlowId == note.FlowId);
        var offsetX = change.OffsetX is { } x ? x.Value : stays ? note.OffsetX : null;
        var offsetY = change.OffsetY is { } y ? y.Value : stays ? note.OffsetY : null;
        if (change.Reanchors)
            NoteOperations.Reanchor(workspace, context, Role, new ReanchorNoteRequest(Target.Id, change.MapId, change.StepId, change.FlowId, offsetX, offsetY));
        else
            NoteOperations.Move(workspace, context, Role, new MoveNoteRequest(Target.Id, offsetX, offsetY));
        return Target.Id;
    }

    /// <summary>The If-Match of the request on the note.</summary>
    public static UpdateNoteCommand WithVersion(NoteChange change, int? version)
    {
        ArgumentNullException.ThrowIfNull(change);
        return new UpdateNoteCommand(change) { Versions = VersionOf(change.NoteId, version) };
    }
}

/// <summary>`PUT /api/notes/{id}/rank` with If-Match (new in 3.6, Facilitator): the place of a note among the notes of its anchor, from 0.</summary>
[RequiresRole(MemberRole.Facilitator)]
public sealed class RankNoteCommand(Guid noteId, int position) : NoteCommand<Guid>(AccessTarget.Note(noteId))
{
    public override string? LogKind => OperationKinds.RankNote;

    protected override IReadOnlyList<NoteGesture> Gestures => [NoteGesture.Move];

    public override Guid Execute(ProjectWorkspace workspace, OperationContext context)
    {
        NoteOperations.Rank(workspace, context, Role, new RankNoteRequest(Target.Id, position));
        return Target.Id;
    }

    /// <summary>The If-Match of the request on the note ranked.</summary>
    public static RankNoteCommand WithVersion(Guid noteId, int position, int? version) => new(noteId, position) { Versions = VersionOf(noteId, version) };
}

/// <summary>`DELETE /api/notes/{id}` with If-Match (new in 3.6, Contributor on his own notes): the note goes to the trash; the batch it lies in.</summary>
[RequiresRole(MemberRole.Contributor)]
public sealed class DeleteNoteCommand(Guid noteId) : NoteCommand<Guid>(AccessTarget.Note(noteId))
{
    public override string? LogKind => OperationKinds.DeleteNote;

    protected override IReadOnlyList<NoteGesture> Gestures => [NoteGesture.Delete];

    public override Guid Execute(ProjectWorkspace workspace, OperationContext context) => NoteOperations.Delete(workspace, context, Role, Target.Id);

    /// <summary>The If-Match of the request on the note.</summary>
    public static DeleteNoteCommand WithVersion(Guid noteId, int? version) => new(noteId) { Versions = VersionOf(noteId, version) };
}

/// <summary>`DELETE /api/notes/{id}/review-mark` with If-Match (new in 3.6, cadrage 2.9, Contributor on his own notes): a mark already off changes nothing.</summary>
[RequiresRole(MemberRole.Contributor)]
public sealed class ClearNoteReviewCommand(Guid noteId) : NoteCommand<Guid>(AccessTarget.Note(noteId))
{
    public override string? LogKind => OperationKinds.ClearReview;

    protected override IReadOnlyList<NoteGesture> Gestures => [NoteGesture.Edit];

    public override Guid Execute(ProjectWorkspace workspace, OperationContext context) => NoteOperations.ClearReview(workspace, context, Role, Target.Id).Id;

    /// <summary>The If-Match of the request on the note.</summary>
    public static ClearNoteReviewCommand WithVersion(Guid noteId, int? version) => new(noteId) { Versions = VersionOf(noteId, version) };
}

/// <summary>
/// `POST /api/notes/{id}/file-into-sheet` with If-Match (new in 3.6, task 13.11, Facilitator): the text of the note joins
/// the free text of the sheet of its step and the note goes to the trash, one entry of the operation log, so one undo gives
/// both back. The sheet is not versioned by the request: the text is added to the draft read under the lock.
/// </summary>
[RequiresRole(MemberRole.Facilitator)]
public sealed class FileNoteIntoSheetCommand(Guid noteId) : NoteCommand<NoteFiled>(AccessTarget.Note(noteId))
{
    /// <summary>The sheet is saved whole: its versions, its rules, the tools of the project and every translation it deposits.</summary>
    public override WorkspaceContent Content => WorkspaceContent.Sheets | WorkspaceContent.Documents | WorkspaceContent.Translations;

    public override string? LogKind => OperationKinds.FileNote;

    protected override IReadOnlyList<NoteGesture> Gestures => [NoteGesture.Delete];

    public override NoteFiled Execute(ProjectWorkspace workspace, OperationContext context) => NoteFiling.File(workspace, context, Role, Target.Id);

    /// <summary>The If-Match of the request on the note.</summary>
    public static FileNoteIntoSheetCommand WithVersion(Guid noteId, int? version) => new(noteId) { Versions = VersionOf(noteId, version) };
}
