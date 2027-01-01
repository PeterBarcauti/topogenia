// UndoJournalMigrationsTests.cs
// The migrations named as emptying the journal of the undo are exactly those whose operations empty it, however the order is written; the pending migrations of a database of the 3.5 or of the 3.6 say what its update does to the journal; an entry the application wrote before the update of a 3.6 is read again, undone and redone after it.

using System.Text.Json.Nodes;
using System.Text.RegularExpressions;
using Microsoft.EntityFrameworkCore;
using Microsoft.EntityFrameworkCore.Infrastructure;
using Microsoft.EntityFrameworkCore.Migrations;
using Microsoft.EntityFrameworkCore.Migrations.Operations;
using Topogenia.Application.Commands;
using Topogenia.Application.Maps;
using Topogenia.Application.OperationLog;
using Topogenia.Application.Ports;
using Topogenia.Domain.Model;
using Topogenia.Domain.Values;
using Topogenia.Domain.Workspace;
using Topogenia.Persistence.Loading;
using Topogenia.Persistence.Model;
using Topogenia.Persistence.Schema;
using Topogenia.Persistence.Tests.Commands;
using Topogenia.Persistence.Tests.Infrastructure;
using Topogenia.Persistence.Writing;

namespace Topogenia.Persistence.Tests.Schema;

/// <summary>
/// The start of the desktop mode tells the person that the undo history will be emptied only when a pending migration is
/// named by <see cref="UndoJournalMigrations"/>. The first test keeps that list true against the operations of every
/// migration of each engine, read by a rule that the next ones prove on operations made for them; then, on a database of
/// each version, the pending migrations read by the check say what the update does: the journal of a database of the 3.6
/// is kept, the one of a 3.5 is emptied. Kept means still usable: the last tests undo after the update an operation
/// written before it.
/// </summary>
public sealed partial class UndoJournalMigrationsTests
{
    private static CancellationToken Token => TestContext.Current.CancellationToken;

    /// <summary>
    /// An order that takes rows or the table itself away from the journal, wherever it stands in the text of a migration:
    /// after a comment, among other orders, with or without a condition, the table named bare, quoted or with its schema.
    /// </summary>
    [GeneratedRegex(@"\b(?:DELETE\s+(?:FROM\s+)?|TRUNCATE\s+TABLE\s+|DROP\s+TABLE\s+(?:IF\s+EXISTS\s+)?)(?:[\[""`]?\w+[\]""`]?\s*\.\s*)?[\[""`]?operation_log(?!\w)",
        RegexOptions.IgnoreCase | RegexOptions.CultureInvariant)]
    private static partial Regex EmptiesTheJournal();

    /// <summary>
    /// Whether the operations of a migration empty the journal: an order of SQL that deletes from it, truncates it or
    /// drops it, a deletion of rows written as an operation, or the table dropped. A deletion under a condition counts:
    /// the person is told of a loss rather than not.
    /// </summary>
    private static bool Empty(IEnumerable<MigrationOperation> operations) => operations.Any(operation => operation switch
    {
        SqlOperation order => EmptiesTheJournal().IsMatch(order.Sql),
        DeleteDataOperation deletion => deletion.Table == TableNames.OperationLog,
        DropTableOperation dropped => dropped.Name == TableNames.OperationLog,
        _ => false,
    });

    private static SqlOperation Order(string sql) => new() { Sql = sql };

    private static DeleteDataOperation Deletion(string table) => new() { Table = table, KeyColumns = ["id"], KeyValues = new object?[,] { { 1 } } };

    /// <summary>Operations as a migration to come could write them, each alone in its migration: those that empty the journal, then those that leave it.</summary>
    public static TheoryData<string, bool> Written => new()
    {
        { "bare", true }, { "after a comment", true }, { "among other orders", true }, { "under a condition", true }, { "quoted with its schema", true },
        { "truncated", true }, { "dropped by an order", true }, { "rows deleted by an operation", true }, { "table dropped by an operation", true },
        { "another table of a longer name", false }, { "another table", false }, { "the journal updated", false }, { "the word in a text", false },
        { "rows of another table deleted by an operation", false }, { "another table dropped by an operation", false },
    };

