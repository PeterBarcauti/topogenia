// InsertionOnMarkedFlowRoutesTests.cs
// A flow marked « to check » cut by an insertion, through the whole host on both databases: a file on the flow, a file or a step after or before another step; the half that keeps the label keeps the mark, and one undo gives it back.

using System.Text.Json;
using Topogenia.Host.Tests.Assistant;
using Topogenia.Host.Tests.Infrastructure;
using Topogenia.Persistence.Tests.Infrastructure;

namespace Topogenia.Host.Tests.Exchange;

public sealed class InsertionOnMarkedFlowRoutesTests(ApiHosts hosts) : IClassFixture<ApiHosts>
{
    /// <summary>Three steps in a line: the label of the first flow is to check, the second one is sure.</summary>
    private const string Line = """
        {
          "format": "topogenia", "version": "1.7",
          "project": { "name": "Relevés", "language": "fr" },
          "map": {
            "lanes": [ { "id": "c1", "name": "Atelier" } ],
            "steps": [ { "id": "e1", "lane": "c1", "label": "Mesurer", "column": 0 }, { "id": "e2", "lane": "c1", "label": "Valider", "column": 1 },
              { "id": "e3", "lane": "c1", "label": "Archiver", "column": 2 } ],
            "flows": [ { "source": "e1", "target": "e2", "label": "prêt", "needs_review": true }, { "source": "e2", "target": "e3", "label": "signé" } ]
          }
        }
        """;

    private const string Checking = """
        {
          "format": "topogenia", "version": "1.1",
          "project": { "name": "Contrôler" },
          "map": { "lanes": [ { "id": "c1", "name": "Atelier" } ], "steps": [ { "id": "e1", "lane": "c1", "label": "Regarder", "column": 0 } ] }
        }
        """;

    /// <summary>The ways an insertion cuts the flow from a step to the next one.</summary>
    public enum Way
    {
        FileOnFlow,
        FileAfter,
        FileBefore,
        StepAfter,
        StepBefore,
    }

    public static TheoryData<EngineKind, Way> Ways()
    {
        var cases = new TheoryData<EngineKind, Way>();
        foreach (var kind in new[] { EngineKind.Sqlite, EngineKind.SqlServer })
        {
            foreach (var way in Enum.GetValues<Way>())
                cases.Add(kind, way);
        }
        return cases;
    }

    /// <summary>The flows of the map as « source > target : label », then « to check » for one marked, in order.</summary>
    private static string[] Flows(JsonElement map)
    {
        var labels = map.GetProperty("steps").EnumerateArray().ToDictionary(step => step.GetProperty("id").GetGuid(), step => step.GetProperty("label").GetString());
        return [.. map.GetProperty("flows").EnumerateArray().Select(flow =>
            $"{labels[flow.GetProperty("source_step_id").GetGuid()]} > {labels[flow.GetProperty("target_step_id").GetGuid()]} : {flow.GetProperty("label").GetString()}"
            + (flow.GetProperty("needs_review").GetBoolean() ? " to check" : string.Empty)).Order(StringComparer.Ordinal)];
    }

    /// <summary>Inserts a step between two steps that a flow joins, in one of the ways.</summary>
    private static async Task InsertAsync(ProposalBench bench, Way way, string source, string target)
    {
        var map = await bench.MapAsync();
        var steps = map.GetProperty("steps").EnumerateArray().ToDictionary(step => step.GetProperty("label").GetString()!, step => step.GetProperty("id").GetGuid());
        if (way is Way.StepAfter or Way.StepBefore)
        {
            var (anchor, position) = way == Way.StepAfter ? (steps[source], "after") : (steps[target], "before");
            (await bench.Client.PostAsync($"/api/steps/{anchor}/insert", new { position, label = "Contrôler" })).Ok();
            return;
        }
        var lane = map.GetProperty("lanes")[0].GetProperty("id").GetGuid();
        var flow = map.GetProperty("flows").EnumerateArray().Single(flow => flow.GetProperty("source_step_id").GetGuid() == steps[source]).GetProperty("id").GetGuid();
        object body = way switch
        {
            Way.FileOnFlow => new { content = Checking, lane_id = lane, flow_id = flow },
            Way.FileAfter => new { content = Checking, lane_id = lane, anchor_step_id = steps[source], position = "after" },
            _ => new { content = Checking, lane_id = lane, anchor_step_id = steps[target], position = "before" },
        };
        (await bench.Client.PostAsync($"/api/maps/{bench.MapId}/insert-pmap", body, map.GetProperty("structure_version").GetInt32())).Ok();
    }

    [Theory]
    [MemberData(nameof(Ways))]
    public async Task The_half_that_keeps_the_label_of_a_flow_to_check_keeps_the_mark_and_one_undo_gives_it_back(EngineKind kind, Way way)
    {
        using var bench = await ProposalBench.OpenAsync(await hosts.OfAsync(kind), Line);
        string[] before = ["Mesurer > Valider : prêt to check", "Valider > Archiver : signé"];
        string[] cut = ["Contrôler > Valider : ", "Mesurer > Contrôler : prêt to check", "Valider > Archiver : signé"];
        Assert.Equal(before, Flows(await bench.MapAsync()));

        await InsertAsync(bench, way, "Mesurer", "Valider");
        Assert.Equal(cut, Flows(await bench.MapAsync()));

        (await bench.Client.PostAsync($"/api/maps/{bench.MapId}/undo")).Ok();
        Assert.Equal(before, Flows(await bench.MapAsync()));
        (await bench.Client.PostAsync($"/api/maps/{bench.MapId}/redo")).Ok();
        Assert.Equal(cut, Flows(await bench.MapAsync()));
    }

    /// <summary>The witness: a flow without the mark gives none, and the one marked beside it keeps its own.</summary>
    [Theory]
    [MemberData(nameof(Ways))]
    public async Task A_flow_that_is_not_to_check_gives_no_mark_to_its_halves(EngineKind kind, Way way)
    {
        using var bench = await ProposalBench.OpenAsync(await hosts.OfAsync(kind), Line);

        await InsertAsync(bench, way, "Valider", "Archiver");

        Assert.Equal(["Contrôler > Archiver : ", "Mesurer > Valider : prêt to check", "Valider > Contrôler : signé"], Flows(await bench.MapAsync()));
    }
}
