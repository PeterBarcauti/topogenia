// PrivateDraftRoutesTests.cs
// What a draft started after a validated version never shows to who does not fill the sheet, through the files and the prompts a reader may ask (3.6, lot 13, review of the host tests, rank 1): its texts, their translations, its language, and the names of tools it alone cites.

using System.Text.Json;
using Topogenia.Host.Tests.Api;
using Topogenia.Host.Tests.Infrastructure;
using Topogenia.Persistence.Tests.Infrastructure;

namespace Topogenia.Host.Tests.Sheets;

/// <summary>
/// The rule is one (SheetVisibility, SheetTranslations); what is proved here is that each route gives it the person who
/// asks: the copies .pmap of the project and of the map (ADR 163, point 2), the list of the names of tools of the file,
/// which belong to the project and would tell the one a draft alone cites (cadrage 2.5, Q3), the prompt of a question on
/// the map, and the one that sorts the notes of a sheet, refused to who does not fill it (ADR 143, point 4).
/// </summary>
public sealed class PrivateDraftRoutesTests(ApiHosts hosts) : IClassFixture<ApiHosts>
{
    /// <summary>In every text of the draft and in the tool it alone cites; in none of the validated version.</summary>
    private const string Private = "Unshown";

    /// <summary>
    /// A sheet validated in French and translated, its project taken to English, then a draft in English that rewrites it,
    /// cites one more tool, and is translated into French. The one who does not fill it reads the version, French.
    /// </summary>
    private async Task<(ApiProject Project, Guid Step)> DraftedAsync(EngineKind kind)
    {
        var host = await hosts.OfAsync(kind);
        using (var admin = host.As(Logins.Admin))
        {
            var version = (await admin.GetAsync("/api/admin/assistant")).Ok().GetProperty("version").GetInt32();
            (await admin.PutAsync("/api/admin/assistant", new { connector = "copy_paste", secret = (string?)null, model = (string?)null, region = (string?)null,
                allowed_classifications = new[] { "internal" } }, version)).Ok();
        }
        var project = await ApiProject.CreateAsync(host);
        using var facilitator = project.Facilitator;
        var step = await StepSheets.StepAsync(project, 0, "Mesurer");
        await SaveAsync(facilitator, step, "Relever les mesures", "Jauge", "Noter la cote", "Voir le classeur");
        (await facilitator.PostAsync($"/api/steps/{step}/sheet/validate", null, await StepSheets.ReadVersionAsync(facilitator, step))).Ok();
        Assert.True(await ProjectTranslations.TranslateAllAsync(facilitator, project.Id, "en") > 0);
        (await facilitator.PutAsync($"/api/projects/{project.Id}/origin-language", new { language = "en" }, await project.ProjectVersionAsync())).Ok();
        await SaveAsync(facilitator, step, $"{Private} purpose", $"en Jauge, {Private} probe", $"{Private} line", $"{Private} note", $"{Private} probe");
        Assert.True(await ProjectTranslations.TranslateAllAsync(facilitator, project.Id, "fr") > 0);
        return (project, step);
    }

    private static async Task SaveAsync(ApiClient client, Guid step, string purpose, string tools, string line, string notes, string? tool = null) =>
        (await client.PutAsync($"/api/steps/{step}/sheet", new
        {
            fields = new { purpose = new { value = purpose }, tools = new { value = tools } },
            procedure = new[] { new { text = line, tool = tool ?? tools } }, free_text = notes,
        }, await StepSheets.ReadVersionAsync(client, step))).Ok();

    /// <summary>The two copies .pmap one person takes: of the project, then of the map.</summary>
    private static async Task<string[]> CopiesAsync(ApiClient client, ApiProject project) =>
    [
        Read(await client.GetAsync($"/api/projects/{project.Id}/pmap?with_sheets=true")), Read(await client.GetAsync($"/api/maps/{project.RootMapId}/pmap?with_sheets=true")),
    ];

    private static string Read(ApiResponse copy)
    {
        Assert.True(copy.Status == 200, copy.Body);
        return copy.Body;
    }

