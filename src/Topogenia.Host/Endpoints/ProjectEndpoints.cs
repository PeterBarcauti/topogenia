// ProjectEndpoints.cs
// The HTTP entry points of the profile and of the projects: me, list, create, code proposed (ADR 111), detail, label of the sharing group, classification, glossary of the translations, export, import, .pmap and the preview of a collection (annex A 1, spec 3.6, 4.1, 7), voices kept for the presentation (ADR 103), search (ADR 110).

using Microsoft.AspNetCore.Mvc;
using Topogenia.Application.Exchange;
using Topogenia.Host.Api.Exchange;
using Topogenia.Host.Api.Presentation;
using Topogenia.Host.Api.Profile;
using Topogenia.Host.Api.Projects;
using Topogenia.Host.Api.Snapshots;

namespace Topogenia.Host.Endpoints;

/// <summary>`/api/me` and `/api/projects`: each route reads the request and calls its handler (spec 3.2).</summary>
public static class ProjectEndpoints
{
    public static void MapProjectRoutes(this IEndpointRouteBuilder routes)
    {
        ArgumentNullException.ThrowIfNull(routes);
        var me = routes.MapGroup("/api/me").WithTags("Profile");
        me.MapGet("", async (ProfileApi api, CancellationToken token) => TypedResults.Ok(await api.GetAsync(token)));
        me.MapPatch("", async (ChangeProfileBody body, [FromHeader(Name = "If-Match")] string? ifMatch, ProfileApi api, CancellationToken token) =>
            TypedResults.Ok(await api.ChangeAsync(body, ifMatch, token)));
        me.MapPut("/last-project", async (LastProjectBody body, ProfileApi api, CancellationToken token) =>
            TypedResults.Ok(await api.RememberProjectAsync(body, token)));

        var projects = routes.MapGroup("/api/projects").WithTags("Projects");
        projects.MapGet("", async (ProjectApi api, CancellationToken token) => TypedResults.Ok(await api.ListAsync(token)));
        projects.MapPost("", async (CreateProjectBody body, ProjectApi api, CancellationToken token) =>
        {
            var created = await api.CreateAsync(body, token);
            return TypedResults.Created($"/api/projects/{created.Id}", created);
        });
        // The code proposed from the name of a new project (3.4, lot 3, ADR 111 point 7), before the routes of a project: the
        // name in the body of a POST, never in the address that the logs of IIS write; 4 KB at most, refused before it is read.
        projects.MapPost("/code-proposal", async (CodeProposalBody body, ProjectApi api, CancellationToken token) =>
            TypedResults.Ok(await api.ProposeCodeAsync(body, token))).WithMetadata(new RequestSizeLimitAttribute(ProjectApi.CodeProposalLimit));
        projects.MapGet("/{id:guid}", async (Guid id, ProjectApi api, CancellationToken token) => TypedResults.Ok(await api.GetAsync(id, token)));
        projects.MapPut("/{id:guid}/sharing-group-label",
            async (Guid id, SharingGroupLabelBody body, [FromHeader(Name = "If-Match")] string? ifMatch, ProjectApi api, CancellationToken token) =>
                TypedResults.Ok(await api.ChangeSharingGroupLabelAsync(id, body, ifMatch, token)));
        projects.MapPut("/{id:guid}/classification",
            async (Guid id, ClassificationBody body, [FromHeader(Name = "If-Match")] string? ifMatch, ProjectApi api, CancellationToken token) =>
                TypedResults.Ok(await api.ChangeClassificationAsync(id, body, ifMatch, token)));
        projects.MapPut("/{id:guid}/translation-glossary",
            async (Guid id, TranslationGlossaryBody body, [FromHeader(Name = "If-Match")] string? ifMatch, ProjectApi api, CancellationToken token) =>
                TypedResults.Ok(await api.ChangeTranslationGlossaryAsync(id, body, ifMatch, token)));
        // A language wholly translated becomes the language of origin of the project (3.2, ADR 100), its version in If-Match.
        projects.MapPut("/{id:guid}/origin-language",
            async (Guid id, OriginLanguageBody body, [FromHeader(Name = "If-Match")] string? ifMatch, ProjectApi api, CancellationToken token) =>
                TypedResults.Ok(await api.ChangeOriginLanguageAsync(id, body, ifMatch, token)));
        projects.MapPut("/{id:guid}/work-time",
            async (Guid id, WorkTimeBody body, [FromHeader(Name = "If-Match")] string? ifMatch, ProjectApi api, CancellationToken token) =>
                TypedResults.Ok(await api.ChangeWorkTimeAsync(id, body, ifMatch, token)));
        projects.MapPost("/{id:guid}/export", async (Guid id, ExportPackageBody body, ExchangeApi api, HttpResponse response, CancellationToken token) =>
        {
            var package = await api.ExportAsync(id, body, token);
            if (package.ContentSha256 is { } hash)
                response.Headers[ExchangeApi.ContentHashHeader] = hash;
            if (package.FormatVersion is { } version)
                response.Headers[ExchangeApi.FormatVersionHeader] = version;
            response.Headers[ExchangeApi.LeftOutHeader] = ExchangeApi.LeftOutValue(package.LeftOut);
            return TypedResults.File(package.Content, ExchangeApi.ExportMediaType, package.FileName);
        }).Produces(StatusCodes.Status200OK, typeof(Stream), ExchangeApi.ExportMediaType);
        // What the export of the same body would leave out, counted before the person confirms (3.6, lot 13, Q4).
        projects.MapPost("/{id:guid}/export/left-out", async (Guid id, ExportPackageBody body, ExchangeApi api, CancellationToken token) =>
            TypedResults.Ok(await api.LeftOutAsync(id, body, token)));
        // The search of a word in the whole project (3.4, lot 2, ADR 110): the word in the body of a POST, never in the
        // address that the logs of IIS write; 4 KB at most, refused before it is read.
        projects.MapPost("/{id:guid}/search", async (Guid id, SearchBody body, ProjectApi api, CancellationToken token) =>
            TypedResults.Ok(await api.SearchAsync(id, body, token))).WithMetadata(new RequestSizeLimitAttribute(ProjectApi.SearchLimit));
        MapImportRoutes(projects);
        MapPmapRoutes(projects);
        MapVoiceRoutes(projects);
    }

