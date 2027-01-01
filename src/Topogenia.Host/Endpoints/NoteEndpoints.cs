// NoteEndpoints.cs
// The HTTP entry points of what the 3.6 puts beside a process (lot 13): the notes of a map, the images joined to it, the marks « to check ».

using Microsoft.AspNetCore.Http.HttpResults;
using Microsoft.AspNetCore.Mvc;
using Topogenia.Application.Attachments;
using Topogenia.Host.Api.Attachments;
using Topogenia.Host.Api.Maps;
using Topogenia.Host.Api.Notes;
using Topogenia.Host.Api.Rules;

namespace Topogenia.Host.Endpoints;

/// <summary>
/// `/api/maps/{id}/notes`, `/api/notes/{id}`, `/api/maps/{id}/attachments`, `/api/attachments/{id}` and the
/// `review-mark` of each element: each route reads the request and calls its handler (spec 3.2). The version of the element
/// goes in `If-Match`; the gesture on every mark of a map has none, it touches many elements and only takes marks off.
/// </summary>
public static class NoteEndpoints
{
    public static void MapNoteRoutes(this IEndpointRouteBuilder routes)
    {
        ArgumentNullException.ThrowIfNull(routes);
        MapNotes(routes);
        MapAttachments(routes);
        MapReviewMarks(routes);
    }

    private static void MapNotes(IEndpointRouteBuilder routes)
    {
        var maps = routes.MapGroup("/api/maps/{id:guid}/notes").WithTags("Notes");
        maps.MapGet("", async (Guid id, NoteApi api, CancellationToken token) => TypedResults.Ok(await api.ListAsync(id, token)));
        maps.MapPost("", async (Guid id, CreateNoteBody body, NoteApi api, CancellationToken token) => TypedResults.Ok(await api.CreateAsync(id, body, token)));

        var notes = routes.MapGroup("/api/notes/{id:guid}").WithTags("Notes");
        notes.MapPatch("", async (Guid id, UpdateNoteBody body, [FromHeader(Name = "If-Match")] string? ifMatch, NoteApi api, CancellationToken token) =>
            TypedResults.Ok(await api.UpdateAsync(id, body, ifMatch, token)));
        notes.MapDelete("", async (Guid id, [FromHeader(Name = "If-Match")] string? ifMatch, NoteApi api, CancellationToken token) =>
            TypedResults.Ok(await api.DeleteAsync(id, ifMatch, token)));
        notes.MapPut("/rank", async (Guid id, RankNoteBody body, [FromHeader(Name = "If-Match")] string? ifMatch, NoteApi api, CancellationToken token) =>
            TypedResults.Ok(await api.RankAsync(id, body, ifMatch, token)));
        notes.MapDelete("/review-mark", async (Guid id, [FromHeader(Name = "If-Match")] string? ifMatch, NoteApi api, CancellationToken token) =>
            TypedResults.Ok(await api.ClearReviewAsync(id, ifMatch, token)));
        // The text of the note joins the free text of the sheet of its step, the note goes to the trash: one operation (task 13.11).
        notes.MapPost("/file-into-sheet", async (Guid id, [FromHeader(Name = "If-Match")] string? ifMatch, NoteApi api, CancellationToken token) =>
            TypedResults.Ok(await api.FileIntoSheetAsync(id, ifMatch, token)));
    }

    private static void MapAttachments(IEndpointRouteBuilder routes)
    {
        var limit = new RequestSizeLimitAttribute(AttachmentApi.BodyLimit);
        var maps = routes.MapGroup("/api/maps/{id:guid}/attachments").WithTags("Attachments");
        maps.MapGet("", async (Guid id, AttachmentApi api, CancellationToken token) => TypedResults.Ok(await api.ListAsync(id, token)));
        // The link of the image joined (3.7, lot A): the step of the map and the document of that step, in the address beside the kind.
        maps.MapPost("", async (Guid id, string? kind, [FromQuery(Name = "step_id")] Guid? stepId, [FromQuery(Name = "document_id")] Guid? documentId, HttpRequest request,
            [FromHeader(Name = RuleApi.FileNameHeader)] string? fileName, AttachmentApi api, CancellationToken token) =>
                TypedResults.Ok(await api.AttachAsync(id, new AttachmentLink(kind, stepId, documentId), request, fileName, token)))
            .WithMetadata(limit).Accepts<Stream>("application/octet-stream");

        var attachments = routes.MapGroup("/api/attachments/{id:guid}").WithTags("Attachments");
        attachments.MapGet("/content", async (Guid id, AttachmentApi api, HttpContext http, CancellationToken token) =>
            Served(await api.ReadAsync(id, token), http)).Produces(StatusCodes.Status200OK, typeof(Stream), "image/png", "image/jpeg", "image/webp");
        attachments.MapPut("/content", async (Guid id, string? kind, HttpRequest request, [FromHeader(Name = RuleApi.FileNameHeader)] string? fileName,
            [FromHeader(Name = "If-Match")] string? ifMatch, AttachmentApi api, CancellationToken token) =>
                TypedResults.Ok(await api.ReplaceAsync(id, kind, request, fileName, ifMatch, token)))
            .WithMetadata(limit).Accepts<Stream>("application/octet-stream");
        attachments.MapDelete("", async (Guid id, [FromHeader(Name = "If-Match")] string? ifMatch, AttachmentApi api, CancellationToken token) =>
            TypedResults.Ok(await api.RemoveAsync(id, ifMatch, token)));
        MapLinksAndThumbnails(attachments);
    }

