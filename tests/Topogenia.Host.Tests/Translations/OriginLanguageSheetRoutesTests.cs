// OriginLanguageSheetRoutesTests.cs
// The whole gesture of the lot 13 on a sheet through the host (tasks 13.12 to 13.14): a sheet wholly translated (purpose, free text, operation, names of tools) follows the change of the language of origin of its project and comes back as it was written, nothing lost, nothing left to translate and each witness « to review » kept.

using System.Text.Json;
using Topogenia.Host.Tests.Infrastructure;
using Topogenia.Host.Tests.Sheets;
using Topogenia.Persistence.Tests.Infrastructure;

namespace Topogenia.Host.Tests.Translations;

public sealed class OriginLanguageSheetRoutesTests(ApiHosts hosts) : IClassFixture<ApiHosts>
{
    private static async Task<ApiResponse> ChangeAsync(ApiClient client, Guid project, string language) =>
        await client.PutAsync($"/api/projects/{project}/origin-language", new { language },
            (await client.GetAsync($"/api/projects/{project}")).Ok().GetProperty("version").GetInt32());

    /// <summary>The texts of the project that lack a translation into the language, as the workbook lists them.</summary>
    private static async Task<List<JsonElement>> MissingAsync(ApiClient client, Guid project, string language) =>
        [.. (await client.GetAsync($"/api/projects/{project}/translations?scope=missing&languages={language}")).Ok().GetProperty("texts").EnumerateArray()];

    /// <summary>Every text that lacks a translation takes one, each row naming its field as the workbook of the 3.6 does.</summary>
    private static async Task<int> TranslateAllAsync(ApiClient client, Guid project, string language)
    {
        var rows = (await MissingAsync(client, project, language)).Select((text, index) => new Dictionary<string, object?>
        {
            ["line"] = index + 2, ["type"] = text.GetProperty("type").GetString(), ["id"] = text.GetProperty("id").GetGuid(),
            ["field"] = text.TryGetProperty("field", out var field) ? field.GetString() : null, ["original"] = text.GetProperty("original").GetString(),
            ["translations"] = new Dictionary<string, string> { [language] = ProjectTranslations.Of(language, text.GetProperty("original").GetString()!) },
        }).ToList();
        var outcome = (await client.PutAsync($"/api/projects/{project}/translations", new { scope = "missing", rows })).Ok();
        Assert.Empty(outcome.GetProperty("ignored").EnumerateArray());
        return outcome.GetProperty("written").GetInt32();
    }

    private static (string? Purpose, string? Tools, string? FreeText, string? Operation, string? Tool) Texts(JsonElement sheet)
    {
        var content = sheet.GetProperty("content");
        var operation = content.GetProperty("procedure")[0];
        return (content.GetProperty("purpose").GetString(), content.GetProperty("tools").GetString(), content.GetProperty("free_text").GetString(),
            operation.GetProperty("text").GetString(), operation.GetProperty("tool").GetString());
    }

    /// <summary>The sheet of these tests saved as a person does: its purpose, two names of tools, an operation that cites one, a free text.</summary>
    private static async Task SaveAsync(ApiClient client, string url, string purpose) => (await client.PutAsync(url, new
    {
        fields = new { purpose = new { value = purpose }, tools = new { value = "Tableur, Balance" } },
        procedure = new[] { new { text = "Noter la cote", tool = "Tableur", nature = "re_enter" } },
        free_text = "Voir le classeur",
    }, StepSheets.ReadVersionOf((await client.GetAsync(url)).Ok()))).Ok();

    /// <summary>Every text of the project with its translations, their sources and the languages « to review », as the workbook gives them.</summary>
    private static async Task<List<JsonElement>> TextsAsync(ApiClient client, Guid project) =>
        [.. (await client.GetAsync($"/api/projects/{project}/translations?scope=all")).Ok().GetProperty("texts").EnumerateArray()];

    /// <summary>The texts that bear a witness « to review », each with its original and the languages of the witness.</summary>
    private static IEnumerable<(string? Original, string Languages)> ToReview(IEnumerable<JsonElement> texts) => texts
        .Select(text => (text.GetProperty("original").GetString(), string.Join(' ', text.GetProperty("stale").EnumerateArray().Select(language => language.GetString()))))
        .Where(text => text.Item2.Length > 0);

