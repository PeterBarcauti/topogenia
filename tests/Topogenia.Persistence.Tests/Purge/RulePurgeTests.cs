// RulePurgeTests.cs
// The rule set of a project purged whole goes with it, its rules before their header, in any size of transaction; a purge of a batch or of maps leaves it (plan 3.5, ADR 118).

using Microsoft.EntityFrameworkCore;
using Topogenia.Application.Maintenance;
using Topogenia.Application.Ports;
using Topogenia.Application.Trash;
using Topogenia.Domain.Model;
using Topogenia.Domain.Rules;
using Topogenia.Domain.Selection;
using Topogenia.Domain.Steps;
using Topogenia.Domain.SubMaps;
using Topogenia.Domain.Trash;
using Topogenia.Persistence.Loading;
using Topogenia.Persistence.Purge;
using Topogenia.Persistence.Reading;
using Topogenia.Persistence.Tests.Infrastructure;
using Topogenia.Persistence.Tests.Reading;

namespace Topogenia.Persistence.Tests.Purge;

/// <summary>
/// The rules reference their header, the header the project, all without cascade (consigne 2.07): the plan of the domain
/// lists the rules, then the header, then the project, and a purge cut into transactions of any size keeps that order.
/// The plan sees the rule set only if the loading of a whole project brings it (`WorkspaceContent.All`, consigne 2.08).
/// </summary>
public sealed class RulePurgeTests(MigratedDatabases databases) : IClassFixture<MigratedDatabases>
{
    private const int Size = 25;

    private static CancellationToken Token => TestContext.Current.CancellationToken;

    private static async Task<(int Headers, int Rules)> RowsAsync(TestDatabase database, Guid projectId)
    {
        await using var context = database.Context();
        return (await context.Set<RuleSet>().CountAsync(set => set.ProjectId == projectId, Token),
            await context.Set<Rule>().CountAsync(rule => rule.ProjectId == projectId, Token));
    }

    private static async Task<PurgePlan> TrashedPlanAsync(TestDatabase database, ProjectGraph graph)
    {
        var trashedAt = graph.At(100);
        await PurgeBench.TrashAsync(database, graph, trashedAt);
        return await PurgeBench.PlanAsync(database, graph.Project.Id, PurgeBench.AfterRetention(trashedAt));
    }

    [Theory]
    [MemberData(nameof(Engines.All), MemberType = typeof(Engines))]
    public async Task A_project_purged_whole_takes_its_rules_then_its_header(EngineKind kind)
    {
        var database = await databases.OfAsync(kind);
        var (graph, other) = (await PurgeBench.PurgeableGraphAsync(database), await PurgeBench.PurgeableGraphAsync(database));
        var plan = await TrashedPlanAsync(database, graph);

        await PurgeBench.PurgeAsync(database, graph.Project.Id, plan, Size);

        var order = plan.Records.Select((record, index) => (record, index)).ToList();
        var header = Assert.Single(order, item => item.record is RuleSet).index;
        Assert.Equal(graph.BusinessRules.Count, order.Count(item => item.record is Rule));
        Assert.All(order.Where(item => item.record is Rule), item => Assert.True(item.index < header));
        Assert.True(header < Assert.Single(order, item => item.record is Project).index);
        Assert.Equal((0, 0), await RowsAsync(database, graph.Project.Id));
        Assert.Equal((1, graph.BusinessRules.Count), await RowsAsync(database, other.Project.Id));
        // The sheet that cites the rules goes too, and no row of the project is left (the users and the audit stay).
        Assert.Equal(ProjectGraph.CitedNumbers, graph.CitingSheet.RuleIds);
        foreach (var record in graph.Records)
            Assert.Equal(PurgeBench.Survivors.Contains(record.GetType()), await PurgeBench.ExistsAsync(database, record));
    }

