// AttachmentLinksMigrationTests.cs
// The migration of the link of an image on a full database of the 3.6: every row and every value kept, the images there without link, the kind `document` and the thumbnails accepted afterwards; its way down gives a database of the 3.6 back (3.7, lot A, task A.2).

using Microsoft.EntityFrameworkCore;
using Microsoft.EntityFrameworkCore.Infrastructure;
using Microsoft.EntityFrameworkCore.Migrations;
using Topogenia.Application.Ports;
using Topogenia.Domain.Model;
using Topogenia.Domain.Values;
using Topogenia.Persistence.Attachments;
using Topogenia.Persistence.Model;
using Topogenia.Persistence.Schema;
using Topogenia.Persistence.Tests.Infrastructure;
using Topogenia.Persistence.Tests.Purge;

namespace Topogenia.Persistence.Tests.Schema;

/// <summary>
/// A database of the 3.6 is made as the other tests of an earlier version make it: a whole project graph written with the
/// model of today, images and contents included, then the database taken down to the migration of the reopening of the
/// core, the last one of the 3.6. Every table and column of the 3.6 is read before the migration and again after it: they
/// must be equal. The images are there, none with a link (the 3.6 had none), and the database then takes what the 3.7
/// adds: a link, the kind `document`, a thumbnail. The way down is the reverse: the links and the thumbnails go with their
/// columns and their table, and an image of the kind `document`, which the 3.6 cannot hold, becomes a photo.
/// </summary>
public sealed class AttachmentLinksMigrationTests
{
    private const string Migration = "_AttachmentLinks";
    private static readonly string[] LinkColumns = ["step_id", "document_id"];

    private static CancellationToken Token => TestContext.Current.CancellationToken;

    /// <summary>A database migrated to today holding the whole graph, then the identifier of the last migration of the 3.6.</summary>
    private static async Task<string> WriteAsync(TestDatabase database, ProjectGraph graph)
    {
        await using var context = database.Context();
        context.AddRange(graph.Records);
        await context.SaveChangesAsync(Token);
        var known = context.Database.GetMigrations().ToList();
        var reopening = CoreReopeningMigrationTests.IndexOfTheReopening(known);
        // The single migration after the 3.6: the one under test.
        Assert.EndsWith(Migration, Assert.Single(known[(reopening + 1)..]), StringComparison.Ordinal);
        return known[reopening];
    }

    [Theory]
    [MemberData(nameof(Engines.All), MemberType = typeof(Engines))]
    public async Task A_full_database_of_the_3_6_is_migrated_without_losing_a_row_and_its_images_are_there_without_link(EngineKind kind)
    {
        var graph = ProjectGraph.New();
        await using var database = await TestDatabase.MigratedAsync(kind);
        await CoreReopeningMigrationTests.DownToAsync(database, await WriteAsync(database, graph));
        var before = await TableDump.ReadAsync(database, Token);
        // The database of the 3.6: its images and their contents, no column of link, no table of thumbnails.
        Assert.Equal(graph.Attachments.Count, before[TableNames.MapAttachment].Rows.Count);
        Assert.True(graph.Attachments.Count >= 5);
        Assert.NotEmpty(before[TableNames.AttachmentContent].Rows);
        Assert.DoesNotContain(LinkColumns, column => before[TableNames.MapAttachment].Columns.Contains(column, StringComparer.Ordinal));
        Assert.DoesNotContain(TableNames.AttachmentThumbnail, before.Keys);

        var up = await new SchemaMigrations(database.Engine, new FixedClock()).MigrateAsync(Token);

        Assert.Equal(SchemaStatus.UpToDate, up.Status);
        var after = await TableDump.ReadAsync(database, Token);
        foreach (var (table, rows) in before)
            Assert.True(rows.Rows.SequenceEqual(after[table].Restricted(rows.Columns).Rows), table);
        Assert.Equal([.. before.Keys.Append(TableNames.AttachmentThumbnail).Order(StringComparer.Ordinal)], after.Keys.Order(StringComparer.Ordinal));
        Assert.Empty(after[TableNames.AttachmentThumbnail].Rows);
        Assert.All(after[TableNames.MapAttachment].Restricted(LinkColumns).Values, row => Assert.Equal(["<null>", "<null>"], row));
        await using (var read = database.Context())
        {
            var images = await read.Set<MapAttachment>().AsNoTracking().Where(attachment => attachment.ProjectId == graph.Project.Id).ToListAsync(Token);
            Assert.Equal(graph.Attachments.Select(attachment => attachment.Id).Order(), images.Select(attachment => attachment.Id).Order());
            Assert.All(images, image => Assert.Equal(((Guid?)null, (Guid?)null), (image.StepId, image.DocumentId)));
            // The way down of the test turned the kind `document` into a photo: no image of the 3.6 bears it.
            Assert.DoesNotContain(images, image => image.Kind == AttachmentKind.Document);
        }
        Assert.NotNull(await PurgeBench.LoadAsync(database, graph.Project.Id));
        await CoreReopeningMigrationTests.HasTheSchemaOfANewDatabaseAsync(database);
        await TakesWhatThe37AddsAsync(database, graph);
    }

