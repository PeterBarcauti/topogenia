// AttachmentLinkRoundTripTests.cs
// The link of an image to a step and to a document through the workspace store, on both engines: written by the operations of the domain, read back equal, changed, loosened by the removal of its document, and purged before its step and its document (3.7, lot A, task A.2).

using Microsoft.EntityFrameworkCore;
using Topogenia.Application.Ports;
using Topogenia.Domain.Attachments;
using Topogenia.Domain.Documents;
using Topogenia.Domain.Model;
using Topogenia.Domain.Selection;
using Topogenia.Domain.Trash;
using Topogenia.Domain.Values;
using Topogenia.Persistence.Tests.Infrastructure;
using Topogenia.Persistence.Tests.Purge;

namespace Topogenia.Persistence.Tests.RoundTrips;

/// <summary>
/// A live project built by the operations of the domain: three steps, a document the first one holds, images joined with
/// their link as a command will join them. What the workspace holds after each operation is what the store reads back
/// (<see cref="StoreScenario.AssertStoredAsync"/>), the two columns of the link included: without their mapping the link
/// would be neither written nor read, without any error. The foreign keys have no cascade, so each write must come in an
/// order the database accepts: the image loosened and its document removed in one save, the image purged before its
/// step and before its document, one record per transaction.
/// </summary>
public sealed class AttachmentLinkRoundTripTests(MigratedDatabases databases) : IClassFixture<MigratedDatabases>
{
    private static readonly string Mark = new('7', 64);

    private static CancellationToken Token => TestContext.Current.CancellationToken;

    private static AttachRequest Request(Guid mapId, string kind, Guid? stepId, Guid? documentId) =>
        new(mapId, kind, "bon-de-commande.png", "image/png", Mark, 4, 10, 10) { StepId = stepId, DocumentId = documentId };

    private static async Task<Guid> AttachAsync(StoreScenario scenario, string kind, Guid? stepId, Guid? documentId)
    {
        var attachment = Guid.Empty;
        var outcome = await scenario.RunAsync((workspace, context) =>
            attachment = AttachmentOperations.Attach(workspace, context, Request(workspace.RootMap.Id, kind, stepId, documentId)).Id);
        await scenario.AssertStoredAsync(outcome);
        return attachment;
    }

    private static async Task<MapAttachment> ReadAsync(StoreScenario scenario, Guid attachmentId, WorkspaceContent content = WorkspaceContent.All) =>
        (await scenario.LoadAsync(content)).Find<MapAttachment>(MapAttachment.KeyOf(attachmentId))!;

    [Theory]
    [MemberData(nameof(Engines.All), MemberType = typeof(Engines))]
    public async Task An_image_joined_with_its_link_is_read_back_with_it_and_follows_each_change_of_its_link(EngineKind kind)
    {
        var database = await databases.OfAsync(kind);
        var scenario = await StoreScenario.CreateAsync(database);
        var steps = await scenario.LinkedStepsAsync();
        var document = await scenario.OutputOfAsync(steps[0]);

        var free = await AttachAsync(scenario, "photo", null, null);
        var under = await AttachAsync(scenario, "document", steps[1], null);
        var shown = await AttachAsync(scenario, "document", steps[0], document);

        Assert.Equal(((Guid?)null, (Guid?)null, AttachmentKind.Photo), Link(await ReadAsync(scenario, free)));
        Assert.Equal((steps[1], (Guid?)null, AttachmentKind.Document), Link(await ReadAsync(scenario, under)));
        Assert.Equal((steps[0], document, AttachmentKind.Document), Link(await ReadAsync(scenario, shown)));
        // The headers are loaded whatever the content asked, their link with them: the documents are not.
        Assert.Equal((steps[0], document, AttachmentKind.Document), Link(await ReadAsync(scenario, shown, WorkspaceContent.None)));

        // The link moved to another step, set on an image that had none, then taken away: each read back as written.
        await scenario.AssertStoredAsync(await scenario.RunAsync((workspace, context) => AttachmentOperations.Link(workspace, context, under, steps[2], null)));
        await scenario.AssertStoredAsync(await scenario.RunAsync((workspace, context) => AttachmentOperations.Link(workspace, context, free, steps[0], document)));
        await scenario.AssertStoredAsync(await scenario.RunAsync((workspace, context) => AttachmentOperations.Link(workspace, context, shown, null, null)));
        Assert.Equal((steps[2], (Guid?)null, AttachmentKind.Document), Link(await ReadAsync(scenario, under)));
        Assert.Equal((steps[0], document, AttachmentKind.Photo), Link(await ReadAsync(scenario, free)));
        Assert.Equal(((Guid?)null, (Guid?)null, AttachmentKind.Document), Link(await ReadAsync(scenario, shown)));
        Assert.Equal(2, (await ReadAsync(scenario, shown)).Version);
    }

