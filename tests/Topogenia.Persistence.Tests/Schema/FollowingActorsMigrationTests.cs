// FollowingActorsMigrationTests.cs
// The actors of the projects written before the 3.6 that bear the name of their lane, given its translations by the migration: what the core gives a project imported from a file (3.6, lot 13, independent review, M-Z2-1).

using Microsoft.EntityFrameworkCore;
using Topogenia.Application.Ports;
using Topogenia.Domain.Model;
using Topogenia.Domain.Sheets;
using Topogenia.Domain.Translations;
using Topogenia.Domain.Values;
using Topogenia.Domain.Workspace;
using Topogenia.Persistence.Schema;
using Topogenia.Persistence.Tests.Infrastructure;
using Topogenia.Persistence.Tests.Purge;

namespace Topogenia.Persistence.Tests.Schema;

/// <summary>
/// The database of the 3.5 is made as <see cref="CoreReopeningMigrationTests"/> makes it: written with the model of today,
/// taken down by the way down of the migration, migrated again. The 3.5 held no translation of a sheet. Since the 3.6 an
/// actor that is the name of its lane is no text of the catalogue: it reads through lines of its own, copied from the
/// lane, that nobody can type. The reference is the core itself (<see cref="TranslationRules.FollowEveryLane"/>), run on
/// the same project without these lines: the migration, written in SQL, must give the same ones.
/// </summary>
public sealed class FollowingActorsMigrationTests
{
    private const string LaneName = "Lane 1", OtherLaneName = "Lane 3";

    private static readonly SheetViewer Reader = new(CanFill: false, IsFacilitator: false), Facilitator = new(CanFill: true, IsFacilitator: true);

    private static CancellationToken Token => TestContext.Current.CancellationToken;

    /// <summary>
    /// A graph whose first lane is translated by hand and by a machine, the third by hand into two languages, the second
    /// into none; and one step more for each sheet of the tests, in the lane given.
    /// </summary>
    private sealed class Bench
    {
        private int added;

        public Bench()
        {
            Records.AddRange(Graph.Records);
            Records.Add(new Translation(TranslationObject.Lane, Graph.Lanes[0].Id, TranslationField.Name, "de", "Einkauf", TranslationSource.Manual, Graph.At(13), Graph.Owner.Id) { Version = 3 });
            Records.Add(new Translation(TranslationObject.Lane, Graph.Lanes[2].Id, TranslationField.Name, "en", "Warehouse", TranslationSource.Manual, Graph.At(14), Graph.Contributor.Id));
            Records.Add(new Translation(TranslationObject.Lane, Graph.Lanes[2].Id, TranslationField.Name, "de", "Lager", TranslationSource.Auto, Graph.At(14), null));
        }

        public ProjectGraph Graph { get; } = ProjectGraph.New();

        public List<object> Records { get; } = [];

        /// <summary>The sheet of a new step of a lane; with a frozen actor, its validated version too.</summary>
        public StepSheet Sheet(Lane lane, string? actor, SheetStatus status = SheetStatus.Draft, string language = "fr", string? frozenActor = null, bool deleted = false)
        {
            added++;
            var step = Graph.Steps[0] with
            {
                Id = Guid.CreateVersion7(), LaneId = lane.Id, Code = Graph.ReadableCode('E', 100 + added), Column = 100 + added,
                DeletedAt = deleted ? Graph.At(5) : null, DeletionBatchId = deleted ? Graph.Batch.Id : null,
            };
            var sheet = new StepSheet(Guid.CreateVersion7(), step.Id, status, actor, null, null, null, null, null, language, null, Graph.At(8), Graph.Owner.Id, null, null, 4);
            Records.AddRange([step, sheet]);
            if (frozenActor is not null)
            {
                Records.Add(new StepSheetVersion(Guid.CreateVersion7(), sheet.Id, 1, SheetJson.Freeze(SheetContent.Empty with { Actor = frozenActor }), null, null,
                    Graph.Owner.Id, Graph.At(9)) { SourceLanguage = language });
            }
            return sheet;
        }

        /// <summary>The database of the 3.5 that holds the records, not migrated yet.</summary>
        public async Task<TestDatabase> Of35Async(EngineKind kind)
        {
            var database = await TestDatabase.MigratedAsync(kind);
            await using (var context = database.Context())
            {
                context.AddRange(Records);
                await context.SaveChangesAsync(Token);
            }
            await DownAsync(database);
            return database;
        }
    }

    private static async Task DownAsync(TestDatabase database)
    {
        await using var context = database.Context();
        await CoreReopeningMigrationTests.DownToAsync(database, CoreReopeningMigrationTests.LastOfThe35(context.Database.GetMigrations().ToList()));
    }

    private static async Task UpAsync(TestDatabase database) =>
        Assert.Equal(SchemaStatus.UpToDate, (await new SchemaMigrations(database.Engine, new FixedClock()).MigrateAsync(Token)).Status);

