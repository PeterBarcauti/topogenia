// RuleColumnTests.cs
// The columns of the business rules on both engines: who approved keeps its trailing space, texts outside the basic plane and the widths of the core kept, the empty list for no example, no text for no number, numbers compared in binary, a rule kept beside its header (plan 3.5, ADR 118).

using Microsoft.EntityFrameworkCore;
using Topogenia.Domain.Model;
using Topogenia.Domain.Values;
using Topogenia.Persistence.Model;
using Topogenia.Persistence.Sqlite;
using Topogenia.Persistence.SqlServer;
using Topogenia.Persistence.Tests.Infrastructure;

namespace Topogenia.Persistence.Tests.Model;

public sealed class RuleColumnTests(MigratedDatabases databases) : IClassFixture<MigratedDatabases>
{
    private static CancellationToken Token => TestContext.Current.CancellationToken;

    private static string Repeated(string text, int count) => string.Concat(Enumerable.Repeat(text, count));

    private async Task<TestDatabase> WrittenAsync(EngineKind kind, params object[] records)
    {
        var database = await databases.OfAsync(kind);
        await Refusals.SaveAsync(database, records);
        return database;
    }

    /// <summary>The records of the graph, its header of rule set replaced by <paramref name="header"/> and its rules by <paramref name="rules"/>.</summary>
    private static object[] WithRules(ProjectGraph graph, RuleSet header, params Rule[] rules) =>
        [.. graph.Records.Where(record => record is not RuleSet and not Rule), header, .. rules];

    private static async Task<Rule> RuleAsync(TestDatabase database, ProjectGraph graph, string id)
    {
        await using var context = database.Context();
        return await context.Set<Rule>().AsNoTracking().SingleAsync(rule => rule.ProjectId == graph.Project.Id && rule.Id == id, Token);
    }

    /// <summary>
    /// The value of one column of one row as the engine keeps it, read by the probe of its provider (no SQL lives outside
    /// the providers), the row named by a column of a single value written as a text.
    /// </summary>
    private static async Task<string?> StoredAsync(TestDatabase database, string table, string column, string keyColumn, string key)
    {
        await using var context = database.Context();
        await context.Database.OpenConnectionAsync(Token);
        var connection = context.Database.GetDbConnection();
        return database.Kind == EngineKind.Sqlite
            ? await SqliteStoredValueProbe.ReadAsync(connection, table, column, keyColumn, key, Token)
            : await SqlServerStoredValueProbe.ReadAsync(connection, context.Model.GetDefaultSchema()!, table, column, keyColumn, key, Token);
    }

    /// <summary>How many sheets of these numbers hold exactly this text of numbers, compared by the engine on the column itself (it has no conversion).</summary>
    private static async Task<int> SheetsCitingAsync(TestDatabase database, Guid sheetId, string? numbers)
    {
        await using var context = database.Context();
        return await context.Set<StepSheet>().CountAsync(sheet => sheet.Id == sheetId && sheet.RuleIds == numbers, Token);
    }

    [Theory]
    [MemberData(nameof(Engines.All), MemberType = typeof(Engines))]
    public async Task Who_approved_keeps_its_trailing_space_on_both_engines(EngineKind kind)
    {
        var graph = ProjectGraph.New();
        var database = await WrittenAsync(kind, [.. graph.Records]);

        var read = await RuleAsync(database, graph, "PRET-001");

        Assert.Equal(ProjectGraph.ApprovedWithSpace, read.ApprovedBy);
        Assert.Equal(graph.BusinessRules[0], read);
    }

    [Theory]
    [MemberData(nameof(Engines.All), MemberType = typeof(Engines))]
    public async Task A_title_of_200_characters_outside_the_basic_plane_is_kept(EngineKind kind)
    {
        var graph = ProjectGraph.New();
        var title = Repeated(ProjectGraph.Astral, 200);
        var rule = graph.BusinessRules[1] with { Id = "PRET-003", Title = ProjectGraph.RuleTextOf(("ja", title), ("fr", "Prêt d'une œuvre")) };
        var database = await WrittenAsync(kind, [.. graph.Records, rule]);

        var read = await RuleAsync(database, graph, "PRET-003");

        Assert.Equal(rule, read);
        Assert.Equal(title, read.Title.Entries.Single(entry => entry.Language == "ja").Text);
        Assert.Equal(400, read.Title.Entries.Single(entry => entry.Language == "ja").Text.Length);
    }

    /// <summary>The widths of the core are code points: 200 outside the basic plane for who approved, 255 for the name of the file.</summary>
    [Theory]
    [MemberData(nameof(Engines.All), MemberType = typeof(Engines))]
    public async Task Who_approved_and_the_name_of_the_file_hold_their_widths_outside_the_basic_plane(EngineKind kind)
    {
        var graph = ProjectGraph.New();
        var header = graph.RuleSet with { SourceName = Repeated(ProjectGraph.Astral, 255) };
        var rule = graph.BusinessRules[0] with { ApprovedBy = Repeated(ProjectGraph.Astral, 199) + " " };
        var database = await WrittenAsync(kind, WithRules(graph, header, rule));

        Assert.Equal(rule, await RuleAsync(database, graph, "PRET-001"));
        await using var context = database.Context();
        Assert.Equal(header, await context.Set<RuleSet>().AsNoTracking().SingleAsync(set => set.ProjectId == graph.Project.Id, Token));
    }

