// PmapRoutesTests.cs
// The .pmap routes through the whole host on both databases (ADR 054, A-1.2-15 to 22): opening, faults in two languages, limit, copy and the name of its download, duplication.

using System.Net.Http.Headers;
using System.Text.Json;
using Topogenia.Host.Api.Exchange;
using Topogenia.Host.Tests.Infrastructure;
using Topogenia.Host.Tests.Steps;
using Topogenia.Persistence.Tests.Infrastructure;

namespace Topogenia.Host.Tests.Exchange;

public sealed class PmapRoutesTests(ApiHosts hosts) : IClassFixture<ApiHosts>
{
    private async Task<ApiProject> ProjectAsync(EngineKind kind) => await ApiProject.CreateAsync(await hosts.OfAsync(kind));

    private static async Task<JsonElement> OpenAsync(ApiClient admin, string content, string? code = null, string? name = null)
    {
        var reply = await admin.PostAsync("/api/projects/import-pmap", new { content, code = code ?? ApiProject.NewCode(), name });
        var opened = reply.Ok(201);
        Assert.Equal($"/api/projects/{opened.GetProperty("id").GetGuid()}", reply.Location!.OriginalString);
        return opened;
    }

    private static async Task<JsonElement> RootMapAsync(ApiClient client, JsonElement opened) =>
        (await client.GetAsync($"/api/maps/{opened.GetProperty("root_map_id").GetGuid()}")).Ok().GetProperty("map");

    [Theory]
    [MemberData(nameof(Engines.All), MemberType = typeof(Engines))]
    public async Task An_administrator_opens_a_file_with_its_sheets_as_drafts_and_gets_its_counts_and_uncertainties(EngineKind kind)
    {
        var project = await ProjectAsync(kind);
        using var admin = project.Admin;

        var opened = await OpenAsync(admin, TestPmaps.WithSheet);

        Assert.Equal((1, 2, 2, 1, 2), (opened.GetProperty("maps").GetInt32(), opened.GetProperty("lanes").GetInt32(), opened.GetProperty("steps").GetInt32(),
            opened.GetProperty("flows").GetInt32(), opened.GetProperty("sheets").GetInt32()));
        Assert.Equal(["Le délai de 8 heures est à confirmer."], opened.GetProperty("uncertainties").EnumerateArray().Select(text => text.GetString()));
        var map = await RootMapAsync(admin, opened);
        var steps = map.GetProperty("steps").EnumerateArray().ToList();
        Assert.Equal(["Saisir la demande", "Passer la commande"], steps.Select(step => step.GetProperty("label").GetString()));
        var sheet = (await admin.GetAsync($"/api/steps/{steps[0].GetProperty("id").GetGuid()}/sheet")).Ok();
        Assert.Equal("draft", sheet.GetProperty("status").GetString());
        var detail = (await admin.GetAsync($"/api/projects/{opened.GetProperty("id").GetGuid()}")).Ok();
        var member = Assert.Single(detail.GetProperty("members").EnumerateArray());
        Assert.Equal((Logins.Admin, "facilitator"), (member.GetProperty("login").GetString(), member.GetProperty("role").GetString()));
    }

