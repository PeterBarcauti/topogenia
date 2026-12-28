// ObjectRightBeforeVersionTests.cs
// In server mode, whoever may not touch an object is refused the same way whatever version he sends: the right on the object comes before If-Match, so that no refusal tells the version, the author nor the date of a draft (3.6, lot 13, review of the routes, M-13.22-1).

using System.Text.Json;
using Microsoft.AspNetCore.Http;
using Microsoft.Extensions.DependencyInjection;
using Microsoft.Extensions.DependencyInjection.Extensions;
using Topogenia.Application.Ports;
using Topogenia.Host.Tests.Api;
using Topogenia.Host.Tests.Infrastructure;
using Topogenia.Host.Tests.Sheets;
using Topogenia.Host.Tests.Steps;
using Topogenia.Persistence.Tests.Infrastructure;

namespace Topogenia.Host.Tests.Security;

/// <summary>
/// The commands open to a contributor whose right is the one on the object they name: the translation of a text, the
/// change, the removal and the mark of a note, then the documents and the pain points of a sheet. Each is asked on the object
/// of ANOTHER, in server mode, without `If-Match`, with the current version and with others: one refusal, the same to the
/// letter. The server mode of the SQLite base is a variant of the host that requires the header as the filter of the server
/// mode does; the SQL Server base runs in server mode itself.
/// </summary>
public sealed class ObjectRightBeforeVersionTests(ApiHosts hosts) : IClassFixture<ApiHosts>
{
    /// <summary>A write without `If-Match` lacks the version the server mode requires, as `IfMatchRequirement` marks it.</summary>
    private sealed class HeaderRequired(IHttpContextAccessor http) : IVersionRequirement
    {
        public bool IsMissing => http.HttpContext is { } context && !HttpMethods.IsGet(context.Request.Method) && string.IsNullOrWhiteSpace(context.Request.Headers.IfMatch);
    }

    private static Task InServerModeAsync(ApiHost host, Func<Func<string?, ApiClient>, Task> work) => host.WithVariantAsync(services =>
    {
        services.AddHttpContextAccessor();
        services.RemoveAll<IVersionRequirement>();
        services.AddScoped<IVersionRequirement>(provider => new HeaderRequired(provider.GetRequiredService<IHttpContextAccessor>()));
    }, work);

    /// <summary>One request, sent with a version or without.</summary>
    private sealed record Request(string Name, Func<ApiClient, int?, Task<ApiResponse>> Send, int Current);

    /// <summary>
    /// The refusal of each request with a version it never had, with the current one, with others and without any: always this
    /// one, its details empty. Its whole body, to compare it with the one of another state; every request that says more is named.
    /// </summary>
    private static async Task<string> RefusedAlikeAsync(ApiClient caller, int status, string code, params Request[] requests)
    {
        var told = new List<string>();
        var bodies = new HashSet<string>(StringComparer.Ordinal);
        foreach (var request in requests)
        {
            var replies = new List<ApiResponse>();
            foreach (var version in new int?[] { 99, 0, 1, 2, 3, 4, request.Current, null })
                replies.Add(await request.Send(caller, version));
            var others = replies.Where(reply => reply.Status != status).Select(reply => $"{reply.Status} {reply.Body}").Distinct(StringComparer.Ordinal).ToList();
            if (others.Count > 0)
                told.Add($"{request.Name}: {string.Join(Environment.NewLine, others)}");
            bodies.UnionWith(replies.Where(reply => reply.Status == status).Select(reply => reply.Body));
        }
        Assert.True(told.Count == 0, string.Join(Environment.NewLine, told));
        var refused = await requests[0].Send(caller, requests[0].Current);
        Assert.Empty(refused.Refused(status, code).EnumerateObject());
        return Assert.Single(bodies);
    }

    private static Task<string> ForbiddenAsync(ApiClient caller, params Request[] requests) => RefusedAlikeAsync(caller, 403, "ACCES_REFUSE", requests);

    private static Task<string> NotFoundAsync(ApiClient caller, params Request[] requests) => RefusedAlikeAsync(caller, 404, "INTROUVABLE", requests);

    private static Request Translate(ApiProject project, string type, Guid id, int current, string? field = null) => new($"translate {type}",
        (caller, version) => caller.PutAsync($"/api/projects/{project.Id}/translations/{type}/{id}", new { field, translations = new { en = "Text" } }, version), current);

    /// <summary>Two lanes, the contributor actor of the first: he fills the sheet of Mine, never the one of Theirs, which receives the document Mine gives.</summary>
    private sealed record Scene(ApiProject Project, Guid Lane, Guid Mine, Guid Theirs, Guid Flow, Guid MyDocument, Guid TheirDocument);

