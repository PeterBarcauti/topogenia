// RouteTableTests.cs
// The routes of the host are exactly those of the table 1.x -> 2.0, and the OpenAPI document of the host describes each (spec 3.6, D09).

using System.Text.Json;
using System.Text.RegularExpressions;
using Microsoft.AspNetCore.Routing;
using Microsoft.Extensions.DependencyInjection;
using Topogenia.Host.Tests.Infrastructure;
using Topogenia.Persistence.Tests.Infrastructure;

namespace Topogenia.Host.Tests.Api;

public sealed partial class RouteTableTests(ApiHosts hosts) : IClassFixture<ApiHosts>
{
    /// <summary>
    /// The table of `docs/couverture.md` (routes 1.x -> 2.0), the `.pmap` (P5-T04) and the package (P5-T01b, P5-T02)
    /// included; plus the routes the host names (ADR 043, ADR 065, gate P6: classification and sample project; ADR 104:
    /// the folder of a document, shown in desktop mode only).
    /// </summary>
    internal static readonly string[] ExpectedRoutes =
    [
        "GET /api/me", "PATCH /api/me", "PUT /api/me/last-project",
        "GET /api/projects", "POST /api/projects", "GET /api/projects/{id}", "DELETE /api/projects/{id}",
        // The code proposed from the name of a new project (3.4, lot 3, ADR 111 point 7): the name in the body, never in the address.
        "POST /api/projects/code-proposal",
        "PUT /api/projects/{id}/members", "GET /api/projects/{id}/participants", "PUT /api/projects/{id}/sharing-group-label",
        "PUT /api/projects/{id}/classification", "PUT /api/projects/{id}/translation-glossary", "PUT /api/projects/{id}/work-time",
        // The rule set of a project (3.5, ADR 118, ADR 125): the file as the raw body, its name in a header, never in the address.
        "GET /api/projects/{id}/rules", "POST /api/projects/{id}/rules/preview", "PUT /api/projects/{id}/rules", "DELETE /api/projects/{id}/rules",
        "PUT /api/projects/{id}/origin-language",
        "GET /api/projects/{id}/presentation-voices", "PUT /api/projects/{id}/presentation-voices/{language}",
        // The export, and what it would leave out, counted before the person confirms (3.6, lot 13, Q4).
        "POST /api/projects/{id}/export", "POST /api/projects/{id}/export/left-out",
        // The search of a word in the whole project (3.4, lot 2, ADR 110): the word in the body, never in the address.
        "POST /api/projects/{id}/search",
        "POST /api/projects/import/preview", "POST /api/projects/import", "POST /api/projects/{id}/import/preview", "POST /api/projects/{id}/import",
        "GET /api/projects/{id}/pmap", "GET /api/projects/{id}/pmap/left-out", "POST /api/projects/import-pmap", "POST /api/projects/{id}/duplicate",
        // The preview of a template collection (3.4, lot 6, ADR 114): read only, the administrator alone.
        "POST /api/projects/import-collection/preview",
        "GET /api/projects/{id}/translations", "PUT /api/projects/{id}/translations",
        // The translations of one text entered by hand (3.6, lot 13, Q6), whatever bears it: a sheet, a line, a tool, a note...
        "PUT /api/projects/{id}/translations/{type}/{objectId}",
        // The notes and the images of a map, and its marks « to check » (3.6, lot 13, cadrage 2.7 to 2.10).
        "GET /api/maps/{id}/notes", "POST /api/maps/{id}/notes", "PATCH /api/notes/{id}", "DELETE /api/notes/{id}", "PUT /api/notes/{id}/rank",
        "DELETE /api/notes/{id}/review-mark", "POST /api/notes/{id}/file-into-sheet",
        "GET /api/maps/{id}/attachments", "POST /api/maps/{id}/attachments", "GET /api/attachments/{id}/content", "PUT /api/attachments/{id}/content",
        "DELETE /api/attachments/{id}", "PUT /api/attachments/{id}/link", "POST /api/attachments/{id}/also",
        "GET /api/attachments/{id}/thumbnail", "PUT /api/attachments/{id}/thumbnail",
        "DELETE /api/lanes/{id}/review-mark", "DELETE /api/steps/{id}/review-mark", "DELETE /api/flows/{id}/review-mark", "DELETE /api/maps/{id}/review-marks",
        "GET /api/projects/{id}/snapshots", "POST /api/projects/{id}/snapshots", "DELETE /api/projects/{id}/snapshots/{snapshotId}",
        "POST /api/projects/{id}/target", "POST /api/projects/{id}/baseline",
        // The milestones of a project and the comparison of two of its states (3.5, ADR 127, contract D section 2).
        "GET /api/projects/{id}/milestones", "POST /api/projects/{id}/milestones", "PUT /api/projects/{id}/milestones/{milestoneId}",
        "DELETE /api/projects/{id}/milestones/{milestoneId}", "POST /api/projects/{id}/milestones/{milestoneId}/open",
        "GET /api/projects/{id}/comparison", "GET /api/projects/{id}/comparison/map",
        "GET /api/trash", "POST /api/trash/{id}/restore", "DELETE /api/trash/{id}",
        "GET /api/maps/{id}", "DELETE /api/maps/{id}", "GET /api/maps/{id}/pmap", "PUT /api/maps/{id}/summaries", "GET /api/maps/{id}/history","POST /api/maps/{id}/undo", "POST /api/maps/{id}/redo",
        "GET /api/maps/{id}/action-plan", "GET /api/maps/{id}/presentation-comments", "POST /api/maps/{id}/presentation-comments", "GET /api/maps/{id}/flow-presentation-comments",
        // The voice of a sentence of the presentation, read by a voice of the computer (3.5, lot 13): the desktop mode only.
        "POST /api/maps/{id}/speech",
        "POST /api/maps/{id}/lanes", "PUT /api/maps/{id}/lane-order", "POST /api/maps/{id}/steps", "PUT /api/maps/{id}/layout",
        "POST /api/maps/{id}/move", "POST /api/maps/{id}/flows", "POST /api/maps/{id}/routes/auto", "POST /api/maps/{id}/command", "POST /api/maps/{id}/deletion",
        "POST /api/maps/{id}/reattach", "POST /api/maps/{id}/paste", "POST /api/maps/{id}/transfer", "POST /api/maps/{id}/group",
        "PATCH /api/lanes/{id}", "DELETE /api/lanes/{id}", "POST /api/lanes/{id}/rows", "DELETE /api/lanes/{id}/rows/{row}",
        "PATCH /api/steps/{id}", "DELETE /api/steps/{id}", "POST /api/steps/{id}/detail", "PUT /api/steps/{id}/raci",
        "POST /api/steps/{id}/insert", "POST /api/steps/{id}/dissolve", "PUT /api/steps/{id}/translations", "PUT /api/steps/{id}/presentation-comment",
        "GET /api/steps/{id}/sheet", "PUT /api/steps/{id}/sheet", "POST /api/steps/{id}/sheet/validate", "POST /api/steps/{id}/sheet/clarification", "PUT /api/steps/{id}/sheet/clarification", "DELETE /api/steps/{id}/sheet/clarification",
        "POST /api/steps/{id}/documents", "PUT /api/steps/{id}/documents/{documentId}", "DELETE /api/steps/{id}/documents/{documentId}",
        "POST /api/steps/{id}/documents/{documentId}/folder",
        "GET /api/steps/{id}/documents/available", "PUT /api/steps/{id}/uses/{documentId}", "DELETE /api/steps/{id}/uses/{documentId}",
        // The status of a pain point chosen on the sheet of the receiving step (3.4, lot 4b, ADR 116): the only route of a pain point.
        "PUT /api/steps/{id}/pain-points/{painPointId}/status",
        "POST /api/dissolutions/{id}/assign", "POST /api/dissolutions/{id}/remove", "POST /api/dissolutions/{id}/finish",
        "PATCH /api/flows/{id}", "PUT /api/flows/{id}/share", "PUT /api/flows/{id}/route", "POST /api/flows/{id}/reverse",
        // One end of a flow moved to another step of its map (3.5, ADR 119).
        "POST /api/flows/{id}/reconnect", "DELETE /api/flows/{id}", "PUT /api/flows/{id}/translations",
        "PUT /api/flows/{id}/presentation-comment",
        "GET /api/health", "POST /api/desktop/quit", "POST /api/desktop/sample-project", "GET /api/admin/audit",
        // What a page of the desktop mode still has to send, waited for by « Quit » of the icon near the clock (3.4, lot 7, ADR 115).
        "POST /api/desktop/writes",
        // The local voices the host can read with (3.6, lot 12): an empty list in server mode.
        "GET /api/speech/voices",
        // The voices of the video alone (3.6, lot 12, A3): an empty list in server mode and without the optional pack.
        "GET /api/speech/video-voices",
        "GET /api/admin/assistant", "PUT /api/admin/assistant", "POST /api/admin/assistant/test",
        "GET /api/maps/{id}/assistant", "POST /api/maps/{id}/assistant/exchanges", "POST /api/maps/{id}/assistant/prompt", "POST /api/maps/{id}/assistant/replies",
        "POST /api/assistant/exchanges", "POST /api/assistant/prompt", "POST /api/assistant/replies",
        // The direct way of the capture of a whiteboard (3.6, lot 13): its state, and the photos sent to the model of the settings.
        "GET /api/assistant/capture", "POST /api/assistant/capture",
        "POST /api/maps/{id}/assistant/preview", "POST /api/maps/{id}/assistant/apply",
        // A translation of the whole project by batches (3.6, lot 13, cadrage 6.1): the run by a model in a stream, whether one is
        // under way (review L), the batches planned, the batch copied and the reply pasted without a model.
        "POST /api/maps/{id}/assistant/translations", "GET /api/maps/{id}/assistant/translations/run", "POST /api/maps/{id}/assistant/translations/plan",
        "POST /api/maps/{id}/assistant/translations/prompt", "POST /api/maps/{id}/assistant/translations/replies",
        // A .pmap file inserted as a detailed step, or replacing the detail of a step (3.3, F-208, ADR 108).
        "POST /api/maps/{id}/insert-pmap/preview", "POST /api/maps/{id}/insert-pmap", "POST /api/steps/{id}/replace-pmap",
        // The photo of a whiteboard for the detail of a step (3.7, lot B, ADR 168): read for a map, then previewed and written under the step.
        "GET /api/maps/{id}/assistant/capture", "POST /api/maps/{id}/assistant/capture", "POST /api/steps/{id}/photo-detail/preview", "POST /api/steps/{id}/photo-detail",
    ];

