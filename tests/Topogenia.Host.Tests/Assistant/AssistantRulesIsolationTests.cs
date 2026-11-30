// AssistantRulesIsolationTests.cs
// What the assistant receives carries no rule, for the three roles: neither the rule set, nor a title, a text or an address of a rule, nor a number a sheet cites, validated or draft; a proposal applied keeps the numbers the sheets cite (plan 3.5 III.3, consigne 2.06, ADR 118).

using System.Globalization;
using System.Text.Encodings.Web;
using System.Text.Json;
using System.Text.RegularExpressions;
using Microsoft.Extensions.DependencyInjection;
using Topogenia.Application.Assistant;
using Topogenia.Application.Ports;
using Topogenia.Host.Tests.Infrastructure;
using Topogenia.Host.Tests.Rules;
using Topogenia.Host.Tests.Sheets;
using Topogenia.Persistence.Tests.Infrastructure;

namespace Topogenia.Host.Tests.Assistant;

/// <summary>
/// The case of the framing (A2-T11): a rule set loaded with `PRET-001`, its title, its text and its address; step A cites
/// `PRET-001` in a validated version, then its draft cites nothing; step B, in a lane whose actor is the contributor,
/// cites `PRET-002` in its draft only. Whoever asks (a reader, the contributor who fills B, the facilitator), what the
/// double of the connector receives is read whole, every escape undone, and none of it is found there.
/// </summary>
public sealed partial class AssistantRulesIsolationTests(ApiHosts hosts) : IClassFixture<ApiHosts>
{
    private const string Key = "sk-ant-test-rules-0123456789";

    private const string Answer = """{"form":"answer","message":"La carte compte deux étapes.","cited":[],"questions":[],"findings":[],"pmap":null}""";

    private const string Title = "Prêt d'une œuvre";

    private const string Text = "Toute sortie d'une œuvre demande un constat d'état.";

    private const string Address = "https://intranet.example/regles/PRET-001";

    private static readonly JsonSerializerOptions Relaxed = new() { Encoder = JavaScriptEncoder.UnsafeRelaxedJsonEscaping };

    /// <summary>What nothing that goes to the assistant may hold: the numbers (in any case), the title, the text, the address.</summary>
    private static readonly string[] Secrets = ["PRET-00", Title, Text, "constat d'état", "intranet.example", "regles/PRET"];

    [GeneratedRegex(@"\\+u([0-9a-fA-F]{4})")]
    private static partial Regex Escape();

    public static TheoryData<EngineKind, string> EnginesAndRoles
    {
        get
        {
            var data = new TheoryData<EngineKind, string>();
            foreach (var kind in new[] { EngineKind.Sqlite, EngineKind.SqlServer })
            {
                foreach (var role in new[] { Logins.Reader, Logins.Contributor, Logins.Facilitator })
                    data.Add(kind, role);
            }
            return data;
        }
    }

    private static TestConnector Anthropic(ApiHost host) =>
        host.Services.GetServices<IAssistantConnector>().OfType<TestConnector>().Single(item => item.Kind == AssistantConnector.Anthropic);

    private static async Task SetAsync(ApiHost host)
    {
        using var admin = host.As(Logins.Admin);
        var version = (await admin.GetAsync("/api/admin/assistant")).Ok().GetProperty("version").GetInt32();
        (await admin.PutAsync("/api/admin/assistant", new { connector = "anthropic", secret = Key, allowed_classifications = new[] { "internal" } }, version)).Ok();
    }

    private static object Sheet(string purpose, string[] rules) => new { fields = new { purpose = new { value = purpose } }, rules };

    private static string Url(Guid stepId, string tail = "") => $"/api/steps/{stepId}/sheet{tail}";

    /// <summary>The prompt as one text, every JSON escape undone at any depth, so that a text escaped in an entry is found as written.</summary>
    private static string Whole(AssistantPrompt prompt) =>
        Escape().Replace(JsonSerializer.Serialize(prompt, Relaxed), match => ((char)int.Parse(match.Groups[1].Value, NumberStyles.HexNumber, CultureInfo.InvariantCulture)).ToString());

    /// <summary>The case of the framing, built by the facilitator: the rule set, step A validated then emptied in its draft, step B in the lane of the contributor.</summary>
    private static async Task<(ApiProject Project, Guid StepA, Guid StepB)> CaseAsync(ApiHost host)
    {
        var project = await ApiProject.CreateAsync(host);
        using var facilitator = project.Facilitator;
        var document = $$"""
            { "formatVersion": "1.0", "defaultLanguage": "fr", "rules": [
              { "id": "PRET-001", "title": "{{Title}}", "text": "{{Text}}", "status": "approved", "url": "{{Address}}" } ] }
            """;
        await TestRules.LoadAsync(facilitator, project.Id, TestRules.Bytes(document));

        var stepA = await StepSheets.StepAsync(project, 0, "Préparer la sortie");
        var saved = (await facilitator.PutAsync(Url(stepA), Sheet("Préparer", ["PRET-001"]), await StepSheets.ReadVersionAsync(facilitator, stepA))).Ok();
        var validated = (await facilitator.PostAsync(Url(stepA, "/validate"), null, StepSheets.VersionOf(saved))).Ok();
        (await facilitator.PutAsync(Url(stepA), Sheet("Préparer autrement", []), StepSheets.VersionOf(validated))).Ok();

        var lane = (await facilitator.PostAsync($"/api/maps/{project.RootMapId}/lanes", new { name = "Accueil" })).Ok().GetProperty("id").GetGuid();
        var stepB = await StepSheets.StepAsync(project, 1, "Recevoir le retour", laneId: lane);
        (await facilitator.PutAsync(Url(stepB), Sheet("Recevoir", ["PRET-002"]), await StepSheets.ReadVersionAsync(facilitator, stepB))).Ok();
        await StepSheets.MakeContributorActorAsync(project, lane);
        return (project, stepA, stepB);
    }

