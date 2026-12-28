// ToolNameRoutesTests.cs
// The names of tools of a project through the routes of the translations (3.6, lot 13, review of the host tests, rank 2): two tools translated alike refuse the change of the language of origin before any write, a separator is refused in a translation, two names that cross come back as they were, two tools of an inserted file that would share a name are said and stay two.

using System.Text.Json;
using Topogenia.Host.Tests.Api;
using Topogenia.Host.Tests.Infrastructure;
using Topogenia.Host.Tests.Sheets;
using Topogenia.Persistence.Tests.Infrastructure;

namespace Topogenia.Host.Tests.Translations;

/// <summary>
/// The rules live in the core (OriginLanguage, TranslationRules); what is proved here is what a person receives: the code
/// and the sentence that names the two tools, and a project left as it was.
/// </summary>
public sealed class ToolNameRoutesTests(ApiHosts hosts) : IClassFixture<ApiHosts>
{
    /// <summary>A project whose sheet cites two tools, one of them again on its line, every text but their names translated into English.</summary>
    private async Task<(ApiProject Project, Guid Step)> ProjectAsync(EngineKind kind, string first, string second)
    {
        var project = await ApiProject.CreateAsync(await hosts.OfAsync(kind));
        using var facilitator = project.Facilitator;
        var step = await StepSheets.StepAsync(project, 0, "Mesurer");
        (await facilitator.PutAsync($"/api/steps/{step}/sheet", new
        {
            fields = new { purpose = new { value = "Relever les mesures" }, tools = new { value = $"{first}, {second}" } },
            procedure = new[] { new { text = "Noter la cote", tool = first } },
        }, await StepSheets.ReadVersionAsync(facilitator, step))).Ok();
        Assert.True(await ProjectTranslations.TranslateAllAsync(facilitator, project.Id, "en") > 0);
        return (project, step);
    }

    /// <summary>The translation of the names of tools given, brought by the workbook.</summary>
    private static async Task<ApiResponse> NameAsync(ApiClient client, ApiProject project, string language, params (string Name, string Translation)[] names)
    {
        var tools = (await client.GetAsync($"/api/projects/{project.Id}/translations?scope=all&languages={language}")).Ok().GetProperty("texts").EnumerateArray()
            .Where(text => text.GetProperty("type").GetString() == "tool").ToDictionary(text => text.GetProperty("original").GetString()!, text => text.GetProperty("id").GetGuid());
        return await client.PutAsync($"/api/projects/{project.Id}/translations", new
        {
            scope = "all",
            rows = names.Select((name, rank) => new
            {
                line = rank + 2, type = "tool", id = tools[name.Name], field = "name", original = name.Name,
                translations = new Dictionary<string, string> { [language] = name.Translation },
            }).ToList(),
        });
    }

    private static async Task<ApiResponse> ChangeAsync(ApiClient client, ApiProject project, string language, string page = "fr") =>
        await client.SendAsync(HttpMethod.Put, $"/api/projects/{project.Id}/origin-language", new { language }, await project.ProjectVersionAsync(), ("Accept-Language", page));

    /// <summary>The tools the sheet cites, and the one of its line.</summary>
    private static async Task<(string? Tools, string? Line)> CitedAsync(ApiClient client, Guid step)
    {
        var content = (await client.GetAsync($"/api/steps/{step}/sheet")).Ok().GetProperty("content");
        return (content.GetProperty("tools").GetString(), content.GetProperty("procedure")[0].GetProperty("tool").GetString());
    }

    /// <summary>Everything the project holds that a change would move: its texts with their translations, its sheet, its language and its version.</summary>
    private static async Task<string> StateAsync(ApiClient client, ApiProject project, Guid step) => string.Join('\n',
        (await client.GetAsync($"/api/projects/{project.Id}/translations?scope=all")).Ok().GetRawText(),
        (await client.GetAsync($"/api/steps/{step}/sheet")).Ok().GetRawText(), (await client.GetAsync($"/api/projects/{project.Id}")).Ok().GetRawText());

    [Theory]
    [MemberData(nameof(Engines.All), MemberType = typeof(Engines))]
    public async Task Two_tools_translated_alike_refuse_the_change_of_language_with_their_names_and_nothing_moves_until_they_differ(EngineKind kind)
    {
        var (project, step) = await ProjectAsync(kind, "Balance", "Bascule");
        using var facilitator = project.Facilitator;
        // Alike but for their case: a name of tool is found whatever its case.
        (await NameAsync(facilitator, project, "en", ("Balance", "Scale"), ("Bascule", "scale"))).Ok();
        var before = await StateAsync(facilitator, project, step);

        foreach (var (page, sentence) in new[] { ("fr", "ont la même traduction"), ("en", "have the same translation") })
        {
            var refused = await ChangeAsync(facilitator, project, "en", page);
            var details = refused.Refused(409, "OUTILS_TRADUCTION_DOUBLON");
            Assert.Equal(["Balance", "Bascule"], new[] { details.GetProperty("first").GetString(), details.GetProperty("second").GetString() }.Order(StringComparer.Ordinal));
            var message = refused.Json.GetProperty("message").GetString()!;
            Assert.All(new[] { sentence, "Balance", "Bascule", "cale" }, word => Assert.Contains(word, message, StringComparison.Ordinal));
        }
        Assert.Equal(before, await StateAsync(facilitator, project, step));

        (await NameAsync(facilitator, project, "en", ("Bascule", "Weighbridge"))).Ok();
        (await ChangeAsync(facilitator, project, "en")).Ok();
        Assert.Equal(("Scale, Weighbridge", "Scale"), await CitedAsync(facilitator, step));
    }

