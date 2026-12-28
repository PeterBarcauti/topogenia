// ProposalLevelFlowsTests.cs
// A proposal that takes down a level two steps joined by a flow and does not keep that flow, through the whole host: a step put between them, the two steps on two levels, the flow left out, the note of a flow cut; applied, undone and redone.

using System.Text.Json.Nodes;
using Topogenia.Host.Tests.Infrastructure;
using Topogenia.Persistence.Tests.Infrastructure;

namespace Topogenia.Host.Tests.Assistant;

public sealed class ProposalLevelFlowsTests(ApiHosts hosts) : IClassFixture<ApiHosts>
{
    /// <summary>Three steps in a row; the flow that leaves the second one bears a note.</summary>
    private const string Row = """
        {
          "format": "topogenia", "version": "1.7", "project": { "name": "Achats", "language": "fr" },
          "map": {
            "lanes": [ { "id": "c1", "name": "Demandeur" } ],
            "steps": [
              { "id": "e1", "lane": "c1", "label": "Saisir", "column": 0 }, { "id": "e2", "lane": "c1", "label": "Envoyer", "column": 1 },
              { "id": "e3", "lane": "c1", "label": "Traiter", "column": 2 }
            ],
            "flows": [ { "source": "e1", "target": "e2" }, { "source": "e2", "target": "e3", "notes": [ { "text": "Souvent en retard" } ] } ]
          }
        }
        """;

    private const string Down = """{ "id": "%-E001", "lane": "p1", "label": "Saisir", "column": 0 }, { "id": "%-E002", "lane": "p1", "label": "Envoyer", "column": 2 }""";

    private static readonly string[] FlowsBefore = ["Envoyer -> Traiter", "Saisir -> Envoyer"];

    /// <summary>The root map with a new step that holds the first two, and what the proposal puts beside it.</summary>
    private static string Root(string steps, string flows, string beside = "", string rootFlows = """{ "source": "prepare", "target": "%-E003" }""") => $$"""
        {
          "lanes": [ { "id": "%-C01", "name": "Demandeur" } ],
          "steps": [
            { "id": "prepare", "lane": "%-C01", "label": "Préparer", "column": 0,
              "sub_map": { "lanes": [ { "id": "p1", "name": "Demandeur" } ], "steps": [ {{steps}} ], "flows": [ {{flows}} ] } },
            {{beside}} { "id": "%-E003", "lane": "%-C01", "label": "Traiter", "column": 2 }
          ],
          "flows": [ {{rootFlows}} ]
        }
        """;

    private static async Task<List<string>> FlowsAsync(ProposalBench bench, Guid? mapId = null)
    {
        var map = await bench.MapAsync(mapId);
        var labels = map.GetProperty("steps").EnumerateArray().ToDictionary(step => step.GetProperty("id").GetGuid(), step => step.GetProperty("label").GetString());
        return [.. map.GetProperty("flows").EnumerateArray().Select(flow => $"{labels[flow.GetProperty("source_step_id").GetGuid()]} -> {labels[flow.GetProperty("target_step_id").GetGuid()]}").Order(StringComparer.Ordinal)];
    }

    private static async Task<Guid> DetailAsync(ProposalBench bench, string label, Guid? mapId = null) =>
        (await bench.MapAsync(mapId)).GetProperty("steps").EnumerateArray().Single(step => step.GetProperty("label").GetString() == label).GetProperty("sub_map_id").GetGuid();

    /// <summary>Applies the proposal, checks its flows level by level, undoes it, then does it again.</summary>
    private async Task AssertAppliedUndoneAndRedoneAsync(EngineKind kind, string map, params (string? Step, string[] Flows)[] levels)
    {
        using var bench = await ProposalBench.OpenAsync(await hosts.OfAsync(kind), Row);
        Assert.Equal(FlowsBefore, await FlowsAsync(bench));
        var proposal = JsonNode.Parse("""{ "format": "topogenia", "version": "1.5", "project": { "name": "Achats", "language": "fr" }, "map": """
            + map.Replace("%", bench.Code, StringComparison.Ordinal) + " }")!;

        var preview = await bench.ApplyAsync(proposal);
        Assert.Equal("in_place", preview.GetProperty("mode").GetString());
        await AssertLevelsAsync(bench, levels);

        (await bench.Client.PostAsync($"/api/maps/{bench.MapId}/undo")).Ok();
        Assert.Equal(FlowsBefore, await FlowsAsync(bench));
        var note = Assert.Single((await bench.WorkspaceAsync()).All<Domain.Model.MapNote>());
        Assert.Null(note.DeletedAt);

        (await bench.Client.PostAsync($"/api/maps/{bench.MapId}/redo")).Ok();
        await AssertLevelsAsync(bench, levels);
    }

    private static async Task AssertLevelsAsync(ProposalBench bench, (string? Step, string[] Flows)[] levels)
    {
        Guid? map = null;
        foreach (var (step, flows) in levels)
        {
            map = step is null ? null : await DetailAsync(bench, step, map);
            Assert.Equal(flows, await FlowsAsync(bench, map));
        }
    }

    [Theory]
    [MemberData(nameof(Engines.All), MemberType = typeof(Engines))]
    public async Task A_step_is_put_between_two_steps_that_go_down_together(EngineKind kind) =>
        await AssertAppliedUndoneAndRedoneAsync(kind,
            Root(Down + """, { "id": "relit", "lane": "p1", "label": "Relire", "column": 1 }""",
                """{ "source": "%-E001", "target": "relit" }, { "source": "relit", "target": "%-E002" }"""),
            (null, ["Préparer -> Traiter"]), ("Préparer", ["Relire -> Envoyer", "Saisir -> Relire"]));

    [Theory]
    [MemberData(nameof(Engines.All), MemberType = typeof(Engines))]
    public async Task Two_steps_joined_by_a_flow_go_down_to_two_levels(EngineKind kind) =>
        await AssertAppliedUndoneAndRedoneAsync(kind,
            Root("""
                { "id": "%-E001", "lane": "p1", "label": "Saisir", "column": 0 },
                { "id": "range", "lane": "p1", "label": "Ranger", "column": 1,
                  "sub_map": { "lanes": [ { "id": "r1", "name": "Demandeur" } ], "steps": [ { "id": "%-E002", "lane": "r1", "label": "Envoyer", "column": 0 } ], "flows": [] } }
                """, """{ "source": "%-E001", "target": "range" }"""),
            (null, ["Préparer -> Traiter"]), ("Préparer", ["Saisir -> Ranger"]), ("Ranger", []));

    [Theory]
    [MemberData(nameof(Engines.All), MemberType = typeof(Engines))]
    public async Task The_flow_between_two_steps_that_go_down_is_left_out(EngineKind kind) =>
        await AssertAppliedUndoneAndRedoneAsync(kind, Root(Down, string.Empty), (null, ["Préparer -> Traiter"]), ("Préparer", []));

    [Theory]
    [MemberData(nameof(Engines.All), MemberType = typeof(Engines))]
    public async Task A_step_is_put_after_the_steps_gone_down_on_a_flow_that_bears_a_note(EngineKind kind) =>
        await AssertAppliedUndoneAndRedoneAsync(kind,
            Root(Down, """{ "source": "%-E001", "target": "%-E002" }""", """{ "id": "relit", "lane": "%-C01", "label": "Relire", "column": 1 },""",
                """{ "source": "prepare", "target": "relit" }, { "source": "relit", "target": "%-E003" }"""),
            (null, ["Préparer -> Relire", "Relire -> Traiter"]), ("Préparer", ["Saisir -> Envoyer"]));
}
