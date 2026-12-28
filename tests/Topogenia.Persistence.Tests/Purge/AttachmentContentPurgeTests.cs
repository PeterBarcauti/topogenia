// AttachmentContentPurgeTests.cs
// The bytes of a content of attachment at the purge of the expired batches of a live project, on both engines (3.6, lot 13, review of the migration M1): erased when nothing of the project cites them any more, kept while another header, a milestone or a header attached again since the plan cites them.

using Microsoft.EntityFrameworkCore;
using Topogenia.Domain.Attachments;
using Topogenia.Domain.Milestones;
using Topogenia.Domain.Model;
using Topogenia.Domain.Trash;
using Topogenia.Persistence.Attachments;
using Topogenia.Persistence.Tests.Infrastructure;

namespace Topogenia.Persistence.Tests.Purge;

/// <summary>
/// A live project built by the operations of the domain, its contents written beside the core as the commands of the
/// attachments write them; an attachment removed into a batch, the batch past the retention, the daily plan purged. The
/// header goes; its content goes with it only when no header of the project, live or in the trash, and no link of a
/// milestone of the project cites it any more, read in the database under the lock of the purge: a plan read before a
/// new attachment of the same content does not erase it. A content of another project under the same mark is never touched.
/// </summary>
public sealed class AttachmentContentPurgeTests(MigratedDatabases databases) : IClassFixture<MigratedDatabases>
{
    private static readonly string Removed = new('c', 64);
    private static readonly string Kept = new('d', 64);
    private static readonly string Trashed = new('5', 64);

    private static CancellationToken Token => TestContext.Current.CancellationToken;

    private static AttachRequest Request(Guid mapId, string mark) => new(mapId, "photo", "tableau.png", "image/png", mark, 4, 10, 10);

    private static async Task<Guid> AttachAsync(StoreScenario scenario, string mark)
    {
        var attachment = Guid.Empty;
        await scenario.RunAsync((workspace, context) => attachment = AttachmentOperations.Attach(workspace, context, Request(workspace.RootMap.Id, mark)).Id);
        return attachment;
    }

    private static async Task<Guid> RemoveAsync(StoreScenario scenario, Guid attachmentId)
    {
        var batch = Guid.Empty;
        await scenario.RunAsync((workspace, context) => batch = AttachmentOperations.Remove(workspace, context, attachmentId));
        return batch;
    }

    private static async Task AddContentsAsync(TestDatabase database, Guid projectId, params string[] marks)
    {
        await using var context = database.Context();
        context.AddRange(marks.Select(mark => new AttachmentContentRow(projectId, mark, [0x89, 0x50, 0x4E, 0x47])));
        await context.SaveChangesAsync(Token);
    }

    private static async Task<List<string>> ContentsAsync(TestDatabase database, Guid projectId)
    {
        await using var context = database.Context();
        var marks = await context.Set<AttachmentContentRow>().AsNoTracking().Where(row => row.ProjectId == projectId).Select(row => row.ContentSha256)
            .ToListAsync(Token);
        return [.. marks.Order(StringComparer.Ordinal)];
    }

    /// <summary>The plan of the day after the retention of the batches written so far: the batch removed past it.</summary>
    private static async Task<PurgePlan> ExpiredPlanAsync(StoreScenario scenario) =>
        PurgePlanner.Expired(await scenario.LoadAsync(), PurgeBench.AfterRetention(FixedClock.Time.AddDays(1)), AppSettings.Default);

    [Theory]
    [MemberData(nameof(Engines.All), MemberType = typeof(Engines))]
    public async Task An_attachment_removed_then_purged_with_its_expired_batch_takes_its_content_and_nothing_else(EngineKind kind)
    {
        var database = await databases.OfAsync(kind);
        var scenario = await StoreScenario.CreateAsync(database);
        var other = await StoreScenario.CreateAsync(database);
        var removed = await AttachAsync(scenario, Removed);
        await AttachAsync(scenario, Kept);
        await AddContentsAsync(database, scenario.ProjectId, Removed, Kept);
        await AddContentsAsync(database, other.ProjectId, Removed);
        var batch = await RemoveAsync(scenario, removed);
        var plan = await ExpiredPlanAsync(scenario);

        await PurgeBench.PurgeAsync(database, scenario.ProjectId, plan, 2);

        Assert.False(plan.PurgesProject);
        Assert.Equal([batch], plan.PurgedBatchIds);
        Assert.Contains(plan.Records, record => record.Key == MapAttachment.KeyOf(removed));
        Assert.Null((await scenario.LoadAsync()).Find<MapAttachment>(MapAttachment.KeyOf(removed)));
        Assert.Equal([Kept], await ContentsAsync(database, scenario.ProjectId));
        Assert.Equal([Removed], await ContentsAsync(database, other.ProjectId));
    }