    private async Task<Scene> SceneAsync(EngineKind kind)
    {
        var project = await ApiProject.CreateAsync(await hosts.OfAsync(kind));
        await StepSheets.MakeContributorActorAsync(project);
        var lane = await project.AddLaneAsync("Bureau");
        var mine = (await project.AddStepAsync(0, "Mesurer")).Id;
        var theirs = (await project.AddStepAsync(1, "Classer", lane)).Id;
        var flow = await project.AddFlowAsync(mine, theirs, "Relevé");
        using var facilitator = project.Facilitator;
        await SaveAsync(facilitator, theirs, "Ranger", "Balance", new { text = "Ouvrir le classeur", tool = "Balance" }, new { text = "Ranger la feuille" });
        var documents = new List<Guid>();
        foreach (var (giver, receiver, name) in new[] { (mine, theirs, "Relevé signé"), (theirs, mine, "Bordereau") })
        {
            var document = (await facilitator.PostAsync($"/api/steps/{giver}/documents", new { direction = "output", name })).Ok()
                .GetProperty("outputs")[0].GetProperty("document").GetProperty("id").GetGuid();
            (await facilitator.PutAsync($"/api/steps/{receiver}/uses/{document}", new { pain_point = $"{name} en retard", action = "Prévenir" }, 0)).Ok();
            documents.Add(document);
        }
        return new Scene(project, lane, mine, theirs, flow, documents[0], documents[1]);
    }

    private static async Task SaveAsync(ApiClient facilitator, Guid step, string purpose, string tools, params object[] procedure) =>
        (await facilitator.PutAsync($"/api/steps/{step}/sheet", new { fields = new { purpose = new { value = purpose }, tools = new { value = tools } }, procedure },
            await StepSheets.ReadVersionAsync(facilitator, step))).Ok();

    private static async Task<JsonElement> SheetAsync(ApiClient caller, Guid step) => (await caller.GetAsync($"/api/steps/{step}/sheet")).Ok();

    [Theory]
    [MemberData(nameof(Engines.All), MemberType = typeof(Engines))]
    public async Task The_translation_of_a_sheet_of_another_is_refused_alike_with_and_without_a_private_draft(EngineKind kind)
    {
        var scene = await SceneAsync(kind);
        using var facilitator = scene.Project.Facilitator;
        (await facilitator.PostAsync($"/api/steps/{scene.Theirs}/sheet/validate", null, await StepSheets.ReadVersionAsync(facilitator, scene.Theirs))).Ok();
        var validated = await SheetAsync(facilitator, scene.Theirs);
        var sheet = validated.GetProperty("sheet_id").GetGuid();
        var lines = validated.GetProperty("content").GetProperty("procedure").EnumerateArray().Select(line => line.GetProperty("id").GetGuid()).ToList();
        var tool = validated.GetProperty("cited_tools")[0];
        Request[] Requests(int current) =>
        [
            Translate(scene.Project, "sheet", sheet, current, "purpose"), Translate(scene.Project, "operation", lines[0], current), Translate(scene.Project, "operation", lines[1], current),
            Translate(scene.Project, "tool", tool.GetProperty("id").GetGuid(), tool.GetProperty("version").GetInt32()),
        ];
        await InServerModeAsync(scene.Project.Host, async clients =>
        {
            using var contributor = clients(Logins.Contributor);
            var without = await ForbiddenAsync(contributor, Requests(validated.GetProperty("version").GetInt32()));

            // The facilitator starts a draft: he rewrites the purpose, takes the second line away, cites another tool. Nothing of it is told.
            await SaveAsync(facilitator, scene.Theirs, "Ranger par date", "Trieuse", new { id = lines[0], text = "Ouvrir le classeur", tool = "Trieuse" });
            var draft = await SheetAsync(facilitator, scene.Theirs);
            Assert.Single(draft.GetProperty("content").GetProperty("procedure").EnumerateArray());
            Assert.Equal(without, await ForbiddenAsync(contributor, [.. Requests(draft.GetProperty("version").GetInt32()),
                Translate(scene.Project, "tool", draft.GetProperty("cited_tools")[0].GetProperty("id").GetGuid(), 1),
                // An identifier that names nothing is refused as the line the draft took away: the refusal never tells one from the other.
                Translate(scene.Project, "operation", Guid.NewGuid(), 1), Translate(scene.Project, "sheet", Guid.NewGuid(), 1)]));
        });
    }

