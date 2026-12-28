// ProposalRolesTests.cs
// The roles of the RACI of a proposal applied to the map open, through the whole host: shown by the preview, set on the steps kept, gone down and new of every level, in the operation of the proposal, undone and redone with it; a role left out stays, a translation sets none.

using System.Text.Json;
using System.Text.Json.Nodes;
using Topogenia.Host.Tests.Infrastructure;
using Topogenia.Persistence.Tests.Infrastructure;

namespace Topogenia.Host.Tests.Assistant;

public sealed class ProposalRolesTests(ApiHosts hosts) : IClassFixture<ApiHosts>
{
    /// <summary>Three lanes, three steps of the first one with two, one and no roles, and a detailed step whose map has a role.</summary>
    private const string Purchases = """
        {
          "format": "topogenia", "version": "1.1", "project": { "name": "Achats", "language": "fr" },
          "map": {
            "lanes": [ { "id": "c1", "name": "Demandeur" }, { "id": "c2", "name": "Achats" }, { "id": "c3", "name": "Direction" } ],
            "steps": [
              { "id": "e1", "lane": "c1", "label": "Saisir", "column": 0, "raci": { "c2": "A", "c3": "C" } },
              { "id": "e2", "lane": "c1", "label": "Envoyer", "column": 1, "raci": { "c3": "I" } },
              { "id": "e3", "lane": "c1", "label": "Classer", "column": 2 },
              { "id": "e4", "lane": "c2", "label": "Traiter", "column": 3,
                "sub_map": {
                  "lanes": [ { "id": "d1", "name": "Achats" }, { "id": "d2", "name": "Direction" } ],
                  "steps": [ { "id": "e5", "lane": "d1", "label": "Vérifier", "raci": { "d2": "C" } } ],
                  "flows": []
                } }
            ],
            "flows": [ { "source": "e1", "target": "e2" }, { "source": "e3", "target": "e4" } ]
          }
        }
        """;

    private static readonly string[] RootBefore = ["Envoyer | Direction | I", "Saisir | Achats | A", "Saisir | Direction | C"];

    private static Guid DetailOf(JsonElement map, string label) =>
        map.GetProperty("steps").EnumerateArray().Single(step => step.GetProperty("label").GetString() == label).GetProperty("sub_map_id").GetGuid();

    private static JsonNode StepOf(JsonObject proposal, int rank) => proposal["map"]!["steps"]![rank - 1]!;

    /// <summary>The proposal of a model that reorganises the first level, its codes written for `%`.</summary>
    private static JsonNode Written(ProposalBench bench, string map) => JsonNode.Parse(
        """{ "format": "topogenia", "version": "1.5", "project": { "name": "Achats", "language": "fr" }, "map": """ + map.Replace("%", bench.Code, StringComparison.Ordinal) + " }")!;

    [Theory]
    [MemberData(nameof(Engines.All), MemberType = typeof(Engines))]
    public async Task The_roles_of_a_proposal_are_previewed_set_with_it_and_undone_and_redone_with_it(EngineKind kind)
    {
        using var bench = await ProposalBench.OpenAsync(await hosts.OfAsync(kind), Purchases);
        var detail = DetailOf(await bench.MapAsync(), "Traiter");
        var (purchasing, management) = ($"{bench.Code}-C02", $"{bench.Code}-C03");
        var proposal = await bench.CopyAsync();
        // The approval changes hands with the role of the other lane; the role of the second step is left out; the letter S is
        // one the setting does not offer; the approver of the detail is new.
        StepOf(proposal, 1)["raci"] = new JsonObject { [purchasing] = "C", [management] = "A" };
        StepOf(proposal, 2).AsObject().Remove("raci");
        StepOf(proposal, 3)["raci"] = new JsonObject { [purchasing] = "S" };
        var inside = StepOf(proposal, 4)["sub_map"]!;
        inside["steps"]![0]!["raci"] = new JsonObject { [inside["lanes"]![1]!["id"]!.GetValue<string>()] = "A" };
        proposal["map"]!["lanes"]!.AsArray().Add(new JsonObject { ["id"] = "qualite", ["name"] = "Qualité" });
        proposal["map"]!["steps"]!.AsArray().Add(new JsonObject
        {
            ["id"] = "neuf", ["lane"] = $"{bench.Code}-C01", ["label"] = "Relire", ["column"] = 4, ["raci"] = new JsonObject { [management] = "I", ["qualite"] = "A" },
        });

        var preview = await bench.ApplyAsync(proposal);

        Assert.Equal(["lane - added ", $"step {bench.Step(1)} changed raci", $"step {bench.Step(3)} changed raci", "step - added ", $"step {bench.Step(5)} changed raci"],
            ProposalBench.Changes(preview));
        string[] root = ["Classer | Achats | S", "Envoyer | Direction | I", "Relire | Direction | I", "Relire | Qualité | A", "Saisir | Achats | C", "Saisir | Direction | A"];
        Assert.Equal(root, await bench.MatrixAsync());
        Assert.Equal(["Vérifier | Direction | A"], await bench.MatrixAsync(detail));

        var undone = (await bench.Client.PostAsync($"/api/maps/{bench.MapId}/undo")).Ok();
        Assert.Equal(0, undone.GetProperty("history").GetProperty("undo").GetArrayLength());
        Assert.Equal(RootBefore, await bench.MatrixAsync());
        Assert.Equal(["Vérifier | Direction | C"], await bench.MatrixAsync(detail));

        (await bench.Client.PostAsync($"/api/maps/{bench.MapId}/redo")).Ok();
        Assert.Equal(root, await bench.MatrixAsync());
        Assert.Equal(["Vérifier | Direction | A"], await bench.MatrixAsync(detail));
    }

