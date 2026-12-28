// NoteApi.cs
// The routes of the notes of a map turned into their commands (3.6, lot 13): create, read, change, rank, delete, take off the mark « to check », file into the sheet.

using Topogenia.Application.Commands;
using Topogenia.Application.Notes;
using Topogenia.Application.Queries;
using Topogenia.Host.Json;

namespace Topogenia.Host.Api.Notes;

/// <summary>
/// `POST /api/maps/{id}/notes`: the text, and the step or the flow the note lies on, neither for the header of the map; its
/// offset from its object, the two axes together or none; the colour of its ink, a code of the closed list, any other one
/// kept as `other`.
/// </summary>
public sealed record CreateNoteBody(string? Text, Guid? StepId, Guid? FlowId, int? OffsetX, int? OffsetY, string? InkColor);

/// <summary>
/// `PATCH /api/notes/{id}`: only the fields present change. Exactly one of `map_id` (its header), `step_id` and `flow_id`
/// gives the note another anchor; the offset there starts from the place the drawing chooses unless given.
/// </summary>
public sealed record UpdateNoteBody
{
    public Optional<string?> Text { get; init; }

    public Optional<int?> OffsetX { get; init; }

    public Optional<int?> OffsetY { get; init; }

    public Guid? MapId { get; init; }

    public Guid? StepId { get; init; }

    public Guid? FlowId { get; init; }
}

/// <summary>`PUT /api/notes/{id}/rank`: the place among the notes of its anchor, from 0.</summary>
public sealed record RankNoteBody(int? Position);

/// <summary>Reads the bodies of the note routes into the requests of the domain and runs their commands.</summary>
public sealed class NoteApi
{
    private readonly CommandRunner runner;
    private readonly QueryRunner queries;

    public NoteApi(CommandRunner runner, QueryRunner queries)
    {
        this.runner = runner;
        this.queries = queries;
    }

    public async Task<IReadOnlyList<NoteView>> ListAsync(Guid mapId, CancellationToken cancellationToken) =>
        await queries.RunAsync(new GetMapNotesQuery(mapId), cancellationToken);

    public async Task<StructureReply> CreateAsync(Guid mapId, CreateNoteBody body, CancellationToken cancellationToken)
    {
        ArgumentNullException.ThrowIfNull(body);
        var note = new NewNote(mapId, body.StepId, body.FlowId, body.Text, body.OffsetX, body.OffsetY, body.InkColor);
        var outcome = await runner.RunAsync(new CreateNoteCommand(note), cancellationToken);
        return StructureReply.Of(outcome, outcome.Result);
    }

    public async Task<StructureReply> UpdateAsync(Guid noteId, UpdateNoteBody body, string? ifMatch, CancellationToken cancellationToken)
    {
        ArgumentNullException.ThrowIfNull(body);
        var change = new NoteChange(noteId)
        {
            Text = ApiInput.Change(body.Text),
            OffsetX = ApiInput.Change(body.OffsetX),
            OffsetY = ApiInput.Change(body.OffsetY),
            MapId = body.MapId,
            StepId = body.StepId,
            FlowId = body.FlowId,
        };
        var outcome = await runner.RunAsync(UpdateNoteCommand.WithVersion(change, ApiInput.Version(ifMatch)), cancellationToken);
        return StructureReply.Of(outcome, outcome.Result);
    }

    public async Task<StructureReply> RankAsync(Guid noteId, RankNoteBody body, string? ifMatch, CancellationToken cancellationToken)
    {
        ArgumentNullException.ThrowIfNull(body);
        var command = RankNoteCommand.WithVersion(noteId, ApiInput.Required(body.Position, "position"), ApiInput.Version(ifMatch));
        var outcome = await runner.RunAsync(command, cancellationToken);
        return StructureReply.Of(outcome, outcome.Result);
    }

    public async Task<StructureReply> DeleteAsync(Guid noteId, string? ifMatch, CancellationToken cancellationToken)
    {
        var outcome = await runner.RunAsync(DeleteNoteCommand.WithVersion(noteId, ApiInput.Version(ifMatch)), cancellationToken);
        return StructureReply.Of(outcome, noteId);
    }

    public async Task<StructureReply> ClearReviewAsync(Guid noteId, string? ifMatch, CancellationToken cancellationToken)
    {
        var outcome = await runner.RunAsync(ClearNoteReviewCommand.WithVersion(noteId, ApiInput.Version(ifMatch)), cancellationToken);
        return StructureReply.Of(outcome, noteId);
    }

    public async Task<StructureReply> FileIntoSheetAsync(Guid noteId, string? ifMatch, CancellationToken cancellationToken)
    {
        var outcome = await runner.RunAsync(FileNoteIntoSheetCommand.WithVersion(noteId, ApiInput.Version(ifMatch)), cancellationToken);
        return StructureReply.Of(outcome, noteId);
    }
}