    // The words of the orders below, each alone: these texts are read by the rule above and never sent to a database, and
    // the guard of the sources, which allows an order of SQL in the two providers only, reads a literal that holds one.
    private const string Delete = "DELETE";
    private const string From = "FROM";
    private const string Truncate = "TRUNCATE";
    private const string Drop = "DROP";
    private const string Table = "TABLE";
    private const string Update = "UPDATE";
    private const string Where = "WHERE";

    private static MigrationOperation OperationOf(string written) => written switch
    {
        "bare" => Order($"{Delete} {From} operation_log;"),
        "after a comment" => Order($"-- The entries name records that are no longer what they were.\n{Delete} {From} operation_log;"),
        "among other orders" => Order($"{Update} project SET structure_version = structure_version + 1;\n  {Delete.ToLowerInvariant()} {From.ToLowerInvariant()} operation_log ;\n{Update} project SET version = version + 1;"),
        "under a condition" => Order($"{Delete} {From} operation_log {Where} sequence > 3"),
        "quoted with its schema" => Order($"{Delete} [dbo].[operation_log]"),
        "truncated" => Order($"{Truncate} {Table} \"operation_log\""),
        "dropped by an order" => Order($"{Drop} {Table} IF EXISTS operation_log"),
        "rows deleted by an operation" => Deletion(TableNames.OperationLog),
        "table dropped by an operation" => new DropTableOperation { Name = TableNames.OperationLog },
        "another table of a longer name" => Order($"{Delete} {From} operation_log_archive;"),
        "another table" => Order($"{Delete} {From} milestone_document; -- operation_log is left as it is"),
        "the journal updated" => Order($"{Update} operation_log SET kind = 'lane.add'"),
        "the word in a text" => Order($"{Update} operation_log SET kind = '{Delete.ToLowerInvariant()}' {Where} kind = '{Truncate.ToLowerInvariant()} {Table.ToLowerInvariant()}'"),
        "rows of another table deleted by an operation" => Deletion(TableNames.Project),
        "another table dropped by an operation" => new DropTableOperation { Name = TableNames.Project },
        _ => throw new ArgumentOutOfRangeException(nameof(written), written, null),
    };

    /// <summary>
    /// The rule that reads the migrations is itself held (review of the 30/12): an order anchored on the whole text of
    /// one statement saw neither a comment before it, nor two orders together, nor a condition, nor a deletion written
    /// as an operation, and a migration to come would then have emptied the journal without being named.
    /// </summary>
    [Theory]
    [MemberData(nameof(Written))]
    public void An_order_that_empties_the_journal_is_seen_however_it_is_written_and_no_other_is(string written, bool empties)
    {
        Assert.Equal(empties, Empty([OperationOf(written)]));
        // Among operations that leave the journal, it is still seen.
        Assert.Equal(empties, Empty([new DropTableOperation { Name = TableNames.Project }, Order($"{Update} project SET version = 1"), OperationOf(written)]));
    }

    [Theory]
    [MemberData(nameof(Engines.All), MemberType = typeof(Engines))]
    public async Task The_migrations_named_are_exactly_those_whose_operations_empty_the_journal(EngineKind kind)
    {
        Assert.Equal("operation_log", TableNames.OperationLog);
        await using var database = await TestDatabase.MigratedAsync(kind);
        await using var context = database.Engine.CreateMigrationContext();
        var assembly = context.GetService<IMigrationsAssembly>();
        var emptying = new List<string>();
        foreach (var (id, type) in assembly.Migrations.OrderBy(migration => migration.Key, StringComparer.Ordinal))
        {
            var empties = Empty(assembly.CreateMigration(type, context.Database.ProviderName!).UpOperations);
            Assert.True(empties == UndoJournalMigrations.Empties([id]), id);
            if (empties)
                emptying.Add(id[(id.IndexOf('_', StringComparison.Ordinal) + 1)..]);
        }
        Assert.Equal(UndoJournalMigrations.Names, emptying);
        Assert.False(UndoJournalMigrations.Empties([]));
    }

