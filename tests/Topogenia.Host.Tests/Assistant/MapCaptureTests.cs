// MapCaptureTests.cs
// The photo of a whiteboard read for the detail of a step, through the whole host on both databases (3.7, lot B): the state of the way for a map with the classification of its project, the right of the facilitator judged before the photos are read, the map and the step judged before anything is sent, the request that asks for no project code, the stream and the audit that name the project; the capture of a new project left as it was.

using System.Net.Http.Headers;
using System.Text;
using System.Text.Json;
using Microsoft.Extensions.DependencyInjection;
using Topogenia.Application.Assistant;
using Topogenia.Application.Audit;
using Topogenia.Application.Ports;
using Topogenia.Assistant;
using Topogenia.Host.Tests.Api;
using Topogenia.Host.Tests.Infrastructure;
using Topogenia.Host.Tests.Steps;
using Topogenia.Persistence.Tests.Infrastructure;

namespace Topogenia.Host.Tests.Assistant;

public sealed class MapCaptureTests(ApiHosts hosts) : IClassFixture<ApiHosts>
{
    /// <summary>What a model answers to the prompt of the capture: a text the host gives back without reading it.</summary>
    private const string Written = "Voici le fichier.\n```json\n{\"format\":\"topogenia\",\"version\":\"1.7\"}\n```";

    private const string OnePhoto = "Voici la photo du tableau blanc. Applique la consigne et réponds uniquement par le fichier .pmap, en JSON.";

    private const string TwoPhotos = "Voici 2 photos du même tableau blanc, dans leur ordre. Applique la consigne et réponds uniquement par le fichier .pmap, en JSON.";

    private const string NoCode = " N'écris pas project.code.";

    /// <summary>A whole JPEG as the page writes one: its dimensions in its header, a colour profile, nothing else.</summary>
    private static readonly byte[] Jpeg = CapturePhotos.Jpeg(2048, 1536, before: CapturePhotos.Profile());

    private static readonly byte[] Png = CapturePhotos.Png(800, 600);

    private static string Route(Guid mapId) => $"/api/maps/{mapId}/assistant/capture";

    private static object Photo(string name, byte[] content) => new { name, data = Convert.ToBase64String(content) };

    private static object Ask(Guid stepId, params object[] files) => new { step_id = stepId, files };

    private static object One(Guid stepId) => Ask(stepId, Photo("tableau.jpg", Jpeg));

    private static TestConnector Anthropic(ApiHost host) =>
        host.Services.GetServices<IAssistantConnector>().OfType<TestConnector>().Single(item => item.Kind == AssistantConnector.Anthropic);

    private static async Task SetAsync(ApiHost host, object settings)
    {
        using var admin = host.As(Logins.Admin);
        var version = (await admin.GetAsync("/api/admin/assistant")).Ok().GetProperty("version").GetInt32();
        (await admin.PutAsync("/api/admin/assistant", settings, version)).Ok();
    }

    private static Task UseAnthropicAsync(ApiHost host, params string[] allowed) =>
        SetAsync(host, new { connector = "anthropic", secret = "sk-ant-test-capture-0123456789", allowed_classifications = allowed.Length == 0 ? ["internal"] : allowed });

    private static async Task ClassifyAsync(ApiProject project, string classification)
    {
        using var facilitator = project.Facilitator;
        (await facilitator.PutAsync($"/api/projects/{project.Id}/classification", new { classification }, await project.ProjectVersionAsync())).Ok();
    }

    /// <summary>A text of a reply, or null when the reply has none or a null there.</summary>
    private static string? Text(JsonElement reply, string name) =>
        reply.TryGetProperty(name, out var value) && value.ValueKind == JsonValueKind.String ? value.GetString() : null;

    private static List<JsonElement> Lines(ApiResponse response)
    {
        Assert.True(response.Status == 200, $"{response.Status} {response.Body}");
        return [.. response.Body.Split('\n', StringSplitOptions.RemoveEmptyEntries).Select(line => JsonDocument.Parse(line).RootElement.Clone())];
    }

