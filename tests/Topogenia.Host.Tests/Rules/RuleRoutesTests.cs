// RuleRoutesTests.cs
// The routes of the rule set through the whole host on both databases: preview, load and read back, the bounds of a document and of a body at both edges, the faults told whole, the right before the body, the name from its header, the language shown, the reply of a write (plan 3.5, ADR 118, ADR 125).

using System.Text.Json;
using Topogenia.Application.Audit;
using Topogenia.Host.Tests.Infrastructure;
using Topogenia.Host.Tests.Sheets;
using Topogenia.Persistence.Tests.Infrastructure;

namespace Topogenia.Host.Tests.Rules;

public sealed class RuleRoutesTests(ApiHosts hosts) : IClassFixture<ApiHosts>
{
    private const string OctetStream = "application/octet-stream";

    /// <summary>The two routes that receive a file: the preview and the load.</summary>
    private static (HttpMethod Method, string Url)[] FileRoutes(Guid projectId) =>
        [(HttpMethod.Post, TestRules.Url(projectId, "/preview")), (HttpMethod.Put, TestRules.Url(projectId))];

    private async Task<ApiProject> ProjectAsync(EngineKind kind) => await ApiProject.CreateAsync(await hosts.OfAsync(kind));

    private static string[] Ids(JsonElement list) => [.. list.EnumerateArray().Select(id => id.GetString()!)];

    private static string[] RuleIds(JsonElement rules) =>
        [.. rules.GetProperty("rules").EnumerateArray().Select(rule => rule.GetProperty("id").GetString()!)];

    [Theory]
    [MemberData(nameof(Engines.All), MemberType = typeof(Engines))]
    public async Task A_facilitator_previews_loads_and_reads_back_a_document(EngineKind kind)
    {
        var project = await ProjectAsync(kind);
        using var facilitator = project.Facilitator;
        using var reader = project.Reader;
        var before = await TestRules.VersionAsync(facilitator, project.Id);
        var preview = (await facilitator.PostAsync(TestRules.Url(project.Id, "/preview"), TestRules.Loans)).Ok();
        Assert.Equal((2, 0), (preview.GetProperty("count").GetInt32(), preview.GetProperty("current_count").GetInt32()));
        Assert.Equal(["PRET-001", "PRET-002"], Ids(preview.GetProperty("added")));
        Assert.Equal((JsonValueKind.Null, "fr", "2026-11-24T08:00:00Z"), (preview.GetProperty("default_language_before").ValueKind,
            preview.GetProperty("default_language_after").GetString(), preview.GetProperty("generated_at").GetString()));
        // The preview wrote nothing and moved no version.
        var untouched = await TestRules.ReadAsync(facilitator, project.Id);
        Assert.Equal((JsonValueKind.Null, before), (untouched.GetProperty("rule_set").ValueKind, untouched.GetProperty("project_version").GetInt32()));

        await TestRules.LoadAsync(facilitator, project.Id);
        var read = await TestRules.ReadAsync(reader, project.Id, "fr");
        Assert.Equal(["PRET-001", "PRET-002"], RuleIds(read));
        var loan = read.GetProperty("rules")[0];
        Assert.Equal(("approved", "fr", "Prêt d'une œuvre", 2), (loan.GetProperty("status").GetString(),
            loan.GetProperty("title").GetProperty("language").GetString(), loan.GetProperty("title").GetProperty("text").GetString(),
            loan.GetProperty("source_version").GetInt32()));
        Assert.Equal((2, "fr", "2026-11-24T08:00:00Z"), (read.GetProperty("rule_set").GetProperty("count").GetInt32(),
            read.GetProperty("rule_set").GetProperty("default_language").GetString(), read.GetProperty("rule_set").GetProperty("generated_at").GetString()));

        // A second preview of the same file changes nothing.
        var again = (await facilitator.PostAsync(TestRules.Url(project.Id, "/preview"), TestRules.Loans)).Ok();
        Assert.Equal((2, 0, 0, 0), (again.GetProperty("current_count").GetInt32(), again.GetProperty("added").GetArrayLength(),
            again.GetProperty("modified").GetArrayLength(), again.GetProperty("removed").GetArrayLength()));
    }