    [Theory]
    [MemberData(nameof(Engines.All), MemberType = typeof(Engines))]
    public async Task A_file_with_faults_is_refused_with_each_fault_at_its_place_in_the_language_of_the_user_and_nothing_is_written(EngineKind kind)
    {
        var project = await ProjectAsync(kind);
        using var admin = project.Admin;
        var before = (await admin.GetAsync("/api/projects")).Ok().GetArrayLength();
        var faulty = TestPmaps.Minimal.Replace("\"lane\": \"c2\", \"label\": \"Passer la commande\"", "\"lane\": \"c9\", \"label\": \"Passer la commande\"",
            StringComparison.Ordinal);

        var french = await admin.SendAsync(HttpMethod.Post, "/api/projects/import-pmap", new { content = faulty, code = ApiProject.NewCode() }, null,
            ("Accept-Language", "fr-FR"));
        var english = await admin.SendAsync(HttpMethod.Post, "/api/projects/import-pmap", new { content = faulty, code = ApiProject.NewCode() }, null,
            ("Accept-Language", "en-GB"));

        var details = french.Refused(400, "FICHIER_INVALIDE");
        Assert.Equal(1, details.GetProperty("count").GetInt32());
        var fault = Assert.Single(details.GetProperty("errors").EnumerateArray());
        Assert.Equal(("map.steps[1].lane", "PMAP_COULOIR_INCONNU"), (fault.GetProperty("path").GetString(), fault.GetProperty("code").GetString()));
        Assert.Equal("Le couloir « c9 » n'existe pas dans cette carte.", fault.GetProperty("message").GetString());
        Assert.Equal("Lane \"c9\" does not exist in this map.", english.Refused(400, "FICHIER_INVALIDE").GetProperty("errors")[0].GetProperty("message").GetString());
        Assert.Equal(before, (await admin.GetAsync("/api/projects")).Ok().GetArrayLength());
    }

    [Theory]
    [MemberData(nameof(Engines.All), MemberType = typeof(Engines))]
    public async Task The_code_and_the_name_entered_win_and_a_code_in_use_is_refused(EngineKind kind)
    {
        var project = await ProjectAsync(kind);
        using var admin = project.Admin;
        var code = ApiProject.NewCode();

        var opened = await OpenAsync(admin, TestPmaps.WithSheet, code, "Commandes");

        var detail = (await admin.GetAsync($"/api/projects/{opened.GetProperty("id").GetGuid()}")).Ok();
        Assert.Equal((code, "Commandes"), (detail.GetProperty("code").GetString(), detail.GetProperty("name").GetString()));
        Assert.Empty(detail.GetProperty("name_translations").EnumerateObject());
        (await admin.PostAsync("/api/projects/import-pmap", new { content = TestPmaps.Minimal, code })).Refused(409, "PROJET_CODE_EXISTANT");
        (await admin.PostAsync("/api/projects/import-pmap", new { content = TestPmaps.Minimal })).Refused(400, "PROJET_CODE_INVALIDE");
    }

    [Theory]
    [MemberData(nameof(Engines.All), MemberType = typeof(Engines))]
    public async Task An_opening_longer_than_ten_megabytes_is_refused_413_before_it_is_read_and_a_content_of_8_million_characters_400(EngineKind kind)
    {
        var project = await ProjectAsync(kind);
        using var admin = project.Admin;

        var refused = await admin.SendAsync(HttpMethod.Post, "/api/projects/import-pmap", new string(' ', (int)PmapApi.OpeningLimit + 1), null);

        Assert.Equal(10, refused.Refused(413, "REQUETE_TROP_GROSSE").GetProperty("max").GetInt32());
        // Under the limit of the body, a content beyond 8 million characters is refused as the 1.x did (FICHIER_TROP_GROS).
        var content = new string(' ', 8 * 1024 * 1024 + 1);
        Assert.Equal(8, (await admin.PostAsync("/api/projects/import-pmap", new { content })).Refused(400, "FICHIER_TROP_GROS").GetProperty("max").GetInt32());
    }

