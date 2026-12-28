// TranslatedSearchRoutesTests.cs
// The search of the texts the 3.6 translates, on a real database (lot 13, cadrage 3.14): a Japanese word of a sheet, of its tool, of a note and of the description of the project; the draft of a sheet and its translations never found by a reader, in no count.

using Topogenia.Host.Tests.Infrastructure;
using Topogenia.Host.Tests.Sheets;
using Topogenia.Host.Tests.Steps;
using Topogenia.Persistence.Tests.Infrastructure;

namespace Topogenia.Host.Tests.Search;

public sealed class TranslatedSearchRoutesTests(ApiHosts hosts) : IClassFixture<ApiHosts>
{
    private static async Task<(string? Kind, string? Text, string? Language)[]> FoundAsync(ApiClient caller, ApiProject project, string text)
    {
        var view = (await caller.PostAsync($"/api/projects/{project.Id}/search", new { text, language = "ja" })).Ok();
        var hits = view.GetProperty("maps").EnumerateArray().SelectMany(map => map.GetProperty("hits").EnumerateArray()).ToArray();
        Assert.Equal(view.GetProperty("total").GetInt32(), hits.Length);
        return [.. hits.Select(hit => (hit.GetProperty("kind").GetString(), hit.GetProperty("text").GetString(), hit.GetProperty("language").GetString()))];
    }

    [Theory]
    [MemberData(nameof(Engines.All), MemberType = typeof(Engines))]
    public async Task A_japanese_word_of_a_validated_sheet_of_a_tool_and_of_a_note_is_found_and_never_the_one_of_a_draft(EngineKind kind)
    {
        var project = await ApiProject.CreateAsync(await hosts.OfAsync(kind));
        using var facilitator = project.Facilitator;
        using var reader = project.Reader;
        var step = (await project.AddStepAsync(0, "Mesurer")).Id;
        (await facilitator.PutAsync($"/api/steps/{step}/sheet",
            new { fields = new { actor = new { value = "Équipe du matin" }, purpose = new { value = "Relever la cote" }, tools = new { value = "Balance" } } }, 0)).Ok();
        var sheet = (await facilitator.GetAsync($"/api/steps/{step}/sheet")).Ok();
        var id = sheet.GetProperty("sheet_id").GetGuid();
        await TranslateAsync("sheet", id, StepSheets.VersionOf(sheet), "purpose", "寸法を読む");
        await TranslateAsync("sheet", id, StepSheets.VersionOf(sheet), "actor", "朝の班");
        var tool = sheet.GetProperty("cited_tools")[0];
        await TranslateAsync("tool", tool.GetProperty("id").GetGuid(), tool.GetProperty("version").GetInt32(), null, "天秤");
        var note = await project.AddNoteAsync(facilitator, "Voir la légende", stepId: step);
        await TranslateAsync("note", note, await project.NoteVersionAsync(note), null, "凡例を見る");

        // The draft: found by the facilitator, silent for the reader, whose total says nothing either.
        Assert.Equal([("purpose", "寸法を読む", "ja")], await FoundAsync(facilitator, project, "寸法"));
        foreach (var word in new[] { "寸法", "朝の班", "天秤", "cote", "Balance" })
            Assert.Empty(await FoundAsync(reader, project, word));
        Assert.Equal([("note", "凡例を見る", "ja")], await FoundAsync(reader, project, "凡例"));

        (await facilitator.PostAsync($"/api/steps/{step}/sheet/validate", null, await StepSheets.ReadVersionAsync(facilitator, step))).Ok();
        // The draft moves on, and its translation: the reader finds what he reads, the version and its own translation.
        var draft = (await facilitator.PutAsync($"/api/steps/{step}/sheet", StepSheets.Purpose("Relever la cote deux fois"), await StepSheets.ReadVersionAsync(facilitator, step))).Ok();
        await TranslateAsync("sheet", id, StepSheets.VersionOf(draft), "purpose", "新しい寸法");
        Assert.Equal([("purpose", "新しい寸法", "ja")], await FoundAsync(facilitator, project, "寸法"));
        Assert.Equal([("purpose", "寸法を読む", "ja")], await FoundAsync(reader, project, "寸法"));
        Assert.Equal([("actor", "朝の班", "ja")], await FoundAsync(reader, project, "朝の班"));
        Assert.Equal([("tool", "天秤", "ja")], await FoundAsync(reader, project, "天秤"));
        Assert.Equal([("purpose", "Relever la cote", "fr")], await FoundAsync(reader, project, "cote"));

        // The version read is the one of what bears the text: the sheet, the tool or the note (ADR 045).
        async Task TranslateAsync(string type, Guid target, int version, string? field, string text) =>
            (await facilitator.PutAsync($"/api/projects/{project.Id}/translations/{type}/{target}", new { field, translations = new { ja = text } }, version)).Ok();
    }
}
