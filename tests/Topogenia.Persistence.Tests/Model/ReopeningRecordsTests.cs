// ReopeningRecordsTests.cs
// What the tables and columns of the reopening of the core hold after a project is closed and opened again, on both engines (3.6, lot 13, task 13.19).

using Microsoft.EntityFrameworkCore;
using Topogenia.Application.Ports;
using Topogenia.Domain.Attachments;
using Topogenia.Domain.Model;
using Topogenia.Domain.Values;
using Topogenia.Domain.Workspace;
using Topogenia.Persistence.Attachments;
using Topogenia.Persistence.Errors;
using Topogenia.Persistence.Loading;
using Topogenia.Persistence.Milestones;
using Topogenia.Persistence.Tests.Infrastructure;
using Topogenia.Persistence.Tests.Purge;
using Topogenia.Persistence.Writing;

namespace Topogenia.Persistence.Tests.Model;

/// <summary>
/// Each test writes a project graph, changes it through a unit of work as a command would, then reads the project again
/// through the store (the opening of a project): the witness « to review » of a translation and of a deposit, the
/// identifier of each operation and the translations it carries, two operations exchanged in one write, a milestone
/// removed with the contents it cites, deposits and links removed under the lock only, the bytes of a content.
/// </summary>
public sealed class ReopeningRecordsTests(MigratedDatabases databases) : IClassFixture<MigratedDatabases>
{
    private static CancellationToken Token => TestContext.Current.CancellationToken;

    private async Task<(TestDatabase Database, ProjectGraph Graph)> WrittenAsync(EngineKind kind)
    {
        var graph = ProjectGraph.New();
        var database = await databases.OfAsync(kind);
        await using var context = database.Context();
        context.AddRange(graph.Records);
        await context.SaveChangesAsync(Token);
        return (database, graph);
    }

    private static async Task<ProjectWorkspace> ReopenedAsync(TestDatabase database, ProjectGraph graph) =>
        (await PurgeBench.LoadAsync(database, graph.Project.Id))!;

    /// <summary>Requirement 1 of the coordinator: the mark is stored, false by default, and survives a close and a reopening.</summary>
    [Theory]
    [MemberData(nameof(Engines.All), MemberType = typeof(Engines))]
    public async Task A_translation_marked_to_review_keeps_its_mark_after_the_project_is_closed_and_reopened(EngineKind kind)
    {
        var (database, graph) = await WrittenAsync(kind);
        var stepKey = Translation.KeyOf(TranslationObject.Step, graph.Steps[0].Id, TranslationField.Label, "en");
        await PurgeBench.RunAsync(database, graph.Project.Id, PurgeBench.At(graph.Owner.Id, graph.At(40)),
            workspace => workspace.Put(workspace.Find<Translation>(stepKey)! with { Stale = true }));

        var reopened = await ReopenedAsync(database, graph);

        var translations = reopened.All<Translation>().ToList();
        Assert.True(reopened.Find<Translation>(stepKey)!.Stale);
        Assert.True(reopened.Find<Translation>(Translation.KeyOf(TranslationObject.Sheet, graph.Sheets[0].Id, TranslationField.FreeText, "en"))!.Stale);
        Assert.Equal(2, translations.Count(translation => translation.Stale));
        Assert.Equal(graph.Of<Translation>().Count, translations.Count);
    }

    /// <summary>Requirement 2 of the coordinator: the deposit of a validated version carries its own mark, read back as written.</summary>
    [Theory]
    [MemberData(nameof(Engines.All), MemberType = typeof(Engines))]
    public async Task A_deposit_keeps_its_mark_to_review_after_the_project_is_closed_and_reopened(EngineKind kind)
    {
        var (database, graph) = await WrittenAsync(kind);

        var reopened = await ReopenedAsync(database, graph);

        var deposits = reopened.All<StepSheetVersionTranslation>().Where(deposit => deposit.VersionId == graph.Versions[0].Id).ToList();
        Assert.Equal(graph.Of<StepSheetVersionTranslation>().OrderBy(deposit => deposit.Key.ToString()), deposits.OrderBy(deposit => deposit.Key.ToString()));
        Assert.True(deposits.Single(deposit => deposit.Field == TranslationField.Actor).Stale);
        Assert.All(deposits.Where(deposit => deposit.Field != TranslationField.Actor), deposit => Assert.False(deposit.Stale));
    }

