// CoreReopeningMigrationTests.cs
// The single migration of the reopening of the core on a database of the 3.5: every row and every column kept, the new columns filled, the journal of the undo emptied, the translations of purged objects gone; an application of the 3.5 refuses the database it leaves (3.6, lot 13, task 13.19).

using Microsoft.EntityFrameworkCore;
using Microsoft.EntityFrameworkCore.Infrastructure;
using Microsoft.EntityFrameworkCore.Migrations;
using Topogenia.Application.Ports;
using Topogenia.Domain.Model;
using Topogenia.Domain.Values;
using Topogenia.Persistence.Model;
using Topogenia.Persistence.Schema;
using Topogenia.Persistence.SqlServer;
using Topogenia.Persistence.Tests.Infrastructure;
using Topogenia.Persistence.Tests.Purge;

namespace Topogenia.Persistence.Tests.Schema;

/// <summary>
/// A database of the 3.5 is made as the other tests of an earlier version make it: a project graph written with the model
/// of today, then the database taken down by the way down of the migration, which drops what the 3.6 added. Every table
/// and column of the 3.5 is read before the migration and again after it, in the same engine: they must be equal, but for
/// the two changes the migration makes on purpose (the journal of the undo emptied, Q13; the translations of an object
/// gone from its table deleted). No actor of the graph bears the name of its lane, so no translation is added either: those
/// the migration gives are the matter of <see cref="FollowingActorsMigrationTests"/>. A real database of the 3.5 is
/// migrated and read the same way by <see cref="ReleasedDatabaseUpgradeTests"/> (procedure of `docs/modele-donnees.md`,
/// section 7.7). The migration of the reopening is found by its name, not by its rank from the end: the versions after the
/// 3.6 write their own migrations after it (<see cref="LastOfThe35"/>), and a database of the 3.5 is migrated through all.
/// </summary>
public sealed class CoreReopeningMigrationTests
{
    private const string Migration = "_CoreReopening";

    private static CancellationToken Token => TestContext.Current.CancellationToken;

    [Theory]
    [MemberData(nameof(Engines.All), MemberType = typeof(Engines))]
    public async Task A_database_of_the_3_5_is_migrated_without_losing_a_row_or_a_value_and_its_new_columns_are_filled(EngineKind kind)
    {
        var graph = ProjectGraph.New();
        await using var database = await TestDatabase.MigratedAsync(kind);
        // A translation of a step purged (no row any more) and one of a step in the trash (its row deleted logically).
        var orphan = new Translation(TranslationObject.Step, Guid.CreateVersion7(), TranslationField.Label, "en", "Purged step (en)", TranslationSource.Auto, graph.At(12), null);
        var trashed = new Translation(TranslationObject.Step, graph.DeletedStep.Id, TranslationField.Label, "en", "Deleted step (en)", TranslationSource.Auto, graph.At(12), null);
        await using (var context = database.Context())
        {
            context.AddRange([.. graph.Records, orphan, trashed]);
            await context.SaveChangesAsync(Token);
        }
        await DownToAsync(database, LastOfThe35(await KnownAsync(database)));
        await UseAsync(database);
        var before = await TableDump.ReadAsync(database, Token);
        Assert.Equal(2, before[TableNames.OperationLog].Rows.Count);
        Assert.DoesNotContain(TableNames.MapNote, before.Keys);

        var up = await new SchemaMigrations(database.Engine, new FixedClock()).MigrateAsync(Token);

        Assert.Equal(SchemaStatus.UpToDate, up.Status);
        var after = await TableDump.ReadAsync(database, Token);
        foreach (var (table, rows) in before)
        {
            var kept = after[table].Restricted(rows.Columns);
            if (table == TableNames.OperationLog)
                Assert.Empty(kept.Rows);
            else if (table == TableNames.Translation)
                Assert.Equal(rows.Rows.Where(row => !row.Contains(orphan.ObjectId.ToString(), StringComparison.OrdinalIgnoreCase)), kept.Rows);
            else
                Assert.True(rows.Rows.SequenceEqual(kept.Rows), table);
        }
        Assert.Equal(before[TableNames.Translation].Rows.Count - 1, after[TableNames.Translation].Rows.Count);

        await using var read = database.Context();
        var operations = await read.Set<SheetOperation>().AsNoTracking().ToListAsync(Token);
        Assert.Equal(graph.Of<SheetOperation>().Count, operations.Count);
        Assert.Equal(operations.Count, operations.Select(operation => operation.Id).Distinct().Count());
        Assert.All(operations, operation => Assert.Equal(4, operation.Id.Version));
        Assert.All(operations, operation => Assert.InRange(operation.Id.Variant, 8, 11));
        Assert.Empty(operations.Select(operation => operation.Id).Intersect(graph.Of<SheetOperation>().Select(operation => operation.Id)));
        Assert.Single(await read.Set<SheetOperation>().Where(operation => operation.Id == operations[0].Id).ToListAsync(Token));
        var sheets = graph.Of<StepSheet>().ToDictionary(sheet => sheet.Id);
        Assert.All(await read.Set<StepSheetVersion>().AsNoTracking().ToListAsync(Token),
            version => Assert.Equal(sheets[version.SheetId].SourceLanguage, version.SourceLanguage));
        Assert.All(await read.Set<Translation>().AsNoTracking().ToListAsync(Token), translation => Assert.False(translation.Stale));
        Assert.False(await read.Set<Step>().AnyAsync(step => step.NeedsReview, Token));
        Assert.False(await read.Set<Lane>().AnyAsync(lane => lane.NeedsReview, Token));
        Assert.False(await read.Set<Flow>().AnyAsync(flow => flow.NeedsReview, Token));
        Assert.Contains(await read.Set<Translation>().AsNoTracking().ToListAsync(Token), translation => translation.ObjectId == trashed.ObjectId);
        Assert.NotNull(await PurgeBench.LoadAsync(database, graph.Project.Id));
        await HasTheSchemaOfANewDatabaseAsync(database);
    }

