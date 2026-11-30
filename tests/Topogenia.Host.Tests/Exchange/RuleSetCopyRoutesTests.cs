// RuleSetCopyRoutesTests.cs
// What each copy of a project carries of its rule set through the whole host on both databases, route by route as the table of the format says (format-pmap.md section 12.3): the duplication, the copy of the project with and without its sheets, the copy of a map, its print and its view, a proposal opened as a new project, a file that carries a rule set opened.

using System.Text.Json;
using Topogenia.Host.Tests.Infrastructure;
using Topogenia.Host.Tests.Rules;
using Topogenia.Host.Tests.Sheets;
using Topogenia.Persistence.Tests.Infrastructure;

namespace Topogenia.Host.Tests.Exchange;

public sealed class RuleSetCopyRoutesTests(ApiHosts hosts) : IClassFixture<ApiHosts>
{
    private const string FileName = "regles-conges.json";

    /// <summary>A document of three rules written out of the order of their numbers, the last one cited by no validated sheet.</summary>
    private static readonly byte[] Rules = TestRules.Bytes(TestRules.Document(
        """{ "id": "CONGES-002", "title": { "fr": "Deux semaines de suite", "en": "Two weeks in a row" }, "text": { "fr": "Un congé d’été dure au moins deux semaines." }, "status": "approved", "version": 1 }""",
        """{ "id": "CONGES-001", "title": "Demander un mois avant", "text": "Toute demande arrive un mois avant le départ.", "status": "approved", "version": 2 }""",
        """{ "id": "CONGES-003", "title": "Une règle que rien ne cite", "text": "Jamais citée.", "status": "proposed" }"""));

    /// <summary>
    /// A project whose facilitator loads <see cref="Rules"/> by the route of the rules, then fills two steps: the sheet of the
    /// first one validated with two numbers, then given a draft that cites the third; the sheet of the second one left a
    /// draft. A reader sees the numbers of the validated version of the first step only.
    /// </summary>
    private async Task<ApiProject> SourceAsync(EngineKind kind)
    {
        var project = await ApiProject.CreateAsync(await hosts.OfAsync(kind));
        using var facilitator = project.Facilitator;
        await TestRules.LoadAsync(facilitator, project.Id, Rules, ("X-File-Name", FileName));
        var first = await StepSheets.StepAsync(project, 0, "Saisir la demande");
        var second = await StepSheets.StepAsync(project, 1, "Valider la demande");
        var saved = (await facilitator.PutAsync($"/api/steps/{first}/sheet", Sheet("Demander", "CONGES-001", "CONGES-002"), StepSheets.NoRecord)).Ok();
        var validated = (await facilitator.PostAsync($"/api/steps/{first}/sheet/validate", null, StepSheets.VersionOf(saved))).Ok();
        (await facilitator.PutAsync($"/api/steps/{first}/sheet", Sheet("Demander autrement", "CONGES-003"), StepSheets.VersionOf(validated))).Ok();
        (await facilitator.PutAsync($"/api/steps/{second}/sheet", Sheet("Valider", "CONGES-002"), StepSheets.NoRecord)).Ok();
        return project;
    }

    private static object Sheet(string purpose, params string[] rules) => new { fields = new { purpose = new { value = purpose } }, rules };

    private static JsonElement Parsed(ApiResponse reply)
    {
        Assert.True(reply.Status == 200, reply.Body);
        using var document = JsonDocument.Parse(reply.Body);
        return document.RootElement.Clone();
    }

    /// <summary>The rule set a copy carries, as written; null when the copy has no `rules`.</summary>
    private static string? RuleSetOf(JsonElement copy) => copy.TryGetProperty("rules", out var rules) ? rules.GetRawText() : null;

    private static string[] RuleIdsOf(JsonElement copy) =>
        [.. copy.GetProperty("rules").GetProperty("items").EnumerateArray().Select(rule => rule.GetProperty("id").GetString()!)];