    /// <summary>Names of tools each within its bound, too long once put together in the field of the sheet: the change is refused with the sheet at fault, and nothing moves.</summary>
    [Theory]
    [MemberData(nameof(Engines.All), MemberType = typeof(Engines))]
    public async Task Names_too_long_together_for_the_sheet_that_cites_them_refuse_the_change_of_language_and_nothing_moves(EngineKind kind)
    {
        var names = Enumerable.Range(1, 22).Select(rank => $"Jauge {rank}").ToList();
        var (project, step) = await ProjectAsync(kind, names[0], string.Join(", ", names.Skip(1)));
        using var facilitator = project.Facilitator;
        (await NameAsync(facilitator, project, "en", [.. names.Select(name => (name, $"{name.Replace("Jauge", "Gauge", StringComparison.Ordinal)} {new string('x', 185)}"))])).Ok();
        var before = await StateAsync(facilitator, project, step);

        var details = (await ChangeAsync(facilitator, project, "en")).Refused(400, "TEXTE_TROP_LONG");
        Assert.Equal(("tools", 4000), (details.GetProperty("field").GetString(), details.GetProperty("max").GetInt32()));
        Assert.Equal((await project.MapAsync()).GetProperty("steps")[0].GetProperty("code").GetString(), details.GetProperty("code").GetString());
        Assert.Equal(before, await StateAsync(facilitator, project, step));

        // Twelve names shorter, and the same change passes: the bound is on the text put together.
        (await NameAsync(facilitator, project, "en", [.. names.Skip(10).Select(name => (name, name.Replace("Jauge", "Gauge", StringComparison.Ordinal)))])).Ok();
        (await ChangeAsync(facilitator, project, "en")).Ok();
        Assert.EndsWith(", Gauge 21, Gauge 22", (await CitedAsync(facilitator, step)).Tools, StringComparison.Ordinal);
    }

    /// <summary>The translation of a name of tool that would be read as two names, by the comma or by the half-width ideographic one: refused on its line, nothing written.</summary>
    [Theory]
    [MemberData(nameof(Engines.All), MemberType = typeof(Engines))]
    public async Task A_translation_of_a_tool_that_holds_a_separator_is_refused_on_its_line_and_nothing_is_written(EngineKind kind)
    {
        var (project, step) = await ProjectAsync(kind, "Balance", "Jauge");
        using var facilitator = project.Facilitator;
        var before = await StateAsync(facilitator, project, step);

        foreach (var name in new[] { "Scale, small", "Scale\uFF64small" })
        {
            var errors = (await NameAsync(facilitator, project, "en", ("Jauge", "Gauge"), ("Balance", name))).Refused(400, "TRADUCTIONS_INVALIDES").GetProperty("errors");
            Assert.Equal(3, Assert.Single(errors.EnumerateArray()).GetProperty("line").GetInt32());
        }

        Assert.Equal(before, await StateAsync(facilitator, project, step));
    }

    /// <summary>The same translation in a file .pmap: the opening is refused at the place of the tool, and no project is created.</summary>
    [Theory]
    [MemberData(nameof(Engines.All), MemberType = typeof(Engines))]
    public async Task A_file_whose_translation_of_a_tool_holds_a_separator_is_refused_at_its_place_and_no_project_is_created(EngineKind kind)
    {
        var host = await hosts.OfAsync(kind);
        using var admin = host.As(Logins.Admin);
        var before = (await admin.GetAsync("/api/projects")).Ok().GetRawText();
        static string File(string english) => JsonSerializer.Serialize(new
        {
            format = "topogenia", version = "1.7",
            project = new { name = "Mesures", language = "fr", tool_translations = new[] { new { name = "Balance", translations = new { en = english } } } },
            map = new
            {
                lanes = new[] { new { id = "c1", name = "Atelier" } },
                steps = new[] { new { id = "e1", lane = "c1", label = "Mesurer", sheet = new { tools = "Balance" } } }, flows = Array.Empty<object>(),
            },
        });

        foreach (var name in new[] { "Scale, small", "Scale\uFF64small" })
        {
            var errors = (await admin.PostAsync("/api/projects/import-pmap", new { content = File(name), code = ApiProject.NewCode() })).Refused(400, "FICHIER_INVALIDE").GetProperty("errors");
            Assert.StartsWith("project.tool_translations[0]", Assert.Single(errors.EnumerateArray()).GetProperty("path").GetString(), StringComparison.Ordinal);
        }

        Assert.Equal(before, (await admin.GetAsync("/api/projects")).Ok().GetRawText());
        (await admin.PostAsync("/api/projects/import-pmap", new { content = File("Scale"), code = ApiProject.NewCode() })).Ok(201);
    }