    [Theory]
    [MemberData(nameof(Engines.All), MemberType = typeof(Engines))]
    public async Task A_document_of_exactly_5_242_880_bytes_is_previewed_and_loaded(EngineKind kind)
    {
        var project = await ProjectAsync(kind);
        using var facilitator = project.Facilitator;
        var bytes = TestRules.Padded(TestRules.DocumentMax);
        Assert.Equal(2, (await facilitator.PostAsync(TestRules.Url(project.Id, "/preview"), bytes)).Ok().GetProperty("count").GetInt32());
        var loaded = await TestRules.LoadAsync(facilitator, project.Id, bytes);
        Assert.Equal(2, loaded.GetProperty("change").GetProperty("added").GetInt32());
    }

    [Theory]
    [MemberData(nameof(Engines.All), MemberType = typeof(Engines))]
    public async Task A_document_of_5_242_881_bytes_is_refused_by_the_reader_and_not_by_the_route(EngineKind kind)
    {
        var project = await ProjectAsync(kind);
        using var facilitator = project.Facilitator;
        var version = await TestRules.VersionAsync(facilitator, project.Id);
        foreach (var size in new[] { TestRules.DocumentMax + 1, TestRules.BodyMax })
        {
            var bytes = TestRules.Padded(size);
            var previewed = (await facilitator.PostAsync(TestRules.Url(project.Id, "/preview"), bytes)).Refused(400, "FICHIER_TROP_GROS");
            Assert.Equal(5, previewed.GetProperty("max").GetInt32());
            var loaded = (await facilitator.PutAsync(TestRules.Url(project.Id), bytes, version)).Refused(400, "FICHIER_TROP_GROS");
            Assert.Equal(5, loaded.GetProperty("max").GetInt32());
        }
        var read = await TestRules.ReadAsync(facilitator, project.Id);
        Assert.Equal((JsonValueKind.Null, version), (read.GetProperty("rule_set").ValueKind, read.GetProperty("project_version").GetInt32()));
    }

    [Theory]
    [MemberData(nameof(Engines.All), MemberType = typeof(Engines))]
    public async Task A_body_beyond_6_mib_is_refused_413_before_it_is_read(EngineKind kind)
    {
        var host = await hosts.OfAsync(kind);
        var project = await ApiProject.CreateAsync(host);
        using var facilitator = project.Facilitator;
        var version = await TestRules.VersionAsync(facilitator, project.Id);
        var bytes = new byte[TestRules.BodyMax + 1];
        var chunked = new byte[2 * TestRules.BodyMax];
        foreach (var (method, url) in FileRoutes(project.Id))
        {
            // Its length announced: refused at once, not a byte read.
            var (reply, read) = await TestRules.SendGatedAsync(host, Logins.Facilitator, method, url, bytes, ifMatch: version);
            var details = reply.Refused(413, "REQUETE_TROP_GROSSE");
            Assert.Equal((6, "MB", 0), (details.GetProperty("max").GetInt32(), details.GetProperty("unit").GetString(), read));
            // Sent in chunks without a length: refused as soon as it passes the limit, never read whole.
            var (stream, streamed) = await TestRules.SendGatedAsync(host, Logins.Facilitator, method, url, chunked, announced: false, held: false, ifMatch: version);
            Assert.Equal(6, stream.Refused(413, "REQUETE_TROP_GROSSE").GetProperty("max").GetInt32());
            Assert.True(streamed < chunked.Length, $"{method} {url}: {streamed} bytes of {chunked.Length} read");
        }
        var after = await TestRules.ReadAsync(facilitator, project.Id);
        Assert.Equal((JsonValueKind.Null, version), (after.GetProperty("rule_set").ValueKind, after.GetProperty("project_version").GetInt32()));
    }