    [Theory]
    [MemberData(nameof(Engines.All), MemberType = typeof(Engines))]
    public async Task A_reader_downloads_a_copy_named_by_the_rule_of_the_export_that_opens_again_as_the_same_project(EngineKind kind)
    {
        var project = await ProjectAsync(kind);
        using var admin = project.Admin;
        var opened = await OpenAsync(admin, TestPmaps.WithSheet);
        var id = opened.GetProperty("id").GetGuid();
        var members = new object[]
        {
            new { login = Logins.Admin, role = "facilitator", is_sponsor = false },
            new { login = Logins.Reader, role = "reader", is_sponsor = false },
        };
        (await admin.PutAsync($"/api/projects/{id}/members", members, (await admin.GetAsync($"/api/projects/{id}")).Ok().GetProperty("version").GetInt32())).Ok();
        using var reader = project.Reader;

        var copy = await reader.GetAsync($"/api/projects/{id}/pmap");
        var withSheets = await reader.GetAsync($"/api/projects/{id}/pmap?with_sheets=true");

        Assert.Equal(200, copy.Status);
        Assert.StartsWith("text/plain", copy.Headers["Content-Type"], StringComparison.Ordinal);
        Assert.Matches($"filename={opened.GetProperty("code").GetString()}_Achats_\\d{{4}}-\\d{{2}}-\\d{{2}}\\.pmap", copy.Headers["Content-Disposition"]);
        Assert.DoesNotContain("\"sheet\"", copy.Body, StringComparison.Ordinal);
        // The reader sees no draft: the sheet of the first step was never validated; its output and the use stay (visible to every member).
        Assert.DoesNotContain("Exprimer le besoin", withSheets.Body, StringComparison.Ordinal);
        Assert.Contains("\"pain_point\": \"La demande arrive incomplète.\"", withSheets.Body, StringComparison.Ordinal);
        var again = await OpenAsync(admin, copy.Body);
        var first = await RootMapAsync(admin, opened);
        var second = await RootMapAsync(admin, again);
        Assert.Equal(first.GetProperty("steps").EnumerateArray().Select(step => (step.GetProperty("label").GetString(), step.GetProperty("column").GetInt32())),
            second.GetProperty("steps").EnumerateArray().Select(step => (step.GetProperty("label").GetString(), step.GetProperty("column").GetInt32())));
        (await reader.GetAsync($"/api/projects/{id}/pmap?with_sheets=oui")).Refused(400, "VALEUR_INVALIDE");
    }

    /// <summary>
    /// ADR 148, point 5: the name of a project in any writing keeps its form in the name of the copy. The header gives it
    /// in UTF-8 (`filename*`), beside a name in ASCII for the browsers of before.
    /// </summary>
    [Theory]
    [MemberData(nameof(Engines.All), MemberType = typeof(Engines))]
    public async Task The_download_header_carries_a_japanese_name_in_both_modes(EngineKind kind)
    {
        var project = await ProjectAsync(kind);
        using var admin = project.Admin;
        var opened = await OpenAsync(admin, TestPmaps.WithSheet, name: "受注・出荷");

        var copy = await admin.GetAsync($"/api/projects/{opened.GetProperty("id").GetGuid()}/pmap");

        var header = NameValueWithParametersHeaderValue.Parse(copy.Headers["Content-Disposition"]);
        var encoded = Parameter("filename*");
        Assert.StartsWith(Utf8Prefix, encoded, StringComparison.OrdinalIgnoreCase);
        Assert.Matches($"^{opened.GetProperty("code").GetString()}_受注-出荷_\\d{{4}}-\\d{{2}}-\\d{{2}}\\.pmap$", Uri.UnescapeDataString(encoded[Utf8Prefix.Length..]));
        Assert.True(Parameter("filename").All(char.IsAscii), Parameter("filename"));

        string Parameter(string name) => header.Parameters.Single(parameter => parameter.Name == name).Value ?? string.Empty;
    }

    /// <summary>The charset and the empty language that open a parameter in UTF-8 of a header (RFC 5987, `filename*`).</summary>
    private const string Utf8Prefix = "UTF-8''";

