// AttachmentLinkCommandsTests.cs
// The commands of the link of an image to a step or to a document (3.7, lot A, cadrage C7): linked, moved, unlinked and shown under another step through the template, the operation log and its undo; the documents they load; the step required; the view of the image, its step told only while it is live and its thumbnail told from the store beside the core.

using Topogenia.Application.Attachments;
using Topogenia.Application.Commands;
using Topogenia.Application.Maps;
using Topogenia.Application.OperationLog;
using Topogenia.Application.Ports;
using Topogenia.Application.Presentation;
using Topogenia.Application.Queries;
using Topogenia.Application.Tests.Support;
using Topogenia.Domain.Attachments;
using Topogenia.Domain.Errors;
using Topogenia.Domain.Model;
using Topogenia.Domain.Values;

namespace Topogenia.Application.Tests.Attachments;

public sealed class AttachmentLinkCommandsTests
{
    private static readonly string Mark = new('a', 64);

    private static CancellationToken Token => TestContext.Current.CancellationToken;

    /// <summary>
    /// A project with two steps, a document the first one holds and an image of the map, with the templates on a store of
    /// thumbnails: the template of the project of the tests keeps none.
    /// </summary>
    private sealed class Bench
    {
        public Bench()
        {
            First = Project.Step(0);
            Second = Project.Step(1);
            Document = Project.NextId();
            Image = Project.NextId();
            var database = Project.Database;
            database.Add(new Document(Document, First, DocumentDirection.Output, "Bon de commande", null, null, null, false, "fr",
                TestProject.Now, Project.Facilitator.Id, null, null, 1));
            database.Add(Header(Image));
            Thumbnails.Contents.Add((Project.ProjectId, Mark));
            var beside = new BesidePorts(Project.Comments, Project.FlowComments, Thumbnails);
            Runner = new CommandRunner(Project.Unit, new InMemoryAccessReader(database), new InMemoryWorkspaceStore(database), new InMemoryOperationLog(database),
                new MapViewBuilder(AppSettings.Default), Project.CurrentUser, Project.Clock, AppSettings.Default, Project.Versions, beside);
            Queries = new QueryRunner(new InMemoryAccessReader(database), new InMemoryWorkspaceStore(database), new InMemoryOperationLog(database),
                new MapViewBuilder(AppSettings.Default), Project.CurrentUser, beside, new InMemoryReadSnapshot());
        }

        public TestProject Project { get; } = new();

        public InMemoryAttachmentThumbnailStore Thumbnails { get; } = new();

        public CommandRunner Runner { get; }

        public QueryRunner Queries { get; }

        public Guid First { get; }

        public Guid Second { get; }

        public Guid Document { get; }

        public Guid Image { get; }

        public MapAttachment Header(Guid id) => new(id, Project.ProjectId, Project.RootMapId, AttachmentKind.Document, "bon.png", AttachmentMediaType.Png, Mark, 4, 10, 10,
            TestProject.Now, Project.Facilitator.Id, null, null, null, null, 1);

        public MapAttachment Stored(Guid id) => Project.Database.Get<MapAttachment>(MapAttachment.KeyOf(id));

        public async Task<AttachmentView> ViewAsync(Guid id) =>
            (await Queries.RunAsync(new GetMapQuery(Project.RootMapId), Token)).View.Attachments.Single(view => view.Id == id);
    }

    private static (Guid?, Guid?) LinkOf(AttachmentView view) => (view.StepId, view.DocumentId);

    private static (Guid?, Guid?) LinkOf(MapAttachment header) => (header.StepId, header.DocumentId);