    [Theory]
    [MemberData(nameof(Engines.All), MemberType = typeof(Engines))]
    public async Task A_document_with_faults_is_refused_with_every_fault_and_nothing_is_written(EngineKind kind)
    {
        var project = await ProjectAsync(kind);
        using var facilitator = project.Facilitator;
        await TestRules.LoadAsync(facilitator, project.Id);
        var version = await TestRules.VersionAsync(facilitator, project.Id);
        var content = TestRules.Bytes(TestRules.Document(
            """{ "id": "PRET-003", "title": "Prêt", "text": "Texte", "status": "lost" }""",
            """{ "id": "PRET-003", "title": "Prêt", "text": "Texte", "status": "approved" }"""));
        var faults = (await facilitator.PutAsync(TestRules.Url(project.Id), content, version)).Refused(400, "FICHIER_INVALIDE");
        Assert.Equal(2, faults.GetProperty("count").GetInt32());
        var errors = faults.GetProperty("errors").EnumerateArray().Select(error =>
            (error.GetProperty("path").GetString(), error.GetProperty("code").GetString(), error.GetProperty("reason").GetString())).ToList();
        Assert.Equal([("rules[0].status", "VALEUR_INVALIDE", "status"), ("rules[1].id", "VALEUR_INVALIDE", "duplicate")], errors);
        Assert.Equal("rules[1].id : ce numéro est déjà donné à une règle plus haut dans le fichier.", faults.GetProperty("errors")[1].GetProperty("message").GetString());

        // A fault of the file itself: its reader names it, and the core is not called.
        var file = (await facilitator.PostAsync(TestRules.Url(project.Id, "/preview"), TestRules.Bytes("""{ "formatVersion": "1.0", "rules": [ { "id": 7 } ] }""")))
            .Refused(400, "FICHIER_INVALIDE");
        Assert.Equal(1, file.GetProperty("count").GetInt32());
        Assert.Equal(("rules[0].id", "REGLES_TYPE", "text"), (file.GetProperty("errors")[0].GetProperty("path").GetString(),
            file.GetProperty("errors")[0].GetProperty("code").GetString(), file.GetProperty("errors")[0].GetProperty("expected").GetString()));

        var read = await TestRules.ReadAsync(facilitator, project.Id);
        Assert.Equal(["PRET-001", "PRET-002"], RuleIds(read));
        Assert.Equal(version, read.GetProperty("project_version").GetInt32());
    }

    [Theory]
    [MemberData(nameof(Engines.All), MemberType = typeof(Engines))]
    public async Task A_contributor_is_refused_before_the_body_is_read(EngineKind kind)
    {
        var host = await hosts.OfAsync(kind);
        var project = await ApiProject.CreateAsync(host);
        using var facilitator = project.Facilitator;
        var version = await TestRules.VersionAsync(facilitator, project.Id);
        foreach (var login in new[] { Logins.Contributor, Logins.Reader })
        {
            foreach (var (method, url) in FileRoutes(project.Id))
            {
                var (reply, read) = await TestRules.SendGatedAsync(host, login, method, url, TestRules.Loans, ifMatch: version);
                reply.Refused(403, "ACCES_REFUSE");
                Assert.Equal((login, url, 0), (login, url, read));
            }
        }
        var (stranger, unread) = await TestRules.SendGatedAsync(host, Logins.Stranger, HttpMethod.Put, TestRules.Url(project.Id), TestRules.Loans, ifMatch: version);
        stranger.Refused(404, "INTROUVABLE");
        Assert.Equal(0, unread);
        Assert.Equal(JsonValueKind.Null, (await TestRules.ReadAsync(facilitator, project.Id)).GetProperty("rule_set").ValueKind);
    }