    /// <summary>A body that is no JSON, announced as JSON: whoever may not send photos is refused before it is read.</summary>
    private static async Task<ApiResponse> UnreadableAsync(ApiClient caller, string url)
    {
        using var content = new StringContent("{ \"files\": [ pas du JSON", Encoding.UTF8);
        content.Headers.ContentType = new MediaTypeHeaderValue("application/json");
        return await caller.SendContentAsync(HttpMethod.Post, url, content, null);
    }

    /// <summary>The state of the way as the tests compare it: open or not, why not, the classification named.</summary>
    private static (bool Available, string? Reason, string? Classification) StateOf(JsonElement state) =>
        (state.GetProperty("available").GetBoolean(), Text(state, "reason"), Text(state, "classification"));

    [Theory]
    [MemberData(nameof(Engines.All), MemberType = typeof(Engines))]
    public async Task The_state_of_a_map_names_the_classification_of_its_project_and_closes_the_way_when_it_is_not_allowed(EngineKind kind)
    {
        var host = await hosts.OfAsync(kind);
        var project = await ApiProject.CreateAsync(host);
        using var facilitator = project.Facilitator;
        await UseAnthropicAsync(host);
        var open = (await facilitator.GetAsync(Route(project.RootMapId))).Ok();
        Assert.Equal((true, null, "internal"), StateOf(open));
        Assert.Equal(("anthropic", "claude-opus-5-5", 4, 7L * 1024 * 1024, 20L * 1024 * 1024, 64000),
            (open.GetProperty("connector").GetString(), open.GetProperty("model").GetString(), open.GetProperty("max_images").GetInt32(),
                open.GetProperty("image_bytes").GetInt64(), open.GetProperty("total_bytes").GetInt64(), open.GetProperty("max_output_tokens").GetInt32()));
        // The host of the tests on SQL Server runs in server mode, the one on SQLite in desktop mode.
        Assert.Equal(kind == EngineKind.SqlServer, open.GetProperty("via_server").GetBoolean());
        Assert.Equal(["available", "classification", "connector", "image_bytes", "max_images", "max_output_tokens", "model", "reason", "region", "total_bytes", "via_server"],
            open.EnumerateObject().Select(property => property.Name).Order(StringComparer.Ordinal));

        // The project becomes confidential: the settings admit the internal projects only, the way closes and says which level it judged.
        await ClassifyAsync(project, "confidential");
        Assert.Equal((false, "classification_refused", "confidential"), StateOf((await facilitator.GetAsync(Route(project.RootMapId))).Ok()));
        await UseAnthropicAsync(host, "internal", "confidential");
        Assert.Equal((true, null, "confidential"), StateOf((await facilitator.GetAsync(Route(project.RootMapId))).Ok()));
        // Internal alone refused would close the capture of a new project, never the one of a confidential project that is admitted.
        await UseAnthropicAsync(host, "confidential");
        Assert.Equal((true, null, "confidential"), StateOf((await facilitator.GetAsync(Route(project.RootMapId))).Ok()));
        // The provider comes before the classification, which is named all the same.
        await SetAsync(host, new { connector = "copy_paste" });
        Assert.Equal((false, "no_provider", "confidential"), StateOf((await facilitator.GetAsync(Route(project.RootMapId))).Ok()));
        await SetAsync(host, new { connector = "ollama", model = "llama3.1:8b", allowed_classifications = new[] { "internal" } });
        Assert.Equal((false, "no_images", "confidential"), StateOf((await facilitator.GetAsync(Route(project.RootMapId))).Ok()));
    }

