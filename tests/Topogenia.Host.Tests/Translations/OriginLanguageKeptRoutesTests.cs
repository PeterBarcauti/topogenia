// OriginLanguageKeptRoutesTests.cs
// What keeps its language through the change of the language of origin, read by the routes after it (3.6, lot 13, tasks 13.12 to 13.14, ADR 161): a validated version, frozen, in every reply and every file its reader is given, and what was in the trash when the project changed.

using System.Text.Json;
using Topogenia.Host.Tests.Dissolutions;
using Topogenia.Host.Tests.Infrastructure;
using Topogenia.Host.Tests.Sheets;
using Topogenia.Persistence.Tests.Infrastructure;

namespace Topogenia.Host.Tests.Translations;

public sealed class OriginLanguageKeptRoutesTests(ApiHosts hosts) : IClassFixture<ApiHosts>
{
    /// <summary>The whole project translated into English, then English made its language of origin.</summary>
    private static async Task ToEnglishAsync(ApiClient client, Guid project)
    {
        await ProjectTranslations.TranslateAllAsync(client, project, "en");
        var version = (await client.GetAsync($"/api/projects/{project}")).Ok().GetProperty("version").GetInt32();
        Assert.Equal("en", (await client.PutAsync($"/api/projects/{project}/origin-language", new { language = "en" }, version)).Ok().GetProperty("source_language").GetString());
    }

    /// <summary>The purpose a person reads on the sheet of a step, and the language the reply says it is written in.</summary>
    private static async Task<(string? Purpose, string? Language)> ReadAsync(ApiClient client, Guid step)
    {
        var sheet = (await client.GetAsync($"/api/steps/{step}/sheet")).Ok();
        return (StepSheets.PurposeOf(sheet), sheet.GetProperty("language").GetString());
    }

    /// <summary>
    /// The draft goes to English with the project; the version a reader sees stays the French text that was validated,
    /// said to be French, on the sheet of the step, in the search as on the remainder once the step is dissolved.
    /// </summary>
    [Theory]
    [MemberData(nameof(Engines.All), MemberType = typeof(Engines))]
    public async Task A_validated_version_keeps_its_text_and_its_language_for_the_reader_while_the_draft_changes_its_own(EngineKind kind)
    {
        var row = await DetailedRow.CreateAsync(await ApiProject.CreateAsync(await hosts.OfAsync(kind)), "Relevé");
        var (project, step, url) = (row.Project, row.Macro, $"/api/steps/{row.Macro}/sheet");
        using var facilitator = project.Facilitator;
        using var reader = project.Reader;
        var saved = (await facilitator.PutAsync(url, StepSheets.Purpose("Relever les mesures"), StepSheets.NoRecord)).Ok();
        (await facilitator.PostAsync($"{url}/validate", null, StepSheets.VersionOf(saved))).Ok();
        Assert.Equal(("Relever les mesures", "fr"), await ReadAsync(reader, step));

        await ToEnglishAsync(facilitator, project.Id);

        var english = ProjectTranslations.Of("en", "Relever les mesures");
        Assert.Equal((english, "en"), await ReadAsync(facilitator, step));
        Assert.Equal(("Relever les mesures", "fr"), await ReadAsync(reader, step));

        async Task<(string? Text, string? Language)> FoundAsync(ApiClient client, string text)
        {
            var found = (await client.PostAsync($"/api/projects/{project.Id}/search", new { text })).Ok();
            var hit = found.GetProperty("maps").EnumerateArray().SelectMany(map => map.GetProperty("hits").EnumerateArray())
                .Single(hit => hit.GetProperty("kind").GetString() == "purpose");
            return (hit.GetProperty("text").GetString(), hit.GetProperty("language").GetString());
        }
        Assert.Equal((english, "en"), await FoundAsync(facilitator, "relever"));
        Assert.Equal(("Relever les mesures", "fr"), await FoundAsync(reader, "relever"));

        // The step dissolved, the sheet of its remainder follows the same rule for each of them.
        (await facilitator.PostAsync($"/api/steps/{step}/dissolve", null, await row.MacroVersionAsync())).Ok();
        async Task<(string? Purpose, string? Language)> RemainderAsync(ApiClient client)
        {
            var sheet = (await client.GetAsync($"/api/maps/{project.RootMapId}")).Ok().GetProperty("map").GetProperty("dissolution_sheet");
            return (StepSheets.PurposeOf(sheet), sheet.GetProperty("language").GetString());
        }
        Assert.Equal((english, "en"), await RemainderAsync(facilitator));
        Assert.Equal(("Relever les mesures", "fr"), await RemainderAsync(reader));
    }