    [Theory]
    [MemberData(nameof(Engines.All), MemberType = typeof(Engines))]
    public async Task The_file_name_comes_from_its_header_decoded(EngineKind kind)
    {
        var project = await ProjectAsync(kind);
        using var facilitator = project.Facilitator;
        var loaded = await TestRules.LoadAsync(facilitator, project.Id, null, ("X-File-Name", "r%C3%A8gles%20des%20pr%C3%AAts.json"));
        Assert.Equal("règles des prêts.json", loaded.GetProperty("rules").GetProperty("rule_set").GetProperty("source_name").GetString());

        // The core keeps what follows the last separator of a path: the folders of the person never reach the base.
        var path = await TestRules.LoadAsync(facilitator, project.Id, null, ("X-File-Name", "C%3A%5Cmusee%5Cregles%2Fprets.json"));
        Assert.Equal("prets.json", path.GetProperty("rules").GetProperty("rule_set").GetProperty("source_name").GetString());
    }

    [Theory]
    [MemberData(nameof(Engines.All), MemberType = typeof(Engines))]
    public async Task A_name_header_that_does_not_decode_keeps_no_name(EngineKind kind)
    {
        var project = await ProjectAsync(kind);
        using var facilitator = project.Facilitator;
        string[] names = ["%ED%A0%80.json", "r%E8gles.json", "r%G1gles.json", "regles.json%2", new string('a', 2049)];
        foreach (var name in names)
        {
            await TestRules.LoadAsync(facilitator, project.Id, null, ("X-File-Name", "prets.json"));
            var loaded = await TestRules.LoadAsync(facilitator, project.Id, null, ("X-File-Name", name));
            Assert.Equal(JsonValueKind.Null, loaded.GetProperty("rules").GetProperty("rule_set").GetProperty("source_name").ValueKind);
        }
        var longest = await TestRules.LoadAsync(facilitator, project.Id, null, ("X-File-Name", new string('a', 2048)));
        Assert.Equal(new string('a', 255), longest.GetProperty("rules").GetProperty("rule_set").GetProperty("source_name").GetString());
        var none = await TestRules.LoadAsync(facilitator, project.Id);
        Assert.Equal(JsonValueKind.Null, none.GetProperty("rules").GetProperty("rule_set").GetProperty("source_name").ValueKind);
    }

    [Theory]
    [MemberData(nameof(Engines.All), MemberType = typeof(Engines))]
    public async Task The_rules_are_shown_in_the_language_asked_else_in_the_language_of_the_user(EngineKind kind)
    {
        var project = await ProjectAsync(kind);
        using var facilitator = project.Facilitator;
        using var reader = project.Reader;
        await TestRules.LoadAsync(facilitator, project.Id);
        string Title(JsonElement rules) => rules.GetProperty("rules")[0].GetProperty("title").GetProperty("text").GetString()!;

        var english = await TestRules.ReadAsync(reader, project.Id, "en");
        Assert.Equal(("en", "Loan of a work"), (english.GetProperty("language").GetString(), Title(english)));
        // The return has no English text: the text of the default language is shown, with its code.
        Assert.Equal("fr", english.GetProperty("rules")[1].GetProperty("title").GetProperty("language").GetString());

        var language = (await reader.GetAsync("/api/me")).Ok().GetProperty("effective_language").GetString();
        var shown = await TestRules.ReadAsync(reader, project.Id);
        Assert.Equal(language, shown.GetProperty("language").GetString());
        Assert.Equal(language == "en" ? "Loan of a work" : "Prêt d'une œuvre", Title(shown));
        var empty = await TestRules.ReadAsync(reader, project.Id, "");
        Assert.Equal((language, Title(shown)), (empty.GetProperty("language").GetString(), Title(empty)));
    }

