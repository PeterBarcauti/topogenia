// ReleasedDatabaseUpgradeTests.cs
// A real database of the 3.5, given by its path, migrated by the 3.6 on SQLite and, its rows put onto a database of the 3.5, on SQL Server: every row and value kept, the new columns filled, every project loaded, a post of the 3.5 refusing it after (3.6, lot 13, task 13.19).

using System.Data;
using System.Globalization;
using Microsoft.EntityFrameworkCore;
using Topogenia.Application.Ports;
using Topogenia.Domain.Model;
using Topogenia.Domain.Sheets;
using Topogenia.Domain.Translations;
using Topogenia.Domain.Values;
using Topogenia.Domain.Workspace;
using Topogenia.Persistence.Model;
using Topogenia.Persistence.Schema;
using Topogenia.Persistence.SqlServer;
using Topogenia.Persistence.Sqlite;
using Topogenia.Persistence.Tests.Infrastructure;
using Topogenia.Persistence.Tests.Purge;

namespace Topogenia.Persistence.Tests.Schema;

/// <summary>
/// The proof on real data, run on demand: <see cref="Variable"/> names a data file written by the 3.5, or by an earlier
/// version (`topogenia.db` of its folder `data`, its journal empty). The file is never opened where it is: it is copied
/// first into the folder of a test database. On SQLite, the copy is migrated as the application migrates it. On SQL
/// Server, a database is brought to the last migration the file has, the rows of the copy are put in it table by table as
/// they are, then every reference and CHECK is checked again on them, and the database is used (statistics on its text
/// columns, some added by hand) before it is migrated. On both, every table and column read before the migration is read
/// again after it and must be equal, but for the journal of the undo emptied (Q13) and the translations of an object gone
/// from its table; the translations have no new row but those of the actors that bear the name of their translated lane,
/// which are those the core would write for each project (M-Z2-1); the tables the file did not have are empty, but for the
/// names of tools, which are those the application would write for each project (E-DD-3); every project out of the trash
/// is loaded by the store of the application; the schema is the one of a new database; and the check of a post of the 3.5
/// refuses the database.
/// Only counts are written, never a value of the file.
/// </summary>
public sealed class ReleasedDatabaseUpgradeTests
{
    /// <summary>The variable that names the data file of the 3.5.</summary>
    public const string Variable = "TOPOGENIA_RELEASED_DATABASE";

    private const string SkipReason = "Proof on real data only: set TOPOGENIA_RELEASED_DATABASE to a data file of the 3.5 (copied, never changed).";

    /// <summary>The object types of the translations of the 3.5, with the table of their objects: a summary is named by its map.</summary>
    private static readonly Dictionary<string, string> TablesOfObjects = new(StringComparer.Ordinal)
    {
        ["project"] = TableNames.Project,
        ["map"] = TableNames.ProcessMap,
        ["summary"] = TableNames.ProcessMap,
        ["lane"] = TableNames.Lane,
        ["step"] = TableNames.Step,
        ["flow"] = TableNames.Flow,
    };

    private static CancellationToken Token => TestContext.Current.CancellationToken;

    [Theory]
    [MemberData(nameof(Engines.All), MemberType = typeof(Engines))]
    public async Task A_real_database_of_the_3_5_is_migrated_without_losing_a_row_or_a_value(EngineKind kind)
    {
        var source = Environment.GetEnvironmentVariable(Variable);
        Assert.SkipUnless(source is { Length: > 0 }, SkipReason);
        Assert.True(File.Exists(source), "The data file named by the variable does not exist.");
        await using var copy = TestDatabase.Create(EngineKind.Sqlite);
        File.Copy(source, copy.Name);
        string last;
        await using (var context = copy.Context())
        {
            var known = context.Database.GetMigrations().ToList();
            var applied = (await context.Database.GetAppliedMigrationsAsync(Token)).ToList();
            Assert.InRange(applied.Count, 1, known.Count - 1);
            Assert.Equal(known.Take(applied.Count), applied);
            last = applied[^1];
        }
        if (kind == EngineKind.Sqlite)
        {
            await ProveAsync(copy, last);
            return;
        }
        await using var server = await TestDatabase.MigratedAsync(EngineKind.SqlServer);
        await using (var context = server.Context())
            await CoreReopeningMigrationTests.DownToAsync(server, context.Database.GetMigrations().Single(migration => NameOf(migration) == NameOf(last)));
        await CopyAsync(copy, server);
        await ProveAsync(server, last);
    }

    /// <summary>The name of a migration without its time, the same for the two engines (`ProjectMilestones`).</summary>
    private static string NameOf(string migration) => migration[(migration.IndexOf('_', StringComparison.Ordinal) + 1)..];

