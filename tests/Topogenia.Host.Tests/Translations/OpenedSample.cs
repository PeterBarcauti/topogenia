// OpenedSample.cs
// The sample project of the application opened by the administrator, for the tests of the translation path: written by the routes a person has, its steps read by the end of their code.

using System.Text.Json;
using Topogenia.Host.Tests.Infrastructure;

namespace Topogenia.Host.Tests.Translations;

/// <summary>The sample `conges.topogenia` imported: in French, wholly translated into English, without a note nor a comment of presentation.</summary>
internal sealed class OpenedSample : IDisposable
{
    private OpenedSample(ApiClient client, JsonElement project)
    {
        Client = client;
        Id = project.GetProperty("id").GetGuid();
        MapId = project.GetProperty("root_map_id").GetGuid();
    }

    public ApiClient Client { get; }

    public Guid Id { get; }

    public Guid MapId { get; }

    public static async Task<OpenedSample> OpenAsync(ApiHost host)
    {
        var client = host.As(Logins.Admin);
        var package = await File.ReadAllBytesAsync(RepositoryPaths.Of("samples", "conges.topogenia"), TestContext.Current.CancellationToken);
        return new OpenedSample(client, (await client.SendAsync(HttpMethod.Post, $"/api/projects/import?with_members=false&code={ApiProject.NewCode()}", package, null)).Ok(201));
    }

    public async Task<JsonElement> MapAsync() => (await Client.GetAsync($"/api/maps/{MapId}")).Ok().GetProperty("map");

    /// <summary>A step of the root map by the end of its code (`E002`).</summary>
    public async Task<JsonElement> StepAsync(string code) => StepIn(await MapAsync(), code);

    public async Task<Guid> StepIdAsync(string code) => (await StepAsync(code)).GetProperty("id").GetGuid();

    public static JsonElement StepIn(JsonElement map, string code) =>
        map.GetProperty("steps").EnumerateArray().Single(step => step.GetProperty("code").GetString()!.EndsWith(code, StringComparison.Ordinal));

    /// <summary>The flow from a step to another, by the ends of their codes.</summary>
    public static JsonElement FlowIn(JsonElement map, string source, string target)
    {
        var (from, to) = (StepIn(map, source).GetProperty("id").GetGuid(), StepIn(map, target).GetProperty("id").GetGuid());
        return map.GetProperty("flows").EnumerateArray().Single(flow => flow.GetProperty("source_step_id").GetGuid() == from && flow.GetProperty("target_step_id").GetGuid() == to);
    }

    public async Task RenameAsync(string code, string label)
    {
        var step = await StepAsync(code);
        (await Client.PatchAsync($"/api/steps/{step.GetProperty("id").GetGuid()}", new { label }, step.GetProperty("version").GetInt32())).Ok();
    }

    /// <summary>« Traduire… » on a step: a translation typed by hand.</summary>
    public async Task TranslateAsync(string code, string language, string text)
    {
        var step = await StepAsync(code);
        (await Client.PutAsync($"/api/steps/{step.GetProperty("id").GetGuid()}/translations",
            new { translations = new Dictionary<string, string> { [language] = text } }, step.GetProperty("version").GetInt32())).Ok();
    }

    /// <summary>Saves a sheet with its free text alone; the identifier of the sheet.</summary>
    public async Task<Guid> SaveFreeTextAsync(Guid step, string text)
    {
        var url = $"/api/steps/{step}/sheet";
        var version = (await Client.GetAsync(url)).Ok().GetProperty("version");
        return (await Client.PutAsync(url, new { free_text = text }, version.ValueKind == JsonValueKind.Number ? version.GetInt32() : 0)).Ok().GetProperty("sheet_id").GetGuid();
    }

    /// <summary>The free text of a sheet translated into English by hand.</summary>
    public async Task TranslateFreeTextAsync(Guid step, string text)
    {
        var sheet = (await Client.GetAsync($"/api/steps/{step}/sheet")).Ok();
        (await Client.PutAsync($"/api/projects/{Id}/translations/sheet/{sheet.GetProperty("sheet_id").GetGuid()}",
            new { field = "free_text", translations = new Dictionary<string, string> { ["en"] = text } }, sheet.GetProperty("version").GetInt32())).Ok();
    }

    /// <summary>A note put on a step, then filed into its sheet: its text goes to the end of the free text of the sheet.</summary>
    public async Task FileNoteAsync(Guid step, string text)
    {
        (await Client.PostAsync($"/api/maps/{MapId}/notes", new { text, step_id = step })).Ok();
        var note = (await Client.GetAsync($"/api/maps/{MapId}/notes")).Ok().EnumerateArray().Single(note => note.GetProperty("text").GetString() == text);
        (await Client.PostAsync($"/api/notes/{note.GetProperty("id").GetGuid()}/file-into-sheet", null, note.GetProperty("version").GetInt32())).Ok();
    }

    /// <summary>One row of a workbook brought back.</summary>
    public async Task<JsonElement> ImportAsync(string scope, string type, Guid id, string field, string original, string language, string text) =>
        (await Client.PutAsync($"/api/projects/{Id}/translations", new
        {
            scope, rows = new[] { new { line = 2, type, id, field, original, translations = new Dictionary<string, string> { [language] = text } } },
        })).Ok();

    /// <summary>What a workbook of the whole project says of a text: `original | language = text source stale`, its languages in order.</summary>
    public async Task<string> TextAsync(Guid id, string field)
    {
        var list = (await Client.GetAsync($"/api/projects/{Id}/translations?scope=all")).Ok().GetProperty("texts").EnumerateArray();
        var text = list.Single(text => text.GetProperty("id").GetGuid() == id && text.GetProperty("field").GetString() == field);
        var stale = text.GetProperty("stale").EnumerateArray().Select(language => language.GetString()).ToHashSet();
        return string.Join(" | ", text.GetProperty("translations").EnumerateObject().OrderBy(pair => pair.Name, StringComparer.Ordinal)
            .Select(pair => $"{pair.Name} = {pair.Value.GetString()} {text.GetProperty("sources").GetProperty(pair.Name).GetString()}{(stale.Contains(pair.Name) ? " stale" : string.Empty)}")
            .Prepend(text.GetProperty("original").GetString()));
    }

    public async Task<string> LabelAsync(string code) => await TextAsync(await StepIdAsync(code), "label");

    /// <summary>The project made to speak another language, `PUT /api/projects/{id}/origin-language`.</summary>
    public async Task<ApiResponse> SpeakAsync(string language) => await Client.PutAsync($"/api/projects/{Id}/origin-language", new { language },
        (await Client.GetAsync($"/api/projects/{Id}")).Ok().GetProperty("version").GetInt32());

    /// <summary>Ctrl+Z or Ctrl+Y on the root map, then the operations left to undo and to redo.</summary>
    public async Task<(int Undo, int Redo)> ReplayAsync(string which)
    {
        (await Client.PostAsync($"/api/maps/{MapId}/{which}")).Ok();
        var history = (await Client.GetAsync($"/api/maps/{MapId}")).Ok().GetProperty("history");
        return (history.GetProperty("undo").GetArrayLength(), history.GetProperty("redo").GetArrayLength());
    }

    public void Dispose() => Client.Dispose();
}