    /// <summary>
    /// The link of an image to a step and the thumbnail of its content (3.7, lot A, cadrage C7 and C8). Linking changes
    /// the header and reads its version; showing the image under another step as well creates a header and changes none;
    /// a thumbnail is a cache written in the place of the former one, whose body may not exceed its bound by a byte.
    /// </summary>
    private static void MapLinksAndThumbnails(RouteGroupBuilder attachments)
    {
        attachments.MapPut("/link", async (Guid id, LinkAttachmentBody body, [FromHeader(Name = "If-Match")] string? ifMatch, AttachmentApi api, CancellationToken token) =>
            TypedResults.Ok(await api.LinkAsync(id, body, ifMatch, token)));
        attachments.MapPost("/also", async (Guid id, AttachAlsoBody body, AttachmentApi api, CancellationToken token) =>
            TypedResults.Ok(await api.AttachAlsoAsync(id, body, token)));
        attachments.MapGet("/thumbnail", async (Guid id, AttachmentApi api, HttpContext http, CancellationToken token) =>
            ServedThumbnail(await api.ReadThumbnailAsync(id, token), http)).Produces(StatusCodes.Status200OK, typeof(Stream), "image/jpeg", "image/webp");
        attachments.MapPut("/thumbnail", async (Guid id, HttpRequest request, AttachmentApi api, CancellationToken token) =>
            TypedResults.Ok(await api.WriteThumbnailAsync(id, request, token)))
            .WithMetadata(new RequestSizeLimitAttribute(AttachmentApi.ThumbnailBodyLimit)).Accepts<Stream>("application/octet-stream");
    }

    /// <summary>
    /// The image with the type its own bytes said, shown and never run (`inline`, `nosniff` and the policy of the host on
    /// every reply), its name encoded (RFC 6266). The browser keeps it for itself alone and asks again before each use:
    /// whoever lost the project no longer sees it, and the mark of the content, which the request gives back in
    /// `If-None-Match`, spares the transfer to the others (304).
    /// </summary>
    private static Results<FileContentHttpResult, StatusCodeHttpResult> Served(AttachmentContent content, HttpContext http)
    {
        var mark = $"\"{content.Sha256}\"";
        http.Response.Headers.ETag = mark;
        http.Response.Headers.CacheControl = "private, no-cache";
        if (http.Request.Headers.IfNoneMatch.ToString().Contains(mark, StringComparison.Ordinal))
            return TypedResults.StatusCode(StatusCodes.Status304NotModified);
        http.Response.Headers["Content-Disposition"] = $"inline; filename*=UTF-8''{Uri.EscapeDataString(content.Name)}";
        return TypedResults.File(content.Bytes, content.MediaType);
    }

    /// <summary>
    /// The thumbnail with the type its own bytes said, as its image is served (<see cref="Served"/>): kept by the browser
    /// for itself alone and asked again before each use. Its mark is the one of its own bytes, not of the image: a
    /// thumbnail made again is sent again, and one unchanged is not (304).
    /// </summary>
    private static Results<FileContentHttpResult, StatusCodeHttpResult> ServedThumbnail(ThumbnailContent content, HttpContext http)
    {
        var mark = $"\"{content.Sha256}\"";
        http.Response.Headers.ETag = mark;
        http.Response.Headers.CacheControl = "private, no-cache";
        if (http.Request.Headers.IfNoneMatch.ToString().Contains(mark, StringComparison.Ordinal))
            return TypedResults.StatusCode(StatusCodes.Status304NotModified);
        http.Response.Headers["Content-Disposition"] = "inline";
        return TypedResults.File(content.Bytes, content.MediaType);
    }

    private static void MapReviewMarks(IEndpointRouteBuilder routes)
    {
        routes.MapDelete("/api/lanes/{id:guid}/review-mark", async (Guid id, [FromHeader(Name = "If-Match")] string? ifMatch, ReviewMarkApi api, CancellationToken token) =>
            TypedResults.Ok(await api.ClearLaneAsync(id, ifMatch, token))).WithTags("Lanes");
        routes.MapDelete("/api/steps/{id:guid}/review-mark", async (Guid id, [FromHeader(Name = "If-Match")] string? ifMatch, ReviewMarkApi api, CancellationToken token) =>
            TypedResults.Ok(await api.ClearStepAsync(id, ifMatch, token))).WithTags("Steps");
        routes.MapDelete("/api/flows/{id:guid}/review-mark", async (Guid id, [FromHeader(Name = "If-Match")] string? ifMatch, ReviewMarkApi api, CancellationToken token) =>
            TypedResults.Ok(await api.ClearFlowAsync(id, ifMatch, token))).WithTags("Flows");
        routes.MapDelete("/api/maps/{id:guid}/review-marks", async (Guid id, ReviewMarkApi api, CancellationToken token) =>
            TypedResults.Ok(await api.ClearMapAsync(id, token))).WithTags("Maps");
    }
}