    [Theory]
    [MemberData(nameof(EnginesAndRoles))]
    public async Task What_the_assistant_receives_carries_no_text_of_a_rule_nor_a_cited_number(EngineKind kind, string role)
    {
        var host = await hosts.OfAsync(kind);
        var (project, stepA, stepB) = await CaseAsync(host);
        await SetAsync(host);
        var connector = Anthropic(host);
        using var client = host.As(role);
        // The case holds what it must, as this person reads the rule set: the reader sees A cite PRET-001 (validated) and
        // nothing of B; the contributor sees A validated and the draft of B (PRET-002); the facilitator sees the drafts.
        var rules = await TestRules.ReadAsync(client, project.Id);
        var seen = (rules.GetProperty("rules")[0].GetProperty("steps").GetArrayLength(),
            string.Join(' ', rules.GetProperty("unknown").EnumerateArray().Select(item => item.GetProperty("id").GetString())));
        Assert.Equal(role == Logins.Reader ? (1, "") : role == Logins.Contributor ? (1, "PRET-002") : (0, "PRET-002"), seen);

        connector.Next(Answer);
        var reply = await client.PostAsync($"/api/maps/{project.RootMapId}/assistant/exchanges", new { intent = "free", request = "Que fait-on ?", selection = Array.Empty<string>(), history = Array.Empty<object>() });
        Assert.Equal(200, reply.Status);
        var prompt = connector.Prompts[^1];
        var whole = Whole(prompt);
        var map = await project.MapAsync();
        string CodeOf(Guid step) => map.GetProperty("steps").EnumerateArray().Single(item => item.GetProperty("id").GetGuid() == step).GetProperty("code").GetString()!;
        // What goes holds the map and its steps: the test reads a real description, not an empty one.
        Assert.Contains(CodeOf(stepA), prompt.OpenMap!, StringComparison.Ordinal);
        Assert.Contains(CodeOf(stepB), whole, StringComparison.Ordinal);
        Assert.False(string.IsNullOrEmpty(prompt.Schema));
        foreach (var secret in Secrets)
            Assert.False(whole.Contains(secret, StringComparison.OrdinalIgnoreCase), $"{role}: « {secret} » goes to the assistant");
    }

    [Theory]
    [MemberData(nameof(Engines.All), MemberType = typeof(Engines))]
    public async Task A_proposal_applied_keeps_the_numbers_the_sheets_cite(EngineKind kind)
    {
        var host = await hosts.OfAsync(kind);
        var (project, stepA, stepB) = await CaseAsync(host);
        using var facilitator = project.Facilitator;
        var map = await project.MapAsync();
        JsonElement Of(string collection, Guid id) => map.GetProperty(collection).EnumerateArray().Single(item => item.GetProperty("id").GetGuid() == id);
        string Code(JsonElement item) => item.GetProperty("code").GetString()!;
        var stepItemA = Of("steps", stepA);
        var stepItemB = Of("steps", stepB);
        var laneA = Of("lanes", stepItemA.GetProperty("lane_id").GetGuid());
        var laneB = Of("lanes", stepItemB.GetProperty("lane_id").GetGuid());
        // The proposal keeps both steps, renames A and adds a third step after B.
        var pmap = JsonSerializer.Serialize(new
        {
            format = "topogenia", version = "1.1", project = new { name = "Projet", code = project.Code },
            map = new
            {
                lanes = new object[] { new { id = Code(laneA), name = laneA.GetProperty("name").GetString() }, new { id = Code(laneB), name = laneB.GetProperty("name").GetString() } },
                steps = new object[]
                {
                    new { id = Code(stepItemA), lane = Code(laneA), label = "Préparer la sortie de l'œuvre", column = 0 },
                    new { id = Code(stepItemB), lane = Code(laneB), label = "Recevoir le retour", column = 1 },
                    new { id = "nouvelle", lane = Code(laneB), label = "Ranger l'œuvre", column = 2 },
                },
                flows = Array.Empty<object>(),
            },
        });
        var preview = (await facilitator.PostAsync($"/api/maps/{project.RootMapId}/assistant/preview", new { pmap })).Ok();
        (await facilitator.PostAsync($"/api/maps/{project.RootMapId}/assistant/apply", new { pmap }, preview.GetProperty("structure_version").GetInt32())).Ok();

        string Rules(JsonElement sheet) => string.Join(' ', sheet.GetProperty("content").GetProperty("rule_ids").EnumerateArray().Select(id => id.GetString()));
        using var reader = project.Reader;
        Assert.Equal(("", "PRET-002"), (Rules((await facilitator.GetAsync(Url(stepA))).Ok()), Rules((await facilitator.GetAsync(Url(stepB))).Ok())));
        Assert.Equal("PRET-001", Rules((await reader.GetAsync(Url(stepA))).Ok()));
        Assert.Equal("Préparer la sortie de l'œuvre", (await project.MapAsync()).GetProperty("steps").EnumerateArray()
            .Single(item => item.GetProperty("id").GetGuid() == stepA).GetProperty("label").GetString());
    }
}