    [Theory]
    [MemberData(nameof(Engines.All), MemberType = typeof(Engines))]
    public async Task A_sheet_validated_again_after_the_change_gives_the_reader_the_text_of_the_new_language(EngineKind kind)
    {
        var project = await ApiProject.CreateAsync(await hosts.OfAsync(kind));
        var step = await StepSheets.StepAsync(project, 0, "Mesurer");
        using var facilitator = project.Facilitator;
        using var reader = project.Reader;
        var saved = (await facilitator.PutAsync($"/api/steps/{step}/sheet", StepSheets.Purpose("Relever les mesures"), StepSheets.NoRecord)).Ok();
        (await facilitator.PostAsync($"/api/steps/{step}/sheet/validate", null, StepSheets.VersionOf(saved))).Ok();
        await ToEnglishAsync(facilitator, project.Id);

        var written = (await facilitator.PutAsync($"/api/steps/{step}/sheet", StepSheets.Purpose("Take every measure"), await StepSheets.ReadVersionAsync(facilitator, step))).Ok();
        (await facilitator.PostAsync($"/api/steps/{step}/sheet/validate", null, StepSheets.VersionOf(written))).Ok();

        Assert.Equal(("Take every measure", "en"), await ReadAsync(reader, step));
    }

    /// <summary>The purpose, the tools, the text and the tool of the first line of the sheet of the only step of a `.pmap`, with the language of the file.</summary>
    private static (string? File, string? Purpose, string? Tools, string? Line, string? Tool) SheetOf(string pmap)
    {
        var document = JsonDocument.Parse(pmap).RootElement;
        var sheet = Assert.Single(document.GetProperty("map").GetProperty("steps").EnumerateArray()).GetProperty("sheet");
        var line = Assert.Single(sheet.GetProperty("procedure").EnumerateArray());
        return (document.GetProperty("project").GetProperty("language").GetString(), sheet.GetProperty("purpose").GetString(), sheet.GetProperty("tools").GetString(),
            line.GetProperty("text").GetString(), line.GetProperty("tool").GetString());
    }

    /// <summary>What <see cref="SheetOf"/> reads of the sheet of <see cref="FrozenAsync"/> in a file written in the language of the project.</summary>
    private static readonly (string?, string?, string?, string?, string?) InEnglish =
        ("en", "en Relever les mesures", "en Tableur, en Balance", "en Noter la cote", "en Tableur");

    /// <summary>A new project whose only step has a sheet with two tools, validated in French; the project is English since.</summary>
    private static async Task<ApiProject> FrozenAsync(ApiHost host)
    {
        var project = await ApiProject.CreateAsync(host);
        var step = await StepSheets.StepAsync(project, 0, "Mesurer");
        using var facilitator = project.Facilitator;
        var body = new
        {
            fields = new { purpose = new { value = "Relever les mesures" }, tools = new { value = "Tableur, Balance" } },
            procedure = new[] { new { text = "Noter la cote", tool = "Tableur" } },
        };
        var saved = (await facilitator.PutAsync($"/api/steps/{step}/sheet", body, StepSheets.NoRecord)).Ok();
        (await facilitator.PostAsync($"/api/steps/{step}/sheet/validate", null, StepSheets.VersionOf(saved))).Ok();
        await ToEnglishAsync(facilitator, project.Id);
        return project;
    }

    /// <summary>
    /// A file `.pmap` has one language, the one of its project. After the change, every one the reader is given holds the
    /// whole frozen sheet in it, its tools included: the copy of the project, the copy of the map, the source of the
    /// sheets as PDF, the one of the view and the one of the file BPMN. The French names of the tools come beside, once each.
    /// </summary>
    [Theory]
    [MemberData(nameof(Engines.All), MemberType = typeof(Engines))]
    public async Task Every_file_the_reader_is_given_holds_the_whole_frozen_sheet_in_the_language_of_the_project(EngineKind kind)
    {
        var project = await FrozenAsync(await hosts.OfAsync(kind));
        using var reader = project.Reader;

        var map = $"maps/{project.RootMapId}/pmap";
        foreach (var url in new[] { $"projects/{project.Id}/pmap?with_sheets=true", map, $"{map}?purpose=pdf", $"{map}?purpose=view", $"{map}?purpose=bpmn" })
        {
            var file = await reader.GetAsync($"/api/{url}");
            Assert.Equal((url, 200), (url, file.Status));
            Assert.Equal((url, InEnglish), (url, SheetOf(file.Body)));
        }
        var names = JsonDocument.Parse((await reader.GetAsync($"/api/projects/{project.Id}/pmap?with_sheets=true")).Body).RootElement.GetProperty("project").GetProperty("tool_translations");
        Assert.Equal([("en Balance", "Balance"), ("en Tableur", "Tableur")],
            names.EnumerateArray().Select(name => (name.GetProperty("name").GetString(), name.GetProperty("translations").GetProperty("fr").GetString())));
    }