    /// <summary>
    /// Cadrage C4: a document is erased physically, with the save that takes its link off the images that cite it. The
    /// foreign key of the image has no cascade: the image must be written before its document goes, in the same save.
    /// </summary>
    [Theory]
    [MemberData(nameof(Engines.All), MemberType = typeof(Engines))]
    public async Task A_document_erased_leaves_its_image_under_the_step_in_the_same_save(EngineKind kind)
    {
        var database = await databases.OfAsync(kind);
        var scenario = await StoreScenario.CreateAsync(database);
        var steps = await scenario.LinkedStepsAsync();
        var document = await scenario.OutputOfAsync(steps[0]);
        var shown = await AttachAsync(scenario, "document", steps[0], document);

        var outcome = await scenario.RunAsync((workspace, _) => DocumentEdits.Delete(workspace, steps[0], document));

        var stored = await scenario.AssertStoredAsync(outcome);
        Assert.Null(stored.Document(document));
        Assert.Equal((steps[0], (Guid?)null, AttachmentKind.Document), Link(stored.Find<MapAttachment>(MapAttachment.KeyOf(shown))!));
    }

    /// <summary>
    /// Cadrage C3 and R7: the images of a step deleted go to the trash with it, and the purge of its batch takes them. One
    /// record per transaction, so that every prefix of the plan is committed alone: an image leaves before its step and
    /// before its document, or the database refuses the purge.
    /// </summary>
    [Theory]
    [MemberData(nameof(Engines.All), MemberType = typeof(Engines))]
    public async Task The_images_of_a_step_deleted_are_purged_before_their_step_and_their_document(EngineKind kind)
    {
        var database = await databases.OfAsync(kind);
        var scenario = await StoreScenario.CreateAsync(database);
        var steps = await scenario.LinkedStepsAsync();
        var document = await scenario.OutputOfAsync(steps[0]);
        var under = await AttachAsync(scenario, "photo", steps[0], null);
        var shown = await AttachAsync(scenario, "document", steps[0], document);
        var elsewhere = await AttachAsync(scenario, "document", steps[1], null);

        var deletion = await scenario.RunAsync((workspace, context) =>
            GroupDeletion.Delete(workspace, context, workspace.RootMap.Id, new GroupDeletionRequest([steps[0]], null)));

        var trashed = await scenario.AssertStoredAsync(deletion);
        var batch = deletion.Changes.Created<DeletionBatch>().Single().Id;
        Assert.All(new[] { under, shown }, id => Assert.Equal(batch, trashed.Find<MapAttachment>(MapAttachment.KeyOf(id))!.DeletionBatchId));
        Assert.Equal((steps[0], document, AttachmentKind.Document), Link(trashed.Find<MapAttachment>(MapAttachment.KeyOf(shown))!));
        var plan = PurgePlanner.Expired(trashed, PurgeBench.AfterRetention(FixedClock.Time.AddDays(1)), AppSettings.Default);
        Assert.Contains(plan.Records, record => record.Key == Step.KeyOf(steps[0]));

        await PurgeBench.PurgeAsync(database, scenario.ProjectId, plan, 1);

        var after = await scenario.LoadAsync();
        Assert.Null(after.Step(steps[0]));
        Assert.Null(after.Document(document));
        Assert.All(new[] { under, shown }, id => Assert.Null(after.Find<MapAttachment>(MapAttachment.KeyOf(id))));
        Assert.Equal((steps[1], (Guid?)null, AttachmentKind.Document), Link(after.Find<MapAttachment>(MapAttachment.KeyOf(elsewhere))!));
        await using var context = database.Context();
        Assert.Equal(1, await context.Set<MapAttachment>().CountAsync(attachment => attachment.ProjectId == scenario.ProjectId, Token));
    }

    private static (Guid? Step, Guid? Document, AttachmentKind Kind) Link(MapAttachment attachment) => (attachment.StepId, attachment.DocumentId, attachment.Kind);
}