    [Theory]
    [MemberData(nameof(Engines.All), MemberType = typeof(Engines))]
    public async Task A_facilitator_who_is_not_an_administrator_reads_a_photo_and_is_told_no_cost(EngineKind kind)
    {
        var host = await hosts.OfAsync(kind);
        var project = await ApiProject.CreateAsync(host);
        var step = (await project.AddStepAsync(0, "Vérifier le dossier")).Id;
        await UseAnthropicAsync(host);
        var connector = Anthropic(host);
        using var facilitator = project.Facilitator;
        using var admin = project.Admin;
        Assert.False((await facilitator.GetAsync("/api/me")).Ok().GetProperty("is_admin").GetBoolean());

        connector.Next(Written);
        var lines = Lines(await facilitator.PostAsync(Route(project.RootMapId), One(step)));
        Assert.Equal("started", lines[0].GetProperty("type").GetString());
        Assert.Contains(lines, line => line.GetProperty("type").GetString() == "progress");
        var reply = lines[^1];
        Assert.Equal(("reply", Written), (reply.GetProperty("type").GetString(), reply.GetProperty("raw_text").GetString()));
        Assert.Single(lines, line => line.GetProperty("type").GetString() is "reply" or "failure");
        // The cost is the administrator's: the facilitator is told none, the administrator the tokens.
        Assert.False(reply.TryGetProperty("cost", out var cost) && cost.ValueKind != JsonValueKind.Null, reply.GetRawText());

        connector.Next(Written);
        var told = Lines(await admin.PostAsync(Route(project.RootMapId), One(step)))[^1];
        Assert.Equal(80000, told.GetProperty("cost").GetProperty("cache_write_tokens").GetInt32());
    }

    [Theory]
    [MemberData(nameof(Engines.All), MemberType = typeof(Engines))]
    public async Task A_contributor_and_a_reader_are_refused_before_the_photos_are_read_and_a_stranger_finds_nothing(EngineKind kind)
    {
        var host = await hosts.OfAsync(kind);
        var project = await ApiProject.CreateAsync(host);
        var step = (await project.AddStepAsync(0, "Vérifier le dossier")).Id;
        await UseAnthropicAsync(host);
        var connector = Anthropic(host);
        var before = connector.Prompts.Count;
        var route = Route(project.RootMapId);
        using var facilitator = project.Facilitator;
        using var contributor = project.Contributor;
        using var reader = project.Reader;
        using var stranger = project.Stranger;

        (await contributor.GetAsync(route)).Refused(403, "ACCES_REFUSE");
        (await reader.GetAsync(route)).Refused(403, "ACCES_REFUSE");
        (await stranger.GetAsync(route)).Refused(404, "INTROUVABLE");
        (await contributor.PostAsync(route, One(step))).Refused(403, "ACCES_REFUSE");
        (await reader.PostAsync(route, One(step))).Refused(403, "ACCES_REFUSE");
        (await stranger.PostAsync(route, One(step))).Refused(404, "INTROUVABLE");
        // The right comes before the body: a body nobody can read is refused for its sender, and for what it is only to who may send it.
        (await UnreadableAsync(contributor, route)).Refused(403, "ACCES_REFUSE");
        (await UnreadableAsync(reader, route)).Refused(403, "ACCES_REFUSE");
        (await UnreadableAsync(stranger, route)).Refused(404, "INTROUVABLE");
        (await UnreadableAsync(facilitator, route)).Refused(400, "REQUETE_INVALIDE");
        Assert.Equal(before, connector.Prompts.Count);
    }

    [Theory]
    [MemberData(nameof(Engines.All), MemberType = typeof(Engines))]
    public async Task A_map_in_the_trash_is_not_found_and_nothing_is_sent(EngineKind kind)
    {
        var host = await hosts.OfAsync(kind);
        var project = await ApiProject.CreateAsync(host);
        var step = (await project.AddStepAsync(0, "Vérifier le dossier")).Id;
        var (detail, _) = await project.DetailAsync(step);
        await UseAnthropicAsync(host);
        var connector = Anthropic(host);
        using var facilitator = project.Facilitator;
        Assert.Equal((true, null, "internal"), StateOf((await facilitator.GetAsync(Route(detail))).Ok()));
        var version = (await project.MapAsync(detail)).GetProperty("version").GetInt32();
        (await facilitator.DeleteAsync($"/api/maps/{detail}", version)).Ok();
        var before = connector.Prompts.Count;

        (await facilitator.GetAsync(Route(detail))).Refused(404, "INTROUVABLE");
        (await facilitator.PostAsync(Route(detail), One(step))).Refused(404, "INTROUVABLE");
        (await facilitator.GetAsync(Route(Guid.NewGuid()))).Refused(404, "INTROUVABLE");
        (await facilitator.PostAsync(Route(Guid.NewGuid()), One(step))).Refused(404, "INTROUVABLE");
        Assert.Equal(before, connector.Prompts.Count);
    }