    [Fact]
    public async Task An_image_is_linked_moved_and_unlinked_and_each_link_comes_back_by_the_undo_and_the_redo_of_the_journal()
    {
        var bench = new Bench();
        var map = bench.Project.RootMapId;

        var linked = await bench.Runner.RunAsync(LinkAttachmentCommand.WithVersion(bench.Image, bench.First, bench.Document, 1), Token);
        Assert.Equal(bench.Image, linked.Result);
        Assert.NotNull(linked.OperationId);
        Assert.Equal((bench.First, bench.Document), LinkOf(linked.View!.Attachments.Single()));
        Assert.Equal(2, bench.Stored(bench.Image).Version);
        // The journal keeps the two identifiers of the link: without them the undo would give back an image of the map.
        var entry = Assert.Single(await new InMemoryOperationLog(bench.Project.Database).EntriesAsync(map, bench.Project.Facilitator.Id, Token));
        Assert.Equal(OperationKinds.LinkAttachment, entry.Kind);
        Assert.Contains($"\"step_id\":\"{bench.First}\"", entry.ForwardJson, StringComparison.Ordinal);
        Assert.Contains($"\"document_id\":\"{bench.Document}\"", entry.ForwardJson, StringComparison.Ordinal);

        Assert.Equal(OperationKinds.LinkAttachment, (await bench.Runner.RunAsync(new UndoCommand(map), Token)).Result.Kind);
        Assert.Equal(((Guid?)null, (Guid?)null), LinkOf(bench.Stored(bench.Image)));
        await bench.Runner.RunAsync(new RedoCommand(map), Token);
        Assert.Equal((bench.First, bench.Document), LinkOf(bench.Stored(bench.Image)));

        // Moved to another step, without the document the first one holds; then unlinked: an image of the map again.
        var moved = await bench.Runner.RunAsync(LinkAttachmentCommand.WithVersion(bench.Image, bench.Second, null, bench.Stored(bench.Image).Version), Token);
        Assert.Equal((bench.Second, (Guid?)null), LinkOf(moved.View!.Attachments.Single()));
        await bench.Runner.RunAsync(new UndoCommand(map), Token);
        Assert.Equal((bench.First, bench.Document), LinkOf(bench.Stored(bench.Image)));
        var unlinked = await bench.Runner.RunAsync(LinkAttachmentCommand.WithVersion(bench.Image, null, null, bench.Stored(bench.Image).Version), Token);
        Assert.Equal(((Guid?)null, (Guid?)null), LinkOf(unlinked.View!.Attachments.Single()));
    }

    [Fact]
    public async Task A_link_is_refused_on_a_version_not_read_on_a_document_of_another_step_and_to_a_contributor()
    {
        var bench = new Bench();
        var stale = await Assert.ThrowsAsync<DomainException>(() => bench.Runner.RunAsync(LinkAttachmentCommand.WithVersion(bench.Image, bench.First, null, 7), Token));
        Assert.Equal(ErrorCodes.VersionConflict, stale.Code);
        var foreign = await Assert.ThrowsAsync<DomainException>(() =>
            bench.Runner.RunAsync(LinkAttachmentCommand.WithVersion(bench.Image, bench.Second, bench.Document, 1), Token));
        Assert.Equal((ErrorCodes.InvalidValue, AttachmentRules.DocumentField), (foreign.Code, foreign.Details["field"]));
        var alone = await Assert.ThrowsAsync<DomainException>(() => bench.Runner.RunAsync(LinkAttachmentCommand.WithVersion(bench.Image, null, bench.Document, 1), Token));
        Assert.Equal((ErrorCodes.RequiredField, AttachmentRules.StepField), (alone.Code, alone.Details["field"]));
        bench.Project.ActingAs(bench.Project.Contributor);
        var refused = await Assert.ThrowsAsync<DomainException>(() => bench.Runner.RunAsync(LinkAttachmentCommand.WithVersion(bench.Image, bench.First, null, 1), Token));
        Assert.Equal(ErrorCodes.AccessDenied, refused.Code);
        Assert.Equal(((Guid?)null, (Guid?)null, 1), (bench.Stored(bench.Image).StepId, bench.Stored(bench.Image).DocumentId, bench.Stored(bench.Image).Version));
    }

