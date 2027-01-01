// MapEndpoints.cs
// The HTTP entry points of a map and of its lanes: read, history, action plan, comments of presentation, undo, redo, delete the detail, reattach, lanes and their rows (annex A 1, spec 3.6, ADR 096, ADR 099).

using Microsoft.AspNetCore.Mvc;
using Topogenia.Application.Assistant;
using Topogenia.Application.Exchange;
using Topogenia.Host.Api.Assistant;
using Topogenia.Host.Api.Exchange;
using Topogenia.Host.Api.Lanes;
using Topogenia.Host.Api.Maps;
using Topogenia.Host.Api.Presentation;

namespace Topogenia.Host.Endpoints;

/// <summary>`/api/maps/{id}` and `/api/lanes/{id}`: each route reads the request and calls its handler (spec 3.2).</summary>
public static class MapEndpoints
{
    public static void MapMapRoutes(this IEndpointRouteBuilder routes)
    {
        ArgumentNullException.ThrowIfNull(routes);
        var maps = routes.MapGroup("/api/maps/{id:guid}").WithTags("Maps");
        maps.MapGet("", async (Guid id, MapApi api, CancellationToken token) => TypedResults.Ok(await api.GetAsync(id, token)));
        maps.MapGet("/history", async (Guid id, MapApi api, CancellationToken token) => TypedResults.Ok(await api.HistoryAsync(id, token)));
        maps.MapGet("/action-plan", async (Guid id, MapApi api, CancellationToken token) => TypedResults.Ok(await api.ActionPlanAsync(id, token)));
        // The comments of presentation of its steps (3.2, ADR 099), read by a presentation when it starts and when it dives.
        maps.MapGet("/presentation-comments", async (Guid id, PresentationApi api, CancellationToken token) => TypedResults.Ok(await api.ReadAsync(id, token)));
        // The comments written by the assistant for its steps and its flows, kept after review (3.3, lot 3, F-130).
        maps.MapPost("/presentation-comments", async (Guid id, CommentDraftsBody body, PresentationApi api, CancellationToken token) =>
            TypedResults.Ok(await api.WriteDraftsAsync(id, body, token)));
        // The comments of presentation of its flows (3.2, ADR 099, lot J10), read with those of its steps.
        maps.MapGet("/flow-presentation-comments", async (Guid id, PresentationApi api, CancellationToken token) =>
            TypedResults.Ok(await api.ReadFlowsAsync(id, token)));
        // The voice of a sentence of the presentation as a WAV file, read by a voice of the computer (3.5, lot 13): desktop mode only.
        maps.MapPost("/speech", async (Guid id, SpeechBody body, SpeechApi api, HttpResponse response, CancellationToken token) =>
        {
            var audio = await api.SpeakAsync(id, body, token);
            response.Headers[SpeechApi.DurationHeader] = audio.DurationMs.ToString(System.Globalization.CultureInfo.InvariantCulture);
            return TypedResults.File(audio.Wave, SpeechApi.WaveType);
        }).Produces(StatusCodes.Status200OK, typeof(Stream), SpeechApi.WaveType);
        maps.MapPost("/undo", async (Guid id, MapApi api, CancellationToken token) => TypedResults.Ok(await api.UndoAsync(id, token)));
        maps.MapPost("/redo", async (Guid id, MapApi api, CancellationToken token) => TypedResults.Ok(await api.RedoAsync(id, token)));
        maps.MapDelete("", async (Guid id, [FromHeader(Name = "If-Match")] string? ifMatch, MapApi api, CancellationToken token) =>
            TypedResults.Ok(await api.DeleteDetailAsync(id, ifMatch, token)));
        maps.MapPost("/reattach", async (Guid id, ReattachBody body, [FromHeader(Name = "If-Match")] string? ifMatch, MapApi api, CancellationToken token) =>
            TypedResults.Ok(await api.ReattachAsync(id, body, ifMatch, token)));
        // The copy of the map and of the maps below it that an image carries (plan 3.1, L7), as the copy of a project.
        maps.MapPut("/summaries", async (Guid id, MapSummariesBody body, MapSummaryApi api, CancellationToken token) =>
            TypedResults.Ok(await api.WriteAsync(id, body, token)));
        maps.MapGet("/pmap", async (Guid id, string? purpose, [FromQuery(Name = "compatible_35")] string? compatible35, PmapApi api, HttpResponse response,
            CancellationToken token) =>
        {
            var copy = await api.MapCopyAsync(id, purpose, compatible35, token);
            if (copy.DepthCut)
                response.Headers[PmapApi.WarningHeader] = PmapApi.DepthTruncatedWarning;
            // A text without a name of file is shown or printed, never kept: nothing to announce.
            if (copy.FileName is not null)
                response.Headers[PmapApi.LeftOutHeader] = PmapApi.LeftOutValue(PmapLeftOutView.Of(copy));
            return TypedResults.File(System.Text.Encoding.UTF8.GetBytes(copy.Content), "text/plain; charset=utf-8", copy.FileName);
        }).Produces(StatusCodes.Status200OK, typeof(Stream), "text/plain");
        // A .pmap file inserted as a detailed step (3.3, F-208): its preview, then its copy in one operation with If-Match.
        var opening = new RequestSizeLimitAttribute(PmapApi.OpeningLimit);
        // The body is read only once the right is granted (independent review of the 3.3, as the opening of a file).
        maps.MapPost("/insert-pmap/preview", async (Guid id, HttpRequest request, PmapInsertionApi api, CancellationToken token) =>
            TypedResults.Ok(await api.PreviewAsync(id, request, token))).WithMetadata(opening).Accepts<InsertPmapPreviewBody>("application/json");
        maps.MapPost("/insert-pmap", async (Guid id, HttpRequest request, [FromHeader(Name = "If-Match")] string? ifMatch, PmapInsertionApi api,
            CancellationToken token) => TypedResults.Ok(await api.InsertAsync(id, request, ifMatch, token))).WithMetadata(opening).Accepts<InsertPmapBody>("application/json");
        maps.MapPost("/lanes", async (Guid id, AddLaneBody body, LaneApi api, CancellationToken token) => TypedResults.Ok(await api.AddAsync(id, body, token)));
        maps.MapPut("/lane-order", async (Guid id, [FromBody] List<Guid> order, LaneApi api, CancellationToken token) =>
            TypedResults.Ok(await api.ReorderAsync(id, order, token)));

        MapAssistantRoutes(maps);

        var lanes = routes.MapGroup("/api/lanes/{id:guid}").WithTags("Lanes");
        lanes.MapPatch("", async (Guid id, UpdateLaneBody body, [FromHeader(Name = "If-Match")] string? ifMatch, LaneApi api, CancellationToken token) =>
            TypedResults.Ok(await api.UpdateAsync(id, body, ifMatch, token)));
        lanes.MapDelete("", async (Guid id, string? steps, Guid? to, [FromHeader(Name = "If-Match")] string? ifMatch, LaneApi api, CancellationToken token) =>
            TypedResults.Ok(await api.DeleteAsync(id, steps, to, ifMatch, token)));
        // Rows inserted into a lane, or an empty row taken out (3.1, ADR 096): the steps and passages under them move, one operation.
        lanes.MapPost("/rows", async (Guid id, InsertRowsBody body, LaneApi api, CancellationToken token) => TypedResults.Ok(await api.InsertRowsAsync(id, body, token)));
        lanes.MapDelete("/rows/{row:int}", async (Guid id, int row, LaneApi api, CancellationToken token) => TypedResults.Ok(await api.RemoveRowAsync(id, row, token)));
    }