    [Theory]
    [MemberData(nameof(Engines.All), MemberType = typeof(Engines))]
    public async Task A_write_answers_the_rules_read_again_with_the_new_version_of_the_project(EngineKind kind)
    {
        var project = await ProjectAsync(kind);
        using var facilitator = project.Facilitator;
        var before = await TestRules.VersionAsync(facilitator, project.Id);
        var loaded = await TestRules.LoadAsync(facilitator, project.Id);
        var change = loaded.GetProperty("change");
        Assert.Equal((2, 0, 0), (change.GetProperty("added").GetInt32(), change.GetProperty("modified").GetInt32(), change.GetProperty("removed").GetInt32()));
        var after = loaded.GetProperty("rules").GetProperty("project_version").GetInt32();
        Assert.True(after > before, $"{before} then {after}");
        Assert.Equal(after, await TestRules.VersionAsync(facilitator, project.Id));
        Assert.Equal(["PRET-001", "PRET-002"], RuleIds(loaded.GetProperty("rules")));

        var removed = (await facilitator.DeleteAsync(TestRules.Url(project.Id), after)).Ok();
        Assert.Equal(2, removed.GetProperty("change").GetProperty("removed").GetInt32());
        Assert.Equal(JsonValueKind.Null, removed.GetProperty("rules").GetProperty("rule_set").ValueKind);
        var last = removed.GetProperty("rules").GetProperty("project_version").GetInt32();
        Assert.True(last > after, $"{after} then {last}");

        // Without a rule set, a removal changes nothing: neither the version nor the rules.
        var nothing = (await facilitator.DeleteAsync(TestRules.Url(project.Id), last)).Ok();
        Assert.Equal((0, last), (nothing.GetProperty("change").GetProperty("removed").GetInt32(), nothing.GetProperty("rules").GetProperty("project_version").GetInt32()));
    }

    /// <summary>
    /// The preview counts the numbers cited with the sight the reading gives the facilitator who loads, step by step: the
    /// draft of a sheet included (consigne 2.11), while a reader, who reads only validated versions, sees no step cite the
    /// rule. The route hands its query no sight of its own.
    /// </summary>
    [Theory]
    [MemberData(nameof(Engines.All), MemberType = typeof(Engines))]
    public async Task The_preview_counts_the_citations_with_the_sight_the_reading_gives_the_facilitator(EngineKind kind)
    {
        var project = await ProjectAsync(kind);
        using var facilitator = project.Facilitator;
        using var reader = project.Reader;
        await TestRules.LoadAsync(facilitator, project.Id);
        var step = await StepSheets.StepAsync(project, 0);
        var sheet = new { fields = new { purpose = new { value = "Prêter" } }, rules = new[] { "PRET-002" } };
        (await facilitator.PutAsync($"/api/steps/{step}/sheet", sheet, await StepSheets.ReadVersionAsync(facilitator, step))).Ok();
        static Guid[] StepsOf(JsonElement rules, string id) =>
            [.. rules.GetProperty("rules").EnumerateArray().Single(rule => rule.GetProperty("id").GetString() == id)
                .GetProperty("steps").EnumerateArray().Select(cited => cited.GetProperty("step_id").GetGuid())];

        Assert.Equal([step], StepsOf(await TestRules.ReadAsync(facilitator, project.Id), "PRET-002"));
        Assert.Empty(StepsOf(await TestRules.ReadAsync(reader, project.Id), "PRET-002"));
        var preview = (await facilitator.PostAsync(TestRules.Url(project.Id, "/preview"), TestRules.Bytes(TestRules.Document(TestRules.Loan)))).Ok();
        Assert.Equal(["PRET-002"], Ids(preview.GetProperty("removed")));
        Assert.Equal(["PRET-002"], Ids(preview.GetProperty("removed_still_cited")));
    }