    /// <summary>A file of <paramref name="levels"/> levels, one step a level, each but the last detailed by the next.</summary>
    private static string Nested(int levels, int level = 1) => level >= levels
        ? $$"""{ "lanes": [{ "id": "l{{level}}", "name": "X" }], "steps": [{ "id": "s{{level}}", "lane": "l{{level}}", "label": "Niveau {{level}}" }] }"""
        : $$"""{ "lanes": [{ "id": "l{{level}}", "name": "X" }], "steps": [{ "id": "s{{level}}", "lane": "l{{level}}", "label": "Niveau {{level}}", "sub_map": {{Nested(levels, level + 1)}} }] }""";

    /// <summary>The file inserted under a new step of the root map; gives the step.</summary>
    private static async Task<Guid> InsertedAsync(ApiProject project, ApiClient facilitator, string content, int column)
    {
        var preview = (await facilitator.PostAsync($"/api/maps/{project.RootMapId}/insert-pmap/preview", new { content })).Ok();
        return (await facilitator.PostAsync($"/api/maps/{project.RootMapId}/insert-pmap", new { content, lane_id = project.FirstLaneId, column, label = "Inséré" },
            preview.GetProperty("structure_version").GetInt32())).Ok().GetProperty("id").GetGuid();
    }

    /// <summary>The maps under a step, from its detail down, each with its only step.</summary>
    private static async Task<List<(Guid Map, Guid Step)>> LevelsAsync(ApiProject project, Guid stepId)
    {
        var levels = new List<(Guid, Guid)>();
        Guid? next = StructureCalls.StepOf(await project.MapAsync(), stepId).GetProperty("sub_map_id").GetGuid();
        while (next is { } mapId)
        {
            var only = (await project.MapAsync(mapId)).GetProperty("steps")[0];
            levels.Add((mapId, only.GetProperty("id").GetGuid()));
            next = only.TryGetProperty("sub_map_id", out var below) && below.ValueKind == JsonValueKind.String ? below.GetGuid() : null;
        }
        return levels;
    }

