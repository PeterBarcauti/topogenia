// AttachmentThumbnailErasureTests.cs
// The thumbnail of a content of attachment erased wherever its content is, on both engines: the erasure by marks, the purge of a whole project and the purge of the expired batches; kept while its content is (3.7, lot A, task A.2).

using Microsoft.EntityFrameworkCore;
using Topogenia.Domain.Attachments;
using Topogenia.Domain.Model;
using Topogenia.Domain.Trash;
using Topogenia.Domain.Values;
using Topogenia.Persistence.Attachments;
using Topogenia.Persistence.Tests.Infrastructure;
using Topogenia.Persistence.Tests.Milestones;

namespace Topogenia.Persistence.Tests.Purge;

/// <summary>
/// Cadrage R8: a thumbnail is a cache beside the core, held to its content by a foreign key without cascade. The three
/// places that erase a content erase its thumbnail first, in the same transaction: without it the database refuses the
/// erasure of the content, and a thumbnail never outlives the bytes it shows. A thumbnail of a content that stays, or of
/// another project under the same mark, is never touched.
/// </summary>
public sealed class AttachmentThumbnailErasureTests(MigratedDatabases databases) : IClassFixture<MigratedDatabases>
{
    private static readonly string Removed = new('c', 64);
    private static readonly string Kept = new('d', 64);

    private static CancellationToken Token => TestContext.Current.CancellationToken;

    private static async Task AddAsync(TestDatabase database, Guid projectId, params string[] marks)
    {
        await using var context = database.Context();
        foreach (var mark in marks)
        {
            context.Add(new AttachmentContentRow(projectId, mark, [0x89, 0x50, 0x4E, 0x47]));
            context.Add(new AttachmentThumbnailRow(projectId, mark, AttachmentMediaType.Jpeg, 3, 520, 390, [0xFF, 0xD8, 0xFF]));
        }
        await context.SaveChangesAsync(Token);
    }

    /// <summary>The project keeps a content and a thumbnail under each of these marks, and under no other.</summary>
    private static async Task AssertKeptAsync(TestDatabase database, Guid projectId, params string[] marks)
    {
        await using var context = database.Context();
        var contents = await context.Set<AttachmentContentRow>().AsNoTracking().Where(row => row.ProjectId == projectId).Select(row => row.ContentSha256)
            .ToListAsync(Token);
        var thumbnails = await context.Set<AttachmentThumbnailRow>().AsNoTracking().Where(row => row.ProjectId == projectId).Select(row => row.ContentSha256)
            .ToListAsync(Token);
        Assert.Equal(marks.Order(StringComparer.Ordinal), contents.Order(StringComparer.Ordinal));
        Assert.Equal(marks.Order(StringComparer.Ordinal), thumbnails.Order(StringComparer.Ordinal));
    }

    private static async Task<Guid> AttachAsync(StoreScenario scenario, string mark)
    {
        var attachment = Guid.Empty;
        await scenario.RunAsync((workspace, context) => attachment = AttachmentOperations.Attach(workspace, context,
            new AttachRequest(workspace.RootMap.Id, "photo", "tableau.png", "image/png", mark, 4, 10, 10)).Id);
        return attachment;
    }

    [Theory]
    [MemberData(nameof(Engines.All), MemberType = typeof(Engines))]
    public async Task The_erasure_by_marks_takes_the_thumbnail_with_its_content_and_no_other(EngineKind kind)
    {
        var database = await databases.OfAsync(kind);
        var (graph, other) = (await PurgeBench.GraphAsync(database), await PurgeBench.GraphAsync(database));
        await AddAsync(database, graph.Project.Id, Removed, Kept);
        await AddAsync(database, other.Project.Id, Removed);

        await MilestoneBench.InUnitAsync(database, (store, token) => store.EraseAttachmentsAsync(graph.Project.Id, [Removed, ProjectGraph.ContentMark], token));

        await AssertKeptAsync(database, graph.Project.Id, Kept);
        await AssertKeptAsync(database, other.Project.Id, ProjectGraph.ContentMark, Removed);
    }

    [Theory]
    [MemberData(nameof(Engines.All), MemberType = typeof(Engines))]
    public async Task The_purge_of_a_project_takes_its_thumbnails_with_its_contents_and_leaves_those_of_another(EngineKind kind)
    {
        var database = await databases.OfAsync(kind);
        var (purged, other) = (await PurgeBench.PurgeableGraphAsync(database), await PurgeBench.PurgeableGraphAsync(database));
        await AddAsync(database, purged.Project.Id, Removed);
        await AddAsync(database, other.Project.Id, Removed);
        var trashedAt = purged.At(100);
        await PurgeBench.TrashAsync(database, purged, trashedAt);
        var plan = await PurgeBench.PlanAsync(database, purged.Project.Id, PurgeBench.AfterRetention(trashedAt));

        await PurgeBench.PurgeAsync(database, purged.Project.Id, plan, 25);

        Assert.True(plan.PurgesProject);
        await AssertKeptAsync(database, purged.Project.Id);
        Assert.False(await PurgeBench.ExistsAsync(database, purged.Thumbnail));
        await AssertKeptAsync(database, other.Project.Id, ProjectGraph.ContentMark, Removed);
    }

    /// <summary>
    /// The purge of the expired batches of a live project erases a content once nothing cites it any more: its thumbnail
    /// goes with it. A content another header still cites keeps its thumbnail, and so does another project.
    /// </summary>
    [Theory]
    [MemberData(nameof(Engines.All), MemberType = typeof(Engines))]
    public async Task The_purge_of_a_batch_takes_the_thumbnail_of_a_content_no_longer_cited_and_keeps_the_others(EngineKind kind)
    {
        var database = await databases.OfAsync(kind);
        var scenario = await StoreScenario.CreateAsync(database);
        var other = await StoreScenario.CreateAsync(database);
        var removed = await AttachAsync(scenario, Removed);
        var shared = await AttachAsync(scenario, Kept);
        await AttachAsync(scenario, Kept);
        await AddAsync(database, scenario.ProjectId, Removed, Kept);
        await AddAsync(database, other.ProjectId, Removed);
        await scenario.RunAsync((workspace, context) => AttachmentOperations.Remove(workspace, context, removed));
        await scenario.RunAsync((workspace, context) => AttachmentOperations.Remove(workspace, context, shared));
        var plan = PurgePlanner.Expired(await scenario.LoadAsync(), PurgeBench.AfterRetention(FixedClock.Time.AddDays(1)), AppSettings.Default);

        await PurgeBench.PurgeAsync(database, scenario.ProjectId, plan, 1);

        Assert.Equal(2, plan.PurgedBatchIds.Count);
        Assert.All(new[] { removed, shared }, id => Assert.Contains(plan.Records, record => record.Key == MapAttachment.KeyOf(id)));
        await AssertKeptAsync(database, scenario.ProjectId, Kept);
        await AssertKeptAsync(database, other.ProjectId, Removed);
    }
}