    [Theory]
    [MemberData(nameof(Engines.All), MemberType = typeof(Engines))]
    public async Task A_content_still_cited_by_another_attachment_live_or_in_the_trash_or_by_a_milestone_stays(EngineKind kind)
    {
        var database = await databases.OfAsync(kind);
        var scenario = await StoreScenario.CreateAsync(database);
        // Removed: two headers, one removed, one left live. Kept: one header, cited by the milestone, then removed.
        var shared = await AttachAsync(scenario, Removed);
        await AttachAsync(scenario, Removed);
        var frozen = await AttachAsync(scenario, Kept);
        await scenario.RunAsync((workspace, context) => MilestoneRules.Set(workspace, context, "Avant l'atelier", null, new ContentMark(new string('e', 64), 10)));
        // Trashed: two headers after the milestone, one removed before the plan, the other after it (in the trash, not purged).
        var first = await AttachAsync(scenario, Trashed);
        var second = await AttachAsync(scenario, Trashed);
        await AddContentsAsync(database, scenario.ProjectId, Removed, Kept, Trashed);
        await RemoveAsync(scenario, shared);
        await RemoveAsync(scenario, frozen);
        await RemoveAsync(scenario, first);
        var plan = await ExpiredPlanAsync(scenario);
        await RemoveAsync(scenario, second);

        await PurgeBench.PurgeAsync(database, scenario.ProjectId, plan, 1);

        Assert.Equal(3, plan.PurgedBatchIds.Count);
        var after = await scenario.LoadAsync();
        Assert.All(new[] { shared, frozen, first }, id => Assert.Null(after.Find<MapAttachment>(MapAttachment.KeyOf(id))));
        Assert.NotNull(after.Find<MapAttachment>(MapAttachment.KeyOf(second))!.DeletedAt);
        Assert.Equal(new[] { Removed, Kept, Trashed }.Order(StringComparer.Ordinal), await ContentsAsync(database, scenario.ProjectId));

        // Once the last header in the trash is purged, nothing cites Trashed any more: its content goes; the others stay.
        var last = PurgePlanner.Expired(after, PurgeBench.AfterRetention(FixedClock.Time.AddDays(2)), AppSettings.Default);
        await PurgeBench.PurgeAsync(database, scenario.ProjectId, last, 1);
        Assert.Null((await scenario.LoadAsync()).Find<MapAttachment>(MapAttachment.KeyOf(second)));
        Assert.Equal(new[] { Removed, Kept }.Order(StringComparer.Ordinal), await ContentsAsync(database, scenario.ProjectId));
    }

    [Theory]
    [MemberData(nameof(Engines.All), MemberType = typeof(Engines))]
    public async Task A_content_attached_again_between_the_plan_and_the_purge_stays(EngineKind kind)
    {
        var database = await databases.OfAsync(kind);
        var scenario = await StoreScenario.CreateAsync(database);
        var removed = await AttachAsync(scenario, Removed);
        await AddContentsAsync(database, scenario.ProjectId, Removed);
        await RemoveAsync(scenario, removed);
        var plan = await ExpiredPlanAsync(scenario);
        var again = await AttachAsync(scenario, Removed);

        await PurgeBench.PurgeAsync(database, scenario.ProjectId, plan, 4);

        var after = await scenario.LoadAsync();
        Assert.Null(after.Find<MapAttachment>(MapAttachment.KeyOf(removed)));
        Assert.Null(after.Find<MapAttachment>(MapAttachment.KeyOf(again))!.DeletedAt);
        Assert.Equal([Removed], await ContentsAsync(database, scenario.ProjectId));
    }
}