    /// <summary>The translations of the actors, all of them, in an order that does not depend on the engine.</summary>
    private static List<Translation> ActorsOf(IEnumerable<Translation> translations) =>
        [.. translations.Where(translation => translation.ObjectType == TranslationObject.Sheet && translation.Field == TranslationField.Actor)
            .OrderBy(translation => translation.ObjectId).ThenBy(translation => translation.Language, StringComparer.Ordinal)];

    private static async Task<List<Translation>> ActorsAsync(TestDatabase database)
    {
        await using var context = database.Context();
        return ActorsOf(await context.Set<Translation>().AsNoTracking().ToListAsync(Token));
    }

    private static async Task<ProjectWorkspace> LoadAsync(TestDatabase database, ProjectGraph graph) =>
        Assert.IsType<ProjectWorkspace>(await PurgeBench.LoadAsync(database, graph.Project.Id));

    /// <summary>What a line says, without its date and its author: what the core and the migration must give alike.</summary>
    private static (Guid Sheet, string Language, string Text, TranslationSource Source, bool Stale, int Version) Said(Translation line) =>
        (line.ObjectId, line.Language, line.Text, line.Source, line.Stale, line.Version);

    /// <summary>What a viewer reads of the actor of a sheet in a language, or null when it shows untranslated.</summary>
    private static string? Read(ProjectWorkspace workspace, StepSheet sheet, SheetViewer viewer, string language) =>
        SheetVisibility.TranslationsFor(workspace, sheet.StepId, viewer, language)?.Of(TranslationField.Actor)?.Text;

    [Theory]
    [MemberData(nameof(Engines.All), MemberType = typeof(Engines))]
    public async Task An_actor_that_bears_the_name_of_its_translated_lane_is_read_translated_once_its_database_is_migrated(EngineKind kind)
    {
        var bench = new Bench();
        var graph = bench.Graph;
        var draft = bench.Sheet(graph.Lanes[0], LaneName);
        var validated = bench.Sheet(graph.Lanes[0], LaneName, SheetStatus.Validated, frozenActor: LaneName);
        // A draft that changes another text since its validation: its actor is still the frozen one.
        var reopened = bench.Sheet(graph.Lanes[0], LaneName, frozenActor: LaneName);
        await using var database = await bench.Of35Async(kind);
        Assert.Empty(await RowsOfSheetsAsync(database));

        await UpAsync(database);

        // The text, the source, the date and the author of the translation of the lane, a new line of its own version.
        Translation[] Expected(StepSheet sheet) =>
        [
            new(TranslationObject.Sheet, sheet.Id, TranslationField.Actor, "de", "Einkauf", TranslationSource.Manual, graph.At(13), graph.Owner.Id),
            new(TranslationObject.Sheet, sheet.Id, TranslationField.Actor, "en", "Lane (en)", TranslationSource.Auto, graph.At(12), null),
        ];
        Assert.Equal(ActorsOf([.. Expected(draft), .. Expected(validated), .. Expected(reopened)]), await ActorsAsync(database));
        var workspace = await LoadAsync(database, graph);
        Assert.Equal(("Lane (en)", "Einkauf"), (Read(workspace, draft, Facilitator, "en"), Read(workspace, draft, Facilitator, "de")));
        foreach (var sheet in new[] { validated, reopened })
        {
            Assert.Equal(("Lane (en)", "Einkauf"), (Read(workspace, sheet, Reader, "en"), Read(workspace, sheet, Reader, "de")));
            Assert.Equal(("Lane (en)", "Einkauf"), (Read(workspace, sheet, Facilitator, "en"), Read(workspace, sheet, Facilitator, "de")));
        }
        await CoreReopeningMigrationTests.HasTheSchemaOfANewDatabaseAsync(database);

        // The way down takes these lines back, the way up gives them again.
        await DownAsync(database);
        Assert.Empty(await RowsOfSheetsAsync(database));
        await UpAsync(database);
        Assert.Equal(ActorsOf([.. Expected(draft), .. Expected(validated), .. Expected(reopened)]), await ActorsAsync(database));
    }

    /// <summary>The rows of `translation` that name a sheet, read by the engine: the model of today reads no database of the 3.5.</summary>
    private static async Task<List<string[]>> RowsOfSheetsAsync(TestDatabase database)
    {
        var translations = (await TableDump.ReadAsync(database, Token))["translation"];
        var type = translations.Columns.ToList().IndexOf("object_type");
        return [.. translations.Values.Where(row => row[type] == "sheet")];
    }