    [Fact]
    public async Task An_image_shown_under_another_step_as_well_is_a_new_header_undone_by_one_undo_and_its_step_is_required()
    {
        var bench = new Bench();
        var map = bench.Project.RootMapId;
        // The step left out is told before the core is asked: never read as an empty identifier, which would be « not on this map ».
        var missing = await Assert.ThrowsAsync<DomainException>(() => bench.Runner.RunAsync(new AttachAlsoCommand(bench.Image, null, bench.Document), Token));
        Assert.Equal((ErrorCodes.RequiredField, AttachmentRules.StepField), (missing.Code, missing.Details["field"]));
        Assert.Single(bench.Project.Database.All<MapAttachment>());

        var also = await bench.Runner.RunAsync(new AttachAlsoCommand(bench.Image, bench.First, bench.Document), Token);
        Assert.NotEqual(bench.Image, also.Result);
        var header = bench.Stored(also.Result);
        Assert.Equal((bench.First, bench.Document, Mark, 1), (header.StepId, header.DocumentId, header.ContentSha256, header.Version));
        // The image named is not changed: no version of it was to be read.
        Assert.Equal(bench.Header(bench.Image), bench.Stored(bench.Image));
        Assert.Equal([bench.Image, also.Result], also.View!.Attachments.Select(view => view.Id));

        Assert.Equal(OperationKinds.AttachAlso, (await bench.Runner.RunAsync(new UndoCommand(map), Token)).Result.Kind);
        Assert.NotNull(bench.Stored(also.Result).DeletedAt);
        await bench.Runner.RunAsync(new RedoCommand(map), Token);
        Assert.Equal((bench.First, bench.Document, (DateTime?)null), (bench.Stored(also.Result).StepId, bench.Stored(also.Result).DocumentId, bench.Stored(also.Result).DeletedAt));

        var twice = await Assert.ThrowsAsync<DomainException>(() => bench.Runner.RunAsync(new AttachAlsoCommand(bench.Image, bench.First, null), Token));
        Assert.Equal((ErrorCodes.InvalidValue, AttachmentRules.StepField), (twice.Code, twice.Details["field"]));
    }

    /// <summary>
    /// The core judges a link to a document on the documents it was given: every command that may write or carry a link
    /// asks for them itself, whatever the view of the map loads beside (review of A.1, r2).
    /// </summary>
    [Fact]
    public void Every_command_that_writes_or_carries_a_link_loads_the_documents()
    {
        var contents = new InMemoryMilestoneContentStore(new InMemoryDatabase());
        var image = new ReceivedImage([1, 2, 3], "bon.png");
        var id = Guid.NewGuid();
        Assert.True(new LinkAttachmentCommand(id, id, id).Content.HasFlag(WorkspaceContent.Documents));
        Assert.True(new AttachAlsoCommand(id, id, id).Content.HasFlag(WorkspaceContent.Documents));
        Assert.True(new AttachImageCommand(contents, id, "document", image) { StepId = id, DocumentId = id }.Content.HasFlag(WorkspaceContent.Documents));
        Assert.True(new ReplaceAttachmentCommand(contents, id, null, image).Content.HasFlag(WorkspaceContent.Documents));
    }

    /// <summary>
    /// The repair of the links after a replay reads the documents, for the headers in the trash too (review of A.1): the
    /// undo and the redo load the whole project, or a document they do not see would be taken for erased.
    /// </summary>
    [Fact]
    public async Task The_undo_and_the_redo_load_the_whole_content_of_the_project()
    {
        var bench = new Bench();
        var map = bench.Project.RootMapId;
        Assert.Equal(WorkspaceContent.All, new UndoCommand(map).Content);
        Assert.Equal(WorkspaceContent.All, new RedoCommand(map).Content);
        await bench.Runner.RunAsync(LinkAttachmentCommand.WithVersion(bench.Image, bench.First, bench.Document, 1), Token);
        var loaded = bench.Project.Database.LoadedContents;

        await bench.Runner.RunAsync(new UndoCommand(map), Token);
        Assert.Equal(WorkspaceContent.All, loaded[^1]);
        await bench.Runner.RunAsync(new RedoCommand(map), Token);
        Assert.Equal(WorkspaceContent.All, loaded[^1]);
    }

    [Fact]
    public async Task The_view_tells_the_step_of_an_image_only_while_it_is_live_and_keeps_its_document()
    {
        var bench = new Bench();
        var database = bench.Project.Database;
        var gone = bench.Project.Step(2);
        var batch = new DeletionBatch(bench.Project.NextId(), bench.Project.ProjectId, null, TestProject.Now, bench.Project.Facilitator.Id, null, null);
        var kept = bench.Project.NextId();
        var remainder = bench.Project.NextId();
        database.Add(batch, database.Get<Step>(Step.KeyOf(gone)) with { DeletedAt = batch.DeletedAt, DeletionBatchId = batch.Id });
        database.Add(new Document(kept, gone, DocumentDirection.Output, "Facture", null, null, null, false, "fr", TestProject.Now, bench.Project.Facilitator.Id, null, null, 1));
        // The image of a document of a remainder: live, and citing a step that lies in the trash.
        database.Add(bench.Header(remainder) with { StepId = gone, DocumentId = kept });
        database.Add(bench.Header(bench.Image) with { StepId = bench.First, DocumentId = bench.Document });

        Assert.Equal((bench.First, bench.Document), LinkOf(await bench.ViewAsync(bench.Image)));
        Assert.Equal(((Guid?)null, kept), LinkOf(await bench.ViewAsync(remainder)));
        var listed = await bench.Queries.RunAsync(new GetMapAttachmentsQuery(bench.Project.RootMapId), Token);
        Assert.Equal(((Guid?)null, kept), LinkOf(listed.Single(view => view.Id == remainder)));
    }

