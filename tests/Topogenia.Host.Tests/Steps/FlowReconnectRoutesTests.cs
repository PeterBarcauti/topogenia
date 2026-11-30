// FlowReconnectRoutesTests.cs
// The move of one end of a flow to another step through the whole host on both databases: its version, its reply, the same step, its refusals and their order, its share, its undo and its rights (ADR 119, contract of lot 2 B).

using System.Text.Json;
using Topogenia.Host.Tests.Api;
using Topogenia.Host.Tests.Infrastructure;
using Topogenia.Persistence.Tests.Infrastructure;

namespace Topogenia.Host.Tests.Steps;

public sealed class FlowReconnectRoutesTests(ApiHosts hosts) : IClassFixture<ApiHosts>
{
    private const string Kind = "changer_extremite_lien";

    private async Task<ApiProject> ProjectAsync(EngineKind kind) => await ApiProject.CreateAsync(await hosts.OfAsync(kind));

    private static string Url(Guid flow) => $"/api/flows/{flow}/reconnect";

    private static (Guid Source, Guid Target) EndsOf(JsonElement flow) =>
        (flow.GetProperty("source_step_id").GetGuid(), flow.GetProperty("target_step_id").GetGuid());

    /// <summary>A route chosen for the flow: both sides and a passage through the aisle right of the column 0 (ADR 091).</summary>
    private static async Task<JsonElement> RouteAsync(ApiProject project, ApiClient facilitator, Guid flow) =>
        (await facilitator.PutAsync($"/api/flows/{flow}/route", new { source_side = "right", target_side = "left", via = new { aisle = 0 } },
            await project.FlowVersionAsync(flow))).Ok();

    /// <summary>The operations the user can undo on the map, the last first.</summary>
    private static List<Guid> UndoOf(JsonElement reply) =>
        [.. reply.GetProperty("history").GetProperty("undo").EnumerateArray().Select(item => item.GetProperty("operation_id").GetGuid())];

    [Theory]
    [MemberData(nameof(Engines.All), MemberType = typeof(Engines))]
    public async Task A_flow_end_is_moved_with_its_version_and_the_reply_carries_the_flow_with_its_route_left_to_the_drawing(EngineKind kind)
    {
        var project = await ProjectAsync(kind);
        using var facilitator = project.Facilitator;
        var (a, b, c) = ((await project.AddStepAsync(0, "Commander")).Id, (await project.AddStepAsync(1, "Payer")).Id, (await project.AddStepAsync(2, "Livrer")).Id);
        var flow = await project.AddFlowAsync(a, b, "oui");
        await RouteAsync(project, facilitator, flow);
        var before = await project.FlowVersionAsync(flow);
        var reply = (await facilitator.PostAsync(Url(flow), new { end = "target", step_id = c }, before)).Ok();
        Assert.Equal(flow, reply.GetProperty("id").GetGuid());
        Assert.Equal(JsonValueKind.Null, reply.GetProperty("code").ValueKind);
        Assert.Equal((0, 0), (reply.GetProperty("ids").GetArrayLength(), reply.GetProperty("warnings").GetArrayLength()));
        var operation = reply.GetProperty("operation_id").GetGuid();
        Assert.Equal(reply.GetProperty("map").GetProperty("structure_version").GetInt32(), reply.GetProperty("structure_version").GetInt32());
        var shown = StructureCalls.FlowOf(reply.GetProperty("map"), flow);
        Assert.Equal((a, c), EndsOf(shown));
        Assert.Equal("oui", shown.GetProperty("label").GetString());
        Assert.Equal(JsonValueKind.Null, shown.GetProperty("route").ValueKind);
        Assert.True(shown.GetProperty("version").GetInt32() > before);
        var last = reply.GetProperty("history").GetProperty("undo")[0];
        Assert.Equal((Kind, operation), (last.GetProperty("kind").GetString(), last.GetProperty("operation_id").GetGuid()));
        Assert.Equal((a, c), EndsOf(StructureCalls.FlowOf(await project.MapAsync(), flow)));
    }

    [Theory]
    [MemberData(nameof(Engines.All), MemberType = typeof(Engines))]
    public async Task The_same_step_writes_nothing_and_gives_no_operation(EngineKind kind)
    {
        var project = await ProjectAsync(kind);
        using var facilitator = project.Facilitator;
        var (a, b) = ((await project.AddStepAsync(0, "Commander")).Id, (await project.AddStepAsync(1, "Payer")).Id);
        var flow = await project.AddFlowAsync(a, b, "oui");
        var routed = await RouteAsync(project, facilitator, flow);
        var version = await project.FlowVersionAsync(flow);
        var reply = (await facilitator.PostAsync(Url(flow), new { end = "source", step_id = a }, version)).Ok();
        Assert.Equal(JsonValueKind.Null, reply.GetProperty("operation_id").ValueKind);
        Assert.Equal(UndoOf(routed), UndoOf(reply));
        var shown = StructureCalls.FlowOf(await project.MapAsync(), flow);
        Assert.Equal(((a, b), version), (EndsOf(shown), shown.GetProperty("version").GetInt32()));
        Assert.NotEqual(JsonValueKind.Null, shown.GetProperty("route").ValueKind);
    }