    [Theory]
    [MemberData(nameof(Engines.All), MemberType = typeof(Engines))]
    public async Task A_proposal_that_only_brings_a_role_has_something_to_apply_and_one_that_brings_the_same_roles_has_nothing(EngineKind kind)
    {
        using var bench = await ProposalBench.OpenAsync(await hosts.OfAsync(kind), Purchases);
        var proposal = await bench.CopyAsync();
        var same = await bench.PreviewAsync(proposal);
        Assert.True(same.GetProperty("empty").GetBoolean());
        Assert.Empty(ProposalBench.Changes(same));
        var versions = (await bench.WorkspaceAsync()).All<Domain.Model.Step>().ToDictionary(step => step.Code, step => step.Version);

        StepOf(proposal, 3)["raci"] = new JsonObject { [$"{bench.Code}-C03"] = "A" };
        var preview = await bench.ApplyAsync(proposal);

        Assert.False(preview.GetProperty("empty").GetBoolean());
        Assert.Equal([$"step {bench.Step(3)} changed raci"], ProposalBench.Changes(preview));
        Assert.Equal([.. RootBefore.Prepend("Classer | Direction | A")], await bench.MatrixAsync());
        // The version of a step moves on with its roles, as when they are typed in the matrix; no other step moves.
        var after = (await bench.WorkspaceAsync()).All<Domain.Model.Step>().Where(step => step.Version != versions[step.Code]).Select(step => step.Code);
        Assert.Equal([bench.Step(3)], after);
    }