    [Theory]
    [MemberData(nameof(Engines.All), MemberType = typeof(Engines))]
    public async Task An_actor_that_is_not_the_name_of_its_lane_to_the_character_or_whose_lane_has_no_translation_to_give_gets_none(EngineKind kind)
    {
        var bench = new Bench();
        var graph = bench.Graph;
        var follower = bench.Sheet(graph.Lanes[0], LaneName);
        StepSheet[] others =
        [
            bench.Sheet(graph.Lanes[0], "Buyer"),
            bench.Sheet(graph.Lanes[0], "lane 1"),
            bench.Sheet(graph.Lanes[0], " Lane 1"),
            bench.Sheet(graph.Lanes[0], "Lane\u00A01"),
            bench.Sheet(graph.Lanes[0], null),
            // The name of a lane without translation, and the one of a translated lane that is not its own.
            bench.Sheet(graph.Lanes[1], graph.Lanes[1].Name),
            bench.Sheet(graph.Lanes[1], LaneName),
        ];
        // A version whose draft names another actor since: nothing links the frozen text to the lane any more.
        var left = bench.Sheet(graph.Lanes[0], "Buyer", frozenActor: LaneName);
        // A sheet written in a language its lane is translated into: no translation into its own language.
        var english = bench.Sheet(graph.Lanes[2], OtherLaneName, language: "en");
        await using var database = await bench.Of35Async(kind);

        await UpAsync(database);

        var lines = await ActorsAsync(database);
        Assert.Equal(new[] { (follower.Id, "de", "Einkauf"), (follower.Id, "en", "Lane (en)"), (english.Id, "de", "Lager") }.Order(),
            lines.Select(line => (line.ObjectId, line.Language, line.Text)).Order());
        var workspace = await LoadAsync(database, graph);
        Assert.All(others, sheet => Assert.Null(Read(workspace, sheet, Facilitator, "en")));
        Assert.Null(Read(workspace, left, Reader, "en"));
        Assert.Equal(0, TranslationRules.FollowEveryLane(workspace, PurgeBench.At(graph.Owner.Id, DateTime.UtcNow)));
    }

    /// <summary>
    /// The project loaded from the migrated database, its lines taken away, is the one an import reads from a file: the
    /// core gives it the same lines. It dates them by its operation and signs them by its actor; the migration, which has
    /// no actor, keeps the date and the author of the translation of the lane.
    /// </summary>
    [Theory]
    [MemberData(nameof(Engines.All), MemberType = typeof(Engines))]
    public async Task The_migration_gives_the_actors_the_lines_the_core_gives_them_steps_and_lanes_in_the_trash_included(EngineKind kind)
    {
        var bench = new Bench();
        var graph = bench.Graph;
        var gone = graph.Lanes[0] with { Id = Guid.CreateVersion7(), Code = graph.ReadableCode('C', 100), Name = "Lane 9", DeletedAt = graph.At(5), DeletionBatchId = graph.Batch.Id };
        bench.Records.Add(gone);
        bench.Records.Add(new Translation(TranslationObject.Lane, gone.Id, TranslationField.Name, "en", "Closed lane", TranslationSource.Manual, graph.At(14), graph.Owner.Id));
        StepSheet[] followers =
        [
            bench.Sheet(graph.Lanes[0], LaneName),
            bench.Sheet(graph.Lanes[0], LaneName, SheetStatus.Validated, frozenActor: LaneName),
            bench.Sheet(graph.Lanes[0], LaneName, SheetStatus.NeedsReview, frozenActor: LaneName),
            bench.Sheet(graph.Lanes[0], LaneName, deleted: true),
            bench.Sheet(graph.Lanes[2], OtherLaneName),
            bench.Sheet(graph.Lanes[2], OtherLaneName, language: "en"),
            bench.Sheet(gone, "Lane 9", deleted: true),
        ];
        bench.Sheet(graph.Lanes[0], "lane 1");
        bench.Sheet(graph.Lanes[1], graph.Lanes[1].Name);
        await using var database = await bench.Of35Async(kind);

        await UpAsync(database);

        var workspace = await LoadAsync(database, graph);
        var context = PurgeBench.At(graph.Contributor.Id, graph.At(90));
        Assert.Equal(0, TranslationRules.FollowEveryLane(workspace, context));
        var migrated = ActorsOf(workspace.All<Translation>());
        Assert.Equal(followers.Select(sheet => sheet.Id).Order(), migrated.Select(line => line.ObjectId).Distinct());
        foreach (var line in migrated)
            workspace.Remove(line);
        Assert.Equal(migrated.Count, TranslationRules.FollowEveryLane(workspace, context));
        var core = ActorsOf(workspace.All<Translation>());
        Assert.Equal(core.Select(Said), migrated.Select(Said));
        Assert.All(core, line => Assert.Equal((context.Now, context.ActorId), (line.UpdatedAt, line.UpdatedBy)));
        var lanes = workspace.All<Translation>().Where(translation => translation.ObjectType == TranslationObject.Lane).ToLookup(translation => (translation.Text, translation.UpdatedAt, translation.UpdatedBy));
        Assert.All(migrated, line => Assert.Single(lanes[(line.Text, line.UpdatedAt, line.UpdatedBy)]));
    }
}