    [Theory]
    [MemberData(nameof(Engines.All), MemberType = typeof(Engines))]
    public async Task The_step_is_judged_before_anything_is_sent(EngineKind kind)
    {
        var host = await hosts.OfAsync(kind);
        var project = await ApiProject.CreateAsync(host);
        using var facilitator = project.Facilitator;
        var plain = (await project.AddStepAsync(0, "Vérifier le dossier")).Id;
        var end = (await project.AddStepAsync(1, "Fin", type: "end")).Id;
        var gone = (await project.AddStepAsync(2, "Abandonné")).Id;
        (await facilitator.DeleteAsync($"/api/steps/{gone}", await project.StepVersionAsync(gone))).Ok();
        // Eleven levels under a step of the root map: the last one is the twelfth of the project.
        var deep = await InsertedAsync(project, facilitator, $$"""{ "format": "topogenia", "version": "1.1", "project": { "name": "Profond" }, "map": {{Nested(11)}} }""", 3);
        var levels = await LevelsAsync(project, deep);
        Assert.Equal(11, levels.Count);
        Assert.Equal(12, (await project.MapAsync(levels[^1].Map)).GetProperty("depth").GetInt32());
        // A detail of two levels whose lower one is being brought up: a frame open under the detail of the step.
        var framed = await InsertedAsync(project, facilitator,
            $$"""{ "format": "topogenia", "version": "1.1", "project": { "name": "Remonté" }, "map": { "lanes": [{ "id": "c", "name": "X" }], "steps": [{ "id": "a", "lane": "c", "label": "Avant", "column": 0 }, { "id": "m", "lane": "c", "label": "Macro", "column": 1, "sub_map": {{Nested(1)}} }], "flows": [{ "source": "a", "target": "m" }] } }""", 4);
        var framedDetail = StructureCalls.StepOf(await project.MapAsync(), framed).GetProperty("sub_map_id").GetGuid();
        var macro = (await project.MapAsync(framedDetail)).GetProperty("steps").EnumerateArray().Single(step => step.GetProperty("label").GetString() == "Macro");
        (await facilitator.PostAsync($"/api/steps/{macro.GetProperty("id").GetGuid()}/dissolve", null, macro.GetProperty("version").GetInt32())).Ok();

        var root = Route(project.RootMapId);
        foreach (var provider in new[] { true, false })
        {
            // Without a provider the step is judged all the same, and first.
            if (provider)
                await UseAnthropicAsync(host);
            else
                await SetAsync(host, new { connector = "copy_paste" });
            var connector = Anthropic(host);
            var before = connector.Prompts.Count;
            Assert.Equal("step_id", (await facilitator.PostAsync(root, new { files = new[] { Photo("tableau.jpg", Jpeg) } })).Refused(400, "CHAMP_OBLIGATOIRE").Field());
            // A step of another map, which is not the one the map details either; a step unknown; a step deleted.
            (await facilitator.PostAsync(root, One(levels[0].Step))).Refused(404, "INTROUVABLE");
            (await facilitator.PostAsync(Route(levels[1].Map), One(plain))).Refused(404, "INTROUVABLE");
            (await facilitator.PostAsync(Route(levels[1].Map), One(deep))).Refused(404, "INTROUVABLE");
            (await facilitator.PostAsync(root, One(Guid.NewGuid()))).Refused(404, "INTROUVABLE");
            (await facilitator.PostAsync(root, One(gone))).Refused(404, "INTROUVABLE");
            (await facilitator.PostAsync(root, One(end))).Refused(400, "ETAPE_NON_DETAILLABLE");
            // A step of the twelfth level has no level left under it: the refusal the preview would give to a file of one level.
            var full = (await facilitator.PostAsync(Route(levels[^1].Map), One(levels[^1].Step))).Refused(400, "FICHIER_INVALIDE");
            Assert.Equal(1, full.GetProperty("count").GetInt32());
            var fault = Assert.Single(full.GetProperty("errors").EnumerateArray());
            // The message of the fault says the levels left: none.
            Assert.Equal(("map", "PMAP_PROFONDEUR", "0"), (fault.GetProperty("path").GetString(), fault.GetProperty("code").GetString(),
                string.Concat(fault.GetProperty("message").GetString()!.Where(char.IsAsciiDigit))));
            (await facilitator.PostAsync(root, One(framed))).Refused(409, "REMONTEE_EN_COURS_DESSOUS");
            // The step is judged before the photos: a step refused with no photo is refused for itself.
            (await facilitator.PostAsync(root, Ask(end))).Refused(400, "ETAPE_NON_DETAILLABLE");
            Assert.Equal(before, connector.Prompts.Count);
        }

        // What is not refused: a step of the map, the step the map details, and the step that the twelfth level details (its map has one level left).
        await UseAnthropicAsync(host);
        var sent = Anthropic(host);
        var count = sent.Prompts.Count;
        Assert.Equal("files", (await facilitator.PostAsync(root, Ask(plain))).Refused(400, "CHAMP_OBLIGATOIRE").Field());
        Assert.Equal("files.data", (await facilitator.PostAsync(root, Ask(plain, new { name = "tableau.jpg", data = "pas du base64 !" }))).Refused(400, "VALEUR_INVALIDE").Field());
        Assert.Equal(count, sent.Prompts.Count);
        foreach (var (map, step) in new[] { (project.RootMapId, plain), (levels[0].Map, deep), (levels[^1].Map, levels[^2].Step) })
        {
            sent.Next(Written);
            Assert.Equal("reply", Lines(await facilitator.PostAsync(Route(map), One(step)))[^1].GetProperty("type").GetString());
        }
        Assert.Equal(count + 3, sent.Prompts.Count);
    }

