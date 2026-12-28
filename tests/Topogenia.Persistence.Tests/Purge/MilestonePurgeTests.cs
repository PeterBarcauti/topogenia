// MilestonePurgeTests.cs
// The milestones in the purge (3.5, ADR 120 and 127): a project purged whole takes its milestones and their frozen contents, in the slice of each milestone before it; a purge of batches leaves them.

using Topogenia.Application.Ports;
using Topogenia.Domain.Model;
using Topogenia.Domain.Trash;
using Topogenia.Persistence.Tests.Infrastructure;
using Topogenia.Persistence.Tests.Milestones;

namespace Topogenia.Persistence.Tests.Purge;

public sealed class MilestonePurgeTests(MigratedDatabases databases) : IClassFixture<MigratedDatabases>
{
    /// <summary>
    /// A milestone added to the project with its frozen content, and the origin the graph keeps with its own documents
    /// (one origin per project).
    /// </summary>
    private static async Task<(Milestone Milestone, Milestone Origin)> MilestonesAsync(TestDatabase database, ProjectGraph graph)
    {
        var milestone = await MilestoneBench.HeaderAsync(database, graph, 10);
        await MilestoneBench.InUnitAsync(database, (store, token) => store.AddAsync(new Dictionary<Guid, FrozenContent>
        {
            [milestone.Id] = MilestoneBench.Content("A"),
        }, token));
        Assert.NotNull(await MilestoneBench.ReadAsync(database, graph.Origin.Id));
        return (milestone, graph.Origin);
    }

    [Theory]
    [MemberData(nameof(Engines.All), MemberType = typeof(Engines))]
    public async Task A_whole_project_purged_takes_its_milestones_and_their_contents(EngineKind kind)
    {
        var database = await databases.OfAsync(kind);
        var (purged, other) = (await PurgeBench.PurgeableGraphAsync(database), await PurgeBench.PurgeableGraphAsync(database));
        var (milestone, origin) = await MilestonesAsync(database, purged);
        var (kept, _) = await MilestonesAsync(database, other);
        var trashedAt = purged.At(100);
        await PurgeBench.TrashAsync(database, purged, trashedAt);
        var plan = await PurgeBench.PlanAsync(database, purged.Project.Id, PurgeBench.AfterRetention(trashedAt));
        Assert.Contains(milestone, plan.Records);
        Assert.Contains(origin, plan.Records);

        await PurgeBench.PurgeAsync(database, purged.Project.Id, plan, 7);

        Assert.Null(await PurgeBench.LoadAsync(database, purged.Project.Id));
        Assert.False(await PurgeBench.ExistsAsync(database, milestone));
        Assert.False(await PurgeBench.ExistsAsync(database, origin));
        Assert.Empty(await MilestoneBench.OfAsync(database, milestone.Id, origin.Id));
        Assert.Equal([kept.Id], (await MilestoneBench.OfAsync(database, kept.Id)).Keys);
        Assert.Equal(other.Of<Milestone>().Count + 1, (await PurgeBench.LoadAsync(database, other.Project.Id))!.All<Milestone>().Count());
    }

    [Theory]
    [MemberData(nameof(Engines.All), MemberType = typeof(Engines))]
    public async Task A_purge_of_maps_keeps_the_milestones_and_their_contents(EngineKind kind)
    {
        var database = await databases.OfAsync(kind);
        var graph = await PurgeBench.GraphAsync(database);
        var (milestone, origin) = await MilestonesAsync(database, graph);
        var plan = await PurgeBench.PlanAsync(database, graph.Project.Id, PurgeBench.AfterRetention(graph.At(10)));
        Assert.False(plan.PurgesProject);
        Assert.NotEmpty(plan.PurgedBatchIds);
        Assert.DoesNotContain(plan.Records, record => record is Milestone);

        await PurgeBench.PurgeAsync(database, graph.Project.Id, plan, 7);

        var left = (await PurgeBench.LoadAsync(database, graph.Project.Id))!;
        var every = graph.Of<Milestone>().Append(milestone).ToList();
        Assert.Contains(origin, every);
        Assert.Equal(every.OrderBy(header => header.Id), left.All<Milestone>().OrderBy(header => header.Id));
        Assert.Equal(every.Select(header => header.Id).Order(), (await MilestoneBench.OfAsync(database, [.. every.Select(header => header.Id)])).Keys.Order());
    }

    /// <summary>
    /// One record per transaction: the commit of the slice of the milestone fails, and its content is still there with
    /// its header (nothing of it went in an earlier slice), while a content left for a later slice would have made the
    /// foreign key refuse the milestone; the rest of the purge then takes both.
    /// </summary>
    [Theory]
    [MemberData(nameof(Engines.All), MemberType = typeof(Engines))]
    public async Task The_contents_go_in_the_slice_of_their_milestone_before_it(EngineKind kind)
    {
        var database = await databases.OfAsync(kind);
        var graph = await PurgeBench.PurgeableGraphAsync(database);
        var (milestone, _) = await MilestonesAsync(database, graph);
        var trashedAt = graph.At(100);
        await PurgeBench.TrashAsync(database, graph, trashedAt);
        var plan = await PurgeBench.PlanAsync(database, graph.Project.Id, PurgeBench.AfterRetention(trashedAt));
        // The first commit is the one of the preparation, then one per record of the plan.
        var slice = plan.Records.ToList().IndexOf(milestone) + 2;

        await Assert.ThrowsAsync<SimulatedEngineFailure>(() => PurgeBench.PurgeAsync(database, graph.Project.Id, plan, 1, new FailingCommit(slice)));

        Assert.True(await PurgeBench.ExistsAsync(database, milestone));
        Assert.NotNull(await MilestoneBench.ReadAsync(database, milestone.Id));
        var rest = PurgePlanner.Expired((await PurgeBench.LoadAsync(database, graph.Project.Id))!, PurgeBench.AfterRetention(trashedAt),
            AppSettings.Default);
        Assert.Contains(milestone, rest.Records);
        await PurgeBench.PurgeAsync(database, graph.Project.Id, rest, 1);

        Assert.False(await PurgeBench.ExistsAsync(database, milestone));
        Assert.Null(await MilestoneBench.ReadAsync(database, milestone.Id));
    }
}
