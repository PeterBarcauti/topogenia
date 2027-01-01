// DetachedAttachmentPurgeTests.cs
// The header of an image kept by the purge of an expired batch loses the document that purge deletes, written before any removal, its version unchanged, on a real database whose foreign keys have no cascade (3.7, lot A, review of A.2, m3).

using Topogenia.Domain.Attachments;
using Topogenia.Domain.Model;
using Topogenia.Domain.Selection;
using Topogenia.Domain.Trash;
using Topogenia.Domain.Workspace;
using Topogenia.Persistence.Tests.Infrastructure;

namespace Topogenia.Persistence.Tests.Purge;

/// <summary>
/// The plan of a purge may carry headers of images to write (<see cref="PurgePlan.Detached"/>, review of A.1, M1): a
/// header the plan keeps that cites a document the plan deletes loses the document only. The gestures and the repair of
/// a replay leave no such header, so the state is set by hand, as the test of the domain sets it: a header in the trash,
/// in a batch not yet expired, under a step that stays, citing a document held by a step whose batch is expired. The
/// reference of the header to its document has no cascade: the purge writes the header first, in its first transaction,
/// then deletes the document and its step, one record per transaction, or the database refuses it.
/// </summary>
public sealed class DetachedAttachmentPurgeTests(MigratedDatabases databases) : IClassFixture<MigratedDatabases>
{
    private static readonly string Mark = new('5', 64);

    /// <summary>The day the image is deleted: after the step of its document, and still within the retention when that step expires.</summary>
    private static readonly DateTime Later = FixedClock.Time.AddDays(20);

    [Theory]
    [MemberData(nameof(Engines.All), MemberType = typeof(Engines))]
    public async Task A_header_kept_in_a_younger_batch_loses_the_document_the_purge_deletes_and_keeps_its_version(EngineKind kind)
    {
        var database = await databases.OfAsync(kind);
        var scenario = await StoreScenario.CreateAsync(database);
        var steps = await scenario.LinkedStepsAsync();
        var document = await scenario.OutputOfAsync(steps[0]);
        var image = Guid.Empty;
        await scenario.RunAsync((workspace, context) => image = AttachmentOperations.Attach(workspace, context,
            new AttachRequest(workspace.RootMap.Id, "document", "bon-de-commande.png", "image/png", Mark, 4, 10, 10) { StepId = steps[1] }).Id);
        var deletion = await scenario.RunAsync((workspace, context) =>
            GroupDeletion.Delete(workspace, context, workspace.RootMap.Id, new GroupDeletionRequest([steps[0]], null)));
        var old = deletion.Changes.Created<DeletionBatch>().Single().Id;
        // Twenty days later the image is deleted alone, in its own batch; then the state no gesture leaves: it cites the
        // document of the step deleted before, which its own step does not hold.
        var later = PurgeBench.At(scenario.Actor.Id, Later);
        await PurgeBench.RunAsync(database, scenario.ProjectId, later, workspace => AttachmentOperations.Remove(workspace, later, image));
        await PurgeBench.RunAsync(database, scenario.ProjectId, PurgeBench.At(scenario.Actor.Id, Later.AddSeconds(1)),
            workspace => workspace.Put(workspace.Find<MapAttachment>(MapAttachment.KeyOf(image))! with { DocumentId = document }));
        var before = await scenario.LoadAsync();
        var kept = before.Find<MapAttachment>(MapAttachment.KeyOf(image))!;
        Assert.Equal((steps[1], document), (kept.StepId!.Value, kept.DocumentId!.Value));
        Assert.NotNull(kept.DeletionBatchId);
        Assert.NotEqual(old, kept.DeletionBatchId!.Value);
        var plan = PurgePlanner.Expired(before, PurgeBench.AfterRetention(FixedClock.Time.AddDays(1)), AppSettings.Default);
        // The batch of the step only: the batch of the image is eleven days short of the retention.
        Assert.Equal([old], plan.PurgedBatchIds);
        Assert.Contains(plan.Records, record => record.Key == Document.KeyOf(document));
        Assert.DoesNotContain(plan.Records, record => record.Key == MapAttachment.KeyOf(image));
        var detached = Assert.Single(plan.Detached);
        Assert.Equal((ChangeKind.Modified, kept, kept with { DocumentId = null }), (detached.Kind, detached.Before, detached.After));

        var outcome = await PurgeBench.PurgeAsync(database, scenario.ProjectId, plan, 1);

        // The transaction of the header, then one per record.
        Assert.Equal(plan.Records.Count + 1, outcome.Transactions);
        var after = await scenario.LoadAsync();
        Assert.Null(after.Step(steps[0]));
        Assert.Null(after.Document(document));
        // The header as it was but for the document: its step, its batch, its version and its audit unchanged.
        Assert.Equal(kept with { DocumentId = null }, after.Find<MapAttachment>(MapAttachment.KeyOf(image)));
        Assert.Equal(kept.DeletionBatchId, Assert.Single(after.All<DeletionBatch>()).Id);
        Assert.NotNull(after.Step(steps[1]));
    }
}