    [Theory]
    [MemberData(nameof(Engines.All), MemberType = typeof(Engines))]
    public async Task A_loop_a_step_of_another_map_an_unknown_step_and_a_drawn_pair_are_refused_and_nothing_is_written(EngineKind kind)
    {
        var project = await ProjectAsync(kind);
        using var facilitator = project.Facilitator;
        var (a, b, c) = ((await project.AddStepAsync(0, "Commander")).Id, (await project.AddStepAsync(1, "Payer")).Id, (await project.AddStepAsync(2, "Livrer")).Id);
        var detailed = (await project.AddStepAsync(3, "Archiver")).Id;
        var (subMap, subLane) = await project.DetailAsync(detailed);
        var inner = (await project.AddStepAsync(0, "Saisir", subLane, subMap)).Id;
        var elsewhere = (await (await ApiProject.CreateAsync(project.Host)).AddStepAsync(0, "Ailleurs")).Id;
        var flow = await project.AddFlowAsync(a, b, "oui");
        await project.AddFlowAsync(a, c);
        var version = await project.FlowVersionAsync(flow);
        (await facilitator.PostAsync(Url(flow), new { end = "target", step_id = a }, version)).Refused(400, "LIEN_REFLEXIF");
        (await facilitator.PostAsync(Url(flow), new { end = "target", step_id = inner }, version)).Refused(400, "LIEN_HORS_CARTE");
        (await facilitator.PostAsync(Url(flow), new { end = "source", step_id = Guid.NewGuid() }, version)).Refused(404, "INTROUVABLE");
        (await facilitator.PostAsync(Url(flow), new { end = "source", step_id = elsewhere }, version)).Refused(404, "INTROUVABLE");
        (await facilitator.PostAsync(Url(flow), new { end = "target", step_id = c }, version)).Refused(409, "LIEN_DOUBLON");
        (await facilitator.PostAsync(Url(Guid.NewGuid()), new { end = "target", step_id = c }, 1)).Refused(404, "INTROUVABLE");
        var shown = StructureCalls.FlowOf(await project.MapAsync(), flow);
        Assert.Equal(((a, b), version), (EndsOf(shown), shown.GetProperty("version").GetInt32()));
        Assert.Equal(2, StructureCalls.FlowPairs(await project.MapAsync()).Count);

        (await facilitator.DeleteAsync($"/api/flows/{flow}", version)).Ok();
        (await facilitator.PostAsync(Url(flow), new { end = "target", step_id = c }, version + 1)).Refused(404, "INTROUVABLE");
    }

    [Theory]
    [MemberData(nameof(Engines.All), MemberType = typeof(Engines))]
    public async Task An_end_other_than_source_or_target_and_a_missing_step_are_refused_on_their_field(EngineKind kind)
    {
        var project = await ProjectAsync(kind);
        using var facilitator = project.Facilitator;
        var (a, b, c) = ((await project.AddStepAsync(0, "Commander")).Id, (await project.AddStepAsync(1, "Payer")).Id, (await project.AddStepAsync(2, "Livrer")).Id);
        var flow = await project.AddFlowAsync(a, b, "oui");
        var version = await project.FlowVersionAsync(flow);
        (await facilitator.PostAsync(Url(flow), "{ end: ", version)).Refused(400, "REQUETE_INVALIDE");
        Assert.Equal("end", (await facilitator.PostAsync(Url(flow), new { end = "middle", step_id = c }, version)).Refused(400, "VALEUR_INVALIDE").Field());
        Assert.Equal("end", (await facilitator.PostAsync(Url(flow), new { step_id = c }, version)).Refused(400, "VALEUR_INVALIDE").Field());
        Assert.Equal("step_id", (await facilitator.PostAsync(Url(flow), new { end = "target" }, version)).Refused(400, "CHAMP_OBLIGATOIRE").Field());
        (await facilitator.SendAsync(HttpMethod.Post, Url(flow), new { end = "target", step_id = c }, null, ("If-Match", "\"v1\""))).Refused(400, "VERSION_INVALIDE");
        // The order of the readings of the request: the end, then the step, then If-Match.
        Assert.Equal("end", (await facilitator.SendAsync(HttpMethod.Post, Url(flow), new { end = "middle" }, null, ("If-Match", "\"v1\"")))
            .Refused(400, "VALEUR_INVALIDE").Field());
        Assert.Equal("step_id", (await facilitator.SendAsync(HttpMethod.Post, Url(flow), new { end = "source" }, null, ("If-Match", "\"v1\"")))
            .Refused(400, "CHAMP_OBLIGATOIRE").Field());
        var shown = StructureCalls.FlowOf(await project.MapAsync(), flow);
        Assert.Equal(((a, b), version), (EndsOf(shown), shown.GetProperty("version").GetInt32()));
    }

