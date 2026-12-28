// AssistantBatchTranslationTests.Runs.cs
// A run of a translation by batches seen from every map of its project while the provider holds it (lot 13, review L, task 13.23), and the contributor who fills the sheets of his lane refused by every route of a translation.

using Microsoft.Extensions.DependencyInjection;
using Microsoft.Extensions.DependencyInjection.Extensions;
using Topogenia.Application.Assistant;
using Topogenia.Application.Ports;
using Topogenia.Host.Tests.Infrastructure;
using Topogenia.Host.Tests.Sheets;
using Topogenia.Host.Tests.Steps;
using Topogenia.Persistence.Tests.Infrastructure;

namespace Topogenia.Host.Tests.Assistant;

public sealed partial class AssistantBatchTranslationTests
{
    /// <summary>
    /// The run belongs to the project, not to the map it was asked from nor to its language: from a detail as from the
    /// root, in any language, the page is told it is under way and a second one is refused, before anything is paid twice;
    /// another project is free. Written, it is told over from both. A host of its own, whose answer waits one second
    /// for the end of a run in place of fifteen.
    /// </summary>
    [Theory]
    [MemberData(nameof(Engines.All), MemberType = typeof(Engines))]
    public async Task A_run_the_provider_holds_is_told_under_way_and_refused_again_from_every_map_of_its_project_until_it_is_written(EngineKind kind)
    {
        await using var host = await ApiHost.StartAsync(kind, services =>
        {
            services.RemoveAll<AssistantTranslationRuns>();
            services.AddSingleton(new AssistantTranslationRuns { Hold = TimeSpan.FromSeconds(1) });
        });
        await SetAsync(host, "anthropic");
        var project = await ProjectAsync(host);
        var (detail, lane) = await project.DetailAsync((await project.AddStepAsync(2, "Contrôler")).Id);
        await project.AddStepAsync(0, "Relire", lane, detail);
        var elsewhere = await ProjectAsync(host);
        using var facilitator = project.Facilitator;
        var connector = host.Services.GetServices<IAssistantConnector>().OfType<TestConnector>().Single(item => item.Kind == AssistantConnector.Anthropic);
        static string Url(Guid map) => $"/api/maps/{map}/assistant/translations";
        async Task<bool> UnderWayAsync(Guid map, string language = "en") =>
            (await facilitator.GetAsync($"{Url(map)}/run?language={language}")).Ok().GetProperty("under_way").GetBoolean();
        Assert.False(await UnderWayAsync(project.RootMapId));

        var held = connector.Hold();
        try
        {
            Assert.True(await facilitator.AbandonAsync(Url(project.RootMapId), new { language = "en" }, held.WaitAsync(TimeSpan.FromSeconds(30), TestContext.Current.CancellationToken)));
            foreach (var map in new[] { project.RootMapId, detail })
            {
                Assert.True(await UnderWayAsync(map));
                (await facilitator.PostAsync(Url(map), new { language = "en" })).Refused(409, AssistantErrors.TranslationUnderWay);
                // The lock is by project (M-DD-3): the run of one language holds every other one.
                Assert.True(await UnderWayAsync(map, "fr"));
            }
            Assert.False(await UnderWayAsync(elsewhere.RootMapId));
            Assert.Single(connector.Prompts);
        }
        finally
        {
            connector.Open();
        }

        using var limit = CancellationTokenSource.CreateLinkedTokenSource(TestContext.Current.CancellationToken);
        limit.CancelAfter(TimeSpan.FromSeconds(60));
        while (await UnderWayAsync(detail))
            limit.Token.ThrowIfCancellationRequested();
        Assert.False(await UnderWayAsync(project.RootMapId));
        // The batch held was written whole, the texts of the detail with it: asked from the detail, nothing is left to pay.
        Assert.Equal(0, Lines(await facilitator.PostAsync(Url(detail), new { language = "en" }))[^1].GetProperty("result").GetProperty("texts").GetInt32());
        Assert.Single(connector.Prompts);
        Assert.Equal(["[en] Relire"], English(await project.MapAsync(detail), "steps"));
    }

    /// <summary>
    /// The contributor made actor of the lane fills its sheets, and translates nothing by batches nor by the workbook: the
    /// translations of a project belong to its facilitators, the names of its tools with them.
    /// </summary>
    [Theory]
    [MemberData(nameof(Engines.All), MemberType = typeof(Engines))]
    public async Task A_contributor_who_fills_the_sheets_of_his_lane_is_refused_by_every_route_of_a_translation(EngineKind kind)
    {
        var host = await hosts.OfAsync(kind);
        await SetAsync(host, "copy_paste");
        var project = await ProjectAsync(host);
        using var facilitator = project.Facilitator;
        using var contributor = project.Contributor;
        var step = (await project.MapAsync()).GetProperty("steps")[0].GetProperty("id").GetGuid();
        await StepSheets.MakeContributorActorAsync(project);
        // He holds the lane: the sheet, and the tool it cites, are his to write.
        (await contributor.PutAsync($"/api/steps/{step}/sheet", new { fields = new { tools = new { value = "Tableur" } } }, StepSheets.NoRecord)).Ok();
        var tool = Assert.Single(await TextsAsync(facilitator, project), text => text.GetProperty("type").GetString() == "tool");
        var url = $"/api/maps/{project.RootMapId}/assistant/translations";
        // The first batch a facilitator planned: well formed, so that the right alone refuses it.
        var items = (await facilitator.PostAsync($"{url}/plan", new { language = "en" })).Ok().GetProperty("batches")[0].GetProperty("items");

        var replies = new[]
        {
            await contributor.PostAsync(url, new { language = "en" }),
            await contributor.GetAsync($"{url}/run?language=en"),
            await contributor.PostAsync($"{url}/plan", new { language = "en" }),
            await contributor.PostAsync($"{url}/prompt", new { language = "en", number = 1, count = 1, items }),
            await contributor.PostAsync($"{url}/replies", new { language = "en", items, reply = "{}" }),
            await contributor.PutAsync($"/api/projects/{project.Id}/translations", new
            {
                scope = "missing",
                rows = new[]
                {
                    new { line = 2, type = "tool", id = tool.GetProperty("id").GetGuid(), field = "name", original = "Tableur", translations = new Dictionary<string, string> { ["en"] = "Spreadsheet" } },
                },
            }),
        };

        Assert.All(replies, reply => reply.Refused(403, "ACCES_REFUSE"));
        Assert.All(await TextsAsync(facilitator, project), text => Assert.Empty(text.GetProperty("translations").EnumerateObject()));
    }
}