    [Theory]
    [MemberData(nameof(Engines.All), MemberType = typeof(Engines))]
    public async Task A_sheet_wholly_translated_follows_the_change_of_the_language_of_origin_and_comes_back_as_it_was_written(EngineKind kind)
    {
        var project = await ApiProject.CreateAsync(await hosts.OfAsync(kind));
        using var facilitator = project.Facilitator;
        var url = $"/api/steps/{await StepSheets.StepAsync(project, 0, "Mesurer")}/sheet";
        await SaveAsync(facilitator, url, "Relever les mesures");
        var written = ("Relever les mesures", "Tableur, Balance", "Voir le classeur", "Noter la cote", "Tableur");
        Assert.Equal(written, Texts((await facilitator.GetAsync(url)).Ok()));

        // The catalogue lists every text of the sheet, and each name of tool once (13.12, 13.13).
        var missing = await MissingAsync(facilitator, project.Id, "en");
        Assert.Equal(["Balance", "Tableur"], missing.Where(text => text.GetProperty("type").GetString() == "tool").Select(text => text.GetProperty("original").GetString()).Order());
        Assert.Equal(3, missing.Count(text => text.GetProperty("type").GetString() is "sheet" or "operation"));
        Assert.Equal(missing.Count, await TranslateAllAsync(facilitator, project.Id, "en"));
        Assert.Empty(await MissingAsync(facilitator, project.Id, "en"));

        // The change (13.14): each text of the sheet exchanged with its translation, the tools under their English names.
        Assert.Equal("en", (await ChangeAsync(facilitator, project.Id, "en")).Ok().GetProperty("source_language").GetString());
        string En(string text) => ProjectTranslations.Of("en", text);
        Assert.Equal((En("Relever les mesures"), $"{En("Tableur")}, {En("Balance")}", En("Voir le classeur"), En("Noter la cote"), En("Tableur")),
            Texts((await facilitator.GetAsync(url)).Ok()));
        Assert.Empty(await MissingAsync(facilitator, project.Id, "fr"));

        // The way back: the sheet as it was written, nothing lost, nothing left to translate in either language.
        Assert.Equal("fr", (await ChangeAsync(facilitator, project.Id, "fr")).Ok().GetProperty("source_language").GetString());
        Assert.Equal(written, Texts((await facilitator.GetAsync(url)).Ok()));
        Assert.Empty(await MissingAsync(facilitator, project.Id, "en"));
    }

    /// <summary>
    /// The same sheet in a project opened from a file, whose translations are typed: the ones a new text leaves
    /// « to review », where those of the workbook, automatic, go with the former text.
    /// </summary>
    private const string Typed = """
        {
          "format": "topogenia", "version": "1.7", "project": { "name": "Relevés", "language": "fr" },
          "map": {
            "lanes": [ { "id": "c1", "name": "Atelier" } ],
            "steps": [ { "id": "e1", "lane": "c1", "label": "Mesurer", "sheet": {
              "purpose": "Relever les mesures", "purpose_translations": { "en": "Take the measures", "ja": "測定値を記録する" }, "tools": "Tableur, Balance",
              "procedure": [ { "id": "o1", "text": "Noter la cote", "tool": "Tableur", "nature": "re_enter", "translations": { "en": "Note the dimension", "ja": "寸法を記入する" } } ],
              "free_text": "Voir le classeur", "free_text_translations": { "en": "See the binder", "ja": "ファイルを参照" } } } ],
            "flows": []
          }
        }
        """;

    /// <summary>What a text holds, without the source of its translations: an exchange keeps the former text as a text typed.</summary>
    private static string Held(JsonElement text) => string.Join('|', new[] { "type", "id", "field", "language", "original", "translations", "stale" }.Select(name => text.GetProperty(name).GetRawText()));

    /// <summary>
    /// A sheet wholly translated into two languages, then its purpose written again: both translations of the purpose are
    /// « to review ». The change exchanges the text with one of them and confirms nothing: the former text takes its
    /// witness, the other language keeps its own; the way back gives every text back, witnesses included.
    /// </summary>
    [Theory]
    [MemberData(nameof(Engines.All), MemberType = typeof(Engines))]
    public async Task A_translation_to_review_keeps_its_witness_through_the_change_of_the_language_of_origin_and_back(EngineKind kind)
    {
        var project = await ApiProject.CreateAsync(await hosts.OfAsync(kind));
        using var admin = project.Admin;
        var opened = (await admin.PostAsync("/api/projects/import-pmap", new { content = Typed, code = ApiProject.NewCode() })).Ok(201);
        var (id, map) = (opened.GetProperty("id").GetGuid(), opened.GetProperty("root_map_id").GetGuid());
        var step = (await admin.GetAsync($"/api/maps/{map}")).Ok().GetProperty("map").GetProperty("steps")[0].GetProperty("id").GetGuid();
        var url = $"/api/steps/{step}/sheet";
        foreach (var language in new[] { "en", "ja" })
            Assert.True(await TranslateAllAsync(admin, id, language) > 0);
        Assert.Empty(ToReview(await TextsAsync(admin, id)));

        await SaveAsync(admin, url, "Relever toutes les mesures");
        var before = await TextsAsync(admin, id);
        Assert.Equal([("Relever toutes les mesures", "en ja")], ToReview(before));

        Assert.Equal("en", (await ChangeAsync(admin, id, "en")).Ok().GetProperty("source_language").GetString());
        Assert.Equal([("Take the measures", "fr ja")], ToReview(await TextsAsync(admin, id)));

        Assert.Equal("fr", (await ChangeAsync(admin, id, "fr")).Ok().GetProperty("source_language").GetString());
        Assert.Equal(("Relever toutes les mesures", "Tableur, Balance", "Voir le classeur", "Noter la cote", "Tableur"), Texts((await admin.GetAsync(url)).Ok()));
        Assert.Equal(before.Select(Held), (await TextsAsync(admin, id)).Select(Held));
    }
}