    /// <summary>
    /// A post of the 3.5 knows the migrations up to the last one of the 3.5. The code of the check is the one of the 3.5
    /// (unchanged since its sources, `src/Topogenia.Persistence/Schema`): given what such a post knows and what a database
    /// migrated by the 3.6 holds, it refuses the database as newer, naming the migration it does not know, before it reads
    /// or writes anything.
    /// </summary>
    [Theory]
    [MemberData(nameof(Engines.All), MemberType = typeof(Engines))]
    public async Task A_post_of_the_3_5_refuses_a_database_migrated_by_the_3_6_as_newer(EngineKind kind)
    {
        await using var database = await TestDatabase.MigratedAsync(kind);
        await RefusedByAPostOfThe35Async(database);
    }

    /// <summary>The check of a post of the 3.5 run on <paramref name="database"/>, migrated by the 3.6: refused as newer, naming the migration of the 3.6; the same check with every migration known accepts it.</summary>
    internal static async Task RefusedByAPostOfThe35Async(TestDatabase database)
    {
        ArgumentNullException.ThrowIfNull(database);
        await using var context = database.Engine.CreateMigrationContext();
        var known = context.Database.GetMigrations().ToList();
        var reopening = IndexOfTheReopening(known);
        var ofThe35 = known[..reopening];
        Assert.EndsWith("_ProjectMilestones", ofThe35[^1], StringComparison.Ordinal);
        await context.Database.OpenConnectionAsync(Token);
        var connection = context.Database.GetDbConnection();
        var applied = (await context.Database.GetAppliedMigrationsAsync(Token)).ToList();
        var history = await database.Engine.Catalog.HistoryAsync(connection, null, Token);
        var current = Fingerprints.OfLines(await database.Engine.Catalog.DescribeAsync(connection, null, Token));

        var refusal = Assert.Throws<SchemaRefusedException>(() => SchemaVerification.Verify(ofThe35, new MigrationSources(database.Engine.MigrationsAssembly),
            new DatabaseSchema(applied, history, current), MigrationTransactions.OutsideTransaction(context)));

        Assert.Equal(SchemaCodes.NewerDatabase, refusal.Code);
        // The first migration the post does not know, in the order of the identifiers: the one of the 3.6, whatever came after it.
        Assert.Equal(known[reopening], refusal.Migration);
        Assert.Equal(SchemaStatus.UpToDate, SchemaVerification.Verify(known, new MigrationSources(database.Engine.MigrationsAssembly),
            new DatabaseSchema(applied, history, current), MigrationTransactions.OutsideTransaction(context)).Status);
    }