    /// <summary>Every number the sheets of a copy cite, step by step, in their order.</summary>
    private static string Cited(JsonElement copy) => string.Join(" | ", WalkSteps(copy)
        .Where(step => step.TryGetProperty("sheet", out var sheet) && sheet.TryGetProperty("rules", out _))
        .Select(step => $"{step.GetProperty("label").GetString()}: {string.Join(' ', step.GetProperty("sheet").GetProperty("rules").EnumerateArray().Select(id => id.GetString()))}"));

    private static IEnumerable<JsonElement> WalkSteps(JsonElement copy) => copy.GetProperty("map").GetProperty("steps").EnumerateArray();

    /// <summary>The whole rule set of the source, as the copy of the project with its sheets carries it (every group loaded).</summary>
    private static async Task<string> WholeRuleSetAsync(ApiClient client, Guid projectId)
    {
        var copy = Parsed(await client.GetAsync($"/api/projects/{projectId}/pmap?with_sheets=true"));
        Assert.Equal(["CONGES-001", "CONGES-002", "CONGES-003"], RuleIdsOf(copy));
        return RuleSetOf(copy)!;
    }

    [Theory]
    [MemberData(nameof(Engines.All), MemberType = typeof(Engines))]
    public async Task A_duplicated_project_carries_the_rule_set_of_its_source_with_its_load_and_cites_no_number(EngineKind kind)
    {
        var project = await SourceAsync(kind);
        using var admin = project.Admin;
        var whole = await WholeRuleSetAsync(admin, project.Id);
        var duplicated = (await admin.PostAsync($"/api/projects/{project.Id}/duplicate", new { code = ApiProject.NewCode() })).Ok(201).GetProperty("id").GetGuid();

        // The header, every rule with its texts, and their order are those of the source, its instant of loading kept; the
        // duplication copies no sheet (AR-10), so no number, of a validated version or of a draft, goes with it.
        var copy = Parsed(await admin.GetAsync($"/api/projects/{duplicated}/pmap?with_sheets=true"));
        Assert.Equal(whole, RuleSetOf(copy));
        Assert.Equal(FileName, copy.GetProperty("rules").GetProperty("source_name").GetString());
        Assert.True(copy.GetProperty("rules").TryGetProperty("loaded_at", out _));
        Assert.Empty(Cited(copy));
        Assert.DoesNotContain(WalkSteps(copy), step => step.TryGetProperty("sheet", out _));
    }

    [Theory]
    [MemberData(nameof(Engines.All), MemberType = typeof(Engines))]
    public async Task A_copy_of_the_project_without_its_sheets_carries_the_whole_rule_set_and_cites_no_number(EngineKind kind)
    {
        var project = await SourceAsync(kind);
        using var reader = project.Reader;
        var whole = await WholeRuleSetAsync(reader, project.Id);
        var copy = Parsed(await reader.GetAsync($"/api/projects/{project.Id}/pmap"));
        Assert.Equal(whole, RuleSetOf(copy));
        Assert.Empty(Cited(copy));
    }

    [Theory]
    [MemberData(nameof(Engines.All), MemberType = typeof(Engines))]
    public async Task A_copy_of_the_project_with_its_sheets_carries_the_whole_rule_set_and_the_numbers_its_reader_sees(EngineKind kind)
    {
        var project = await SourceAsync(kind);
        using var reader = project.Reader;
        using var facilitator = project.Facilitator;
        var read = Parsed(await reader.GetAsync($"/api/projects/{project.Id}/pmap?with_sheets=true"));
        Assert.Equal(["CONGES-001", "CONGES-002", "CONGES-003"], RuleIdsOf(read));
        // The reader sees the validated version of the first sheet, never a draft (the rule of the sheets, SheetRights.ViewerOf).
        Assert.Equal("Saisir la demande: CONGES-001 CONGES-002", Cited(read));
        Assert.Equal("Saisir la demande: CONGES-003 | Valider la demande: CONGES-002",
            Cited(Parsed(await facilitator.GetAsync($"/api/projects/{project.Id}/pmap?with_sheets=true"))));
    }

