// AttachmentLinkForeignKeyTests.cs
// The foreign keys of the link of an image and of a thumbnail on both engines: an unknown step, document or content refused, and no cascade: a step, a document or a content still named cannot be removed first (3.7, lot A, task A.2).

using Microsoft.EntityFrameworkCore;
using Topogenia.Domain.Model;
using Topogenia.Persistence.Attachments;
using Topogenia.Persistence.Tests.Infrastructure;

namespace Topogenia.Persistence.Tests.Model;

public sealed class AttachmentLinkForeignKeyTests(MigratedDatabases databases) : IClassFixture<MigratedDatabases>
{
    private static CancellationToken Token => TestContext.Current.CancellationToken;

    private async Task<(TestDatabase Database, ProjectGraph Graph)> WrittenAsync(EngineKind kind)
    {
        var database = await databases.OfAsync(kind);
        var graph = ProjectGraph.New();
        await Refusals.SaveAsync(database, [.. graph.Records]);
        return (database, graph);
    }

    private static MapAttachment NewAttachment(ProjectGraph graph) => graph.Attachments[0] with { Id = Guid.CreateVersion7() };

    /// <summary>The removal of <paramref name="record"/> alone is refused by the foreign key named (SQLite names none).</summary>
    private static async Task AssertNotRemovableAsync(TestDatabase database, object record, string name)
    {
        await using var context = database.Context();
        context.Remove(record);
        var refusal = await Assert.ThrowsAsync<DbUpdateException>(() => context.SaveChangesAsync(Token));
        Assert.Contains(database.Kind == EngineKind.SqlServer ? name : "FOREIGN KEY constraint failed", refusal.InnerException!.Message, StringComparison.Ordinal);
    }

    private static async Task RemoveAsync(TestDatabase database, params object[] records)
    {
        await using var context = database.Context();
        context.RemoveRange(records);
        await context.SaveChangesAsync(Token);
    }

    /// <summary>
    /// A step and a document nothing else names, so that only the image under test can keep them: the step is a copy of a
    /// step of the graph on a free cell, the document a copy held by that step.
    /// </summary>
    private static (Step Step, Document Document) Fresh(ProjectGraph graph)
    {
        var step = graph.Steps[0] with { Id = Guid.CreateVersion7(), Code = graph.ReadableCode('E', 140), Column = 140 };
        return (step, graph.Documents[0] with { Id = Guid.CreateVersion7(), StepId = step.Id });
    }

    [Theory]
    [MemberData(nameof(Engines.All), MemberType = typeof(Engines))]
    public async Task An_image_names_a_step_and_a_document_that_exist_and_keeps_them_from_being_removed_first(EngineKind kind)
    {
        var (database, graph) = await WrittenAsync(kind);
        await Refusals.AssertRefusedAsync(database, GuardKind.ForeignKey, "FK_map_attachment_step", NewAttachment(graph) with { StepId = Guid.CreateVersion7() });
        await Refusals.AssertRefusedAsync(database, GuardKind.ForeignKey, "FK_map_attachment_document",
            NewAttachment(graph) with { StepId = graph.Steps[0].Id, DocumentId = Guid.CreateVersion7() });
        // The identifier of a document is no step, the one of a step no document.
        await Refusals.AssertRefusedAsync(database, GuardKind.ForeignKey, "FK_map_attachment_step", NewAttachment(graph) with { StepId = graph.Documents[0].Id });
        await Refusals.AssertRefusedAsync(database, GuardKind.ForeignKey, "FK_map_attachment_document",
            NewAttachment(graph) with { StepId = graph.Steps[0].Id, DocumentId = graph.Steps[0].Id });

        var (step, document) = Fresh(graph);
        var image = NewAttachment(graph) with { StepId = step.Id, DocumentId = document.Id };
        await Refusals.SaveAsync(database, step, document, image);
        // No cascade: the document, then the step once its document is gone, are kept by the image alone.
        await AssertNotRemovableAsync(database, document, "FK_map_attachment_document");
        // The image gives its document back in place, as the erasure of a document writes it: the row is updated, never written again.
        await using (var context = database.Context())
        {
            context.Update(image with { DocumentId = null });
            Assert.Equal(1, await context.SaveChangesAsync(Token));
        }
        await RemoveAsync(database, document);
        await AssertNotRemovableAsync(database, step, "FK_map_attachment_step");
        // The image first, then its step: the order of the purge.
        await RemoveAsync(database, image);
        await RemoveAsync(database, step);
    }

    [Theory]
    [MemberData(nameof(Engines.All), MemberType = typeof(Engines))]
    public async Task A_thumbnail_names_a_content_of_its_project_and_keeps_it_from_being_removed_first(EngineKind kind)
    {
        var (database, graph) = await WrittenAsync(kind);
        var mark = new string('9', 64);
        // No content under this mark; a content under the mark of the graph, but of another project.
        await Refusals.AssertRefusedAsync(database, GuardKind.ForeignKey, "FK_attachment_thumbnail_content", graph.Thumbnail with { ContentSha256 = mark });
        await Refusals.AssertRefusedAsync(database, GuardKind.ForeignKey, "FK_attachment_thumbnail_content", graph.Thumbnail with { ProjectId = graph.RootMap.Id });

        var content = new AttachmentContentRow(graph.Project.Id, mark, [0x89, 0x50]);
        var thumbnail = graph.Thumbnail with { ContentSha256 = mark };
        await Refusals.SaveAsync(database, content, thumbnail);
        await AssertNotRemovableAsync(database, content, "FK_attachment_thumbnail_content");
        // One thumbnail at most for a content: the key is the one of the content.
        await using (var context = database.Context())
        {
            context.Add(thumbnail with { WidthPx = 100 });
            await Assert.ThrowsAsync<DbUpdateException>(() => context.SaveChangesAsync(Token));
        }
        await RemoveAsync(database, thumbnail);
        await RemoveAsync(database, content);
    }
}