    [Theory]
    [MemberData(nameof(Engines.All), MemberType = typeof(Engines))]
    public async Task The_share_stays_when_the_target_moves_and_is_dropped_when_the_source_moves(EngineKind kind)
    {
        var project = await ProjectAsync(kind);
        using var facilitator = project.Facilitator;
        var decision = (await project.AddStepAsync(0, "Conforme ?", type: "decision")).Id;
        var (b, c, d) = ((await project.AddStepAsync(1, "Expédier")).Id, (await project.AddStepAsync(2, "Reprendre")).Id, (await project.AddStepAsync(3, "Relancer")).Id);
        var flow = await project.AddFlowAsync(decision, b, "oui");
        (await facilitator.PutAsync($"/api/flows/{flow}/share", new { share = 70 }, await project.FlowVersionAsync(flow))).Ok();
        var kept = (await facilitator.PostAsync(Url(flow), new { end = "target", step_id = c }, await project.FlowVersionAsync(flow))).Ok();
        Assert.Equal(70m, StructureCalls.FlowOf(kept.GetProperty("map"), flow).GetProperty("share_percent").GetDecimal());
        var dropped = (await facilitator.PostAsync(Url(flow), new { end = "source", step_id = d }, await project.FlowVersionAsync(flow))).Ok();
        var shown = StructureCalls.FlowOf(dropped.GetProperty("map"), flow);
        Assert.Equal((d, c), EndsOf(shown));
        Assert.Equal(JsonValueKind.Null, shown.GetProperty("share_percent").ValueKind);
    }

    [Theory]
    [MemberData(nameof(Engines.All), MemberType = typeof(Engines))]
    public async Task A_stale_version_is_a_conflict_and_one_undo_gives_the_end_back(EngineKind kind)
    {
        var project = await ProjectAsync(kind);
        using var facilitator = project.Facilitator;
        var (a, b, c) = ((await project.AddStepAsync(0, "Commander")).Id, (await project.AddStepAsync(1, "Payer")).Id, (await project.AddStepAsync(2, "Livrer")).Id);
        var flow = await project.AddFlowAsync(a, b, "oui");
        await RouteAsync(project, facilitator, flow);
        var stale = await project.FlowVersionAsync(flow);
        (await facilitator.PatchAsync($"/api/flows/{flow}", new { label = "non" }, stale)).Ok();
        Assert.Equal("anne", (await facilitator.PostAsync(Url(flow), new { end = "target", step_id = c }, stale)).Refused(409, "CONFLIT_VERSION")
            .GetProperty("by").GetString());
        Assert.Equal((a, b), EndsOf(StructureCalls.FlowOf(await project.MapAsync(), flow)));
        var moved = (await facilitator.PostAsync(Url(flow), new { end = "target", step_id = c }, await project.FlowVersionAsync(flow))).Ok();
        var operation = moved.GetProperty("operation_id").GetGuid();
        var undone = (await facilitator.PostAsync($"/api/maps/{project.RootMapId}/undo")).Ok();
        Assert.Equal((Kind, operation), (undone.GetProperty("code").GetString(), undone.GetProperty("id").GetGuid()));
        var back = StructureCalls.FlowOf(undone.GetProperty("map"), flow);
        Assert.Equal(((a, b), "non"), (EndsOf(back), back.GetProperty("label").GetString()));
        var route = back.GetProperty("route");
        Assert.Equal(("right", "left", 0), (route.GetProperty("source_side").GetString(), route.GetProperty("target_side").GetString(),
            route.GetProperty("via").GetProperty("aisle").GetInt32()));
        var redone = (await facilitator.PostAsync($"/api/maps/{project.RootMapId}/redo")).Ok();
        Assert.Equal(Kind, redone.GetProperty("code").GetString());
        var again = StructureCalls.FlowOf(redone.GetProperty("map"), flow);
        Assert.Equal(((a, c), JsonValueKind.Null), (EndsOf(again), again.GetProperty("route").ValueKind));
    }

    [Theory]
    [MemberData(nameof(Engines.All), MemberType = typeof(Engines))]
    public async Task A_contributor_and_a_reader_are_refused_and_a_stranger_is_told_not_found(EngineKind kind)
    {
        var project = await ProjectAsync(kind);
        using var contributor = project.Contributor;
        using var reader = project.Reader;
        using var stranger = project.Stranger;
        var (a, b, c) = ((await project.AddStepAsync(0, "Commander")).Id, (await project.AddStepAsync(1, "Payer")).Id, (await project.AddStepAsync(2, "Livrer")).Id);
        var flow = await project.AddFlowAsync(a, b, "oui");
        var version = await project.FlowVersionAsync(flow);
        var body = new { end = "target", step_id = c };
        (await contributor.PostAsync(Url(flow), body, version)).Refused(403, "ACCES_REFUSE");
        (await reader.PostAsync(Url(flow), body, version)).Refused(403, "ACCES_REFUSE");
        (await stranger.PostAsync(Url(flow), body, version)).Refused(404, "INTROUVABLE");
        var shown = StructureCalls.FlowOf(await project.MapAsync(), flow);
        Assert.Equal(((a, b), version), (EndsOf(shown), shown.GetProperty("version").GetInt32()));
    }
}
