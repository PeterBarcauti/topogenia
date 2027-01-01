// ProjectToolsMigrationTests.cs
// The names of tools of the projects written before the 3.6, given by the migration that creates their table: what the save of a sheet would have given them (3.6, lot 13, independent review of the rights and of the data, E-DD-3).

using Microsoft.EntityFrameworkCore;
using Topogenia.Application.Ports;
using Topogenia.Domain.Model;
using Topogenia.Domain.Sheets;
using Topogenia.Domain.Values;
using Topogenia.Domain.Workspace;
using Topogenia.Persistence.Schema;
using Topogenia.Persistence.Tests.Infrastructure;
using Topogenia.Persistence.Tests.Purge;

namespace Topogenia.Persistence.Tests.Schema;

/// <summary>
/// The database of the 3.5 is made as <see cref="CoreReopeningMigrationTests"/> makes it: written with the model of today,
/// taken down by the way down of the migration, migrated again. The reference is the domain itself
/// (<see cref="ProjectTools.Sync"/>), run on a project that has lost its names of tools: the migration, written in SQL, must
/// give the same names, to the character.
/// </summary>
public sealed class ProjectToolsMigrationTests
{
    /// <summary>A name of 200 characters, the longest one, and a segment one character too long to be a name.</summary>
    private static readonly string Longest = new('a', 200), TooLong = new('b', 201);

    /// <summary>The same two of characters that count twice, as .NET counts them: 200 and 202, for 100 and 101 characters of SQLite.</summary>
    private static readonly string LongestOfPairs = Repeated("\U0001F527", 100), TooLongOfPairs = Repeated("\U0001F529", 101);

    private static readonly string[] Numbered = [.. Enumerable.Range(1, 600).Select(i => $"t{i:0000}")];

    private static CancellationToken Token => TestContext.Current.CancellationToken;

    private static string Repeated(string text, int times) => string.Concat(Enumerable.Repeat(text, times));

    /// <summary>What the sheets of a project cite: the text of the tools and the tool of each operation, in the order of the identifiers of the steps, the last one in the trash.</summary>
    private static readonly (string? Tools, string?[] Operations)[] Sheets =
    [
        // The seven separators, a line break of two characters; an operation that holds a separator is no name, one trimmed is.
        ("Balance, Étuve;Pince\r\nPeser；Trier、Ranger，Coller､Couper", ["Règle", "Clé, plate", "Vis\n", null]),
        // Names already cited in another case, segments that hold blanks only, a blank SQLite does not know at the end of a name.
        ("BALANCE, étuve,, \u00A0\u3000 ,Zeste\u0085", ["Loupe", "loupe"]),
        ($"{Longest}, {TooLong}, {LongestOfPairs}, {TooLongOfPairs}", [Longest]),
        // The case of letters beyond ASCII, then what makes two names: an accent, the kana, the width.
        ("ΩΜΕΓΑ, ωμεγα, Кран, КРАН, はさみ, ハサミ, ABC, ＡＢＣ, abc, Etuve", []),
        (null, []),
        (string.Join(',', Numbered), ["t0600", "T0601"]),
        ("  ,;", ["Zeste"]),
        ("Rabot, balance", ["Lime"]),
    ];

    /// <summary>The records of a graph whose sheets, and their operations, are replaced by those given, one for a step in the order of the identifiers, the deleted step last.</summary>
    private static List<object> Citing(ProjectGraph graph, IReadOnlyList<(string? Tools, string?[] Operations)> sheets)
    {
        var steps = graph.Steps.OrderBy(step => step.Id).Append(graph.DeletedStep).ToList();
        var written = graph.Sheets.Append(new StepSheet(Guid.CreateVersion7(), graph.DeletedStep.Id, SheetStatus.Draft, null, null, null, null, null, null, "fr", null,
            graph.At(8), graph.Owner.Id, null, null, 1)).ToDictionary(sheet => sheet.StepId);
        var records = graph.Records.Where(record => record is not (StepSheet or SheetOperation)).ToList();
        for (var i = 0; i < steps.Count; i++)
        {
            var (tools, operations) = i < sheets.Count ? sheets[i] : (null, []);
            var sheet = written[steps[i].Id] with { Tools = tools, UpdatedAt = i == 1 ? graph.At(40) : null, UpdatedBy = i == 1 ? graph.Contributor.Id : null };
            records.Add(sheet);
            records.AddRange(operations.Select((tool, rank) => new SheetOperation(Guid.CreateVersion7(), sheet.Id, rank + 1, $"Operation {rank}", tool, null)));
        }
        return records;
    }

