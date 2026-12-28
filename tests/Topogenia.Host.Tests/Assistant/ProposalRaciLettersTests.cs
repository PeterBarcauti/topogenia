// ProposalRaciLettersTests.cs
// The letters of the RACI in a proposal of the assistant through the whole host (T-FICR-09 as revised on 16/11/2026): every letter of the RACI is read whatever the setting, from a model as from a pasted reply, in the preview, in the application and in a new project; another letter is refused.

using System.Text.Json;
using System.Text.Json.Nodes;
using Microsoft.Extensions.DependencyInjection;
using Topogenia.Application.Assistant;
using Topogenia.Application.Ports;
using Topogenia.Host.Tests.Infrastructure;
using Topogenia.Persistence.Tests.Infrastructure;

namespace Topogenia.Host.Tests.Assistant;

public sealed class ProposalRaciLettersTests(ApiHosts hosts) : IClassFixture<ApiHosts>
{
    /// <summary>A map whose first step is supported by the second lane, as the example project has one, in an installation that offers A, C and I.</summary>
    private const string Supported = """
        {
          "format": "topogenia", "version": "1.1", "project": { "name": "Achats", "language": "fr" },
          "map": {
            "lanes": [ { "id": "c1", "name": "Demandeur" }, { "id": "c2", "name": "Achats" }, { "id": "c3", "name": "Direction" } ],
            "steps": [
              { "id": "e1", "lane": "c1", "label": "Saisir la demande", "column": 0, "raci": { "c2": "S", "c3": "I" } },
              { "id": "e2", "lane": "c1", "label": "Envoyer la demande", "column": 1 }
            ],
            "flows": [ { "source": "e1", "target": "e2" } ]
          }
        }
        """;

    private static async Task<ProposalBench> OpenAsync(ApiHost host)
    {
        var bench = await ProposalBench.OpenAsync(host, Supported);
        Assert.Equal("ACI", (await bench.MapAsync()).GetProperty("raci_letters").GetString());
        return bench;
    }

    /// <summary>The map as the assistant receives it, its first step renamed: what a model gives back when it keeps everything else.</summary>
    private static async Task<JsonObject> RenamedAsync(ProposalBench bench)
    {
        var proposal = await bench.CopyAsync();
        proposal["version"] = "1.5";
        var step = proposal["map"]!["steps"]![0]!;
        Assert.Equal("S", step["raci"]![$"{bench.Code}-C02"]!.GetValue<string>());
        step["label"] = "Décrire la demande";
        return proposal;
    }

    private static JsonObject WithLetter(JsonObject proposal, string code, string letter)
    {
        var changed = proposal.DeepClone().AsObject();
        changed["map"]!["steps"]![1]!["raci"] = new JsonObject { [$"{code}-C02"] = letter };
        return changed;
    }

    private static string Reply(JsonNode proposal) => JsonSerializer.Serialize(new
    {
        form = "proposal", message = "Une étape renommée.", cited = Array.Empty<string>(), questions = Array.Empty<object>(), findings = Array.Empty<object>(),
        pmap = proposal.ToJsonString(),
    });

    /// <summary>The connector of the test, allowed for a project opened from a file, which is confidential.</summary>
    private static async Task SetAsync(ApiHost host, string connector)
    {
        using var admin = host.As(Logins.Admin);
        var version = (await admin.GetAsync("/api/admin/assistant")).Ok().GetProperty("version").GetInt32();
        (await admin.PutAsync("/api/admin/assistant",
            new { connector, secret = connector == "anthropic" ? "sk-ant-test-raci-0123456789" : null, allowed_classifications = new[] { "internal", "confidential" } }, version)).Ok();
    }

    private static List<string?> FaultsOf(JsonElement reply) =>
        [.. reply.GetProperty("reply").GetProperty("proposal").GetProperty("faults").EnumerateArray().Select(fault => fault.GetProperty("code").GetString())];

    [Theory]
    [MemberData(nameof(Engines.All), MemberType = typeof(Engines))]
    public async Task A_proposal_that_gives_back_the_s_of_the_map_is_previewed_and_applied_and_the_matrix_keeps_it(EngineKind kind)
    {
        using var bench = await OpenAsync(await hosts.OfAsync(kind));
        var preview = await bench.ApplyAsync(await RenamedAsync(bench));

        Assert.Equal("in_place", preview.GetProperty("mode").GetString());
        Assert.Equal([$"step {bench.Step(1)} changed label"], ProposalBench.Changes(preview));
        Assert.Equal(["Décrire la demande | Achats | S", "Décrire la demande | Direction | I"], await bench.MatrixAsync());
    }