    /// <summary>
    /// The voices a project keeps for its presentation (3.2, ADR 103): read with the project when a presentation starts; the
    /// voice of a language kept or removed, the version of its line in If-Match (0 when the language has no voice).
    /// </summary>
    private static void MapVoiceRoutes(RouteGroupBuilder projects)
    {
        projects.MapGet("/{id:guid}/presentation-voices", async (Guid id, PresentationApi api, CancellationToken token) =>
            TypedResults.Ok(await api.ReadVoicesAsync(id, token)));
        projects.MapPut("/{id:guid}/presentation-voices/{language}",
            async (Guid id, string language, PresentationVoiceBody body, [FromHeader(Name = "If-Match")] string? ifMatch, PresentationApi api, CancellationToken token) =>
                TypedResults.Ok(await api.WriteVoiceAsync(id, language, body, ifMatch, token)));
    }

    /// <summary>
    /// The `.pmap` files (ADR 054): the copy as a text file named by the rule of the 1.x (A-1.2-16), the opening of a file
    /// (10 MB at most, refused before it is read, read after its right) and the duplication, both creating a project (201);
    /// the preview of a collection (ADR 114), bounded and read as the opening.
    /// </summary>
    private static void MapPmapRoutes(RouteGroupBuilder projects)
    {
        projects.MapGet("/{id:guid}/pmap", async (Guid id, [FromQuery(Name = "with_sheets")] string? withSheets,
            [FromQuery(Name = "compatible_35")] string? compatible35, PmapApi api, HttpResponse response, CancellationToken token) =>
        {
            var copy = await api.CopyAsync(id, withSheets, compatible35, token);
            if (copy.DepthCut)
                response.Headers[PmapApi.WarningHeader] = PmapApi.DepthTruncatedWarning;
            response.Headers[PmapApi.LeftOutHeader] = PmapApi.LeftOutValue(PmapLeftOutView.Of(copy));
            return TypedResults.File(System.Text.Encoding.UTF8.GetBytes(copy.Content), "text/plain; charset=utf-8", copy.FileName);
        }).Produces(StatusCodes.Status200OK, typeof(Stream), "text/plain");
        // What the copy of the same options would leave out, counted before the person confirms (3.6, lot 13, Q4).
        projects.MapGet("/{id:guid}/pmap/left-out", async (Guid id, [FromQuery(Name = "with_sheets")] string? withSheets,
            [FromQuery(Name = "compatible_35")] string? compatible35, PmapApi api, CancellationToken token) =>
            TypedResults.Ok(await api.LeftOutAsync(id, withSheets, compatible35, token)));
        projects.MapPost("/import-pmap", async (HttpRequest request, PmapApi api, CancellationToken token) =>
        {
            var opened = await api.OpenAsync(request, token);
            return TypedResults.Created($"/api/projects/{opened.Id}", opened);
        }).WithMetadata(new RequestSizeLimitAttribute(PmapApi.OpeningLimit)).Accepts<OpenPmapBody>("application/json");
        // The preview of a template collection (ADR 114): read only, 10 MB at most as the opening it precedes, read after its right.
        projects.MapPost("/import-collection/preview", async (HttpRequest request, PmapApi api, CancellationToken token) =>
            TypedResults.Ok(await api.PreviewCollectionAsync(request, token)))
            .WithMetadata(new RequestSizeLimitAttribute(PmapApi.OpeningLimit)).Accepts<PreviewCollectionBody>("application/json");
        projects.MapPost("/{id:guid}/duplicate", async (Guid id, DuplicateProjectBody body, PmapApi api, HttpResponse response, CancellationToken token) =>
        {
            var duplicated = await api.DuplicateAsync(id, body, token);
            if (duplicated.DepthCut)
                response.Headers[PmapApi.WarningHeader] = PmapApi.DepthTruncatedWarning;
            // The images of the source, which a duplication never takes (AR-10), are announced and never dropped silently.
            response.Headers[PmapApi.LeftOutHeader] = PmapApi.LeftOutValue(PmapLeftOutView.Of(duplicated));
            return TypedResults.Created($"/api/projects/{duplicated.Id}", duplicated);
        });
        MapSnapshotRoutes(projects);
    }

