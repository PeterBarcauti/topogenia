// CommandBarRoutesTests.cs
// The command bar of a map through the whole host on both databases: all or nothing, the errors detailed by line (annex A 1.3, A 2.6), a line typed by a conversion folded before the core (decision 153).

using Topogenia.Host.Tests.Infrastructure;
using Topogenia.Persistence.Tests.Infrastructure;

namespace Topogenia.Host.Tests.Steps;

public sealed class CommandBarRoutesTests(ApiHosts hosts) : IClassFixture<ApiHosts>
{
    private async Task<ApiProject> ProjectAsync(EngineKind kind) => await ApiProject.CreateAsync(await hosts.OfAsync(kind));

    [Theory]
    [MemberData(nameof(Engines.All), MemberType = typeof(Engines))]
    public async Task The_command_bar_draws_its_flows_in_one_operation_and_answers_them_in_the_order_of_the_lines(EngineKind kind)
    {
        var project = await ProjectAsync(kind);
        using var facilitator = project.Facilitator;
        var (first, second, third) = (await project.AddStepAsync(0, "Commander"), await project.AddStepAsync(1, "Valider"), await project.AddStepAsync(2, "Payer"));
        var reply = (await facilitator.PostAsync($"/api/maps/{project.RootMapId}/command", new { text = $"{first.Code} > {second.Code} : oui\n{second.Code} > {third.Code}" })).Ok();
        var ids = reply.Ids();
        Assert.Equal(2, ids.Count);
        var map = await project.MapAsync();
        var flows = ids.Select(id => StructureCalls.FlowOf(map, id)).ToList();
        Assert.Equal((first.Id, second.Id, "oui"), (flows[0].GetProperty("source_step_id").GetGuid(), flows[0].GetProperty("target_step_id").GetGuid(), flows[0].GetProperty("label").GetString()));
        Assert.Equal((second.Id, third.Id), (flows[1].GetProperty("source_step_id").GetGuid(), flows[1].GetProperty("target_step_id").GetGuid()));
        Assert.Equal("commande", reply.GetProperty("history").GetProperty("undo")[0].GetProperty("kind").GetString());
    }

    [Theory]
    [MemberData(nameof(Engines.All), MemberType = typeof(Engines))]
    public async Task A_command_with_a_wrong_line_draws_nothing_and_details_the_errors_by_line(EngineKind kind)
    {
        var project = await ProjectAsync(kind);
        using var facilitator = project.Facilitator;
        var (first, second) = (await project.AddStepAsync(0, "Commander"), await project.AddStepAsync(1, "Valider"));
        var unknown = $"{project.Code}-E999";
        var details = (await facilitator.PostAsync($"/api/maps/{project.RootMapId}/command", new { text = $"{first.Code} > {second.Code}\n{second.Code} > {unknown}" }))
            .Refused(400, "COMMANDE_ERREURS");
        var error = Assert.Single(details.GetProperty("errors").EnumerateArray());
        Assert.Equal((2, "ETAPE_INCONNUE", unknown), (error.GetProperty("line").GetInt32(), error.GetProperty("code").GetString(), error.GetProperty("detail").GetString()));
        Assert.Equal($"L2 : Étape inconnue : {unknown}.", error.GetProperty("message").GetString());
        Assert.Empty(StructureCalls.FlowPairs(await project.MapAsync()));
    }

    /// <summary>
    /// Decision 153, measure M5 of the real input method: F9 gives full width small letters and the colon arrives in full
    /// width, folded before the core; letters typed without Shift arrive as kana, never folded, and the core refuses the
    /// line with its message, naming the code as the fold gave it, and links nothing.
    /// </summary>
    [Theory]
    [MemberData(nameof(Engines.All), MemberType = typeof(Engines))]
    public async Task A_line_typed_by_a_conversion_links_E1_to_E3_and_a_line_in_kana_is_refused_without_a_link(EngineKind kind)
    {
        var project = await ProjectAsync(kind);
        using var facilitator = project.Facilitator;
        var steps = new List<CreatedStep>();
        foreach (var (column, label) in new[] { (0, "Commander"), (1, "Valider"), (2, "Payer"), (3, "Livrer") })
            steps.Add(await project.AddStepAsync(column, label));
        Assert.Equal([$"{project.Code}-E001", $"{project.Code}-E002", $"{project.Code}-E003", $"{project.Code}-E004"], steps.Select(step => step.Code));
        var reply = (await facilitator.PostAsync($"/api/maps/{project.RootMapId}/command", new { text = "ｅ１＞ｅ３：はい" })).Ok();
        var flow = StructureCalls.FlowOf(await project.MapAsync(), Assert.Single(reply.Ids()));
        Assert.Equal((steps[0].Id, steps[2].Id, "はい"), (flow.GetProperty("source_step_id").GetGuid(), flow.GetProperty("target_step_id").GetGuid(), flow.GetProperty("label").GetString()));
        var details = (await facilitator.PostAsync($"/api/maps/{project.RootMapId}/command", new { text = "え３＞え４：はい" })).Refused(400, "COMMANDE_ERREURS");
        var error = Assert.Single(details.GetProperty("errors").EnumerateArray());
        Assert.Equal((1, "ETAPE_INCONNUE", "え3"), (error.GetProperty("line").GetInt32(), error.GetProperty("code").GetString(), error.GetProperty("detail").GetString()));
        Assert.Equal("L1 : Étape inconnue : え3.", error.GetProperty("message").GetString());
        Assert.Equal([(steps[0].Id, steps[2].Id)], StructureCalls.FlowPairs(await project.MapAsync()));
    }

    [Theory]
    [MemberData(nameof(Engines.All), MemberType = typeof(Engines))]
    public async Task A_contributor_runs_no_command_and_a_stranger_is_told_not_found(EngineKind kind)
    {
        var project = await ProjectAsync(kind);
        using var contributor = project.Contributor;
        using var stranger = project.Stranger;
        var (first, second) = (await project.AddStepAsync(0, "Commander"), await project.AddStepAsync(1, "Valider"));
        var body = new { text = $"{first.Code} > {second.Code}" };
        (await contributor.PostAsync($"/api/maps/{project.RootMapId}/command", body)).Refused(403, "ACCES_REFUSE");
        (await stranger.PostAsync($"/api/maps/{project.RootMapId}/command", body)).Refused(404, "INTROUVABLE");
        Assert.Empty(StructureCalls.FlowPairs(await project.MapAsync()));
    }
}