    [Theory]
    [MemberData(nameof(Engines.All), MemberType = typeof(Engines))]
    public async Task A_reader_downloads_the_copy_of_a_map_that_an_image_carries_and_that_opens_again_as_its_map_and_a_stranger_gets_nothing(EngineKind kind)
    {
        var project = await ProjectAsync(kind);
        using var admin = project.Admin;
        var opened = await OpenAsync(admin, TestPmaps.WithSheet);
        var id = opened.GetProperty("id").GetGuid();
        var members = new object[]
        {
            new { login = Logins.Admin, role = "facilitator", is_sponsor = false },
            new { login = Logins.Reader, role = "reader", is_sponsor = false },
        };
        (await admin.PutAsync($"/api/projects/{id}/members", members, (await admin.GetAsync($"/api/projects/{id}")).Ok().GetProperty("version").GetInt32())).Ok();
        using var reader = project.Reader;
        using var stranger = project.Stranger;
        var mapId = opened.GetProperty("root_map_id").GetGuid();

        var copy = await reader.GetAsync($"/api/maps/{mapId}/pmap");

        Assert.Equal(200, copy.Status);
        Assert.StartsWith("text/plain", copy.Headers["Content-Type"], StringComparison.Ordinal);
        // The sheets come as the reader sees them: never the draft of the first step, its pain point visible to every member.
        Assert.DoesNotContain("Exprimer le besoin", copy.Body, StringComparison.Ordinal);
        Assert.Contains("\"pain_point\": \"La demande arrive incomplète.\"", copy.Body, StringComparison.Ordinal);
        var again = await OpenAsync(admin, copy.Body);
        Assert.Equal((await RootMapAsync(admin, opened)).GetProperty("steps").EnumerateArray().Select(step => (step.GetProperty("label").GetString(), step.GetProperty("column").GetInt32())),
            (await RootMapAsync(admin, again)).GetProperty("steps").EnumerateArray().Select(step => (step.GetProperty("label").GetString(), step.GetProperty("column").GetInt32())));
        Assert.Contains((await stranger.GetAsync($"/api/maps/{mapId}/pmap")).Status, new[] { 403, 404 });
        (await reader.GetAsync($"/api/maps/{Guid.NewGuid()}/pmap")).Refused(404, "INTROUVABLE");
    }

    /// <summary>
    /// A project of 13 levels, each map holding a step: its copy writes 12 and says the cut by the header of the route
    /// (A-2.17-47, A-6-32), a project of fewer levels has no header; its duplication writes no file and keeps the 13 (AR-118).
    /// </summary>
    [Theory]
    [MemberData(nameof(Engines.All), MemberType = typeof(Engines))]
    public async Task The_copy_of_a_project_of_thirteen_levels_says_its_cut_and_its_duplication_keeps_every_level(EngineKind kind)
    {
        var project = await ProjectAsync(kind);
        using var admin = project.Admin;
        using var reader = project.Reader;
        var (mapId, laneId) = (project.RootMapId, project.FirstLaneId);
        for (var level = 1; level <= 12; level++)
        {
            var step = await project.AddStepAsync(0, $"Niveau {level}", laneId, mapId);
            (mapId, laneId) = await project.DetailAsync(step.Id, mapId);
        }
        var shallow = await reader.GetAsync($"/api/projects/{project.Id}/pmap");
        await project.AddStepAsync(0, "Niveau 13", laneId, mapId);

        var copy = await reader.GetAsync($"/api/projects/{project.Id}/pmap");
        var duplicated = await admin.PostAsync($"/api/projects/{project.Id}/duplicate", new { code = ApiProject.NewCode() });

        Assert.Equal(200, copy.Status);
        Assert.Equal("PMAP_PROFONDEUR_COUPEE", copy.Headers[PmapApi.WarningHeader]);
        Assert.Contains("Niveau 12", copy.Body, StringComparison.Ordinal);
        Assert.DoesNotContain("Niveau 13", copy.Body, StringComparison.Ordinal);
        Assert.False(shallow.Headers.ContainsKey(PmapApi.WarningHeader));
        Assert.Equal(13, duplicated.Ok(201).GetProperty("maps").GetInt32());
        Assert.False(duplicated.Headers.ContainsKey(PmapApi.WarningHeader));
    }