    [Theory]
    [MemberData(nameof(Engines.All), MemberType = typeof(Engines))]
    public async Task The_translation_of_a_label_a_document_or_a_pain_point_of_another_is_refused_before_its_version(EngineKind kind)
    {
        var scene = await SceneAsync(kind);
        var project = scene.Project;
        using var facilitator = project.Facilitator;
        var map = await project.MapAsync();
        var point = (await SheetAsync(facilitator, scene.Theirs)).GetProperty("pain_points").EnumerateArray()
            .Single(found => found.GetProperty("description").GetString() == "Relevé signé en retard");
        Request[] requests =
        [
            Translate(project, "project", project.Id, await project.ProjectVersionAsync()), Translate(project, "map", project.RootMapId, map.GetProperty("version").GetInt32()),
            Translate(project, "lane", scene.Lane, await project.LaneVersionAsync(scene.Lane)), Translate(project, "step", scene.Mine, await project.StepVersionAsync(scene.Mine)),
            Translate(project, "flow", scene.Flow, await project.FlowVersionAsync(scene.Flow)), Translate(project, "summary", project.RootMapId, 1),
            Translate(project, "document", scene.TheirDocument, await project.DocumentVersionAsync(scene.Theirs, scene.TheirDocument)),
            Translate(project, "pain_point", point.GetProperty("id").GetGuid(), point.GetProperty("version").GetInt32(), "description"),
        ];
        await InServerModeAsync(project.Host, async clients =>
        {
            using var contributor = clients(Logins.Contributor);
            await ForbiddenAsync(contributor, requests);
            // An identifier that names nothing, among what every member reads, is not found, whatever the version.
            await NotFoundAsync(contributor, [.. new[] { "document", "pain_point", "note" }.Select(type => Translate(project, type, Guid.NewGuid(), 1))]);

            // Whoever has the right is then held to the version: required, then the current one.
            using var animator = clients(Logins.Facilitator);
            var mine = Translate(project, "document", scene.MyDocument, await project.DocumentVersionAsync(scene.Mine, scene.MyDocument));
            foreach (var caller in new[] { contributor, animator })
            {
                (await mine.Send(caller, null)).Refused(428, "VERSION_REQUISE");
                (await mine.Send(caller, 99)).Refused(409, "CONFLIT_VERSION");
                (await mine.Send(caller, mine.Current)).Ok();
            }
        });
    }

    [Theory]
    [MemberData(nameof(Engines.All), MemberType = typeof(Engines))]
    public async Task Every_gesture_on_the_note_of_another_is_refused_before_its_version(EngineKind kind)
    {
        var project = await ApiProject.CreateAsync(await hosts.OfAsync(kind));
        using var facilitator = project.Facilitator;
        using var owner = project.Contributor;
        var note = await project.AddNoteAsync(facilitator, "De l’animateur");
        (await facilitator.PatchAsync($"/api/notes/{note}", new { text = "De l’animateur, relu" }, await project.NoteVersionAsync(note))).Ok();
        var current = await project.NoteVersionAsync(note);
        var step = (await project.AddStepAsync(0, "Accueillir")).Id;
        Request Change(string name, object body) => new(name, (caller, version) => caller.PatchAsync($"/api/notes/{note}", body, version), current);
        Request[] requests =
        [
            Change("text", new { text = "Réécrite" }), Change("nothing", new { }), Change("offset", new { offset_x = 1, offset_y = 1 }), Change("anchor", new { step_id = step }),
            new("delete", (caller, version) => caller.DeleteAsync($"/api/notes/{note}", version), current),
            new("mark", (caller, version) => caller.DeleteAsync($"/api/notes/{note}/review-mark", version), current),
            Translate(project, "note", note, current),
        ];
        var before = (await project.NoteAsync(note)).GetRawText();
        await InServerModeAsync(project.Host, async clients =>
        {
            using var contributor = clients(Logins.Contributor);
            await ForbiddenAsync(contributor, requests);
            Assert.Equal(before, (await project.NoteAsync(note)).GetRawText());

            // On his own note the version is required, then checked; moving it stays refused, whatever the version.
            var mine = await project.AddNoteAsync(owner, "Du contributeur");
            await ForbiddenAsync(contributor, new Request("move mine", (caller, version) => caller.PatchAsync($"/api/notes/{mine}", new { text = "Relu", offset_x = 1, offset_y = 1 }, version), 1));
            (await contributor.PatchAsync($"/api/notes/{mine}", new { text = "Relu" })).Refused(428, "VERSION_REQUISE");
            (await contributor.PatchAsync($"/api/notes/{mine}", new { text = "Relu" }, 99)).Refused(409, "CONFLIT_VERSION");
            (await contributor.PatchAsync($"/api/notes/{mine}", new { }, 1)).Ok();
            (await contributor.PatchAsync($"/api/notes/{mine}", new { text = "Relu" }, 1)).Ok();
        });
    }

