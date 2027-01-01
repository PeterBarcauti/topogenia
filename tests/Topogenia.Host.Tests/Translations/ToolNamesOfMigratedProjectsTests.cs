// ToolNamesOfMigratedProjectsTests.cs
// A base of the 3.5 migrated in place gives the texts to translate the names of tools its sheets cite, unasked, and the change of the language of origin never leaves one behind (3.6, lot 13, independent review of the rights and of the data, E-DD-3).

using Microsoft.EntityFrameworkCore;
using Microsoft.EntityFrameworkCore.Infrastructure;
using Microsoft.EntityFrameworkCore.Migrations;
using Microsoft.Extensions.DependencyInjection;
using Topogenia.Application.Ports;
using Topogenia.Host.Tests.Infrastructure;
using Topogenia.Persistence.Schema;
using Topogenia.Persistence.Tests.Infrastructure;

namespace Topogenia.Host.Tests.Translations;

/// <summary>
/// The sheets are saved through the routes, then the base is taken down to the 3.5 by the way down of the migration and
/// migrated again, as the start of a 3.6 does on a file of the 3.5. No sheet is saved after it: until this correction the
/// project then had no name of tool, no translation of one could be typed, and the change of the language of origin
/// passed as if every text were translated.
/// </summary>
public sealed class ToolNamesOfMigratedProjectsTests(ApiHosts hosts) : IClassFixture<ApiHosts>
{
    private static CancellationToken Token => TestContext.Current.CancellationToken;

    private static async Task SheetAsync(ApiClient facilitator, ApiProject project, int column, string tools, string? tool)
    {
        var step = (await facilitator.PostAsync($"/api/maps/{project.RootMapId}/steps", new { lane_id = project.FirstLaneId, column, label = $"Trier {column}" })).Ok()
            .GetProperty("id").GetGuid();
        (await facilitator.PutAsync($"/api/steps/{step}/sheet", new
        {
            fields = new { tools = new { value = tools } }, procedure = tool is null ? [] : new[] { new { text = "Peser", tool } },
        }, 0)).Ok();
    }

    /// <summary>The base of the host taken down to the 3.5, then migrated.</summary>
    private static async Task MigrateFromThe35Async(ApiHost host)
    {
        await using (var context = host.Services.GetRequiredService<DatabaseEngine>().CreateMigrationContext())
        {
            var known = context.Database.GetMigrations().ToList();
            // Found by its name: the versions after the 3.6 write their migrations after the one of the reopening.
            var reopening = known.IndexOf(Assert.Single(known, id => id.EndsWith("_CoreReopening", StringComparison.Ordinal)));
            await context.GetService<IMigrator>().MigrateAsync(known[reopening - 1], Token);
        }
        Assert.Equal(SchemaStatus.UpToDate, (await host.Services.GetRequiredService<ISchemaMigrations>().MigrateAsync(Token)).Status);
    }

    private static async Task<List<string>> ToolsAsync(ApiClient facilitator, Guid projectId) =>
        [.. (await facilitator.GetAsync($"/api/projects/{projectId}/translations?scope=all&languages=en")).Ok().GetProperty("texts").EnumerateArray()
            .Where(text => text.GetProperty("type").GetString() == "tool").Select(text => text.GetProperty("original").GetString()!).Order(StringComparer.Ordinal)];

    private static async Task<int> VersionAsync(ApiClient facilitator, Guid projectId) =>
        (await facilitator.GetAsync($"/api/projects/{projectId}")).Ok().GetProperty("version").GetInt32();

    [Theory]
    [MemberData(nameof(Engines.All), MemberType = typeof(Engines))]
    public async Task The_tools_of_a_migrated_project_are_translated_without_saving_a_sheet_and_its_language_of_origin_waits_for_them(EngineKind kind)
    {
        var project = await ApiProject.CreateAsync(await hosts.OfAsync(kind));
        using var facilitator = project.Facilitator;
        await SheetAsync(facilitator, project, 0, "Balance, Étuve", "Pince");
        await SheetAsync(facilitator, project, 1, "étuve", null);
        await MigrateFromThe35Async(project.Host);

        Assert.Equal(["Balance", "Pince", "Étuve"], await ToolsAsync(facilitator, project.Id));

        var refused = (await facilitator.PutAsync($"/api/projects/{project.Id}/origin-language", new { language = "en" }, await VersionAsync(facilitator, project.Id)))
            .Refused(409, "TRADUCTION_INCOMPLETE");
        Assert.Equal(3, refused.GetProperty("missing").EnumerateArray().Count(text => text.GetProperty("type").GetString() == "tool"));
        // Their translations typed, as those of a project of the 3.6, the change passes and turns the tools with the rest.
        await ProjectTranslations.TranslateAllAsync(facilitator, project.Id, "en");
        (await facilitator.PutAsync($"/api/projects/{project.Id}/origin-language", new { language = "en" }, await VersionAsync(facilitator, project.Id))).Ok();
        Assert.DoesNotContain("Balance", await ToolsAsync(facilitator, project.Id));
    }
}