    /// <summary>
    /// A post of the 3.6 knows the migrations up to the reopening of the core. Its check is the one of today (unchanged
    /// since the 3.5, `src/Topogenia.Persistence/Schema`): given what such a post knows and what a database migrated by the
    /// 3.7 holds, it refuses the database as newer, naming the migration of the link, before it reads or writes anything
    /// (`docs/modele-donnees.md`, section 7.8; review of A.2, m5). A post of the 3.5 still names the reopening, the first
    /// migration it does not know (<see cref="CoreReopeningMigrationTests.RefusedByAPostOfThe35Async"/>).
    /// </summary>
    [Theory]
    [MemberData(nameof(Engines.All), MemberType = typeof(Engines))]
    public async Task A_post_of_the_3_6_refuses_a_database_migrated_by_the_3_7_as_newer(EngineKind kind)
    {
        await using var database = await TestDatabase.MigratedAsync(kind);
        await using var context = database.Engine.CreateMigrationContext();
        var known = context.Database.GetMigrations().ToList();
        var reopening = CoreReopeningMigrationTests.IndexOfTheReopening(known);
        var ofThe36 = known[..(reopening + 1)];
        var link = Assert.Single(known[(reopening + 1)..]);
        Assert.EndsWith(Migration, link, StringComparison.Ordinal);
        await context.Database.OpenConnectionAsync(Token);
        var connection = context.Database.GetDbConnection();
        var applied = (await context.Database.GetAppliedMigrationsAsync(Token)).ToList();
        var history = await database.Engine.Catalog.HistoryAsync(connection, null, Token);
        var current = Fingerprints.OfLines(await database.Engine.Catalog.DescribeAsync(connection, null, Token));
        var sources = new MigrationSources(database.Engine.MigrationsAssembly);

        var refusal = Assert.Throws<SchemaRefusedException>(() => SchemaVerification.Verify(ofThe36, sources,
            new DatabaseSchema(applied, history, current), MigrationTransactions.OutsideTransaction(context)));

        Assert.Equal(SchemaCodes.NewerDatabase, refusal.Code);
        Assert.Equal(link, refusal.Migration);
        // The same check with every migration known accepts the database.
        Assert.Equal(SchemaStatus.UpToDate, SchemaVerification.Verify(known, sources,
            new DatabaseSchema(applied, history, current), MigrationTransactions.OutsideTransaction(context)).Status);
    }

    /// <summary>The migrated database accepts the kind `document`, a link to a step and to a document it holds, and a thumbnail; a document without its step is refused.</summary>
    private static async Task TakesWhatThe37AddsAsync(TestDatabase database, ProjectGraph graph)
    {
        var image = graph.Attachments[0] with { Id = Guid.CreateVersion7(), Kind = AttachmentKind.Document, DeletedAt = null, DeletionBatchId = null };
        var linked = image with { Id = Guid.CreateVersion7(), StepId = graph.Documents[0].StepId, DocumentId = graph.Documents[0].Id };
        await Refusals.SaveAsync(database, image, linked, graph.Thumbnail);
        await Refusals.AssertRefusedAsync(database, GuardKind.Check, "CK_map_attachment_link",
            image with { Id = Guid.CreateVersion7(), DocumentId = graph.Documents[0].Id });
        await using var read = database.Context();
        var stored = await read.Set<MapAttachment>().AsNoTracking().SingleAsync(attachment => attachment.Id == linked.Id, Token);
        Assert.Equal((AttachmentKind.Document, graph.Documents[0].StepId, graph.Documents[0].Id), (stored.Kind, stored.StepId!.Value, stored.DocumentId!.Value));
        Assert.Equal(graph.Thumbnail.Content, (await read.Set<AttachmentThumbnailRow>().AsNoTracking().SingleAsync(row => row.ProjectId == graph.Project.Id, Token)).Content);
    }