    [Theory]
    [MemberData(nameof(Engines.All), MemberType = typeof(Engines))]
    public async Task What_is_in_the_trash_is_not_found_whatever_the_version(EngineKind kind)
    {
        var scene = await SceneAsync(kind);
        var project = scene.Project;
        using var facilitator = project.Facilitator;
        var sheet = (await SheetAsync(facilitator, scene.Theirs)).GetProperty("sheet_id").GetGuid();
        var note = await project.AddNoteAsync(facilitator, "Au crayon", scene.Theirs);
        (await facilitator.DeleteAsync($"/api/steps/{scene.Theirs}", await project.StepVersionAsync(scene.Theirs))).Ok();
        await InServerModeAsync(project.Host, async clients =>
        {
            using var animator = clients(Logins.Facilitator);
            await NotFoundAsync(animator,
            [
                .. new[] { ("step", scene.Theirs), ("flow", scene.Flow), ("sheet", sheet), ("document", scene.TheirDocument), ("note", note) }
                    .Select(text => Translate(project, text.Item1, text.Item2, 1)),
                new Request("change", (caller, version) => caller.PatchAsync($"/api/notes/{note}", new { text = "Relu" }, version), 1),
                new Request("delete", (caller, version) => caller.DeleteAsync($"/api/notes/{note}", version), 1),
                new Request("mark", (caller, version) => caller.DeleteAsync($"/api/notes/{note}/review-mark", version), 1),
                new Request("rank", (caller, version) => caller.PutAsync($"/api/notes/{note}/rank", new { position = 0 }, version), 1),
            ]);
        });
    }

    /// <summary>
    /// The step that gives a document is in the trash, the one that receives it is not: the pain point raised on the first
    /// is no longer there for the core, so its status is not found on the second, whatever the version (independent review
    /// of the majors of the routes, m-MR-1).
    /// </summary>
    [Theory]
    [MemberData(nameof(Engines.All), MemberType = typeof(Engines))]
    public async Task The_status_of_a_pain_point_whose_giving_step_is_in_the_trash_is_not_found_whatever_the_version(EngineKind kind)
    {
        var scene = await SceneAsync(kind);
        using var facilitator = scene.Project.Facilitator;
        var point = (await SheetAsync(facilitator, scene.Theirs)).GetProperty("pain_points").EnumerateArray()
            .Single(found => found.GetProperty("description").GetString() == "Relevé signé en retard");
        (await facilitator.DeleteAsync($"/api/steps/{scene.Mine}", await scene.Project.StepVersionAsync(scene.Mine))).Ok();
        await InServerModeAsync(scene.Project.Host, async clients =>
        {
            using var animator = clients(Logins.Facilitator);
            await NotFoundAsync(animator, new Request("status", (caller, version) =>
                caller.PutAsync($"/api/steps/{scene.Theirs}/pain-points/{point.GetProperty("id").GetGuid()}/status", new { status = "implemented" }, version),
                point.GetProperty("version").GetInt32()));
        });
    }

    /// <summary>
    /// The same order on the documents: the right to fill the step of the route says nothing of a document or of a pain point of
    /// another step, named by the second identifier of the route, whose version came first.
    /// </summary>
    [Theory]
    [MemberData(nameof(Engines.All), MemberType = typeof(Engines))]
    public async Task A_document_or_a_pain_point_of_another_step_is_not_found_before_its_version(EngineKind kind)
    {
        var scene = await SceneAsync(kind);
        using var facilitator = scene.Project.Facilitator;
        var version = await scene.Project.DocumentVersionAsync(scene.Theirs, scene.TheirDocument);
        var point = (await SheetAsync(facilitator, scene.Theirs)).GetProperty("pain_points").EnumerateArray()
            .Single(found => found.GetProperty("description").GetString() == "Relevé signé en retard").GetProperty("id").GetGuid();
        var document = $"/api/steps/{scene.Mine}/documents/{scene.TheirDocument}";
        Request[] requests =
        [
            new("change", (caller, read) => caller.PutAsync(document, new { name = "Bordereau relu" }, read), version),
            new("delete", (caller, read) => caller.DeleteAsync(document, read), version),
            new("status", (caller, read) => caller.PutAsync($"/api/steps/{scene.Mine}/pain-points/{point}/status", new { status = "implemented" }, read), 1),
        ];
        await InServerModeAsync(scene.Project.Host, async clients =>
        {
            using var contributor = clients(Logins.Contributor);
            await NotFoundAsync(contributor, requests);
        });
    }
}