    /// <summary>
    /// Requirement 4 of the coordinator: two operations of the same text keep their identifiers and their translations
    /// after a close and a reopening; then exchanged in one write (two updates of the position, which a unique index on
    /// the sheet and the position would refuse in the middle), they keep both.
    /// </summary>
    [Theory]
    [MemberData(nameof(Engines.All), MemberType = typeof(Engines))]
    public async Task Two_operations_of_the_same_text_keep_their_identifiers_and_their_translations_through_a_reopening_and_an_exchange(EngineKind kind)
    {
        var (database, graph) = await WrittenAsync(kind);
        var sheet = graph.Sheets[2];
        var first = new SheetOperation(Guid.CreateVersion7(), sheet.Id, 1, "Check the order", "ERP", OperationNature.Check);
        var second = new SheetOperation(Guid.CreateVersion7(), sheet.Id, 2, "Check the order", "ERP", OperationNature.Check);
        Translation TranslationOf(SheetOperation operation, string text) =>
            new(TranslationObject.Operation, operation.Id, TranslationField.Text, "en", text, TranslationSource.Manual, graph.At(41), graph.Owner.Id);
        await PurgeBench.RunAsync(database, graph.Project.Id, PurgeBench.At(graph.Owner.Id, graph.At(41)), workspace =>
        {
            workspace.Put(first);
            workspace.Put(second);
            workspace.Put(TranslationOf(first, "Check the order (first)"));
            workspace.Put(TranslationOf(second, "Check the order (second)"));
        });

        var reopened = await ReopenedAsync(database, graph);
        AssertOperations(reopened, sheet.Id, (first.Id, 1, "Check the order (first)"), (second.Id, 2, "Check the order (second)"));

        await PurgeBench.RunAsync(database, graph.Project.Id, PurgeBench.At(graph.Owner.Id, graph.At(42)), workspace =>
        {
            workspace.Put(first with { Position = 2 });
            workspace.Put(second with { Position = 1 });
        });

        AssertOperations(await ReopenedAsync(database, graph), sheet.Id, (second.Id, 1, "Check the order (second)"), (first.Id, 2, "Check the order (first)"));
    }

    private static void AssertOperations(ProjectWorkspace workspace, Guid sheetId, params (Guid Id, int Position, string Translation)[] expected)
    {
        var operations = workspace.All<SheetOperation>().Where(operation => operation.SheetId == sheetId).OrderBy(operation => operation.Position).ToList();
        Assert.Equal(expected.Select(item => (item.Id, item.Position)), operations.Select(operation => (operation.Id, operation.Position)));
        Assert.All(expected, item => Assert.Equal(item.Translation,
            workspace.Find<Translation>(Translation.KeyOf(TranslationObject.Operation, item.Id, TranslationField.Text, "en"))!.Text));
    }

    /// <summary>
    /// Point 4 of the review of the socle: a milestone removed physically goes with the links to the contents it cites in
    /// the same change set, whatever their order in it (the writer orders the removals by their foreign keys), its frozen
    /// content erased beside as the command does; the content itself stays, cited by an attachment of the map.
    /// </summary>
    [Theory]
    [MemberData(nameof(EnginesAndOrders))]
    public async Task A_milestone_is_removed_with_the_contents_it_cites_in_one_change_set(EngineKind kind, bool linksFirst)
    {
        var (database, graph) = await WrittenAsync(kind);
        await using (var session = database.Session())
        {
            var unit = new UnitOfWork(session);
            var store = new WorkspaceStore(session);
            await unit.RunAsync(async token =>
            {
                await unit.LockProjectAsync(graph.Project.Id, token);
                var workspace = (await store.LoadAsync(graph.Project.Id, WorkspaceContent.All, token))!;
                var links = workspace.All<MilestoneAttachment>().Where(link => link.MilestoneId == graph.Milestone.Id).ToList();
                Assert.NotEmpty(links);
                var milestone = workspace.Find<Milestone>(graph.Milestone.Key)!;
                if (!linksFirst)
                    workspace.Remove(milestone);
                links.ForEach(workspace.Remove);
                if (linksFirst)
                    workspace.Remove(milestone);
                var changes = workspace.Commit(PurgeBench.At(graph.Owner.Id, graph.At(43)));
                await new MilestoneContentStore(session).EraseAsync([graph.Milestone.Id], token);
                await store.SaveAsync(changes, token);
                return true;
            }, Token);
        }

        await using var context = database.Context();
        Assert.False(await context.Set<Milestone>().AnyAsync(milestone => milestone.Id == graph.Milestone.Id, Token));
        Assert.False(await context.Set<MilestoneAttachment>().AnyAsync(link => link.MilestoneId == graph.Milestone.Id, Token));
        Assert.True(await context.Set<AttachmentContentRow>().AnyAsync(row => row.ProjectId == graph.Project.Id && row.ContentSha256 == ProjectGraph.ContentMark, Token));
        Assert.True(await context.Set<Milestone>().AnyAsync(milestone => milestone.Id == graph.Origin.Id, Token));
    }