    /// <summary>
    /// The way down on a database of the 3.7 in use: linked images, the kind `document`, a thumbnail. Every row of every
    /// table of the 3.6 stays; the kind `document` becomes `photo`; the record of the migration leaves the history, so that
    /// a post of the 3.6 accepts the database again; migrated up again, the database has the schema of a new one.
    /// </summary>
    [Theory]
    [MemberData(nameof(Engines.All), MemberType = typeof(Engines))]
    public async Task The_way_down_gives_a_database_of_the_3_6_back_with_every_image_and_no_kind_document(EngineKind kind)
    {
        var graph = ProjectGraph.New();
        await using var database = await TestDatabase.MigratedAsync(kind);
        var lastOfThe36 = await WriteAsync(database, graph);
        var before = await TableDump.ReadAsync(database, Token);
        var kindColumn = before[TableNames.MapAttachment].Columns.ToList().IndexOf("kind");
        Assert.Contains(before[TableNames.MapAttachment].Values, row => row[kindColumn] == "document");
        Assert.Contains(before[TableNames.MapAttachment].Restricted(LinkColumns).Values, row => !row.Contains("<null>"));
        Assert.Single(before[TableNames.AttachmentThumbnail].Rows);

        await CoreReopeningMigrationTests.DownToAsync(database, lastOfThe36);

        var after = await TableDump.ReadAsync(database, Token);
        Assert.Equal([.. before.Keys.Where(table => table != TableNames.AttachmentThumbnail).Order(StringComparer.Ordinal)], after.Keys.Order(StringComparer.Ordinal));
        foreach (var (table, rows) in after.Where(pair => pair.Key != TableNames.MapAttachment))
            Assert.True(before[table].Restricted(rows.Columns).Rows.SequenceEqual(rows.Rows), table);
        var images = after[TableNames.MapAttachment];
        Assert.Equal(before[TableNames.MapAttachment].Columns.Except(LinkColumns).Order(StringComparer.Ordinal), images.Columns.Order(StringComparer.Ordinal));
        var kindAfter = images.Columns.ToList().IndexOf("kind");
        var expected = before[TableNames.MapAttachment].Restricted(images.Columns).Values
            .Select(row => string.Join('\u001f', row.Select((value, index) => index == kindAfter && value == "document" ? "photo" : value)));
        Assert.Equal(expected.Order(StringComparer.Ordinal), images.Rows);
        await using (var context = database.Context())
        {
            await context.Database.OpenConnectionAsync(Token);
            var history = await database.Engine.Catalog.HistoryAsync(context.Database.GetDbConnection(), null, Token);
            Assert.Contains(history, entry => entry.MigrationId == lastOfThe36);
            Assert.DoesNotContain(history, entry => entry.MigrationId.EndsWith(Migration, StringComparison.Ordinal));
        }
        // The schema is the one a post of the 3.6 made: migrated from nothing to the last migration of the 3.6, no further.
        await using (var ofThe36 = await TestDatabase.PreparedAsync(kind, async fresh =>
        {
            await using var context = fresh.Engine.CreateMigrationContext();
            await context.GetService<IMigrator>().MigrateAsync(lastOfThe36, Token);
        }))
        {
            Assert.Equal(await CoreReopeningMigrationTests.DescribeAsync(ofThe36), await CoreReopeningMigrationTests.DescribeAsync(database));
        }

        Assert.Equal(SchemaStatus.UpToDate, (await new SchemaMigrations(database.Engine, new FixedClock()).MigrateAsync(Token)).Status);
        await CoreReopeningMigrationTests.HasTheSchemaOfANewDatabaseAsync(database);
    }
}