    /// <summary>The prompt of a question on the map, or of the notes of the sheet of a step to sort.</summary>
    private static Task<ApiResponse> AskAsync(ApiClient client, ApiProject project, Guid? step = null) => client.PostAsync($"/api/maps/{project.RootMapId}/assistant/prompt",
        new { intent = step is null ? "ask" : "notes", request = "Que dit la fiche ?", selection = Array.Empty<string>(), history = Array.Empty<object>(), step });

    private static string PromptOf(ApiResponse reply) => reply.Ok().GetProperty("prompt").GetString()!;

    [Theory]
    [MemberData(nameof(Engines.All), MemberType = typeof(Engines))]
    public async Task A_draft_its_translations_its_language_and_the_tool_it_alone_cites_reach_the_copies_and_the_prompt_of_no_one_but_who_fills_the_sheet(EngineKind kind)
    {
        var (project, step) = await DraftedAsync(kind);
        using var facilitator = project.Facilitator;
        using var contributor = project.Contributor;
        using var reader = project.Reader;

        foreach (var client in new[] { reader, contributor })
        {
            Assert.All(await CopiesAsync(client, project), copy => AssertTheVersion(copy));
            var prompt = PromptOf(await AskAsync(client, project));
            Assert.DoesNotContain(Private, prompt, StringComparison.OrdinalIgnoreCase);
            Assert.Contains("Relever les mesures", prompt, StringComparison.Ordinal);
            (await AskAsync(client, project, step)).Refused(403, "ACCES_REFUSE");
        }
        await AssertTheDraftAsync(facilitator, project, step);

        // Made actor of the lane, the contributor fills the sheet: the same routes give him the draft, whole.
        await StepSheets.MakeContributorActorAsync(project);
        await AssertTheDraftAsync(contributor, project, step);
        Assert.All(await CopiesAsync(reader, project), copy => AssertTheVersion(copy));
    }

    /// <summary>The version as the file of an English project carries it: each text turned towards English, the French one beside it, and the one tool it cites.</summary>
    private static void AssertTheVersion(string copy)
    {
        Assert.DoesNotContain(Private, copy, StringComparison.OrdinalIgnoreCase);
        using var document = JsonDocument.Parse(copy);
        var sheet = document.RootElement.GetProperty("map").GetProperty("steps")[0].GetProperty("sheet");
        Assert.Equal(("en Relever les mesures", "en Jauge", "en Voir le classeur"),
            (sheet.GetProperty("purpose").GetString(), sheet.GetProperty("tools").GetString(), sheet.GetProperty("free_text").GetString()));
        Assert.Equal("Relever les mesures", sheet.GetProperty("purpose_translations").GetProperty("fr").GetString());
        var tool = Assert.Single(document.RootElement.GetProperty("project").GetProperty("tool_translations").EnumerateArray());
        Assert.Equal(("en Jauge", "Jauge"), (tool.GetProperty("name").GetString(), tool.GetProperty("translations").GetProperty("fr").GetString()));
    }

    private static async Task AssertTheDraftAsync(ApiClient client, ApiProject project, Guid step)
    {
        Assert.All(await CopiesAsync(client, project), copy =>
        {
            using var document = JsonDocument.Parse(copy);
            var sheet = document.RootElement.GetProperty("map").GetProperty("steps")[0].GetProperty("sheet");
            Assert.Equal(($"{Private} purpose", $"{Private} note"), (sheet.GetProperty("purpose").GetString(), sheet.GetProperty("free_text").GetString()));
            Assert.Equal(["en Jauge", $"{Private} probe"], document.RootElement.GetProperty("project").GetProperty("tool_translations").EnumerateArray()
                .Select(tool => tool.GetProperty("name").GetString()).Order(StringComparer.OrdinalIgnoreCase));
        });
        Assert.Contains($"{Private} purpose", PromptOf(await AskAsync(client, project)), StringComparison.Ordinal);
        var notes = PromptOf(await AskAsync(client, project, step));
        Assert.Contains($"{Private} note", notes, StringComparison.Ordinal);
        Assert.Contains("sheet_language=\"en\"", notes, StringComparison.Ordinal);
    }
}