    /// <summary>
    /// A migration is named by the whole of what follows its date, never by the end of its identifier: one whose name
    /// only ends as the name of a migration that empties the journal says nothing of it.
    /// </summary>
    [Fact]
    public void A_migration_is_named_by_the_whole_of_what_follows_its_date()
    {
        var name = Assert.Single(UndoJournalMigrations.Names);

        Assert.True(UndoJournalMigrations.Empties([$"20261207101500_{name}"]));
        Assert.True(UndoJournalMigrations.Empties(["20260101000000_Initial", $"20261207101500_{name}"]));
        Assert.False(UndoJournalMigrations.Empties([$"20270102030405_After_{name}"]));
        Assert.False(UndoJournalMigrations.Empties([$"20270102030405_{name}Notes"]));
        Assert.False(UndoJournalMigrations.Empties([name]));
    }

    [Theory]
    [MemberData(nameof(Engines.All), MemberType = typeof(Engines))]
    public async Task The_update_of_a_3_6_keeps_the_journal_and_the_one_of_a_3_5_empties_it_as_its_pending_migrations_say(EngineKind kind)
    {
        foreach (var fromThe35 in new[] { false, true })
        {
            await using var database = await TestDatabase.MigratedAsync(kind);
            List<string> known;
            await using (var context = database.Context())
            {
                context.AddRange(ProjectGraph.New().Records);
                await context.SaveChangesAsync(Token);
                known = [.. context.Database.GetMigrations()];
            }
            var reopening = CoreReopeningMigrationTests.IndexOfTheReopening(known);
            await CoreReopeningMigrationTests.DownToAsync(database, known[fromThe35 ? reopening - 1 : reopening]);
            var before = (await TableDump.ReadAsync(database, Token))[TableNames.OperationLog].Rows.Count;
            Assert.Equal(2, before);
            var migrations = new SchemaMigrations(database.Engine, new FixedClock());

            var state = await migrations.CheckAsync(Token);

            Assert.Equal(SchemaStatus.Behind, state.Status);
            Assert.Equal(known[(fromThe35 ? reopening : reopening + 1)..], state.Pending);
            Assert.Equal(fromThe35, UndoJournalMigrations.Empties(state.Pending));
            Assert.Equal(SchemaStatus.UpToDate, (await migrations.MigrateAsync(Token)).Status);
            var after = (await TableDump.ReadAsync(database, Token))[TableNames.OperationLog].Rows.Count;
            Assert.Equal(fromThe35 ? 0 : before, after);
        }
    }

    private static async Task<CommandOutcome<T>> RunAsync<T>(StoreScenario scenario, ProjectCommand<T> command)
    {
        var user = scenario.Actor;
        await using var session = scenario.Database.Session();
        var runner = new CommandRunner(new UnitOfWork(session), new AccessReader(session), new WorkspaceStore(session),
            new OperationLogStore(session), new MapViewBuilder(AppSettings.Default),
            new SessionUser(new CurrentUser(user.Id, user.Login, user.DisplayName, "fr", user.IsAdmin)), new FixedClock(), AppSettings.Default, new VersionsRead(),
            new Topogenia.Application.Presentation.BesidePorts(new Topogenia.Persistence.Presentation.PresentationCommentStore(session),
                new Topogenia.Persistence.Presentation.FlowPresentationCommentStore(session)));
        return await runner.RunAsync(command, Token);
    }

    private static async Task<List<OperationLogEntry>> EntriesAsync(StoreScenario scenario)
    {
        await using var context = scenario.Database.Context();
        return [.. context.Set<OperationLogEntry>().Where(entry => entry.ProjectId == scenario.ProjectId).OrderBy(entry => entry.Sequence)];
    }