    /// <summary>
    /// Review of thread B, M4, point 2: the deposits of a version and the links of a milestone are records without version
    /// that the project holds (`ProjectScope.Unversioned`): removed under the lock of the project, as the
    /// purge of a sheet and the deletion of a milestone do, they go; without the lock, the write is refused before anything.
    /// </summary>
    [Theory]
    [MemberData(nameof(Engines.All), MemberType = typeof(Engines))]
    public async Task The_deposits_and_the_links_of_a_milestone_are_removed_under_the_lock_and_refused_without_it(EngineKind kind)
    {
        var (database, graph) = await WrittenAsync(kind);
        void Remove(ProjectWorkspace workspace)
        {
            workspace.All<StepSheetVersionTranslation>().Where(deposit => deposit.VersionId == graph.Versions[0].Id).ToList().ForEach(workspace.Remove);
            workspace.All<MilestoneAttachment>().Where(link => link.MilestoneId == graph.Milestone.Id).ToList().ForEach(workspace.Remove);
        }

        await Assert.ThrowsAsync<UnlockedWriteException>(() => RemoveAsync(database, graph, false, Remove));
        await using (var before = database.Context())
        {
            Assert.Equal(graph.Of<StepSheetVersionTranslation>().Count, await before.Set<StepSheetVersionTranslation>().CountAsync(
                deposit => deposit.VersionId == graph.Versions[0].Id, Token));
            Assert.True(await before.Set<MilestoneAttachment>().AnyAsync(link => link.MilestoneId == graph.Milestone.Id, Token));
        }

        await RemoveAsync(database, graph, true, Remove);

        await using var context = database.Context();
        Assert.False(await context.Set<StepSheetVersionTranslation>().AnyAsync(deposit => deposit.VersionId == graph.Versions[0].Id, Token));
        Assert.False(await context.Set<MilestoneAttachment>().AnyAsync(link => link.MilestoneId == graph.Milestone.Id, Token));
        Assert.True(await context.Set<Milestone>().AnyAsync(milestone => milestone.Id == graph.Milestone.Id, Token));
    }

    /// <summary>One unit of work as a command runs it, with the lock of the project or without it.</summary>
    private static async Task RemoveAsync(TestDatabase database, ProjectGraph graph, bool locked, Action<ProjectWorkspace> removal)
    {
        await using var session = database.Session();
        var unit = new UnitOfWork(session);
        var store = new WorkspaceStore(session);
        await unit.RunAsync(async token =>
        {
            if (locked)
                await unit.LockProjectAsync(graph.Project.Id, token);
            var workspace = (await store.LoadAsync(graph.Project.Id, WorkspaceContent.All, token))!;
            removal(workspace);
            await store.SaveAsync(workspace.Commit(PurgeBench.At(graph.Owner.Id, graph.At(44))), token);
            return true;
        }, Token);
    }

    public static TheoryData<EngineKind, bool> EnginesAndOrders()
    {
        var data = new TheoryData<EngineKind, bool>();
        foreach (var kind in Enum.GetValues<EngineKind>())
        {
            data.Add(kind, true);
            data.Add(kind, false);
        }
        return data;
    }

    /// <summary>The single binary column of the schema keeps the largest content an attachment may have, byte for byte.</summary>
    [Theory]
    [MemberData(nameof(Engines.All), MemberType = typeof(Engines))]
    public async Task The_bytes_of_the_largest_content_are_read_back_identical(EngineKind kind)
    {
        var (database, graph) = await WrittenAsync(kind);
        var bytes = new byte[AttachmentRules.ContentBytesMax];
        new Random(13).NextBytes(bytes);
        var mark = new string('c', 64);
        await using (var context = database.Context())
        {
            context.Add(new AttachmentContentRow(graph.Project.Id, mark, bytes));
            await context.SaveChangesAsync(Token);
        }

        await using var reader = database.Context();
        var rows = await reader.Set<AttachmentContentRow>().AsNoTracking().Where(row => row.ProjectId == graph.Project.Id).ToListAsync(Token);
        Assert.Equal(bytes, rows.Single(row => row.ContentSha256 == mark).Content);
        Assert.Equal(graph.Of<AttachmentContentRow>().Single().Content, rows.Single(row => row.ContentSha256 == ProjectGraph.ContentMark).Content);
    }
}
