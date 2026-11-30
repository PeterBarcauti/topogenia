// SheetRulesRoutesTests.cs
// The applied rules of the sheet of a step through the whole host on both databases: the numbers written as `rules`, read back as `content.rule_ids` as the role may see them (ADR 118, instruction 2.05 and section 17 of the notes for the next lots).

using System.Text.Json;
using Topogenia.Host.Tests.Infrastructure;
using Topogenia.Persistence.Tests.Infrastructure;

namespace Topogenia.Host.Tests.Sheets;

public sealed class SheetRulesRoutesTests(ApiHosts hosts) : IClassFixture<ApiHosts>
{
    private async Task<ApiProject> ProjectAsync(EngineKind kind) => await ApiProject.CreateAsync(await hosts.OfAsync(kind));

    private static string Url(Guid stepId, string tail = "") => $"/api/steps/{stepId}/sheet{tail}";

    /// <summary>A complete sheet with its purpose and the numbers of the rules it applies.</summary>
    private static object Sheet(string purpose, object? rules) => new { fields = new { purpose = new { value = purpose } }, rules };

    /// <summary>The numbers of the rules a sheet shows, in their order.</summary>
    private static string[] RulesOf(JsonElement sheet) =>
        [.. sheet.GetProperty("content").GetProperty("rule_ids").EnumerateArray().Select(id => id.GetString()!)];

    /// <summary>The numbers of the rules a sheet shows, joined by a space, to compare them in a tuple.</summary>
    private static string Joined(JsonElement sheet) => string.Join(' ', RulesOf(sheet));

    /// <summary>A sheet saved with <paramref name="validated"/>, validated, then a draft saved with <paramref name="draft"/>.</summary>
    private static async Task<Guid> ValidatedThenDraftAsync(ApiProject project, string[] validated, string[] draft)
    {
        var step = await StepSheets.StepAsync(project, 0);
        using var facilitator = project.Facilitator;
        var saved = (await facilitator.PutAsync(Url(step), Sheet("Prêter", validated), await StepSheets.ReadVersionAsync(facilitator, step))).Ok();
        var published = (await facilitator.PostAsync(Url(step, "/validate"), null, StepSheets.VersionOf(saved))).Ok();
        Assert.Equal(validated, RulesOf(published));
        Assert.Equal(draft, RulesOf((await facilitator.PutAsync(Url(step), Sheet("Prêter autrement", draft), StepSheets.VersionOf(published))).Ok()));
        return step;
    }

    [Theory]
    [MemberData(nameof(Engines.All), MemberType = typeof(Engines))]
    public async Task A_sheet_saved_with_numbers_gives_them_back_in_their_order(EngineKind kind)
    {
        var project = await ProjectAsync(kind);
        var step = await StepSheets.StepAsync(project, 0);
        using var facilitator = project.Facilitator;
        string[] numbers = ["PRET-001", "ASSUR-7", "pret-001", "A.1_b"];
        var saved = (await facilitator.PutAsync(Url(step), Sheet("Prêter", numbers), await StepSheets.ReadVersionAsync(facilitator, step))).Ok();
        Assert.Equal(numbers, RulesOf(saved));
        Assert.Equal(numbers, RulesOf((await facilitator.GetAsync(Url(step))).Ok()));

        string[] reordered = ["ASSUR-7", "PRET-001"];
        (await facilitator.PutAsync(Url(step), Sheet("Prêter", reordered), StepSheets.VersionOf(saved))).Ok();
        Assert.Equal(reordered, RulesOf((await facilitator.GetAsync(Url(step))).Ok()));
    }

    [Theory]
    [MemberData(nameof(Engines.All), MemberType = typeof(Engines))]
    public async Task A_sheet_saved_without_rules_keeps_none(EngineKind kind)
    {
        var project = await ProjectAsync(kind);
        var step = await StepSheets.StepAsync(project, 0);
        using var facilitator = project.Facilitator;
        var plain = (await facilitator.PutAsync(Url(step), StepSheets.Purpose("Prêter"), await StepSheets.ReadVersionAsync(facilitator, step))).Ok();
        Assert.Empty(RulesOf(plain));

        // The sheet is saved whole: the key left out, null or an empty list clears the numbers cited before.
        var version = StepSheets.VersionOf(plain);
        foreach (var cleared in new[] { StepSheets.Purpose("Prêter"), Sheet("Prêter", null), Sheet("Prêter", Array.Empty<string>()) })
        {
            var cited = (await facilitator.PutAsync(Url(step), Sheet("Prêter", new[] { "PRET-001" }), version)).Ok();
            Assert.Equal(["PRET-001"], RulesOf(cited));
            var saved = (await facilitator.PutAsync(Url(step), cleared, StepSheets.VersionOf(cited))).Ok();
            Assert.Empty(RulesOf(saved));
            Assert.Empty(RulesOf((await facilitator.GetAsync(Url(step))).Ok()));
            version = StepSheets.VersionOf(saved);
        }
    }