    /// <summary>
    /// The schema of the project and the map open, which the assistant is sent for the reader, say they are English too and
    /// hold the frozen sheet in English, without any addition of the 1.7: no translation beside a text of the sheet.
    /// </summary>
    [Theory]
    [MemberData(nameof(Engines.All), MemberType = typeof(Engines))]
    public async Task What_the_assistant_is_sent_for_the_reader_holds_the_frozen_sheet_in_the_language_of_the_project(EngineKind kind)
    {
        var host = await hosts.OfAsync(kind);
        var project = await FrozenAsync(host);
        using var reader = project.Reader;
        using var admin = host.As(Logins.Admin);
        var settings = (await admin.GetAsync("/api/admin/assistant")).Ok().GetProperty("version").GetInt32();
        (await admin.PutAsync("/api/admin/assistant", new { connector = "copy_paste", allowed_classifications = new[] { "internal" } }, settings)).Ok();
        var prompt = (await reader.PostAsync($"/api/maps/{project.RootMapId}/assistant/prompt", new
        {
            intent = "ask", request = "Que fait cette carte ?", selection = Array.Empty<string>(), history = Array.Empty<object>(),
        })).Ok().GetProperty("prompt").GetString()!;
        var open = prompt[(prompt.IndexOf('>', prompt.IndexOf("<map name=", StringComparison.Ordinal)) + 1)..prompt.IndexOf("</map>", StringComparison.Ordinal)];
        Assert.Equal(InEnglish, SheetOf(open));
        Assert.Equal(2, prompt.Split("\"en Noter la cote\"").Length - 1);
        Assert.DoesNotContain("\"Noter la cote\"", prompt, StringComparison.Ordinal);
        Assert.DoesNotContain("_translations\"", open, StringComparison.Ordinal);
    }

    /// <summary>
    /// A document of a dissolved step is in the trash with its step until it is given to another one. The change of the
    /// language of origin neither asks its translation nor exchanges it; given to a live step after the change, it comes
    /// back in its own language, a text to translate into the new one. The undo gives nothing back (the change empties
    /// the stacks, OriginLanguageRoutesTests): the remainder is the one way out of the trash of a map after a change.
    /// </summary>
    [Theory]
    [MemberData(nameof(Engines.All), MemberType = typeof(Engines))]
    public async Task What_comes_back_from_the_trash_after_the_change_keeps_its_language(EngineKind kind)
    {
        var row = await DetailedRow.CreateAsync(await ApiProject.CreateAsync(await hosts.OfAsync(kind)), "Relevé");
        var (project, document) = (row.Project, row.Documents[0]);
        using var facilitator = project.Facilitator;
        var frame = (await facilitator.PostAsync($"/api/steps/{row.Macro}/dissolve", null, await row.MacroVersionAsync())).Ok().GetProperty("id").GetGuid();

        await ToEnglishAsync(facilitator, project.Id);
        (await facilitator.PostAsync($"/api/dissolutions/{frame}/assign", new { kind = "document", object_id = document, step_id = row.First })).Ok();

        var step = (await facilitator.GetAsync($"/api/maps/{project.RootMapId}")).Ok().GetProperty("map").GetProperty("steps").EnumerateArray()
            .Single(step => step.GetProperty("id").GetGuid() == row.First);
        Assert.Equal("en", step.GetProperty("source_language").GetString());
        var marker = Assert.Single(step.GetProperty("markers").GetProperty("documents").EnumerateArray());
        Assert.Equal(("Relevé", "fr"), (marker.GetProperty("name").GetString(), marker.GetProperty("language").GetString()));
        var missing = Assert.Single((await facilitator.GetAsync($"/api/projects/{project.Id}/translations?scope=missing&languages=en")).Ok().GetProperty("texts").EnumerateArray());
        Assert.Equal(("document", "Relevé", "fr"), (missing.GetProperty("type").GetString(), missing.GetProperty("original").GetString(), missing.GetProperty("language").GetString()));
    }
}
