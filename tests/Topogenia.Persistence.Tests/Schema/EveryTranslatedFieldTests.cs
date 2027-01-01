// EveryTranslatedFieldTests.cs
// Every translated field of every type of the 3.6, and every field of a deposit, takes a translation of its full length on a new database and on one migrated from the 3.5, on each engine: the stored codes fit their columns and the guards name every pair (3.6, lot 13, task 13.19).

using Microsoft.EntityFrameworkCore;
using Topogenia.Application.Ports;
using Topogenia.Domain.Model;
using Topogenia.Domain.Translations;
using Topogenia.Domain.Values;
using Topogenia.Persistence.Schema;
using Topogenia.Persistence.Tests.Infrastructure;

namespace Topogenia.Persistence.Tests.Schema;

/// <summary>
/// The 3.5 held the type and the field of a translation in ten characters, and only the six types and two fields it
/// knew: `description` (eleven) or `free_text` written on such a database fails. Each pair that
/// <see cref="TranslationRules.FieldsOf"/> lists is written here, its text as long as
/// <see cref="TranslationRules.MaxLength(TranslationObject, TranslationField)"/> allows, with the six fields of a deposit,
/// then read back as it was written.
/// </summary>
public sealed class EveryTranslatedFieldTests
{
    private const string Language = "de";

    private static CancellationToken Token => TestContext.Current.CancellationToken;

    [Theory]
    [MemberData(nameof(Engines.All), MemberType = typeof(Engines))]
    public async Task Every_field_of_every_type_takes_a_translation_of_its_full_length_on_a_new_database(EngineKind kind)
    {
        var graph = ProjectGraph.New();
        await using var database = await TestDatabase.MigratedAsync(kind);
        await using (var context = database.Context())
        {
            context.AddRange(graph.Records);
            await context.SaveChangesAsync(Token);
        }

        await WritesEveryFieldAsync(database, graph);
    }

    [Theory]
    [MemberData(nameof(Engines.All), MemberType = typeof(Engines))]
    public async Task Every_field_of_every_type_takes_a_translation_of_its_full_length_on_a_database_migrated_from_the_3_5(EngineKind kind)
    {
        var graph = ProjectGraph.New();
        await using var database = await TestDatabase.MigratedAsync(kind);
        await using (var context = database.Context())
        {
            context.AddRange(graph.Records);
            await context.SaveChangesAsync(Token);
        }
        string previous;
        await using (var context = database.Engine.CreateMigrationContext())
            previous = CoreReopeningMigrationTests.LastOfThe35(context.Database.GetMigrations().ToList());
        await CoreReopeningMigrationTests.DownToAsync(database, previous);
        Assert.Equal(SchemaStatus.UpToDate, (await new SchemaMigrations(database.Engine, new FixedClock()).MigrateAsync(Token)).Status);
        // The notes and the names of tools did not exist in the 3.5: the way down dropped them with their tables.
        await using (var context = database.Context())
        {
            context.AddRange([graph.Notes[0], graph.Tool]);
            await context.SaveChangesAsync(Token);
        }

        await WritesEveryFieldAsync(database, graph);
    }

    /// <summary>
    /// One translation for each translated field of each type, into a language the graph does not use, and one deposit for
    /// each of the six fields of a deposit, each text of its full length; all read back equal, in one save each.
    /// </summary>
    private static async Task WritesEveryFieldAsync(TestDatabase database, ProjectGraph graph)
    {
        Guid operation;
        await using (var context = database.Context())
            operation = await context.Set<SheetOperation>()
                .Where(row => row.SheetId == graph.Operations[0].SheetId && row.Position == graph.Operations[0].Position)
                .Select(row => row.Id).SingleAsync(Token);
        var translations = Enum.GetValues<TranslationObject>()
            .SelectMany(type => TranslationRules.FieldsOf(type).Select(field => new Translation(type, ObjectOf(graph, type, operation), field, Language,
                Text(TranslationRules.MaxLength(type, field)), TranslationSource.Manual, graph.At(40), graph.Owner.Id)))
            .ToList();
        Assert.Contains(translations, translation => translation.ObjectType == TranslationObject.Project && translation.Field == TranslationField.Description);
        var deposits = new[]
        {
            Deposit(graph, TranslationField.Actor, StepSheetVersionTranslation.NoOperation, TranslationObject.Sheet),
            Deposit(graph, TranslationField.Purpose, StepSheetVersionTranslation.NoOperation, TranslationObject.Sheet),
            Deposit(graph, TranslationField.Tools, StepSheetVersionTranslation.NoOperation, TranslationObject.Sheet),
            Deposit(graph, TranslationField.FreeText, StepSheetVersionTranslation.NoOperation, TranslationObject.Sheet),
            Deposit(graph, TranslationField.Text, 0, TranslationObject.Operation),
            Deposit(graph, TranslationField.Tool, 0, TranslationObject.Operation),
        };

        await using (var context = database.Context())
        {
            context.AddRange(translations);
            await context.SaveChangesAsync(Token);
        }
        await using (var context = database.Context())
        {
            context.AddRange(deposits);
            await context.SaveChangesAsync(Token);
        }

        await using var read = database.Context();
        var written = await read.Set<Translation>().AsNoTracking().Where(translation => translation.Language == Language).ToListAsync(Token);
        Assert.Equal(Ordered(translations), Ordered(written));
        var deposited = await read.Set<StepSheetVersionTranslation>().AsNoTracking().Where(deposit => deposit.Language == Language).ToListAsync(Token);
        Assert.Equal(deposits.OrderBy(deposit => deposit.Field), deposited.OrderBy(deposit => deposit.Field));
    }

    private static List<Translation> Ordered(IEnumerable<Translation> translations) =>
        [.. translations.OrderBy(translation => translation.ObjectType).ThenBy(translation => translation.Field)];

    /// <summary>An object of the graph of each type; the operation by the identifier the database holds, which the migration draws anew.</summary>
    private static Guid ObjectOf(ProjectGraph graph, TranslationObject type, Guid operation) => type switch
    {
        TranslationObject.Project => graph.Project.Id,
        TranslationObject.Map or TranslationObject.Summary => graph.RootMap.Id,
        TranslationObject.Lane => graph.Lanes[0].Id,
        TranslationObject.Step => graph.Steps[0].Id,
        TranslationObject.Flow => graph.LiveFlow.Id,
        TranslationObject.Sheet => graph.Sheets[0].Id,
        TranslationObject.Operation => operation,
        TranslationObject.Document => graph.Documents[0].Id,
        TranslationObject.PainPoint => graph.PainPoint.Id,
        TranslationObject.Note => graph.Notes[0].Id,
        TranslationObject.Tool => graph.Tool.Id,
        _ => throw new ArgumentOutOfRangeException(nameof(type), type, "A type of the 3.6 without its object in the graph."),
    };

    /// <summary>A deposit of the first version of the graph, its text as long as the live translation of its field.</summary>
    private static StepSheetVersionTranslation Deposit(ProjectGraph graph, TranslationField field, int rank, TranslationObject type) =>
        new(graph.Versions[0].Id, field, rank, Language, Text(TranslationRules.MaxLength(type, field)), TranslationSource.Auto, true);

    /// <summary>A text of exactly <paramref name="length"/> characters of the basic plane, letters and an ideogram, without a trailing space.</summary>
    private static string Text(int length) => string.Concat(Enumerable.Repeat("ab\u8a9e", (length / 3) + 1))[..length];
}