    private static async Task<List<string>> LiveLanesAsync(StoreScenario scenario)
    {
        var workspace = await scenario.LoadAsync();
        return [.. workspace.LanesOf(workspace.RootMap.Id).Select(lane => lane.Name)];
    }

    /// <summary>
    /// A journal kept is a journal that still works (review of the 30/12): an entry the application itself wrote
    /// (<see cref="ChangeSetJson.Write"/>, through the template of a command) in a database then brought to where the
    /// 3.6 left it is found after the update as it was written, undone, then redone. The writer of the journal is the
    /// one of the 3.6 and a lane is the record it was then: these bytes are those a 3.6 wrote.
    /// </summary>
    [Theory]
    [MemberData(nameof(Engines.All), MemberType = typeof(Engines))]
    public async Task An_entry_written_before_the_update_of_a_3_6_is_read_again_undone_and_redone_after_it(EngineKind kind)
    {
        await using var database = await TestDatabase.MigratedAsync(kind);
        var scenario = await StoreScenario.CreateAsync(database);
        var map = (await scenario.LoadAsync()).RootMap.Id;
        var first = Assert.Single(await LiveLanesAsync(scenario));
        var done = await RunAsync(scenario, new AddLane(map, "Achats"));
        var written = Assert.Single(await EntriesAsync(scenario));
        Assert.Equal((done.OperationId, "Achats"), ((Guid?)written.Id, ChangeSetJson.Read(written.ForwardJson).Created<Lane>().Single().Name));
        List<string> known;
        await using (var context = database.Context())
            known = [.. context.Database.GetMigrations()];
        await CoreReopeningMigrationTests.DownToAsync(database, known[CoreReopeningMigrationTests.IndexOfTheReopening(known)]);
        var migrations = new SchemaMigrations(database.Engine, new FixedClock());
        var state = await migrations.CheckAsync(Token);
        Assert.Equal((SchemaStatus.Behind, false), (state.Status, UndoJournalMigrations.Empties(state.Pending)));

        Assert.Equal(SchemaStatus.UpToDate, (await migrations.MigrateAsync(Token)).Status);

        var kept = Assert.Single(await EntriesAsync(scenario));
        Assert.Equal((written.Id, written.Kind, written.Sequence, written.ForwardJson, written.InverseJson, written.TouchedJson, written.UndoneAt),
            (kept.Id, kept.Kind, kept.Sequence, kept.ForwardJson, kept.InverseJson, kept.TouchedJson, kept.UndoneAt));
        await RunAsync(scenario, new UndoCommand(map));
        Assert.Equal([first], await LiveLanesAsync(scenario));
        await RunAsync(scenario, new RedoCommand(map));
        Assert.Equal([first, "Achats"], await LiveLanesAsync(scenario));
    }

    /// <summary>
    /// The one record of the journal the 3.7 widened is the image, by its step and its document. An entry of the 3.6
    /// names neither: it is read as an image of the map, every other field as it was written.
    /// </summary>
    [Fact]
    public void An_entry_of_an_image_written_by_the_3_6_is_read_as_an_image_of_the_map()
    {
        var at = new DateTime(2026, 11, 20, 9, 30, 0, DateTimeKind.Utc);
        var image = new MapAttachment(Guid.CreateVersion7(), Guid.CreateVersion7(), Guid.CreateVersion7(), AttachmentKind.Photo, "tableau.png", AttachmentMediaType.Png,
            new string('a', 64), 2048, 640, 480, at, Guid.CreateVersion7(), null, null, null, null, 1);
        var entry = JsonNode.Parse(ChangeSetJson.Write(new ChangeSet([new RecordChange(ChangeKind.Created, null, image)])))!.AsArray();
        var record = entry[0]!["after"]!.AsObject();

        // What the 3.7 writes more than the 3.6 did, and nothing else: taken away, the entry is the one of a 3.6.
        Assert.True(record.Remove("step_id"));
        Assert.True(record.Remove("document_id"));

        Assert.Equal(image, Assert.Single(ChangeSetJson.Read(entry.ToJsonString()).Created<MapAttachment>()));
    }
}