    [Theory]
    [MemberData(nameof(Engines.All), MemberType = typeof(Engines))]
    public async Task A_capture_on_a_map_asks_the_model_not_to_write_a_project_code_and_sends_the_prompt_of_the_host_unchanged(EngineKind kind)
    {
        var host = await hosts.OfAsync(kind);
        var project = await ApiProject.CreateAsync(host);
        var step = (await project.AddStepAsync(0, "Vérifier le dossier")).Id;
        await UseAnthropicAsync(host);
        var connector = Anthropic(host);
        using var facilitator = project.Facilitator;
        using var admin = project.Admin;

        connector.Next(Written);
        Lines(await facilitator.PostAsync(Route(project.RootMapId), One(step)));
        var one = connector.Prompts[^1];
        Assert.Equal(OnePhoto + NoCode, one.Request);
        connector.Next(Written);
        Lines(await facilitator.PostAsync(Route(project.RootMapId), Ask(step, Photo("Atelier du lundi.jpg", Jpeg), Photo("C:\\Photos\\suite.PNG", Png))));
        var two = connector.Prompts[^1];
        Assert.Equal(TwoPhotos + NoCode, two.Request);
        // The prompt is the one of the host, character for character; nothing of the map is sent with the photos.
        Assert.Equal((CaptureInstructions.PromptV7, (string?)null, (string?)null, 0), (two.RawSystem, two.Schema, two.OpenMap, two.History.Count));
        Assert.Equal(new[] { ("photo-1.jpg", "image/jpeg"), ("photo-2.png", "image/png") }, two.Attachments.Select(photo => (photo.Name, photo.MediaType)).ToArray());
        Assert.Equal(new[] { Jpeg, Png }, two.Attachments.Select(photo => photo.Content!).ToArray());
        Assert.DoesNotContain("lundi", two.Request + two.RawSystem + string.Concat(two.Attachments.Select(photo => photo.Name)), StringComparison.Ordinal);

        // The capture of a new project keeps its sentence: its file may name its project.
        connector.Next(Written);
        Lines(await admin.PostAsync("/api/assistant/capture", new { files = new[] { Photo("tableau.jpg", Jpeg) } }));
        Assert.Equal(OnePhoto, connector.Prompts[^1].Request);
        connector.Next(Written);
        Lines(await admin.PostAsync("/api/assistant/capture", new { files = new[] { Photo("tableau.jpg", Jpeg), Photo("suite.png", Png) } }));
        Assert.Equal(TwoPhotos, connector.Prompts[^1].Request);
    }

    [Theory]
    [MemberData(nameof(Engines.All), MemberType = typeof(Engines))]
    public async Task The_stream_says_the_classification_of_the_project_and_the_audit_names_the_project_without_text_nor_image(EngineKind kind)
    {
        var host = await hosts.OfAsync(kind);
        var project = await ApiProject.CreateAsync(host);
        var step = (await project.AddStepAsync(0, "Vérifier le dossier")).Id;
        var (detail, _) = await project.DetailAsync(step);
        await ClassifyAsync(project, "confidential");
        var connector = Anthropic(host);
        using var facilitator = project.Facilitator;
        using var admin = project.Admin;

        // A confidential project is never sent under the rule of an internal one.
        await UseAnthropicAsync(host, "internal");
        var before = connector.Prompts.Count;
        var refused = (await facilitator.PostAsync(Route(detail), One(step))).Refused(403, "IA_CLASSIFICATION_REFUSEE");
        Assert.Equal("confidential", refused.GetProperty("classification").GetString());
        Assert.Equal(before, connector.Prompts.Count);
        Assert.Empty((await admin.GetAsync($"/api/admin/audit?project_id={project.Id}&kind={AuditKinds.AssistantExchanged}")).Ok().EnumerateArray());

        await UseAnthropicAsync(host, "internal", "confidential");
        connector.Next(Written);
        var lines = Lines(await facilitator.PostAsync(Route(detail), One(step)));
        var destination = lines[0].GetProperty("destination");
        Assert.Equal(("started", "anthropic", "confidential", "map", "Vérifier le dossier"), (lines[0].GetProperty("type").GetString(),
            destination.GetProperty("connector").GetString(), destination.GetProperty("classification").GetString(), destination.GetProperty("scope").GetString(),
            destination.GetProperty("map_name").GetString()));
        Assert.Equal(Written, lines[^1].GetProperty("raw_text").GetString());

        // One event, on the project: who, the connector, the tokens, the number of photos; no text, no image, no name of a file.
        var audited = Assert.Single((await admin.GetAsync($"/api/admin/audit?project_id={project.Id}&kind={AuditKinds.AssistantExchanged}")).Ok().EnumerateArray());
        Assert.Equal(project.Id, audited.GetProperty("project_id").GetGuid());
        var details = audited.GetProperty("details").GetString()!;
        Assert.Contains("\"intent\":\"capture\"", details, StringComparison.Ordinal);
        Assert.Contains("\"scope\":\"map\"", details, StringComparison.Ordinal);
        Assert.Contains("\"succeeded\":true", details, StringComparison.Ordinal);
        Assert.Contains("\"files\":1,\"file_kinds\":[\"image\"]", details, StringComparison.Ordinal);
        Assert.DoesNotContain("topogenia", details, StringComparison.Ordinal);
        Assert.DoesNotContain("tableau", details, StringComparison.Ordinal);
        Assert.DoesNotContain(Convert.ToBase64String(Jpeg)[..40], details, StringComparison.Ordinal);
    }