    [Theory]
    [MemberData(nameof(Engines.All), MemberType = typeof(Engines))]
    public async Task A_copy_of_a_map_its_export_in_bpmn_and_its_print_carry_the_rules_their_reader_sees_cited_and_its_view_none(EngineKind kind)
    {
        var project = await SourceAsync(kind);
        var rootMapId = project.RootMapId;
        using var reader = project.Reader;
        using var facilitator = project.Facilitator;
        foreach (var purpose in new[] { "copy", "bpmn", "pdf" })
        {
            var read = Parsed(await reader.GetAsync($"/api/maps/{rootMapId}/pmap?purpose={purpose}"));
            Assert.Equal((purpose, "CONGES-001 CONGES-002"), (purpose, string.Join(' ', RuleIdsOf(read))));
            var facilitated = Parsed(await facilitator.GetAsync($"/api/maps/{rootMapId}/pmap?purpose={purpose}"));
            Assert.Equal((purpose, "CONGES-002 CONGES-003"), (purpose, string.Join(' ', RuleIdsOf(facilitated))));
        }
        var view = Parsed(await facilitator.GetAsync($"/api/maps/{rootMapId}/pmap?purpose=view"));
        Assert.Null(RuleSetOf(view));
        Assert.Equal("Saisir la demande: CONGES-003 | Valider la demande: CONGES-002", Cited(view));
    }

    [Theory]
    [MemberData(nameof(Engines.All), MemberType = typeof(Engines))]
    public async Task A_proposal_opened_as_a_new_project_carries_the_whole_rule_set_of_its_map_of_origin_never_its_own(EngineKind kind)
    {
        var project = await SourceAsync(kind);
        var rootMapId = project.RootMapId;
        using var admin = project.Admin;
        var whole = await WholeRuleSetAsync(admin, project.Id);
        var map = (await admin.GetAsync($"/api/maps/{rootMapId}")).Ok().GetProperty("map");
        var lane = map.GetProperty("lanes")[0];
        var first = map.GetProperty("steps").EnumerateArray().Single(step => step.GetProperty("label").GetString() == "Saisir la demande").GetProperty("code").GetString();
        var proposal = JsonSerializer.Serialize(new
        {
            format = "topogenia", version = "1.6", project = new { name = "Proposition" },
            rules = new { items = new[] { new { id = "X-1", title = new { fr = "Une regle de la proposition" }, text = new { fr = "Jamais reprise." }, status = "proposed" } } },
            map = new
            {
                lanes = new[] { new { id = lane.GetProperty("code").GetString(), name = lane.GetProperty("name").GetString() } },
                steps = new object[]
                {
                    new { id = first, lane = lane.GetProperty("code").GetString(), label = "Saisir la demande", column = 0 },
                    new { id = "N1", lane = lane.GetProperty("code").GetString(), label = "Nouvelle", column = 1, sheet = new { rules = new[] { "X-1" } } },
                },
                flows = Array.Empty<object>(),
            },
        });
        var opened = (await admin.PostAsync("/api/projects/import-pmap", new { content = proposal, code = ApiProject.NewCode(), origin_map_id = rootMapId })).Ok(201);
        var copy = Parsed(await admin.GetAsync($"/api/projects/{opened.GetProperty("id").GetGuid()}/pmap?with_sheets=true"));
        Assert.Equal(whole, RuleSetOf(copy));
        Assert.DoesNotContain("X-1", Cited(copy), StringComparison.Ordinal);
    }

    [Theory]
    [MemberData(nameof(Engines.All), MemberType = typeof(Engines))]
    public async Task A_copy_that_carries_a_rule_set_opens_as_a_new_project_with_that_rule_set_and_its_load(EngineKind kind)
    {
        // Opening a file is the path of the duplication and of the proposal: the rule set of the file becomes the one of the
        // project created, its instant of loading kept (format-pmap.md section 12.4).
        var project = await SourceAsync(kind);
        using var admin = project.Admin;
        var copy = await admin.GetAsync($"/api/projects/{project.Id}/pmap?with_sheets=true");
        var whole = RuleSetOf(Parsed(copy));
        var opened = (await admin.PostAsync("/api/projects/import-pmap", new { content = copy.Body, code = ApiProject.NewCode() })).Ok(201);
        Assert.Equal(whole, await WholeRuleSetAsync(admin, opened.GetProperty("id").GetGuid()));
    }
}