    /// <summary>The database of the 3.5 that holds the records given, migrated.</summary>
    private static async Task<TestDatabase> MigratedFromThe35Async(EngineKind kind, IEnumerable<object> records)
    {
        var database = await TestDatabase.MigratedAsync(kind);
        await using (var context = database.Context())
        {
            context.AddRange(records);
            await context.SaveChangesAsync(Token);
        }
        await using (var context = database.Context())
            await CoreReopeningMigrationTests.DownToAsync(database, CoreReopeningMigrationTests.LastOfThe35(context.Database.GetMigrations().ToList()));
        Assert.Equal(SchemaStatus.UpToDate, (await new SchemaMigrations(database.Engine, new FixedClock()).MigrateAsync(Token)).Status);
        return database;
    }

    private static async Task<List<ProjectTool>> ToolsAsync(TestDatabase database, Guid projectId)
    {
        await using var context = database.Context();
        return await context.Set<ProjectTool>().AsNoTracking().Where(tool => tool.ProjectId == projectId).ToListAsync(Token);
    }

    /// <summary>The names the application writes for a project that has none.</summary>
    private static List<string> OfTheApplication(ProjectWorkspace workspace, ProjectGraph graph)
    {
        foreach (var tool in workspace.All<ProjectTool>().ToList())
            workspace.Remove(tool);
        ProjectTools.Sync(workspace, new OperationContext(graph.Owner.Id, DateTime.UtcNow, "fr", AppSettings.Default));
        return Ordered(workspace.All<ProjectTool>());
    }

    private static List<string> Ordered(IEnumerable<ProjectTool> tools) => [.. tools.Select(tool => tool.Name).Order(StringComparer.Ordinal)];

    [Theory]
    [MemberData(nameof(Engines.All), MemberType = typeof(Engines))]
    public async Task A_project_of_the_3_5_gets_from_the_migration_the_names_of_tools_its_sheets_cite_as_the_application_writes_them(EngineKind kind)
    {
        var graph = ProjectGraph.New();
        Assert.Equal(Sheets.Length, graph.Steps.Count + 1);
        await using var database = await MigratedFromThe35Async(kind, Citing(graph, Sheets));

        var tools = await ToolsAsync(database, graph.Project.Id);

        string[] expected = ["Balance", "Étuve", "Pince", "Peser", "Trier", "Ranger", "Coller", "Couper", "Règle", "Vis", "Zeste", "Loupe", Longest, LongestOfPairs,
            "ΩΜΕΓΑ", "Кран", "はさみ", "ハサミ", "ABC", "ＡＢＣ", "Etuve", .. Numbered, "T0601", "Rabot", "Lime"];
        Assert.Equal(expected.Order(StringComparer.Ordinal), Ordered(tools));
        Assert.All(tools, tool => Assert.Equal((4, 1, (DateTime?)null, (Guid?)null), (tool.Id.Version, tool.Version, tool.UpdatedAt, tool.UpdatedBy)));
        Assert.All(tools, tool => Assert.InRange(tool.Id.Variant, 8, 11));
        Assert.Equal(tools.Count, tools.Select(tool => tool.Id).Distinct().Count());
        // The author and the date of the sheet that cites the name first: its last change, or its creation.
        ProjectTool Named(string name) => tools.Single(tool => tool.Name == name);
        Assert.Equal((graph.At(8), graph.Owner.Id), (Named("Balance").CreatedAt, Named("Balance").CreatedBy));
        Assert.Equal((graph.At(40), graph.Contributor.Id), (Named("Zeste").CreatedAt, Named("Zeste").CreatedBy));

        // Nothing is left to do for the application, which writes the same names from nothing.
        var workspace = (await PurgeBench.LoadAsync(database, graph.Project.Id))!;
        Assert.Equal(0, ProjectTools.Sync(workspace, new OperationContext(graph.Owner.Id, DateTime.UtcNow, "fr", AppSettings.Default)));
        Assert.Equal(OfTheApplication(workspace, graph), Ordered(tools));
        await using var context = database.Context();
        var first = tools[0].Id;
        Assert.Single(await context.Set<ProjectTool>().Where(tool => tool.Id == first).ToListAsync(Token));
        await CoreReopeningMigrationTests.HasTheSchemaOfANewDatabaseAsync(database);
    }

    [Theory]
    [MemberData(nameof(Engines.All), MemberType = typeof(Engines))]
    public async Task Each_project_of_a_migrated_database_gets_its_own_names_and_one_that_cites_no_tool_gets_none(EngineKind kind)
    {
        var (first, second, bare) = (ProjectGraph.New(), ProjectGraph.New(), ProjectGraph.New());
        await using var database = await MigratedFromThe35Async(kind,
            [.. Citing(first, [("Balance", []), ("balance", ["Pince"])]), .. Citing(second, [("BALANCE", [])]), .. Citing(bare, [])]);

        Assert.Equal(["Balance", "Pince"], Ordered(await ToolsAsync(database, first.Project.Id)));
        Assert.Equal(["BALANCE"], Ordered(await ToolsAsync(database, second.Project.Id)));
        Assert.Empty(await ToolsAsync(database, bare.Project.Id));
    }
}