    [Theory]
    [MemberData(nameof(Engines.All), MemberType = typeof(Engines))]
    public async Task A_number_cited_twice_or_51_numbers_are_refused_on_rules(EngineKind kind)
    {
        var project = await ProjectAsync(kind);
        var step = await StepSheets.StepAsync(project, 0);
        using var facilitator = project.Facilitator;
        var saved = (await facilitator.PutAsync(Url(step), Sheet("Prêter", new[] { "PRET-001" }), await StepSheets.ReadVersionAsync(facilitator, step))).Ok();
        var version = StepSheets.VersionOf(saved);
        var refused = new object[]
        {
            new[] { "PRET-001", "ASSUR-7", "PRET-001" },
            Enumerable.Range(1, 51).Select(rank => $"R-{rank}").ToArray(),
            new[] { "PRET 001" },
            new[] { string.Empty },
            new[] { new string('A', 41) },
        };
        foreach (var rules in refused)
        {
            var details = (await facilitator.PutAsync(Url(step), Sheet("Autre", rules), version)).Refused(400, "VALEUR_INVALIDE");
            Assert.Equal(("rules", 50), (details.GetProperty("field").GetString(), details.GetProperty("max").GetInt32()));
        }

        // Nothing is dropped nor half written: the draft is the one saved before; 50 numbers of 40 characters are taken.
        var kept = (await facilitator.GetAsync(Url(step))).Ok();
        Assert.Equal(("PRET-001", "Prêter", version), (Joined(kept), StepSheets.PurposeOf(kept), StepSheets.VersionOf(kept)));
        var fifty = Enumerable.Range(1, 50).Select(rank => $"R-{rank}".PadRight(40, 'x')).ToArray();
        Assert.Equal(fifty, RulesOf((await facilitator.PutAsync(Url(step), Sheet("Prêter", fifty), version)).Ok()));
    }

    [Theory]
    [MemberData(nameof(Engines.All), MemberType = typeof(Engines))]
    public async Task A_null_number_is_an_invalid_request(EngineKind kind)
    {
        var project = await ProjectAsync(kind);
        var step = await StepSheets.StepAsync(project, 0);
        using var facilitator = project.Facilitator;
        var read = await StepSheets.ReadVersionAsync(facilitator, step);
        (await facilitator.PutAsync(Url(step), Sheet("Prêter", new object?[] { "PRET-001", null }), read)).Refused(400, "REQUETE_INVALIDE");
        (await facilitator.PutAsync(Url(step), Sheet("Prêter", new object[] { 7 }), read)).Refused(400, "REQUETE_INVALIDE");
        (await facilitator.PutAsync(Url(step), Sheet("Prêter", "PRET-001"), read)).Refused(400, "REQUETE_INVALIDE");
        var sheet = (await facilitator.GetAsync(Url(step))).Ok();
        Assert.Equal(("empty", 0), (sheet.GetProperty("status").GetString(), RulesOf(sheet).Length));
    }

    [Theory]
    [MemberData(nameof(Engines.All), MemberType = typeof(Engines))]
    public async Task A_number_unknown_to_the_rule_set_is_kept(EngineKind kind)
    {
        // No rule set is loaded in the project: a number need not exist to be cited, and is kept as it was entered.
        var project = await ProjectAsync(kind);
        var step = await StepSheets.StepAsync(project, 0);
        using var facilitator = project.Facilitator;
        var saved = (await facilitator.PutAsync(Url(step), Sheet("Prêter", new[] { "INCONNUE-9" }), await StepSheets.ReadVersionAsync(facilitator, step))).Ok();
        var validated = (await facilitator.PostAsync(Url(step, "/validate"), null, StepSheets.VersionOf(saved))).Ok();
        Assert.Equal(["INCONNUE-9"], RulesOf(validated));
        using var reader = project.Reader;
        Assert.Equal(["INCONNUE-9"], RulesOf((await reader.GetAsync(Url(step))).Ok()));
    }

    [Theory]
    [MemberData(nameof(Engines.All), MemberType = typeof(Engines))]
    public async Task A_sheet_that_cites_one_rule_only_is_a_draft_that_can_be_validated(EngineKind kind)
    {
        var project = await ProjectAsync(kind);
        var step = await StepSheets.StepAsync(project, 0);
        using var facilitator = project.Facilitator;
        var saved = (await facilitator.PutAsync(Url(step), new { rules = new[] { "PRET-001" } }, await StepSheets.ReadVersionAsync(facilitator, step))).Ok();
        Assert.Equal(("draft", true, 0), (saved.GetProperty("status").GetString(), saved.GetProperty("is_draft").GetBoolean(), saved.GetProperty("completeness").GetInt32()));
        var validated = (await facilitator.PostAsync(Url(step, "/validate"), null, StepSheets.VersionOf(saved))).Ok();
        Assert.Equal(("validated", 1), (validated.GetProperty("status").GetString(), validated.GetProperty("validated").GetProperty("number").GetInt32()));
        Assert.Equal(["PRET-001"], RulesOf(validated));

        // Citing a rule does not change the completeness of a sheet.
        var other = await StepSheets.StepAsync(project, 1);
        var plain = (await facilitator.PutAsync(Url(other), StepSheets.Purpose("Prêter"), await StepSheets.ReadVersionAsync(facilitator, other))).Ok();
        var cited = (await facilitator.PutAsync(Url(other), Sheet("Prêter", new[] { "PRET-001", "ASSUR-7" }), StepSheets.VersionOf(plain))).Ok();
        Assert.Equal(plain.GetProperty("completeness").GetInt32(), cited.GetProperty("completeness").GetInt32());
    }