    [Theory]
    [MemberData(nameof(Engines.All), MemberType = typeof(Engines))]
    public async Task With_one_record_per_transaction_the_rules_leave_before_their_header(EngineKind kind)
    {
        var database = await databases.OfAsync(kind);
        var graph = await PurgeBench.PurgeableGraphAsync(database);
        var plan = await TrashedPlanAsync(database, graph);
        var header = plan.Records.ToList().FindIndex(record => record is RuleSet);
        // The first transaction takes the log entries; the record of rank i (from 0) goes in the transaction i + 2.
        await Assert.ThrowsAsync<SimulatedEngineFailure>(() => PurgeBench.PurgeAsync(database, graph.Project.Id, plan, 1, new FailingCommit(header + 2)));

        Assert.Equal((1, 0), await RowsAsync(database, graph.Project.Id));
        var rest = PurgePlanner.Expired((await PurgeBench.LoadAsync(database, graph.Project.Id))!, PurgeBench.AfterRetention(graph.At(100)), AppSettings.Default);
        Assert.DoesNotContain(rest.Records, record => record is Rule);
        Assert.Single(rest.Records, record => record is RuleSet);
        await PurgeBench.PurgeAsync(database, graph.Project.Id, rest, 1);
        Assert.Equal((0, 0), await RowsAsync(database, graph.Project.Id));
        Assert.Null(await PurgeBench.LoadAsync(database, graph.Project.Id));
    }

    [Theory]
    [MemberData(nameof(Engines.All), MemberType = typeof(Engines))]
    public async Task A_purge_of_a_batch_or_of_maps_leaves_the_rule_set_as_it_is(EngineKind kind)
    {
        var scenario = await StoreScenario.CreateAsync(await databases.OfAsync(kind));
        var content = RuleSetReading.Read(scenario.ProjectId, new RuleSetDocument("fr", null,
            [new RuleInput("PRET-001", new RuleTextInput("Prêt d'une œuvre", null), new RuleTextInput("Une œuvre sort avec son constat.", null), null, "approved", null, null, null, null, null)])).Content!;
        await scenario.RunAsync((workspace, context) => RuleSetRules.Replace(workspace, context, content, null));
        Guid step = default;
        await scenario.RunAsync((workspace, context) =>
        {
            var map = workspace.RootMap.Id;
            step = StepOperations.Create(workspace, context, new CreateStepRequest(map, workspace.LanesOf(map)[0].Id, 0, "Prêter")).Id;
        });
        await scenario.RunAsync((workspace, context) => SubMapRules.Detail(workspace, context, step));
        await scenario.RunAsync((workspace, context) => GroupDeletion.Delete(workspace, context, workspace.RootMap.Id, new GroupDeletionRequest([step], null)));
        var before = await scenario.LoadAsync();
        var plan = PurgePlanner.Expired(before, PurgeBench.AfterRetention(FixedClock.Time.AddDays(1)), AppSettings.Default);

        await PurgeBench.PurgeAsync(scenario.Database, scenario.ProjectId, plan, Size);

        Assert.False(plan.PurgesProject);
        Assert.Contains(plan.Records, record => record is ProcessMap);
        Assert.DoesNotContain(plan.Records, record => record is Rule or RuleSet);
        var after = await scenario.LoadAsync();
        Assert.Equal(before.All<RuleSet>(), after.All<RuleSet>());
        Assert.Equal(before.All<Rule>(), after.All<Rule>());
    }

    [Theory]
    [MemberData(nameof(Engines.All), MemberType = typeof(Engines))]
    public async Task Every_load_of_a_whole_project_purge_asks_for_the_rule_set(EngineKind kind)
    {
        Assert.True(WorkspaceContent.All.HasFlag(WorkspaceContent.Rules));
        var database = await databases.OfAsync(kind);
        var (now, daily) = (await PurgeBench.PurgeableGraphAsync(database), await PurgeBench.PurgeableGraphAsync(database));
        foreach (var graph in new[] { now, daily })
            await PurgeBench.TrashAsync(database, graph, FixedClock.Time);

        await Runners.RunAsync(database, Runners.UserOf(now.Owner, isAdmin: true), new PurgeProjectCommand(now.Project.Id));
        await using (var session = database.Session())
        {
            var job = new ExpiredPurge(new ShiftedClock(TimeSpan.FromDays(31)), new TrashPurge(session), new WorkspaceStore(session), AppSettings.Default,
                new AuditStore(session));
            var report = await job.RunAsync(Token);
            Assert.Contains(report.Purged, done => done.ProjectId == daily.Project.Id && done.Whole);
            Assert.DoesNotContain(report.Failures, failure => failure.ProjectId == daily.Project.Id);
        }

        Assert.Equal((0, 0), await RowsAsync(database, now.Project.Id));
        Assert.Equal((0, 0), await RowsAsync(database, daily.Project.Id));
    }
}