    /// <summary>
    /// Migrates <paramref name="database"/>, a database of the 3.5 or of an earlier version (its last migration
    /// <paramref name="last"/>), and proves that it keeps every row and value it had and gets the schema of a new database.
    /// </summary>
    private static async Task ProveAsync(TestDatabase database, string last)
    {
        await CoreReopeningMigrationTests.UseAsync(database);
        var before = await TableDump.ReadAsync(database, Token);
        var orphans = Orphans(before);

        var up = await new SchemaMigrations(database.Engine, new FixedClock()).MigrateAsync(Token);

        Assert.Equal(SchemaStatus.UpToDate, up.Status);
        var after = await TableDump.ReadAsync(database, Token);
        var followers = ActorsOf(after[TableNames.Translation].Restricted(before[TableNames.Translation].Columns));
        foreach (var (table, rows) in before)
        {
            var kept = after[table].Restricted(rows.Columns);
            if (table == TableNames.OperationLog)
                Assert.Empty(kept.Rows);
            else if (table == TableNames.Translation)
                Assert.Equal(rows.Rows.Where(row => !orphans.Contains(row)), kept.Rows.Where(row => !followers.Contains(row)));
            else
                Assert.True(rows.Rows.SequenceEqual(kept.Rows), table);
        }
        Assert.All(after.Keys.Except(before.Keys).Where(table => table != TableNames.ProjectTool), table => Assert.Empty(after[table].Rows));

        await using var read = database.Context();
        var operations = await read.Set<SheetOperation>().AsNoTracking().ToListAsync(Token);
        Assert.Equal(before[TableNames.StepOperation].Rows.Count, operations.Count);
        Assert.Equal(operations.Count, operations.Select(operation => operation.Id).Distinct().Count());
        Assert.All(operations, operation => Assert.Equal(4, operation.Id.Version));
        var sheets = await read.Set<StepSheet>().AsNoTracking().ToDictionaryAsync(sheet => sheet.Id, Token);
        var versions = await read.Set<StepSheetVersion>().AsNoTracking().ToListAsync(Token);
        Assert.All(versions, version => Assert.Equal(sheets[version.SheetId].SourceLanguage, version.SourceLanguage));
        Assert.False(await read.Set<Translation>().AnyAsync(translation => translation.Stale, Token));
        Assert.False(await read.Set<Step>().AnyAsync(step => step.NeedsReview, Token));
        Assert.False(await read.Set<Lane>().AnyAsync(lane => lane.NeedsReview, Token));
        Assert.False(await read.Set<Flow>().AnyAsync(flow => flow.NeedsReview, Token));
        var projects = await read.Set<Project>().AsNoTracking().ToListAsync(Token);
        var loaded = 0;
        foreach (var project in projects.Where(project => project.DeletedAt is null))
        {
            var workspace = Assert.IsType<ProjectWorkspace>(await PurgeBench.LoadAsync(database, project.Id));
            var operation = new OperationContext(project.CreatedBy, DateTime.UtcNow, project.SourceLanguage, AppSettings.Default);
            Assert.Equal(0, ProjectTools.Sync(workspace, operation));
            AssertFollowed(workspace, operation);
            loaded++;
        }
        await CoreReopeningMigrationTests.RefusedByAPostOfThe35Async(database);
        await CoreReopeningMigrationTests.HasTheSchemaOfANewDatabaseAsync(database);

        TestContext.Current.TestOutputHelper?.WriteLine(string.Create(CultureInfo.InvariantCulture,
            $"{database.Kind}, from {NameOf(last)}: {before.Count} tables, {before.Values.Sum(table => table.Rows.Count)} rows before; {before[TableNames.OperationLog].Rows.Count} entries of the journal emptied; "
            + $"{orphans.Count} translations of objects gone deleted; {operations.Count} operations given an identifier; {versions.Count} versions given their language; "
            + $"{after[TableNames.ProjectTool].Rows.Count} names of tools given to their projects; {followers.Count} translations given to actors; "
            + $"{loaded} of {projects.Count} projects loaded (the others in the trash)."));
    }

    /// <summary>
    /// The actors of a project have the translations of the lane whose name they bear, and no other: the core finds nothing
    /// to write, and gives as many lines when they are taken away.
    /// </summary>
    private static void AssertFollowed(ProjectWorkspace workspace, OperationContext operation)
    {
        Assert.Equal(0, TranslationRules.FollowEveryLane(workspace, operation));
        var lines = workspace.All<Translation>().Where(translation => translation.ObjectType == TranslationObject.Sheet).ToList();
        foreach (var line in lines)
            workspace.Remove(line);
        Assert.Equal(lines.Count, TranslationRules.FollowEveryLane(workspace, operation));
    }

    /// <summary>The rows of the translations of the actors of the sheets, a type the 3.5 did not translate, as <see cref="TableDump.TableRows.Rows"/> writes them.</summary>
    private static HashSet<string> ActorsOf(TableDump.TableRows translations)
    {
        var columns = translations.Columns.ToList();
        var (type, field) = (columns.IndexOf("object_type"), columns.IndexOf("field"));
        return translations.Values.Where(row => row[type] == "sheet" && row[field] == "actor").Select(row => string.Join('\u001f', row)).ToHashSet(StringComparer.Ordinal);
    }

