// NoteFilingRoutesTests.cs
// A note filed into the sheet of its step through its route (3.6, lot 13, task 13.11): the note and a sheet validated and translated given back together by one undo, taken again by one redo, on a real base.

using System.Text.Json;
using Topogenia.Host.Tests.Infrastructure;
using Topogenia.Host.Tests.Sheets;
using Topogenia.Persistence.Tests.Infrastructure;

namespace Topogenia.Host.Tests.Notes;

public sealed class NoteFilingRoutesTests(ApiHosts hosts) : IClassFixture<ApiHosts>
{
    private static object Sheet(string? freeText) => new
    {
        fields = new { purpose = new { value = "Savoir qui entre" }, tools = new { value = "Registre, Badge" } },
        procedure = new object[] { new { text = "Saluer", tool = "Badge" }, new { text = "Noter le nom", tool = "Registre" } },
        free_text = freeText,
    };

    private static async Task<JsonElement> SheetAsync(ApiClient caller, Guid step) => (await caller.GetAsync($"/api/steps/{step}/sheet")).Ok();

    [Theory]
    [MemberData(nameof(Engines.All), MemberType = typeof(Engines))]
    public async Task One_undo_gives_back_the_note_and_the_validated_translated_sheet_and_one_redo_files_it_again(EngineKind kind)
    {
        var project = await ApiProject.CreateAsync(await hosts.OfAsync(kind));
        var step = await StepSheets.StepAsync(project, 0, "Accueillir");
        using var facilitator = project.Facilitator;
        using var reader = project.Reader;
        (await facilitator.PutAsync($"/api/steps/{step}/sheet", Sheet("À l’entrée."), 0)).Ok();
        await ProjectTranslations.TranslateAllAsync(facilitator, project.Id, "en");
        (await facilitator.PostAsync($"/api/steps/{step}/sheet/validate", null, await StepSheets.ReadVersionAsync(facilitator, step))).Ok();
        var note = await project.AddNoteAsync(facilitator, "Ne pas oublier le badge.", step);
        var (sheetBefore, readBefore) = (await SheetAsync(facilitator, step), await SheetAsync(reader, step));
        var tools = await ToolsAsync(facilitator, project);
        var logged = await project.LoggedAsync();

        var reply = (await facilitator.PostAsync($"/api/notes/{note}/file-into-sheet", null, await project.NoteVersionAsync(note))).Ok();
        Assert.Equal(logged + 1, await project.LoggedAsync());
        Assert.Equal(JsonValueKind.String, reply.GetProperty("operation_id").ValueKind);
        Assert.Empty(await project.NotesAsync(facilitator));
        var filed = await SheetAsync(facilitator, step);
        Assert.Equal("À l’entrée.\n\nNe pas oublier le badge.", filed.GetProperty("content").GetProperty("free_text").GetString());
        Assert.Equal("draft", filed.GetProperty("status").GetString());
        Assert.Equal(["Saluer", "Noter le nom"], filed.GetProperty("content").GetProperty("procedure").EnumerateArray().Select(line => line.GetProperty("text").GetString()));
        // The names of tools of the project and their translations stay: the sheets were loaded.
        Assert.Equal(tools, await ToolsAsync(facilitator, project));
        // The reader keeps the validated version with its translations as he read them.
        Assert.Equal(readBefore.GetRawText(), (await SheetAsync(reader, step)).GetRawText());

        Assert.Equal("ranger_note", (await facilitator.PostAsync($"/api/maps/{project.RootMapId}/undo")).Ok().GetProperty("code").GetString());
        Assert.Equal([note], (await project.NotesAsync(facilitator)).Select(found => found.GetProperty("id").GetGuid()));
        var back = await SheetAsync(facilitator, step);
        Assert.Equal(sheetBefore.GetProperty("status").GetString(), back.GetProperty("status").GetString());
        Assert.Equal(sheetBefore.GetProperty("content").GetRawText(), back.GetProperty("content").GetRawText());
        Assert.Equal(sheetBefore.GetProperty("translations").GetRawText(), back.GetProperty("translations").GetRawText());
        Assert.Equal(readBefore.GetRawText(), (await SheetAsync(reader, step)).GetRawText());

        Assert.Equal("ranger_note", (await facilitator.PostAsync($"/api/maps/{project.RootMapId}/redo")).Ok().GetProperty("code").GetString());
        Assert.Empty(await project.NotesAsync(facilitator));
        Assert.Equal(filed.GetProperty("content").GetRawText(), (await SheetAsync(facilitator, step)).GetProperty("content").GetRawText());
        Assert.Equal(readBefore.GetRawText(), (await SheetAsync(reader, step)).GetRawText());
    }

    private static async Task<IReadOnlyList<string>> ToolsAsync(ApiClient facilitator, ApiProject project) =>
        [.. (await facilitator.GetAsync($"/api/projects/{project.Id}/translations?scope=all&languages=en")).Ok().GetProperty("texts").EnumerateArray()
            .Where(text => text.GetProperty("type").GetString() == "tool").Select(text => text.GetRawText())];

    [Theory]
    [MemberData(nameof(Engines.All), MemberType = typeof(Engines))]
    public async Task What_cannot_be_filed_is_refused_and_the_note_stays(EngineKind kind)
    {
        var project = await ApiProject.CreateAsync(await hosts.OfAsync(kind));
        var step = await StepSheets.StepAsync(project, 0, "Accueillir");
        var start = await StepSheets.StepAsync(project, 1, "Début", "start");
        using var facilitator = project.Facilitator;
        using var contributor = project.Contributor;
        var header = await project.AddNoteAsync(facilitator, "En-tête");
        var onStart = await project.AddNoteAsync(facilitator, "Sur le début", start);
        var onStep = await project.AddNoteAsync(contributor, "Sur l’étape", step);
        (await facilitator.PutAsync($"/api/steps/{step}/sheet", Sheet(new string('a', 19_995)), 0)).Ok();

        async Task<ApiResponse> FileAsync(ApiClient caller, Guid note) => await caller.PostAsync($"/api/notes/{note}/file-into-sheet", null, await project.NoteVersionAsync(note));
        (await FileAsync(contributor, onStep)).Refused(403, "ACCES_REFUSE");
        Assert.Equal("anchor", (await FileAsync(facilitator, header)).Refused(400, "VALEUR_INVALIDE").GetProperty("field").GetString());
        Assert.Equal("ETAPE_SANS_CONTENU", (await FileAsync(facilitator, onStart)).Json.GetProperty("code").GetString());
        Assert.Equal("TEXTE_TROP_LONG", (await FileAsync(facilitator, onStep)).Json.GetProperty("code").GetString());
        (await facilitator.PostAsync($"/api/notes/{onStep}/file-into-sheet", null, 9)).Refused(409, "CONFLIT_VERSION");
        Assert.Equal(3, (await project.NotesAsync(facilitator)).Length);
    }
}