    /// <summary>The photos of the indicators of a project, its target state and its reference (Makigami M6, M8, ADR 095).</summary>
    private static void MapSnapshotRoutes(RouteGroupBuilder projects)
    {
        projects.MapGet("/{id:guid}/snapshots", (Guid id, SnapshotApi api, CancellationToken token) => api.ReadAsync(id, token));
        projects.MapPost("/{id:guid}/snapshots", (Guid id, SnapshotBody body, SnapshotApi api, CancellationToken token) => api.TakeAsync(id, body, token));
        projects.MapDelete("/{id:guid}/snapshots/{snapshotId:guid}", (Guid id, Guid snapshotId, SnapshotApi api, CancellationToken token) =>
            api.DeleteAsync(id, snapshotId, token));
        projects.MapPost("/{id:guid}/target", async (Guid id, TargetStateBody body, SnapshotApi api, CancellationToken token) =>
        {
            var created = await api.CreateTargetAsync(id, body, token);
            return TypedResults.Created($"/api/projects/{created.Id}", created);
        });
        projects.MapPost("/{id:guid}/baseline", (Guid id, SnapshotBody body, SnapshotApi api, CancellationToken token) => api.RefreshAsync(id, body, token));
    }

    /// <summary>
    /// The import of a package (spec 7.3, ADR 052): its body is the package, 120 MB at most, refused before it is read, and
    /// read only once its options and its right are checked.
    /// </summary>
    private static void MapImportRoutes(RouteGroupBuilder projects)
    {
        var limit = new RequestSizeLimitAttribute(ExchangeApi.PackageLimit);
        // `fingerprint_only=true` (lot 7, ADR 129): the reply holds `content_sha256` alone, the package read up to its manifest,
        // nothing rebuilt. The contract keeps one schema per reply, the whole preview, which has that field too: two types
        // under one status would keep only one of them.
        projects.MapPost("/import/preview", async (HttpRequest request, [FromQuery] string? code, [FromQuery(Name = "with_members")] string? withMembers,
            [FromQuery(Name = "fingerprint_only")] string? fingerprintOnly, ExchangeApi api, CancellationToken token) => ExchangeApi.FingerprintOnly(fingerprintOnly)
                ? (IResult)TypedResults.Ok(await api.FingerprintAsync(request, withMembers, token))
                : TypedResults.Ok(await api.PreviewAsync(request, code, withMembers, token)))
            .Produces<ImportPreview>().WithMetadata(limit).Accepts<Stream>(ExchangeApi.PackageMediaType);
        projects.MapPost("/import", async (HttpRequest request, [FromQuery] string? code, [FromQuery(Name = "with_members")] string? withMembers,
            ExchangeApi api, CancellationToken token) =>
        {
            var imported = await api.ImportAsync(request, code, withMembers, token);
            return TypedResults.Created($"/api/projects/{imported.Id}", imported);
        }).WithMetadata(limit).Accepts<Stream>(ExchangeApi.PackageMediaType);
        projects.MapPost("/{id:guid}/import/preview", async (Guid id, HttpRequest request, [FromQuery(Name = "with_members")] string? withMembers,
            [FromQuery(Name = "fingerprint_only")] string? fingerprintOnly, ExchangeApi api, CancellationToken token) => ExchangeApi.FingerprintOnly(fingerprintOnly)
                ? (IResult)TypedResults.Ok(await api.ReplacementFingerprintAsync(id, request, withMembers, token))
                : TypedResults.Ok(await api.PreviewReplacementAsync(id, request, withMembers, token)))
            .Produces<ImportPreview>().WithMetadata(limit).Accepts<Stream>(ExchangeApi.PackageMediaType);
        projects.MapPost("/{id:guid}/import", async (Guid id, HttpRequest request, [FromQuery(Name = "with_members")] string? withMembers,
            [FromHeader(Name = "If-Match")] string? ifMatch, ExchangeApi api, CancellationToken token) =>
        {
            var imported = await api.ReplaceAsync(id, request, withMembers, ifMatch, token);
            return TypedResults.Created($"/api/projects/{imported.Id}", imported);
        }).WithMetadata(limit).Accepts<Stream>(ExchangeApi.PackageMediaType);
    }
}