    [Theory]
    [MemberData(nameof(Engines.All), MemberType = typeof(Engines))]
    public async Task The_capture_of_a_new_project_is_unchanged(EngineKind kind)
    {
        const string NewProject = "/api/assistant/capture";
        var host = await hosts.OfAsync(kind);
        var project = await ApiProject.CreateAsync(host);
        await ClassifyAsync(project, "confidential");
        var connector = Anthropic(host);
        using var facilitator = project.Facilitator;
        using var admin = project.Admin;
        var one = new { files = new[] { Photo("tableau.jpg", Jpeg) } };

        // The administrator's alone, the state of the way included: a facilitator of a project has no right on a project yet to create.
        await UseAnthropicAsync(host);
        (await facilitator.GetAsync(NewProject)).Refused(403, "ACCES_REFUSE");
        (await facilitator.PostAsync(NewProject, one)).Refused(403, "ACCES_REFUSE");
        var open = (await admin.GetAsync(NewProject)).Ok();
        // No project, no classification named: the page says Internal by itself.
        Assert.Equal((true, null, null), StateOf(open));
        Assert.Equal(["available", "classification", "connector", "image_bytes", "max_images", "max_output_tokens", "model", "reason", "region", "total_bytes", "via_server"],
            open.EnumerateObject().Select(property => property.Name).Order(StringComparer.Ordinal));
        Assert.Equal(JsonValueKind.Null, open.GetProperty("classification").ValueKind);
        connector.Next(Written);
        var lines = Lines(await admin.PostAsync(NewProject, one));
        Assert.Equal(("new_project", "internal"), (lines[0].GetProperty("destination").GetProperty("scope").GetString(),
            lines[0].GetProperty("destination").GetProperty("classification").GetString()));
        Assert.Equal(AssistantScope.NewProject, connector.Prompts[^1].Scope);

        // A new project is judged Internal, whatever the projects of the base are.
        await UseAnthropicAsync(host, "confidential");
        Assert.Equal((false, "classification_refused", null), StateOf((await admin.GetAsync(NewProject)).Ok()));
        var before = connector.Prompts.Count;
        Assert.Equal("internal", (await admin.PostAsync(NewProject, one)).Refused(403, "IA_CLASSIFICATION_REFUSEE").GetProperty("classification").GetString());
        // On the old route the content is decoded first, as it was.
        await SetAsync(host, new { connector = "copy_paste" });
        (await admin.PostAsync(NewProject, new { files = new[] { new { name = "tableau.jpg", data = "pas du base64 !" } } })).Refused(400, "VALEUR_INVALIDE");
        (await admin.PostAsync(NewProject, one)).Refused(400, "IA_INDISPONIBLE");
        Assert.Equal(before, connector.Prompts.Count);
    }
}