    [Theory]
    [MemberData(nameof(Engines.All), MemberType = typeof(Engines))]
    public async Task The_roles_reach_the_steps_gone_down_new_and_pushed_of_every_level(EngineKind kind)
    {
        using var bench = await ProposalBench.OpenAsync(await hosts.OfAsync(kind), Purchases);
        // The detailed step, left out, stays and pushes the new steps of its lane; the identifiers of two new
        // steps are the codes the other one will be given; two levels are made for the steps that go down, one for no step.
        var proposal = Written(bench, """
            {
              "lanes": [ { "id": "%-C03", "name": "Direction" }, { "id": "%-C01", "name": "Demandeur" }, { "id": "%-C02", "name": "Achats" } ],
              "steps": [
                { "id": "%-E009", "lane": "%-C02", "label": "Payer", "column": 4, "raci": { "%-C01": "S" } },
                { "id": "%-E008", "lane": "%-C02", "label": "Commander", "column": 3, "raci": { "%-C03": "C" } },
                { "id": "controle", "lane": "%-C01", "label": "Contrôler", "column": 1, "raci": { "%-C03": "I" },
                  "sub_map": {
                    "lanes": [ { "id": "k1", "name": "Qualité" }, { "id": "k2", "name": "Demandeur" } ],
                    "steps": [ { "id": "k3", "lane": "k2", "label": "Mesurer", "column": 0, "raci": { "k1": "A" } } ], "flows": []
                  } },
                { "id": "prepare", "lane": "%-C01", "label": "Préparer", "column": 0, "raci": { "%-C03": "A" },
                  "sub_map": {
                    "lanes": [ { "id": "p1", "name": "Demandeur" }, { "id": "p2", "name": "Achats" }, { "id": "p3", "name": "Direction" } ],
                    "steps": [
                      { "id": "p4", "lane": "p2", "label": "Chiffrer", "column": 2, "raci": { "p1": "C" } },
                      { "id": "%-E001", "lane": "p1", "label": "Saisir", "column": 0, "raci": { "p2": "A", "p3": "C" } },
                      { "id": "%-E002", "lane": "p1", "label": "Envoyer", "column": 1, "raci": { "p3": "A" } },
                      { "id": "range", "lane": "p1", "label": "Ranger", "column": 3, "raci": { "p2": "I" },
                        "sub_map": {
                          "lanes": [ { "id": "r1", "name": "Demandeur" }, { "id": "r2", "name": "Archives" } ],
                          "steps": [ { "id": "%-E003", "lane": "r1", "label": "Classer", "column": 0, "raci": { "r2": "C" } } ], "flows": []
                        } }
                    ],
                    "flows": [ { "source": "%-E001", "target": "%-E002" } ]
                  } }
              ],
              "flows": []
            }
            """);

        var preview = await bench.ApplyAsync(proposal);

        Assert.Equal([$"step_kept:{bench.Step(4)}"], ProposalBench.Warnings(preview));
        Assert.Equal([$"step {bench.Step(1)} changed level", $"step {bench.Step(2)} changed level,raci", $"step {bench.Step(3)} changed level,raci"],
            ProposalBench.Changes(preview).Where(change => change.StartsWith($"step {bench.Code}", StringComparison.Ordinal)).Order(StringComparer.Ordinal));
        var root = await bench.MapAsync();
        Assert.Equal(["Commander 3", "Payer 5", "Traiter 4"], root.GetProperty("steps").EnumerateArray().Where(step => step.GetProperty("column").GetInt32() > 1)
            .Select(step => $"{step.GetProperty("label").GetString()} {step.GetProperty("column").GetInt32()}").Order(StringComparer.Ordinal));
        Assert.Equal(["Commander | Direction | C", "Contrôler | Direction | I", "Payer | Demandeur | S", "Préparer | Direction | A"], await bench.MatrixAsync());
        Assert.Equal(["Mesurer | Qualité | A"], await bench.MatrixAsync(DetailOf(root, "Contrôler")));
        var prepare = await bench.MapAsync(DetailOf(root, "Préparer"));
        Assert.Equal(["Chiffrer | Demandeur | C", "Envoyer | Direction | A", "Ranger | Achats | I", "Saisir | Achats | A", "Saisir | Direction | C"],
            await bench.MatrixAsync(DetailOf(root, "Préparer")));
        Assert.Equal(["Classer | Archives | C"], await bench.MatrixAsync(DetailOf(prepare, "Ranger")));

        (await bench.Client.PostAsync($"/api/maps/{bench.MapId}/undo")).Ok();
        Assert.Equal(RootBefore, await bench.MatrixAsync());
    }

    [Theory]
    [MemberData(nameof(Engines.All), MemberType = typeof(Engines))]
    public async Task A_translation_sets_no_role_and_a_role_typed_since_the_preview_refuses_the_proposal(EngineKind kind)
    {
        using var bench = await ProposalBench.OpenAsync(await hosts.OfAsync(kind), Purchases);
        var proposal = await bench.CopyAsync();
        StepOf(proposal, 3)["raci"] = new JsonObject { [$"{bench.Code}-C03"] = "A" };
        StepOf(proposal, 3)["translations"] = new JsonObject { ["en"] = "File" };

        var translation = await bench.ApplyAsync(proposal, "en");
        Assert.Equal([$"step {bench.Step(3)} changed translations"], ProposalBench.Changes(translation));
        Assert.Equal(RootBefore, await bench.MatrixAsync());

        var stale = ProposalBench.VersionOf(await bench.PreviewAsync(proposal));
        var map = await bench.MapAsync();
        var step = map.GetProperty("steps").EnumerateArray().Single(item => item.GetProperty("label").GetString() == "Classer");
        var lane = map.GetProperty("lanes").EnumerateArray().Single(item => item.GetProperty("name").GetString() == "Achats").GetProperty("id").GetGuid();
        (await bench.Client.PutAsync($"/api/steps/{step.GetProperty("id").GetGuid()}/raci", new { lane_id = lane, role = "A" }, step.GetProperty("version").GetInt32())).Ok();
        (await bench.TryApplyAsync(proposal, stale)).Refused(409, "CONFLIT_VERSION");
        Assert.Equal([.. RootBefore.Prepend("Classer | Achats | A")], await bench.MatrixAsync());
    }
}
