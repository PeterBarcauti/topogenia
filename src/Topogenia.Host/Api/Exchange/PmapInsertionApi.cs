// PmapInsertionApi.cs
// The routes of a .pmap file inserted as a detailed step, or replacing the detail of a step (3.3, F-208), turned into their requests: the file read, previewed, then copied in one operation with If-Match; the reader of the projects given, for the level of the project the file names (lot 14 K7).

using Topogenia.Application.Commands;
using Topogenia.Application.Exchange;
using Topogenia.Application.Maps;
using Topogenia.Application.OperationLog;
using Topogenia.Application.Ports;
using Topogenia.Application.Queries;
using Topogenia.Domain.Raci;
using Topogenia.Domain.Steps;
using Topogenia.Domain.Values;

namespace Topogenia.Host.Api.Exchange;

/// <summary>`POST /api/maps/{id}/insert-pmap/preview`: the text of the file, and the step whose detail it would replace, if any.</summary>
public sealed record InsertPmapPreviewBody(string? Content, Guid? StepId = null);

/// <summary>
/// `POST /api/maps/{id}/insert-pmap`: the text of the file, the lane of the new step, its label (the one proposed when
/// empty), the sheets taken or not; its place, a column and a row, or a step of the map it goes `before` or `after` in the
/// flow (`anchor_step_id`, `position`, after by default), or a flow of the map it goes on, cut in two (`flow_id`, which
/// prevails), the column not read then.
/// </summary>
public sealed record InsertPmapBody(string? Content, Guid? LaneId, int? Column, int? Row, string? Label, bool? WithSheets)
{
    public Guid? FlowId { get; init; }

    public Guid? AnchorStepId { get; init; }

    public string? Position { get; init; }
}

/// <summary>`POST /api/steps/{id}/replace-pmap`: the text of the file and the sheets taken or not.</summary>
public sealed record ReplaceDetailBody(string? Content, bool? WithSheets);

/// <summary>
/// The reply of an insertion and of a replacement: the fields of <see cref="StructureReply"/> (`id` and `code` are the
/// detailed step, `ids` its new detailed map) and the `shared_tools`, the names that several tools of the file would have
/// borne in the project (3.6, ADR 163 point 5), those tools having kept their own; none without the sheets.
/// </summary>
public sealed record InsertionReply(
    Guid? Id,
    string? Code,
    IReadOnlyList<Guid> Ids,
    Guid? OperationId,
    IReadOnlyList<string> Warnings,
    int StructureVersion,
    MapView? Map,
    HistoryView? History,
    IReadOnlyList<SharedToolName> SharedTools)
{
    public static InsertionReply Of(CommandOutcome<PmapInserted> outcome)
    {
        ArgumentNullException.ThrowIfNull(outcome);
        var done = outcome.Result;
        return new InsertionReply(done.StepId, done.Code, [done.DetailMapId], outcome.OperationId, outcome.Warnings, outcome.StructureVersion, outcome.View,
            outcome.History, done.SharedTools);
    }
}

/// <summary>
/// Reads the file of an insertion as an opening reads it, its translations in a language that is not configured left out
/// (FICHIER_INVALIDE with its faults otherwise, FICHIER_TROP_GRAND beyond the content of an opening), every letter of the
/// RACI kept, as a copy opens again as it was; then previews it, or copies it under the structure version of the preview
/// given by If-Match. The application replies with the map, the new step and its new detailed map; it refuses a file that
/// names a project stricter than the project open, read by <paramref name="projects"/> (lot 14 K7). The file is read once
/// the right on its target is granted (<see cref="GrantedBody"/>).
/// </summary>
public sealed class PmapInsertionApi(QueryRunner queries, CommandRunner commands, IPmapFormat format, LanguageSettings languages, IProjectReader projects)
{
    public async Task<PmapInsertionPreview> PreviewAsync(Guid mapId, HttpRequest request, CancellationToken cancellationToken)
    {
        var body = await GrantedBody.ReadAsync<InsertPmapPreviewBody>(request, queries, typeof(PmapInsertionPreviewQuery), AccessTarget.Map(mapId), cancellationToken);
        return await queries.RunAsync(new PmapInsertionPreviewQuery(mapId, Read(body.Content), projects, body.StepId), cancellationToken);
    }

    public async Task<InsertionReply> InsertAsync(Guid mapId, HttpRequest request, string? ifMatch, CancellationToken cancellationToken)
    {
        var body = await GrantedBody.ReadAsync<InsertPmapBody>(request, queries, typeof(InsertPmapCommand), AccessTarget.Map(mapId), cancellationToken);
        var lane = ApiInput.Required(body.LaneId, "lane_id");
        var place = body switch
        {
            { FlowId: { } flow } => new InsertionPlace(lane, 0, 0) { Flow = flow },
            { AnchorStepId: { } anchor } => new InsertionPlace(lane, 0, 0)
            {
                Anchor = anchor, Position = body.Position is null ? InsertPosition.After : StepInsertion.ParsePosition(body.Position),
            },
            _ => new InsertionPlace(lane, ApiInput.Required(body.Column, "column"), body.Row ?? 0),
        };
        var outcome = await commands.RunAsync(new InsertPmapCommand(format, mapId, Read(body.Content), place, body.Label, body.WithSheets ?? false, languages, projects)
        {
            StructureVersion = ApiInput.Version(ifMatch),
        }, cancellationToken);
        return InsertionReply.Of(outcome);
    }

    public async Task<InsertionReply> ReplaceAsync(Guid stepId, HttpRequest request, string? ifMatch, CancellationToken cancellationToken)
    {
        var body = await GrantedBody.ReadAsync<ReplaceDetailBody>(request, queries, typeof(ReplaceDetailCommand), AccessTarget.Step(stepId), cancellationToken);
        var outcome = await commands.RunAsync(new ReplaceDetailCommand(format, stepId, Read(body.Content), body.WithSheets ?? false, languages, projects)
        {
            StructureVersion = ApiInput.Version(ifMatch),
        }, cancellationToken);
        return InsertionReply.Of(outcome);
    }

    private PmapInsertionFile Read(string? content) => format.ReadInsertion(OpenPmapCommand.Bounded(content), languages, RaciRules.KnownLetters);
}