    /// <summary>The rank of the migration of the reopening of the core among the migrations a provider knows, in their order.</summary>
    internal static int IndexOfTheReopening(IReadOnlyList<string> known)
    {
        ArgumentNullException.ThrowIfNull(known);
        var reopening = Assert.Single(known, id => id.EndsWith(Migration, StringComparison.Ordinal));
        return known.ToList().IndexOf(reopening);
    }

    /// <summary>The last migration of the 3.5, the one before the reopening of the core: where a database of the 3.5 stands.</summary>
    internal static string LastOfThe35(IReadOnlyList<string> known) => known[IndexOfTheReopening(known) - 1];

    private static async Task<List<string>> KnownAsync(TestDatabase database)
    {
        await using var context = database.Context();
        return context.Database.GetMigrations().ToList();
    }

    /// <summary>
    /// The text columns of the translations that the migration widens, used as a database in use is: queries that filter
    /// them, so that SQL Server creates its statistics on them as it compiles them, and on SQL Server a statistics object
    /// added by hand on each of the three, as an administrator may: a statistics object tied to a column can block the
    /// change of its type (error 5074). The schema check does not describe statistics, so the database stays accepted.
    /// Only columns of the 3.5 are named.
    /// </summary>
    internal static async Task UseAsync(TestDatabase database)
    {
        ArgumentNullException.ThrowIfNull(database);
        await using var context = database.Context();
        Assert.NotEqual(0, await context.Set<Translation>().CountAsync(translation => translation.Text != "" && translation.Language != "", Token));
        Assert.NotEqual(0, await context.Set<Translation>().CountAsync(translation => translation.Field == TranslationField.Label || translation.ObjectType == TranslationObject.Step, Token));
        if (database.Kind != EngineKind.SqlServer)
            return;
        await context.Database.OpenConnectionAsync(Token);
        foreach (var column in new[] { "text", "field", "object_type" })
            await SqlServerStoredValueProbe.CreateStatisticsAsync(context.Database.GetDbConnection(), SqlServerEngine.Schema, TableNames.Translation, column, $"by_hand_{column}", Token);
    }

    /// <summary>
    /// The schema of <paramref name="database"/>, migrated from an earlier version, described by the catalogue of the check
    /// (tables, columns, keys, guards, indexes and, on SQL Server, rights and views) is the one of a new database migrated
    /// from nothing: the way up of the migration leaves no trace of the way it came.
    /// </summary>
    internal static async Task HasTheSchemaOfANewDatabaseAsync(TestDatabase database)
    {
        ArgumentNullException.ThrowIfNull(database);
        await using var fresh = await TestDatabase.MigratedAsync(database.Kind);
        Assert.Equal(await DescribeAsync(fresh), await DescribeAsync(database));
    }

    internal static async Task<List<string>> DescribeAsync(TestDatabase database)
    {
        await using var context = database.Context();
        await context.Database.OpenConnectionAsync(Token);
        return [.. (await database.Engine.Catalog.DescribeAsync(context.Database.GetDbConnection(), null, Token)).Order(StringComparer.Ordinal)];
    }

    internal static async Task DownToAsync(TestDatabase database, string target)
    {
        ArgumentNullException.ThrowIfNull(database);
        await using var context = database.Engine.CreateMigrationContext();
        await context.GetService<IMigrator>().MigrateAsync(target, Token);
        Assert.Equal(target, (await context.Database.GetAppliedMigrationsAsync(Token)).Last());
    }
}