    /// <summary>
    /// The routes of the assistant on a map: its panel, the translation of the whole project by batches, the proposal on the map
    /// open.
    /// </summary>
    private static void MapAssistantRoutes(RouteGroupBuilder maps)
    {
        // The panel of the assistant (3.0): its state, the exchange in a stream of JSON lines, the prompt copied, the reply pasted. Each body
        // of the assistant is bounded by what it may hold and read once the right is granted (independent review of the rights, M-DD-1).
        var limit = new RequestSizeLimitAttribute(AssistantPanelApi.BodyLimit);
        maps.MapGet("/assistant", async (Guid id, AssistantPanelApi api, CancellationToken token) => TypedResults.Ok(await api.StatusAsync(id, token)))
            .WithTags("Assistant");
        maps.MapPost("/assistant/exchanges", async (Guid id, AssistantPanelApi api, HttpContext http, CancellationToken token) =>
        {
            await api.ExchangeAsync(id, http, token);
            return TypedResults.Empty;
        }).WithMetadata(limit).Accepts<AssistantAskBody>("application/json").Produces<AssistantEvent>(StatusCodes.Status200OK, AssistantPanelApi.StreamType).WithTags("Assistant");
        maps.MapPost("/assistant/prompt", async (Guid id, HttpRequest request, AssistantPanelApi api, CancellationToken token) =>
            TypedResults.Ok(await api.PromptAsync(id, request, token))).WithMetadata(limit).Accepts<AssistantAskBody>("application/json").WithTags("Assistant");
        maps.MapPost("/assistant/replies", async (Guid id, HttpRequest request, AssistantPanelApi api, CancellationToken token) =>
            TypedResults.Ok(await api.PastedAsync(id, request, token))).WithMetadata(new RequestSizeLimitAttribute(AssistantPanelApi.PastedLimit))
            .Accepts<AssistantPasteBody>("application/json").WithTags("Assistant");
        // The photo of a whiteboard read for the detail of a step (3.7, lot B): the state of the way for the project of the map, and the photos
        // sent to the model of the settings, the facilitator's; the body bounded as the capture of a new project, read once the right is granted.
        maps.MapGet("/assistant/capture", async (Guid id, AssistantCaptureApi api, CancellationToken token) => TypedResults.Ok(await api.StatusAsync(id, token)))
            .WithTags("Assistant");
        maps.MapPost("/assistant/capture", async (Guid id, AssistantCaptureApi api, HttpContext http, CancellationToken token) =>
        {
            await api.CaptureAsync(id, http, token);
            return TypedResults.Empty;
        }).WithMetadata(new RequestSizeLimitAttribute(AssistantCaptureApi.BodyLimit)).Accepts<MapCaptureBody>("application/json")
            .Produces<AssistantEvent>(StatusCodes.Status200OK, AssistantPanelApi.StreamType).WithTags("Assistant");
        // A translation of the whole project by batches (3.6, lot 13, cadrage 6.1): the run by a model in a stream of JSON lines; the batches
        // planned, the batch copied and the reply pasted when no model is configured.
        var resumed = new RequestSizeLimitAttribute(AssistantTranslationApi.ResumeLimit);
        maps.MapPost("/assistant/translations", async (Guid id, AssistantTranslationApi api, HttpContext http, CancellationToken token) =>
        {
            await api.RunAsync(id, http, token);
            return TypedResults.Empty;
        }).WithMetadata(resumed).Accepts<TranslationAsk>("application/json").Produces<TranslationEvent>(StatusCodes.Status200OK, AssistantPanelApi.StreamType).WithTags("Assistant");
        // Whether a run of the project in a language is still under way, the batch a stop lets end included (review L): « Resume » waits for it.
        maps.MapGet("/assistant/translations/run", async (Guid id, string? language, AssistantTranslationApi api, CancellationToken token) =>
            TypedResults.Ok(await api.StateAsync(id, language, token))).WithTags("Assistant");
        maps.MapPost("/assistant/translations/plan", async (Guid id, HttpRequest request, AssistantTranslationApi api, CancellationToken token) =>
            TypedResults.Ok(await api.PlanAsync(id, request, token))).WithMetadata(resumed).Accepts<TranslationAsk>("application/json").WithTags("Assistant");
        maps.MapPost("/assistant/translations/prompt", async (Guid id, HttpRequest request, AssistantTranslationApi api, CancellationToken token) =>
            TypedResults.Ok(await api.CopyAsync(id, request, token))).Accepts<TranslationCopyAsk>("application/json").WithTags("Assistant");
        maps.MapPost("/assistant/translations/replies", async (Guid id, HttpRequest request, AssistantTranslationApi api, CancellationToken token) =>
            TypedResults.Ok(await api.PasteAsync(id, request, token))).WithMetadata(new RequestSizeLimitAttribute(AssistantTranslationApi.ReplyLimit))
            .Accepts<TranslationPasteAsk>("application/json").WithTags("Assistant");
        // A proposal on the map open (3.0, lot 3): its preview, and its application in one operation with If-Match.
        var proposal = new RequestSizeLimitAttribute(ProposalApi.BodyLimit);
        maps.MapPost("/assistant/preview", async (Guid id, HttpRequest request, ProposalApi api, CancellationToken token) =>
            TypedResults.Ok(await api.PreviewAsync(id, request, token))).WithMetadata(proposal).Accepts<ProposalBody>("application/json").WithTags("Assistant");
        maps.MapPost("/assistant/apply", async (Guid id, HttpRequest request, [FromHeader(Name = "If-Match")] string? ifMatch, ProposalApi api,
            CancellationToken token) => TypedResults.Ok(await api.ApplyAsync(id, request, ifMatch, token))).WithMetadata(proposal)
            .Accepts<ProposalBody>("application/json").WithTags("Assistant");
    }
}