    /// <summary>
    /// The bound of a duplication is the one of the paths of the domain, 51 maps (AR-118, AR-67): a project of 51 levels
    /// is duplicated whole and without header; one level more, which the domain admits, is cut and says so by the header.
    /// </summary>
    [Theory]
    [MemberData(nameof(Engines.All), MemberType = typeof(Engines))]
    public async Task A_duplication_keeps_fifty_one_levels_and_says_its_cut_beyond(EngineKind kind)
    {
        var project = await ProjectAsync(kind);
        using var admin = project.Admin;
        var (mapId, laneId) = (project.RootMapId, project.FirstLaneId);
        Guid deepest = default;
        for (var level = 1; level <= 51; level++)
        {
            deepest = (await project.AddStepAsync(0, $"Niveau {level}", laneId, mapId)).Id;
            if (level < 51)
                (mapId, laneId) = await project.DetailAsync(deepest, mapId);
        }

        var whole = await admin.PostAsync($"/api/projects/{project.Id}/duplicate", new { code = ApiProject.NewCode() });
        (mapId, laneId) = await project.DetailAsync(deepest, mapId);
        await project.AddStepAsync(0, "Niveau 52", laneId, mapId);
        var cut = await admin.PostAsync($"/api/projects/{project.Id}/duplicate", new { code = ApiProject.NewCode() });

        Assert.Equal(51, whole.Ok(201).GetProperty("maps").GetInt32());
        Assert.False(whole.Headers.ContainsKey(PmapApi.WarningHeader));
        Assert.Equal(51, cut.Ok(201).GetProperty("maps").GetInt32());
        Assert.Equal("PMAP_PROFONDEUR_COUPEE", cut.Headers[PmapApi.WarningHeader]);
    }

    /// <summary>
    /// The copy of a map read for a .bpmn (`purpose=bpmn`) is the same text as the copy, a file to keep; read for the view
    /// in BPMN 2.0 (`purpose=view`), without any event, it holds no more than the map shows (no comment, no glossary) and
    /// names no file (audit of the copy 64, P2-03); another purpose is refused (ADR 106). Whether an event is written, and
    /// what the copy of the view leaves out, are held by the tests of the application and of the format.
    /// </summary>
    [Theory]
    [MemberData(nameof(Engines.All), MemberType = typeof(Engines))]
    public async Task The_copy_of_a_map_is_read_for_the_view_or_for_a_bpmn_and_another_purpose_is_refused(EngineKind kind)
    {
        var project = await ProjectAsync(kind);
        using var admin = project.Admin;
        var opened = await OpenAsync(admin, TestPmaps.WithComments);
        var mapId = opened.GetProperty("root_map_id").GetGuid();
        static string Body(ApiResponse reply) => reply.Body[reply.Body.IndexOf("\"project\"", StringComparison.Ordinal)..];
        static string? AttachmentOf(ApiResponse reply) => reply.Headers.TryGetValue("Content-Disposition", out var value) ? value : null;

        var copy = await admin.GetAsync($"/api/maps/{mapId}/pmap");
        var view = await admin.GetAsync($"/api/maps/{mapId}/pmap?purpose=view");
        var bpmn = await admin.GetAsync($"/api/maps/{mapId}/pmap?purpose=bpmn");

        Assert.Equal((200, 200), (view.Status, bpmn.Status));
        Assert.Equal(Body(copy), Body(bpmn));
        Assert.Contains("\"comment\"", Body(copy), StringComparison.Ordinal);
        Assert.DoesNotContain("\"comment\"", Body(view), StringComparison.Ordinal);
        Assert.StartsWith("attachment", AttachmentOf(copy), StringComparison.Ordinal);
        Assert.Null(AttachmentOf(view));
        (await admin.GetAsync($"/api/maps/{mapId}/pmap?purpose=autre")).Refused(400, "VALEUR_INVALIDE");
    }

