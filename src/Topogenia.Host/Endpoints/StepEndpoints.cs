// StepEndpoints.cs
// The HTTP entry points of the steps, flows (their reversal too, AR-155, and the move of an end, ADR 119), layout, command bar, RACI, detail, insertion, translations of steps and flows (lot A), comment of presentation of a step and of a flow (ADR 099).

using Microsoft.AspNetCore.Mvc;
using Topogenia.Host.Api.Exchange;
using Topogenia.Host.Api.Flows;
using Topogenia.Host.Api.Layout;
using Topogenia.Host.Api.Presentation;
using Topogenia.Host.Api.Raci;
using Topogenia.Host.Api.Steps;

namespace Topogenia.Host.Endpoints;

/// <summary>`/api/maps/{id}/...` of the structure, `/api/steps/{id}` and `/api/flows/{id}`: each route reads the request and calls its handler (spec 3.2).</summary>
public static class StepEndpoints
{
    public static void MapStepRoutes(this IEndpointRouteBuilder routes)
    {
        ArgumentNullException.ThrowIfNull(routes);
        MapMapStructureRoutes(routes);
        MapStepItemRoutes(routes);
        MapFlowItemRoutes(routes);
    }

    private static void MapMapStructureRoutes(IEndpointRouteBuilder routes)
    {
        var maps = routes.MapGroup("/api/maps/{id:guid}").WithTags("Steps");
        maps.MapPost("/steps", async (Guid id, CreateStepBody body, StepApi api, CancellationToken token) => TypedResults.Ok(await api.CreateAsync(id, body, token)));
        maps.MapPost("/flows", async (Guid id, CreateFlowBody body, FlowApi api, CancellationToken token) => TypedResults.Ok(await api.CreateAsync(id, body, token)));
        maps.MapPost("/routes/auto", async (Guid id, AutoRoutesBody body, FlowApi api, CancellationToken token) => TypedResults.Ok(await api.AutoRoutesAsync(id, body, token)));
        maps.MapPost("/command", async (Guid id, CommandBarBody body, FlowApi api, CancellationToken token) =>
            TypedResults.Ok(await api.CommandAsync(id, body, token)));
        maps.MapPut("/layout", async (Guid id, LayoutBody body, LayoutApi api, CancellationToken token) => TypedResults.Ok(await api.LayOutAsync(id, body, token)));
        maps.MapPost("/move", async (Guid id, MoveStepsBody body, LayoutApi api, CancellationToken token) => TypedResults.Ok(await api.MoveAsync(id, body, token)));
    }

    private static void MapStepItemRoutes(IEndpointRouteBuilder routes)
    {
        var steps = routes.MapGroup("/api/steps/{id:guid}").WithTags("Steps");
        steps.MapPatch("", async (Guid id, UpdateStepBody body, [FromHeader(Name = "If-Match")] string? ifMatch, StepApi api, CancellationToken token) =>
            TypedResults.Ok(await api.UpdateAsync(id, body, ifMatch, token)));
        steps.MapDelete("", async (Guid id, [FromQuery(Name = "sub_map")] string? subMap, Guid? to, bool? stitch, [FromHeader(Name = "If-Match")] string? ifMatch, StepApi api,
                CancellationToken token) =>
            TypedResults.Ok(await api.DeleteAsync(id, subMap, to, stitch, ifMatch, token)));
        steps.MapPost("/insert", async (Guid id, InsertStepBody body, StepApi api, CancellationToken token) => TypedResults.Ok(await api.InsertAsync(id, body, token)));
        steps.MapPost("/detail", async (Guid id, [FromHeader(Name = "If-Match")] string? ifMatch, StepApi api, CancellationToken token) =>
            TypedResults.Ok(await api.DetailAsync(id, ifMatch, token)));
        // The detail replaced by a .pmap file, the newer version of the process it was copied from (3.3, F-208), If-Match the structure version of its preview.
        steps.MapPost("/replace-pmap", async (Guid id, HttpRequest request, [FromHeader(Name = "If-Match")] string? ifMatch, PmapInsertionApi api,
            CancellationToken token) => TypedResults.Ok(await api.ReplaceAsync(id, request, ifMatch, token)))
            .WithMetadata(new RequestSizeLimitAttribute(PmapApi.OpeningLimit)).Accepts<ReplaceDetailBody>("application/json");
        // The detail filled from the answer read on a photo of a whiteboard (3.7, lot B): its preview, bounded as a file opened; its writing with the
        // photos joined, If-Match the structure version of its preview, bounded by the photos and the file together.
        steps.MapPost("/photo-detail/preview", async (Guid id, HttpRequest request, PhotoDetailApi api, CancellationToken token) =>
            TypedResults.Ok(await api.PreviewAsync(id, request, token)))
            .WithMetadata(new RequestSizeLimitAttribute(PmapApi.OpeningLimit)).Accepts<PhotoDetailPreviewBody>("application/json");
        steps.MapPost("/photo-detail", async (Guid id, HttpRequest request, [FromHeader(Name = "If-Match")] string? ifMatch, PhotoDetailApi api,
            CancellationToken token) => TypedResults.Ok(await api.FillAsync(id, request, ifMatch, token)))
            .WithMetadata(new RequestSizeLimitAttribute(PhotoDetailApi.BodyLimit)).Accepts<PhotoDetailBody>("application/json");
        steps.MapPut("/raci", async (Guid id, SetRaciBody body, [FromHeader(Name = "If-Match")] string? ifMatch, RaciApi api, CancellationToken token) =>
            TypedResults.Ok(await api.SetAsync(id, body, ifMatch, token)));
        steps.MapPut("/translations", async (Guid id, StepTranslationsBody body, [FromHeader(Name = "If-Match")] string? ifMatch, StepApi api, CancellationToken token) =>
            TypedResults.Ok(await api.TranslateAsync(id, body, ifMatch, token)));
        // The comment of presentation of the step (3.2, ADR 099), its version in If-Match (0 when it had none).
        steps.MapPut("/presentation-comment", async (Guid id, PresentationCommentBody body, [FromHeader(Name = "If-Match")] string? ifMatch, PresentationApi api,
            CancellationToken token) => TypedResults.Ok(await api.WriteAsync(id, body, ifMatch, token)));
    }