    [Theory]
    [MemberData(nameof(Engines.All), MemberType = typeof(Engines))]
    public async Task A_pasted_reply_with_an_s_has_no_fault_and_opens_as_a_new_project_whose_matrix_has_it(EngineKind kind)
    {
        var host = await hosts.OfAsync(kind);
        await SetAsync(host, "copy_paste");
        using var bench = await OpenAsync(host);
        var proposal = WithLetter(await RenamedAsync(bench), bench.Code, "S");

        var read = (await bench.Client.PostAsync($"/api/maps/{bench.MapId}/assistant/replies", new { intent = "modify", request = "Renomme la première étape.", reply = Reply(proposal) })).Ok();
        Assert.Empty(FaultsOf(read));
        Assert.Equal(2, read.GetProperty("reply").GetProperty("proposal").GetProperty("steps").GetInt32());

        var pmap = read.GetProperty("reply").GetProperty("proposal").GetProperty("pmap").GetString();
        var opened = (await bench.Client.PostAsync("/api/projects/import-pmap", new { content = pmap, code = ApiProject.NewCode(), name = "Achats bis", origin_map_id = bench.MapId })).Ok(201);
        Assert.Equal(["Décrire la demande | Achats | S", "Décrire la demande | Direction | I", "Envoyer la demande | Achats | S"],
            await bench.MatrixAsync(opened.GetProperty("root_map_id").GetGuid()));
    }

    [Theory]
    [MemberData(nameof(Engines.All), MemberType = typeof(Engines))]
    public async Task A_reply_of_a_model_with_an_s_is_not_sent_back_to_it(EngineKind kind)
    {
        var host = await hosts.OfAsync(kind);
        await SetAsync(host, "anthropic");
        using var bench = await OpenAsync(host);
        var connector = host.Services.GetServices<IAssistantConnector>().OfType<TestConnector>().Single(item => item.Kind == AssistantConnector.Anthropic);
        var before = connector.Prompts.Count;
        connector.Next(Reply(await RenamedAsync(bench)));

        var response = await bench.Client.PostAsync($"/api/maps/{bench.MapId}/assistant/exchanges",
            new { intent = "modify", request = "Renomme la première étape.", selection = Array.Empty<string>(), history = Array.Empty<object>() });

        Assert.Equal(200, response.Status);
        var last = JsonDocument.Parse(response.Body.Split('\n', StringSplitOptions.RemoveEmptyEntries)[^1]).RootElement;
        Assert.Equal("reply", last.GetProperty("type").GetString());
        Assert.Empty(FaultsOf(last));
        Assert.Equal(before + 1, connector.Prompts.Count);
    }

    [Theory]
    [MemberData(nameof(Engines.All), MemberType = typeof(Engines))]
    public async Task A_letter_that_is_not_one_of_the_raci_is_refused_when_pasted_previewed_and_applied(EngineKind kind)
    {
        var host = await hosts.OfAsync(kind);
        await SetAsync(host, "copy_paste");
        using var bench = await OpenAsync(host);
        var proposal = WithLetter(await RenamedAsync(bench), bench.Code, "X");

        var read = (await bench.Client.PostAsync($"/api/maps/{bench.MapId}/assistant/replies", new { intent = "modify", request = "Renomme la première étape.", reply = Reply(proposal) })).Ok();
        Assert.Equal(["PMAP_RACI_ROLE"], FaultsOf(read));
        foreach (var refusal in new[] { await bench.TryPreviewAsync(proposal), await bench.TryApplyAsync(proposal, await bench.VersionAsync()) })
        {
            var fault = Assert.Single(refusal.Refused(400, "FICHIER_INVALIDE").GetProperty("errors").EnumerateArray());
            Assert.Equal(("PMAP_RACI_ROLE", "map.steps[1].raci"), (fault.GetProperty("code").GetString(), fault.GetProperty("path").GetString()));
        }
        Assert.Equal(["Saisir la demande | Achats | S", "Saisir la demande | Direction | I"], await bench.MatrixAsync());
    }
}