    [Theory]
    [MemberData(nameof(Engines.All), MemberType = typeof(Engines))]
    public async Task A_default_language_of_35_characters_is_kept(EngineKind kind)
    {
        var graph = ProjectGraph.New();
        var header = graph.RuleSet with { DefaultLanguage = "en-ab-bbbbbbbb-cccccccc-dddddddd-ee", GeneratedAt = "2026-11-24T10:00:00.1234567890123456789Z" };
        Assert.Equal(35, header.DefaultLanguage!.Length);
        Assert.Equal(40, header.GeneratedAt!.Length);
        var database = await WrittenAsync(kind, WithRules(graph, header, [.. graph.BusinessRules]));

        await using var context = database.Context();
        Assert.Equal(header, await context.Set<RuleSet>().AsNoTracking().SingleAsync(set => set.ProjectId == graph.Project.Id, Token));
    }

    [Theory]
    [MemberData(nameof(Engines.All), MemberType = typeof(Engines))]
    public async Task A_rule_without_example_is_stored_with_the_empty_list_as_its_example(EngineKind kind)
    {
        var graph = ProjectGraph.New();
        var rule = graph.BusinessRules[1] with { Id = $"PRET-{graph.Code}" };
        var database = await WrittenAsync(kind, [.. graph.Records, rule]);

        Assert.Equal("[]", await StoredAsync(database, TableNames.ProjectRule, "example", "rule_id", rule.Id));
        Assert.Equal("""[{"language":"fr","text":"Retour d'une œuvre"}]""", await StoredAsync(database, TableNames.ProjectRule, "title", "rule_id", rule.Id));
        var read = await RuleAsync(database, graph, rule.Id);
        Assert.True(read.Example.IsEmpty);
        Assert.Equal(rule, read);
    }

    [Theory]
    [MemberData(nameof(Engines.All), MemberType = typeof(Engines))]
    public async Task A_sheet_without_rule_stores_no_text_never_an_empty_one(EngineKind kind)
    {
        var graph = ProjectGraph.New();
        var database = await WrittenAsync(kind, [.. graph.Records]);
        var silent = graph.Sheets.First(sheet => sheet.Id != graph.CitingSheet.Id);
        Assert.Null(silent.RuleIds);
        Assert.Null(RuleIdList.Join([]));

        Assert.Equal(1, await SheetsCitingAsync(database, silent.Id, null));
        Assert.Equal(0, await SheetsCitingAsync(database, silent.Id, string.Empty));
        Assert.Equal(1, await SheetsCitingAsync(database, graph.CitingSheet.Id, ProjectGraph.CitedNumbers));
        await using var context = database.Context();
        var stored = await context.Set<StepSheet>().AsNoTracking().Where(sheet => graph.Sheets.Select(item => item.Id).Contains(sheet.Id))
            .ToDictionaryAsync(sheet => sheet.Id, sheet => sheet.RuleIds, Token);
        Assert.Equal(ProjectGraph.CitedNumbers, stored[graph.CitingSheet.Id]);
        Assert.All(graph.Sheets.Where(sheet => sheet.Id != graph.CitingSheet.Id), sheet => Assert.Null(stored[sheet.Id]));
    }

    [Theory]
    [MemberData(nameof(Engines.All), MemberType = typeof(Engines))]
    public async Task Two_numbers_that_differ_by_case_are_two_rows(EngineKind kind)
    {
        var graph = ProjectGraph.New();
        var database = await WrittenAsync(kind, [.. graph.Records]);

        await using var context = database.Context();
        var rules = await context.Set<Rule>().AsNoTracking().Where(rule => rule.ProjectId == graph.Project.Id).ToListAsync(Token);
        Assert.Equal(["PRET-001", "PRET-002", "pret-002"], rules.Select(rule => rule.Id).Order(StringComparer.Ordinal));
        var upper = await context.Set<Rule>().AsNoTracking().SingleAsync(rule => rule.ProjectId == graph.Project.Id && rule.Id == "PRET-002", Token);
        Assert.Equal(graph.BusinessRules[1], upper);
        Assert.Equal(RuleStatus.Retired, rules.Single(rule => rule.Id == "pret-002").Status);
    }

    [Theory]
    [MemberData(nameof(Engines.All), MemberType = typeof(Engines))]
    public async Task A_rule_without_its_header_is_refused_by_its_foreign_key(EngineKind kind)
    {
        var graph = ProjectGraph.New();
        var database = await WrittenAsync(kind, [.. graph.Records.Where(record => record is not RuleSet and not Rule)]);

        await Refusals.AssertRefusedAsync(database, GuardKind.ForeignKey, "FK_project_rule_project", graph.BusinessRules[0]);

        await using var context = database.Context();
        Assert.False(await context.Set<Rule>().AnyAsync(rule => rule.ProjectId == graph.Project.Id, Token));
    }
}