    private static void MapFlowItemRoutes(IEndpointRouteBuilder routes)
    {
        var flows = routes.MapGroup("/api/flows/{id:guid}").WithTags("Flows");
        flows.MapPatch("", async (Guid id, RelabelFlowBody body, [FromHeader(Name = "If-Match")] string? ifMatch, FlowApi api, CancellationToken token) =>
            TypedResults.Ok(await api.RelabelAsync(id, body, ifMatch, token)));
        flows.MapPut("/share", async (Guid id, ShareFlowBody body, [FromHeader(Name = "If-Match")] string? ifMatch, FlowApi api, CancellationToken token) =>
            TypedResults.Ok(await api.ShareAsync(id, body, ifMatch, token)));
        flows.MapPost("/reverse", async (Guid id, [FromHeader(Name = "If-Match")] string? ifMatch, FlowApi api, CancellationToken token) =>
            TypedResults.Ok(await api.ReverseAsync(id, ifMatch, token)));
        // One end of the flow moved to another step of its map (3.5, ADR 119), If-Match on the flow.
        flows.MapPost("/reconnect", async (Guid id, ReconnectFlowBody body, [FromHeader(Name = "If-Match")] string? ifMatch, FlowApi api, CancellationToken token) =>
            TypedResults.Ok(await api.ReconnectAsync(id, body, ifMatch, token)));
        flows.MapPut("/route", async (Guid id, FlowRouteBody body, [FromHeader(Name = "If-Match")] string? ifMatch, FlowApi api, CancellationToken token) =>
            TypedResults.Ok(await api.RouteAsync(id, body, ifMatch, token)));
        flows.MapDelete("", async (Guid id, [FromHeader(Name = "If-Match")] string? ifMatch, FlowApi api, CancellationToken token) =>
            TypedResults.Ok(await api.DeleteAsync(id, ifMatch, token)));
        flows.MapPut("/translations", async (Guid id, FlowTranslationsBody body, [FromHeader(Name = "If-Match")] string? ifMatch, FlowApi api, CancellationToken token) =>
            TypedResults.Ok(await api.TranslateAsync(id, body, ifMatch, token)));
        // The comment of presentation of the flow (3.2, ADR 099, lot J10), its version in If-Match (0 when it had none).
        flows.MapPut("/presentation-comment", async (Guid id, PresentationCommentBody body, [FromHeader(Name = "If-Match")] string? ifMatch, PresentationApi api,
            CancellationToken token) => TypedResults.Ok(await api.WriteFlowAsync(id, body, ifMatch, token)));
    }
}