    /// <summary>
    /// The audit of a load says what was written, counted, and the date the file gives of itself; that of a removal, what
    /// was taken away: never a text of a rule, nor its number, nor the name of its file (ADR 125, consigne 2.10).
    /// </summary>
    [Theory]
    [MemberData(nameof(Engines.All), MemberType = typeof(Engines))]
    public async Task The_audit_of_a_load_and_of_a_removal_carries_no_text_of_a_rule_nor_the_name_of_its_file(EngineKind kind)
    {
        var project = await ProjectAsync(kind);
        using var facilitator = project.Facilitator;
        using var admin = project.Admin;
        var loaded = await TestRules.LoadAsync(facilitator, project.Id, null, ("X-File-Name", "r%C3%A8gles%20des%20pr%C3%AAts.json"));
        (await facilitator.DeleteAsync(TestRules.Url(project.Id), loaded.GetProperty("rules").GetProperty("project_version").GetInt32())).Ok();
        async Task<string> DetailsAsync(string auditKind) =>
            Assert.Single((await admin.GetAsync($"/api/admin/audit?project_id={project.Id}&kind={auditKind}")).Ok().EnumerateArray())
                .GetProperty("details").GetString()!;

        var imported = await DetailsAsync(AuditKinds.RulesImported);
        var removed = await DetailsAsync(AuditKinds.RulesRemoved);
        Assert.Equal(["added", "generated_at", "modified", "removed"], Names(imported));
        Assert.Equal(["removed"], Names(removed));
        foreach (var details in new[] { imported, removed })
        {
            foreach (var secret in new[] { "PRET", "Prêt", "Pr\\u00EAt", "Loan", "constat", "Retour", "gles", "json" })
                Assert.DoesNotContain(secret, details, StringComparison.OrdinalIgnoreCase);
        }
    }

    private static string[] Names(string details) =>
        [.. JsonDocument.Parse(details).RootElement.EnumerateObject().Select(property => property.Name).Order(StringComparer.Ordinal)];

    /// <summary>
    /// The contract the client is generated from (D09) says how to call the routes: the preview and the load take the file
    /// as binary content and its name in the header `X-File-Name` (the client sends that header only where the contract
    /// declares it, task X1); the load and the removal read `If-Match`; the reading and the writes take `language`.
    /// </summary>
    [Theory]
    [MemberData(nameof(Engines.All), MemberType = typeof(Engines))]
    public async Task The_openapi_document_declares_the_file_its_name_and_the_version_of_the_routes(EngineKind kind)
    {
        using var client = (await hosts.OfAsync(kind)).As(Logins.Reader);
        var document = (await client.GetAsync("/openapi/v1.json")).Ok();
        var paths = document.GetProperty("paths");
        var schemas = document.GetProperty("components").GetProperty("schemas");
        JsonElement Operation(string path, string method) => paths.GetProperty(path).GetProperty(method);
        static string[] Parameters(JsonElement operation, string place) =>
            [.. operation.GetProperty("parameters").EnumerateArray().Where(parameter => parameter.GetProperty("in").GetString() == place)
                .Select(parameter => parameter.GetProperty("name").GetString()!).Order(StringComparer.Ordinal)];

        var preview = Operation("/api/projects/{id}/rules/preview", "post");
        var load = Operation("/api/projects/{id}/rules", "put");
        foreach (var operation in new[] { preview, load })
        {
            var schema = operation.GetProperty("requestBody").GetProperty("content").GetProperty(OctetStream).GetProperty("schema");
            if (schema.TryGetProperty("$ref", out var reference))
                schema = schemas.GetProperty(reference.GetString()!.Split('/')[^1]);
            Assert.True(operation.GetProperty("requestBody").GetProperty("required").GetBoolean());
            Assert.Equal(("string", "binary"), (schema.GetProperty("type").GetString(), schema.GetProperty("format").GetString()));
        }
        Assert.Equal(["X-File-Name"], Parameters(preview, "header"));
        Assert.Equal(["If-Match", "X-File-Name"], Parameters(load, "header"));
        Assert.Equal(["If-Match"], Parameters(Operation("/api/projects/{id}/rules", "delete"), "header"));
        Assert.Equal(["language"], Parameters(load, "query"));
        Assert.Equal(["language"], Parameters(Operation("/api/projects/{id}/rules", "get"), "query"));
    }
}