    /// <summary>Each tool translated by the name of the other: the change exchanges them in one go, on the sheet as on its line, and the way back gives each its own again.</summary>
    [Theory]
    [MemberData(nameof(Engines.All), MemberType = typeof(Engines))]
    public async Task Two_tools_that_bear_the_name_of_each_other_in_the_other_language_cross_and_come_back(EngineKind kind)
    {
        var (project, step) = await ProjectAsync(kind, "Balance", "Jauge");
        using var facilitator = project.Facilitator;
        (await NameAsync(facilitator, project, "en", ("Balance", "Jauge"), ("Jauge", "Balance"))).Ok();

        (await ChangeAsync(facilitator, project, "en")).Ok();
        Assert.Equal(("Jauge, Balance", "Jauge"), await CitedAsync(facilitator, step));
        (await ChangeAsync(facilitator, project, "fr")).Ok();
        Assert.Equal(("Balance, Jauge", "Balance"), await CitedAsync(facilitator, step));
    }

    /// <summary>
    /// An English file whose sheet cites two tools translated alike into French, inserted into a French project (ADR 163,
    /// point 5): the preview names them and the name they would share, the
    /// insertion and the replacement keep them two under their own names and say it again, and nothing is said without the sheets.
    /// </summary>
    [Theory]
    [MemberData(nameof(Engines.All), MemberType = typeof(Engines))]
    public async Task Two_tools_of_an_inserted_file_that_would_share_a_name_are_said_by_the_preview_and_the_insertion_and_stay_two(EngineKind kind)
    {
        var project = await ApiProject.CreateAsync(await hosts.OfAsync(kind));
        using var facilitator = project.Facilitator;
        const string Content = """
            { "format": "topogenia", "version": "1.7",
              "project": { "name": "Readings", "language": "en", "tool_translations": [ { "name": "Scale", "translations": { "fr": "Balance" } },
                { "name": "Weighbridge", "translations": { "fr": "Balance" } }, { "name": "Spreadsheet", "translations": { "fr": "Tableur" } } ] },
              "map": { "lanes": [ { "id": "l1", "name": "Workshop" } ],
                "steps": [ { "id": "s1", "lane": "l1", "label": "Weigh", "sheet": { "tools": "Scale, Weighbridge, Spreadsheet" } } ] } }
            """;
        static string[] Shared(JsonElement reply) => [.. reply.GetProperty("shared_tools").EnumerateArray()
            .Select(shared => $"{shared.GetProperty("name").GetString()}: {string.Join(", ", shared.GetProperty("tools").EnumerateArray().Select(tool => tool.GetString()))}")];
        Task<string?> CitedInAsync(JsonElement reply) => CitedToolsAsync(facilitator, reply.GetProperty("ids")[0].GetGuid());
        async Task<int> VersionAsync() => (await project.MapAsync()).GetProperty("structure_version").GetInt32();
        var insert = $"/api/maps/{project.RootMapId}/insert-pmap";

        Assert.Equal(["Balance: Scale, Weighbridge"], Shared((await facilitator.PostAsync($"{insert}/preview", new { content = Content })).Ok()));

        var without = (await facilitator.PostAsync(insert, new { content = Content, lane_id = project.FirstLaneId, column = 0, with_sheets = false }, await VersionAsync())).Ok();
        Assert.Empty(Shared(without));

        var inserted = (await facilitator.PostAsync(insert, new { content = Content, lane_id = project.FirstLaneId, column = 1, with_sheets = true }, await VersionAsync())).Ok();
        Assert.Equal(["Balance: Scale, Weighbridge"], Shared(inserted));
        Assert.Equal("Scale, Weighbridge, Tableur", await CitedInAsync(inserted));

        var replaced = (await facilitator.PostAsync($"/api/steps/{without.GetProperty("id").GetGuid()}/replace-pmap", new { content = Content, with_sheets = true }, await VersionAsync())).Ok();
        Assert.Equal(["Balance: Scale, Weighbridge"], Shared(replaced));
        Assert.Equal("Scale, Weighbridge, Tableur", await CitedInAsync(replaced));
    }

    /// <summary>The tools the sheet of the one step of a map cites.</summary>
    private static async Task<string?> CitedToolsAsync(ApiClient client, Guid map)
    {
        var step = (await client.GetAsync($"/api/maps/{map}")).Ok().GetProperty("map").GetProperty("steps")[0].GetProperty("id").GetGuid();
        return (await client.GetAsync($"/api/steps/{step}/sheet")).Ok().GetProperty("content").GetProperty("tools").GetString();
    }
}