    [Theory]
    [MemberData(nameof(Engines.All), MemberType = typeof(Engines))]
    public async Task A_reader_sees_the_numbers_of_the_validated_version_never_those_of_the_draft(EngineKind kind)
    {
        var project = await ProjectAsync(kind);
        using var reader = project.Reader;
        var blank = await StepSheets.StepAsync(project, 1);
        using (var facilitator = project.Facilitator)
        {
            (await facilitator.PutAsync(Url(blank), Sheet("Brouillon", new[] { "SECRET-1" }), await StepSheets.ReadVersionAsync(facilitator, blank))).Ok();
        }
        var never = (await reader.GetAsync(Url(blank))).Ok();
        Assert.Equal(("empty", 0), (never.GetProperty("status").GetString(), RulesOf(never).Length));

        var step = await ValidatedThenDraftAsync(project, ["PRET-001"], ["ASSUR-7", "PRET-002"]);
        var read = (await reader.GetAsync(Url(step))).Ok();
        Assert.Equal(("PRET-001", false), (Joined(read), read.GetProperty("is_draft").GetBoolean()));
        using var again = project.Facilitator;
        Assert.Equal(["ASSUR-7", "PRET-002"], RulesOf((await again.GetAsync(Url(step))).Ok()));
    }

    [Theory]
    [MemberData(nameof(Engines.All), MemberType = typeof(Engines))]
    public async Task A_contributor_not_assigned_sees_the_numbers_of_the_validated_version_only(EngineKind kind)
    {
        var project = await ProjectAsync(kind);
        var step = await ValidatedThenDraftAsync(project, ["PRET-001"], ["ASSUR-7", "PRET-002"]);
        using var contributor = project.Contributor;
        var read = (await contributor.GetAsync(Url(step))).Ok();
        Assert.Equal(("PRET-001", false, false), (Joined(read), read.GetProperty("is_draft").GetBoolean(), read.GetProperty("permissions").GetProperty("fill").GetBoolean()));

        // Made actor of the lane, he fills the sheet and sees its draft.
        await StepSheets.MakeContributorActorAsync(project);
        var filled = (await contributor.GetAsync(Url(step))).Ok();
        Assert.Equal(("ASSUR-7 PRET-002", true), (Joined(filled), filled.GetProperty("is_draft").GetBoolean()));
    }

    [Theory]
    [MemberData(nameof(Engines.All), MemberType = typeof(Engines))]
    public async Task A_proposal_applied_over_a_sheet_that_cites_rules_keeps_its_numbers(EngineKind kind)
    {
        // The proposal of the assistant writes a sheet only on a step that has none (ADR 082): the sheet that cites rules
        // keeps its numbers and its content once the proposal is applied (answer Q5 of the framing).
        var project = await ProjectAsync(kind);
        var step = await ValidatedThenDraftAsync(project, ["PRET-001", "ASSUR-7"], ["PRET-002"]);
        using var facilitator = project.Facilitator;
        var map = await project.MapAsync();
        var lane = map.GetProperty("lanes")[0];
        var code = map.GetProperty("steps").EnumerateArray().Single(candidate => candidate.GetProperty("id").GetGuid() == step).GetProperty("code").GetString()!;
        var laneCode = lane.GetProperty("code").GetString()!;
        var pmap = JsonSerializer.Serialize(new
        {
            format = "topogenia", version = "1.1", project = new { name = "Projet", code = project.Code },
            map = new
            {
                lanes = new object[] { new { id = laneCode, name = lane.GetProperty("name").GetString() } },
                steps = new object[] { new { id = code, lane = laneCode, label = "Prêter l’œuvre", column = 0, sheet = new { purpose = "Autre chose" } } },
                flows = Array.Empty<object>(),
            },
        });
        var preview = (await facilitator.PostAsync($"/api/maps/{project.RootMapId}/assistant/preview", new { pmap })).Ok();
        (await facilitator.PostAsync($"/api/maps/{project.RootMapId}/assistant/apply", new { pmap }, preview.GetProperty("structure_version").GetInt32())).Ok();
        var sheet = (await facilitator.GetAsync(Url(step))).Ok();
        Assert.Equal(("PRET-002", "Prêter autrement", "draft"), (Joined(sheet), StepSheets.PurposeOf(sheet), sheet.GetProperty("status").GetString()));
        using var reader = project.Reader;
        Assert.Equal("PRET-001 ASSUR-7", Joined((await reader.GetAsync(Url(step))).Ok()));
    }
}