    [GeneratedRegex(@":[a-z]+\}")]
    private static partial Regex Constraint();

    [Theory]
    [MemberData(nameof(Engines.All), MemberType = typeof(Engines))]
    public async Task The_routes_of_the_api_are_exactly_those_of_the_table(EngineKind kind)
    {
        var host = await hosts.OfAsync(kind);
        var routes = host.Services.GetRequiredService<EndpointDataSource>().Endpoints.OfType<RouteEndpoint>()
            .Where(endpoint => endpoint.RoutePattern.RawText is { } text && text.StartsWith("/api/", StringComparison.Ordinal) && !text.Contains("**", StringComparison.Ordinal))
            .SelectMany(endpoint => endpoint.Metadata.GetMetadata<HttpMethodMetadata>()!.HttpMethods
                .Select(method => $"{method} {Constraint().Replace(endpoint.RoutePattern.RawText!.TrimEnd('/'), "}")}"))
            .Order(StringComparer.Ordinal);
        Assert.Equal(ExpectedRoutes.Order(StringComparer.Ordinal), routes);
    }

    /// <summary>A-0-03 revised (ADR 116): a pain point has no route of its own but the one that chooses its status, and no other route carries a status.</summary>
    [Fact]
    public void The_status_of_a_pain_point_is_the_only_route_under_pain_points_and_the_only_status_route()
    {
        string[] expected = ["PUT /api/steps/{id}/pain-points/{painPointId}/status"];
        Assert.Equal(expected, ExpectedRoutes.Where(route => route.Contains("pain-points", StringComparison.Ordinal)));
        Assert.Equal(expected, ExpectedRoutes.Where(route => route.EndsWith("/status", StringComparison.Ordinal)));
    }

    [Theory]
    [MemberData(nameof(Engines.All), MemberType = typeof(Engines))]
    public async Task The_openapi_document_describes_every_route_with_snake_case_bodies(EngineKind kind)
    {
        using var client = (await hosts.OfAsync(kind)).As(Logins.Reader);
        var document = (await client.GetAsync("/openapi/v1.json")).Ok();
        var paths = document.GetProperty("paths");
        var described = paths.EnumerateObject()
            .SelectMany(path => path.Value.EnumerateObject().Select(operation => $"{operation.Name.ToUpperInvariant()} {path.Name}"))
            .Order(StringComparer.Ordinal);
        Assert.Equal(ExpectedRoutes.Order(StringComparer.Ordinal), described);
        var lane = document.GetProperty("components").GetProperty("schemas").GetProperty("UpdateLaneBody").GetProperty("properties");
        Assert.Equal(["actor_user_id", "color", "headcount", "name", "translations", "type"], lane.EnumerateObject().Select(property => property.Name).Order(StringComparer.Ordinal));
        Assert.Equal(JsonValueKind.Undefined, lane.GetProperty("name").TryGetProperty("properties", out var inner) ? inner.ValueKind : JsonValueKind.Undefined);
    }

    /// <summary>
    /// The routes of the exchange whose body or reply is a file (D09: the client is generated from the contract): the four
    /// imports take a package as binary content, the export gives a ZIP archive, the copy a text.
    /// </summary>
    [Theory]
    [MemberData(nameof(Engines.All), MemberType = typeof(Engines))]
    public async Task The_openapi_document_describes_the_files_that_the_exchange_receives_and_gives(EngineKind kind)
    {
        using var client = (await hosts.OfAsync(kind)).As(Logins.Reader);
        var document = (await client.GetAsync("/openapi/v1.json")).Ok();
        var paths = document.GetProperty("paths");
        var schemas = document.GetProperty("components").GetProperty("schemas");
        (string?, string?) Binary(JsonElement content, string mediaType)
        {
            var schema = content.GetProperty(mediaType).GetProperty("schema");
            if (schema.TryGetProperty("$ref", out var reference))
                schema = schemas.GetProperty(reference.GetString()!.Split('/')[^1]);
            return (schema.GetProperty("type").GetString(), schema.GetProperty("format").GetString());
        }

        foreach (var path in new[] { "/api/projects/import/preview", "/api/projects/import", "/api/projects/{id}/import/preview", "/api/projects/{id}/import" })
        {
            var body = paths.GetProperty(path).GetProperty("post").GetProperty("requestBody");
            Assert.True(body.GetProperty("required").GetBoolean());
            Assert.Equal(("string", "binary"), Binary(body.GetProperty("content"), "application/octet-stream"));
        }
        Assert.Equal(("string", "binary"), Binary(paths.GetProperty("/api/projects/{id}/export").GetProperty("post").GetProperty("responses").GetProperty("200")
            .GetProperty("content"), "application/zip"));
        Assert.Equal(("string", "binary"), Binary(paths.GetProperty("/api/projects/{id}/pmap").GetProperty("get").GetProperty("responses").GetProperty("200")
            .GetProperty("content"), "text/plain"));
    }
}