    /// <summary>The rows of the translations of the 3.5 whose object has no row in its table, as <see cref="TableDump.TableRows.Rows"/> writes them.</summary>
    private static HashSet<string> Orphans(Dictionary<string, TableDump.TableRows> before)
    {
        var identifiers = TablesOfObjects.Values.Distinct(StringComparer.Ordinal).ToDictionary(table => table, table =>
        {
            var rows = before[table];
            var id = rows.Columns.ToList().IndexOf("id");
            return rows.Values.Select(row => row[id]).ToHashSet(StringComparer.OrdinalIgnoreCase);
        }, StringComparer.Ordinal);
        var translations = before[TableNames.Translation];
        var columns = translations.Columns.ToList();
        var (type, objectId) = (columns.IndexOf("object_type"), columns.IndexOf("object_id"));
        return translations.Values
            .Where(row => TablesOfObjects.TryGetValue(row[type], out var table) && !identifiers[table].Contains(row[objectId]))
            .Select(row => string.Join('\u001f', row))
            .ToHashSet(StringComparer.Ordinal);
    }

    /// <summary>
    /// Puts every row of the SQLite file <paramref name="from"/> into <paramref name="to"/>, a SQL Server database of the same
    /// version: the same tables and columns on both, each value turned into the type of its column, then every reference and
    /// CHECK of each table checked again.
    /// </summary>
    private static async Task CopyAsync(TestDatabase from, TestDatabase to)
    {
        await using var source = from.Context();
        await source.Database.OpenConnectionAsync(Token);
        await using var target = to.Context();
        await target.Database.OpenConnectionAsync(Token);
        var reading = source.Database.GetDbConnection();
        var writing = target.Database.GetDbConnection();
        var tables = (await SqliteStoredValueProbe.TablesAsync(reading, Token)).Where(table => !TableDump.Technical.Contains(table, StringComparer.Ordinal)).ToList();
        var schema = SqlServerEngine.Schema;
        Assert.Equal(tables, (await SqlServerStoredValueProbe.TablesAsync(writing, schema, Token)).Where(table => !TableDump.Technical.Contains(table, StringComparer.Ordinal)));
        foreach (var table in tables)
        {
            var (columns, rows) = await SqliteStoredValueProbe.RowsAsync(reading, table, Token);
            var types = await SqlServerStoredValueProbe.ColumnTypesAsync(writing, schema, table, Token);
            Assert.Equal(types.Keys.Order(StringComparer.Ordinal), columns.Order(StringComparer.Ordinal));
            using var data = new DataTable(table) { Locale = CultureInfo.InvariantCulture };
            foreach (var column in columns)
                data.Columns.Add(column, ClrTypeOf(types[column]));
            foreach (var row in rows)
                data.Rows.Add([.. row.Select((value, i) => Converted(value, types[columns[i]]))]);
            await SqlServerStoredValueProbe.CopyAsync(writing, schema, table, data, Token);
        }
        foreach (var table in tables)
            await SqlServerStoredValueProbe.CheckAsync(writing, schema, table, Token);
    }

    private static Type ClrTypeOf(string type) => type switch
    {
        "uniqueidentifier" => typeof(Guid),
        "datetime2" or "date" => typeof(DateTime),
        "decimal" => typeof(decimal),
        "float" => typeof(double),
        "bit" => typeof(bool),
        "int" => typeof(int),
        "bigint" => typeof(long),
        "varbinary" => typeof(byte[]),
        "nvarchar" or "varchar" or "char" or "nchar" => typeof(string),
        _ => throw new InvalidOperationException($"No conversion for the type {type}."),
    };

    /// <summary>A value as SQLite keeps it (a text for an identifier, an instant, a day or a decimal; an integer for a flag) in the type of its SQL Server column.</summary>
    private static object Converted(object value, string type) => value is DBNull ? DBNull.Value : type switch
    {
        "uniqueidentifier" => Guid.Parse((string)value, CultureInfo.InvariantCulture),
        "datetime2" or "date" => DateTime.Parse((string)value, CultureInfo.InvariantCulture, DateTimeStyles.AssumeUniversal | DateTimeStyles.AdjustToUniversal),
        "decimal" => decimal.Parse(Convert.ToString(value, CultureInfo.InvariantCulture)!, NumberStyles.Float, CultureInfo.InvariantCulture),
        "float" => Convert.ToDouble(value, CultureInfo.InvariantCulture),
        "bit" => Convert.ToInt64(value, CultureInfo.InvariantCulture) != 0,
        "int" => Convert.ToInt32(value, CultureInfo.InvariantCulture),
        "bigint" => Convert.ToInt64(value, CultureInfo.InvariantCulture),
        "varbinary" => (byte[])value,
        _ => (string)value,
    };
}