    /// <summary>The lines of the comments of the steps, then of the flows, of a map, as `text@language` in order, one text.</summary>
    private static async Task<string> CommentsAsync(ApiClient client, Guid mapId)
    {
        static string Lines(JsonElement lines) =>
            string.Join(" | ", lines.EnumerateArray().Select(line => $"{line.GetProperty("text").GetString()}@{line.GetProperty("language").GetString()}").Order(StringComparer.Ordinal));
        return Lines((await client.GetAsync($"/api/maps/{mapId}/presentation-comments")).Ok()) + " / "
            + Lines((await client.GetAsync($"/api/maps/{mapId}/flow-presentation-comments")).Ok());
    }

    /// <summary>
    /// A file 1.5 opens with its comments, its glossary and its pain points in their status (ADR 116); a copy of the project
    /// and the copy of its map write them again in 1.5 and open again as they were; a duplication keeps them (ADR 105).
    /// </summary>
    [Theory]
    [MemberData(nameof(Engines.All), MemberType = typeof(Engines))]
    public async Task A_file_1_5_opens_with_its_comments_and_its_glossary_and_its_copies_and_its_duplication_keep_them(EngineKind kind)
    {
        var project = await ProjectAsync(kind);
        using var admin = project.Admin;
        const string expected = "It all starts here.@en | Tout part d'ici.@fr / La demande change de mains.@fr";

        var opened = await OpenAsync(admin, TestPmaps.WithComments);
        var id = opened.GetProperty("id").GetGuid();
        var copy = (await admin.GetAsync($"/api/projects/{id}/pmap?with_sheets=true")).Body;
        var branch = (await admin.GetAsync($"/api/maps/{opened.GetProperty("root_map_id").GetGuid()}/pmap")).Body;
        var duplicated = (await admin.PostAsync($"/api/projects/{id}/duplicate", new { code = ApiProject.NewCode() })).Ok(201);

        Assert.Equal(expected, await CommentsAsync(admin, opened.GetProperty("root_map_id").GetGuid()));
        Assert.Equal("demande = request", (await admin.GetAsync($"/api/projects/{id}")).Ok().GetProperty("translation_glossary").GetString());
        Assert.All(new[] { copy, branch }, text =>
        {
            Assert.Contains("\"version\": \"1.5\"", text, StringComparison.Ordinal);
            Assert.Contains("\"pain_point_status\": \"reported\"", text, StringComparison.Ordinal);
            Assert.Contains("\"pain_point_status\": \"dropped\"", text, StringComparison.Ordinal);
        });
        foreach (var again in new[] { await OpenAsync(admin, copy), await OpenAsync(admin, branch), duplicated })
            Assert.Equal(expected, await CommentsAsync(admin, again.GetProperty("root_map_id").GetGuid()));
    }

    [Theory]
    [MemberData(nameof(Engines.All), MemberType = typeof(Engines))]
    public async Task A_duplication_copies_the_maps_and_the_translations_of_the_steps_without_the_sheets(EngineKind kind)
    {
        var project = await ProjectAsync(kind);
        using var admin = project.Admin;
        var opened = await OpenAsync(admin, TestPmaps.WithSheet);
        var code = ApiProject.NewCode();

        var reply = await admin.PostAsync($"/api/projects/{opened.GetProperty("id").GetGuid()}/duplicate", new { code });

        var copy = reply.Ok(201);
        Assert.Equal((code, 0), (copy.GetProperty("code").GetString(), copy.GetProperty("sheets").GetInt32()));
        var text = (await admin.GetAsync($"/api/projects/{copy.GetProperty("id").GetGuid()}/pmap?with_sheets=true")).Body;
        Assert.Contains("\"en\": \"Enter the request\"", text, StringComparison.Ordinal);
        Assert.Contains("\"en\": \"valid\"", text, StringComparison.Ordinal);
        Assert.DoesNotContain("\"sheet\"", text, StringComparison.Ordinal);
        (await admin.PostAsync($"/api/projects/{opened.GetProperty("id").GetGuid()}/duplicate", new { code })).Refused(409, "PROJET_CODE_EXISTANT");
    }
}