    /// <summary>
    /// A thumbnail is a cache beside the core that no file carries (review of A.5 and A.6, M1): writing one holds the
    /// project as a structure operation does, and moves neither its structure version nor the journal of the map.
    /// </summary>
    [Fact]
    public async Task Writing_a_thumbnail_holds_the_project_without_moving_its_structure_version_nor_writing_the_journal()
    {
        var bench = new Bench();
        var database = bench.Project.Database;
        int Version() => database.Get<Project>(Project.KeyOf(bench.Project.ProjectId)).StructureVersion;
        // A lossy WebP of 12 by 8: its frame alone.
        byte[] thumbnail = [.. "RIFF"u8, 22, 0, 0, 0, .. "WEBP"u8, .. "VP8 "u8, 10, 0, 0, 0, 0, 0, 0, 0x9D, 0x01, 0x2A, 12, 0, 8, 0];
        var before = Version();
        database.Calls.Clear();

        var outcome = await bench.Runner.RunAsync(new WriteThumbnailCommand(bench.Image, thumbnail), Token);

        Assert.Equal([bench.Image], outcome.Result);
        Assert.Equal((before, before), (outcome.StructureVersion, Version()));
        Assert.Equal(["access", "hold", "load"], database.Calls);
        Assert.Null(outcome.OperationId);
        Assert.Empty(await new InMemoryOperationLog(database).EntriesAsync(bench.Project.RootMapId, bench.Project.Facilitator.Id, Token));
        Assert.Equal(thumbnail, bench.Thumbnails.Kept[(bench.Project.ProjectId, Mark)].Content);
        // A true operation moves the version by one, from where the thumbnail left it.
        Assert.Equal(before + 1, (await bench.Runner.RunAsync(LinkAttachmentCommand.WithVersion(bench.Image, bench.First, null, 1), Token)).StructureVersion);
    }

    [Fact]
    public async Task The_views_tell_which_images_have_a_thumbnail_and_a_map_without_image_reads_none()
    {
        var bench = new Bench();
        var map = bench.Project.RootMapId;
        var other = bench.Project.NextId();
        bench.Project.Database.Add(bench.Header(other) with { ContentSha256 = new string('b', 64) });
        Assert.False((await bench.ViewAsync(bench.Image)).HasThumbnail);

        bench.Thumbnails.Kept[(bench.Project.ProjectId, Mark)] = new AttachmentThumbnail(AttachmentMediaType.Jpeg, 8, 8, [1]);
        Assert.True((await bench.ViewAsync(bench.Image)).HasThumbnail);
        Assert.False((await bench.ViewAsync(other)).HasThumbnail);
        var listed = await bench.Queries.RunAsync(new GetMapAttachmentsQuery(map), Token);
        Assert.Equal([(bench.Image, true), (other, false)], listed.Select(view => (view.Id, view.HasThumbnail)));
        // The reply of a command carries the same view as the read of the map.
        var reply = await bench.Runner.RunAsync(LinkAttachmentCommand.WithVersion(bench.Image, bench.First, null, 1), Token);
        Assert.Equal([(bench.Image, true), (other, false)], reply.View!.Attachments.Select(view => (view.Id, view.HasThumbnail)));

        var empty = new Bench();
        empty.Project.Database.RemoveWhere<MapAttachment>(_ => true);
        Assert.Empty((await empty.Queries.RunAsync(new GetMapQuery(empty.Project.RootMapId), Token)).View.Attachments);
        Assert.Equal(0, empty.Thumbnails.MarkReads);
    }
}
