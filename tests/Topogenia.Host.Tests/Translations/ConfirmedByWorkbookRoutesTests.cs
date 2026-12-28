// ConfirmedByWorkbookRoutesTests.cs
// A translation typed by hand and marked "to review", brought back as it is by the workbook of the translations: confirmed, and still typed by hand, with the map or the actor that follows it (lot 13, cadrage 2.4 and 6.2).

using System.Text.Json;
using Topogenia.Host.Tests.Api;
using Topogenia.Host.Tests.Infrastructure;
using Topogenia.Host.Tests.Sheets;
using Topogenia.Host.Tests.Steps;
using Topogenia.Persistence.Tests.Infrastructure;

namespace Topogenia.Host.Tests.Translations;

/// <summary>
/// The instruction sheet of the workbook asks the reader to leave a translation "to review" as it is when it is right:
/// this gesture confirms it, as the button of the page does, and never makes it a translation a machine may write again.
/// Everything goes through the routes a person uses, the texts being read in the list of the workbook and in the sheet.
/// </summary>
public sealed class ConfirmedByWorkbookRoutesTests(ApiHosts hosts) : IClassFixture<ApiHosts>
{
    private static string Url(ApiProject project) => $"/api/projects/{project.Id}/translations";

    /// <summary>A text of the list of the workbook in English: the translation, its source, and whether it is "to review".</summary>
    private static async Task<(string? Text, string? Source, bool Stale)> ShownAsync(ApiProject project, Guid id, string field)
    {
        using var facilitator = project.Facilitator;
        var text = (await facilitator.GetAsync($"{Url(project)}?scope=all&languages=en")).Ok().GetProperty("texts").EnumerateArray()
            .Single(text => text.GetProperty("id").GetGuid() == id && text.GetProperty("field").GetString() == field);
        return (text.GetProperty("translations").GetProperty("en").GetString(), text.GetProperty("sources").GetProperty("en").GetString(),
            text.GetProperty("stale").EnumerateArray().Any(language => language.GetString() == "en"));
    }

    private static object Row(int line, string type, Guid id, string field, string original, string english) =>
        new { line, type, id, field, original, translations = new { en = english } };

    private static async Task<JsonElement> ImportAsync(ApiProject project, string scope, params object[] rows)
    {
        using var facilitator = project.Facilitator;
        return (await facilitator.PutAsync(Url(project), new { scope, rows })).Ok();
    }

    private static (int Written, int Unchanged, int Ignored) Counts(JsonElement reply) =>
        (reply.GetProperty("written").GetInt32(), reply.GetProperty("unchanged").GetInt32(), reply.GetProperty("ignored").GetArrayLength());

    /// <summary>A step translated by hand whose label then changes: its translation is "to review".</summary>
    private static async Task<Guid> StepToReviewAsync(ApiProject project, int column, string former, string label, string english)
    {
        using var facilitator = project.Facilitator;
        var step = (await project.AddStepAsync(column, former)).Id;
        (await facilitator.PutAsync($"/api/steps/{step}/translations", new { translations = new { en = english } }, await project.StepVersionAsync(step))).Ok();
        (await facilitator.PatchAsync($"/api/steps/{step}", new { label }, await project.StepVersionAsync(step))).Ok();
        Assert.Equal((english, "manual", true), await ShownAsync(project, step, "label"));
        return step;
    }

    /// <summary>The engines, each with the two scopes that let a translation "to review" be written.</summary>
    public static TheoryData<EngineKind, string> Scopes()
    {
        var data = new TheoryData<EngineKind, string>();
        foreach (var kind in Engines.All)
        {
            data.Add(kind.Data, "auto");
            data.Add(kind.Data, "all");
        }
        return data;
    }

    [Theory]
    [MemberData(nameof(Scopes))]
    public async Task A_translation_to_review_brought_back_as_it_is_is_confirmed_and_stays_typed_by_hand_while_a_rewritten_one_becomes_automatic(EngineKind kind, string scope)
    {
        var project = await ApiProject.CreateAsync(await hosts.OfAsync(kind));
        var kept = await StepToReviewAsync(project, 0, "Saisir", "Saisir la facture", "Enter the invoice");
        var rewritten = await StepToReviewAsync(project, 1, "Valider", "Valider la facture", "Approve");

        var reply = await ImportAsync(project, scope, Row(2, "step", kept, "label", "Saisir la facture", "Enter the invoice"),
            Row(3, "step", rewritten, "label", "Valider la facture", "Approve the invoice"));
        Assert.Equal((2, 0, 0), Counts(reply));
        Assert.Equal(("Enter the invoice", "manual", false), await ShownAsync(project, kept, "label"));
        Assert.Equal(("Approve the invoice", "auto", false), await ShownAsync(project, rewritten, "label"));

        // A later pass of a machine, "without the translations typed by hand", leaves the confirmed one alone and may write the other.
        var later = await ImportAsync(project, "auto", Row(2, "step", kept, "label", "Saisir la facture", "Type the bill"),
            Row(3, "step", rewritten, "label", "Valider la facture", "Validate the bill"));
        Assert.Equal((1, 0, 1), Counts(later));
        Assert.Equal((2, "TRADUCTION_MANUELLE"), (later.GetProperty("ignored")[0].GetProperty("line").GetInt32(), later.GetProperty("ignored")[0].GetProperty("reason").GetString()));
        Assert.Equal(("Enter the invoice", "manual", false), await ShownAsync(project, kept, "label"));
        Assert.Equal(("Validate the bill", "auto", false), await ShownAsync(project, rewritten, "label"));
    }

    /// <summary>A workbook keeps one character for the end of a line: the text comes back without those of Windows, which it had, and it is the same text.</summary>
    [Theory]
    [MemberData(nameof(Scopes))]
    public async Task A_translation_of_several_lines_is_confirmed_with_the_line_ends_it_had(EngineKind kind, string scope)
    {
        var project = await ApiProject.CreateAsync(await hosts.OfAsync(kind));
        using var facilitator = project.Facilitator;
        var step = (await project.AddStepAsync(0, "Mesurer")).Id;
        (await facilitator.PutAsync($"/api/steps/{step}/sheet", StepSheets.Purpose("Relever la cote"), 0)).Ok();
        var sheet = (await facilitator.GetAsync($"/api/steps/{step}/sheet")).Ok().GetProperty("sheet_id").GetGuid();
        (await facilitator.PutAsync($"{Url(project)}/sheet/{sheet}", new { field = "purpose", translations = new { en = "Read the dimension.\r\nWrite it down.\r\n\r\nSign." } }, 1)).Ok();
        (await facilitator.PutAsync($"/api/steps/{step}/sheet", StepSheets.Purpose("Relever la cote au pied"), await StepSheets.ReadVersionAsync(facilitator, step))).Ok();
        Assert.Equal(("Read the dimension.\r\nWrite it down.\r\n\r\nSign.", "manual", true), await ShownAsync(project, sheet, "purpose"));

        var reply = await ImportAsync(project, scope, Row(2, "sheet", sheet, "purpose", "Relever la cote au pied", "Read the dimension.\nWrite it down.\n\nSign."));
        Assert.Equal((1, 0, 0), Counts(reply));
        Assert.Equal(("Read the dimension.\r\nWrite it down.\r\n\r\nSign.", "manual", false), await ShownAsync(project, sheet, "purpose"));

        // One line written again is another text.
        (await facilitator.PutAsync($"/api/steps/{step}/sheet", StepSheets.Purpose("Relever la cote"), await StepSheets.ReadVersionAsync(facilitator, step))).Ok();
        await ImportAsync(project, scope, Row(2, "sheet", sheet, "purpose", "Relever la cote", "Read the dimension.\nWrite it down.\nSign."));
        Assert.Equal(("Read the dimension.\nWrite it down.\nSign.", "auto", false), await ShownAsync(project, sheet, "purpose"));
    }

    /// <summary>
    /// The detailed map that bears the label of its step follows the translation of the step, and is no text of the list
    /// until it bears a name of its own: attached to a step of another label, it shows what it had become.
    /// </summary>
    [Theory]
    [MemberData(nameof(Scopes))]
    public async Task The_detailed_map_that_follows_the_step_stays_typed_by_hand_with_it(EngineKind kind, string scope)
    {
        var project = await ApiProject.CreateAsync(await hosts.OfAsync(kind));
        using var facilitator = project.Facilitator;
        var step = (await project.AddStepAsync(0, "Saisir")).Id;
        var other = (await project.AddStepAsync(1, "Classer")).Id;
        var (detail, _) = await project.DetailAsync(step);
        (await facilitator.PutAsync($"/api/steps/{step}/translations", new { translations = new { en = "Enter" } }, await project.StepVersionAsync(step))).Ok();
        (await facilitator.PatchAsync($"/api/steps/{step}", new { label = "Saisir la facture" }, await project.StepVersionAsync(step))).Ok();

        Assert.Equal((1, 0, 0), Counts(await ImportAsync(project, scope, Row(2, "step", step, "label", "Saisir la facture", "Enter"))));
        Assert.Equal(("Enter", "manual", false), await ShownAsync(project, step, "label"));
        (await facilitator.PostAsync($"/api/maps/{detail}/reattach", new { step_id = other }, (await project.MapAsync(detail)).GetProperty("version").GetInt32())).Ok();
        Assert.Equal(("Enter", "manual", false), await ShownAsync(project, detail, "name"));
    }

    /// <summary>The actor of a sheet that is the name of its lane follows the translation of the lane: confirmed with it, and typed by hand as it is.</summary>
    [Theory]
    [MemberData(nameof(Scopes))]
    public async Task The_actor_that_follows_the_lane_stays_typed_by_hand_with_it(EngineKind kind, string scope)
    {
        var project = await ApiProject.CreateAsync(await hosts.OfAsync(kind));
        using var facilitator = project.Facilitator;
        var (lane, step) = (project.FirstLaneId, (await project.AddStepAsync(0, "Mesurer")).Id);
        async Task RenameAsync(object change) => (await facilitator.PatchAsync($"/api/lanes/{lane}", change, await project.LaneVersionAsync(lane))).Ok();
        async Task SaveActorAsync(string actor) => (await facilitator.PutAsync($"/api/steps/{step}/sheet", new { fields = new { actor = new { value = actor } } },
            await StepSheets.ReadVersionAsync(facilitator, step))).Ok();
        async Task<(string?, bool, bool)> ActorAsync()
        {
            var actor = (await facilitator.GetAsync($"/api/steps/{step}/sheet")).Ok().GetProperty("translations").GetProperty("en").GetProperty("actor");
            return (actor.GetProperty("text").GetString(), actor.GetProperty("automatic").GetBoolean(), actor.GetProperty("stale").GetBoolean());
        }
        await RenameAsync(new { name = "Atelier", translations = new { en = "Workshop" } });
        await SaveActorAsync("Atelier");
        await RenameAsync(new { name = "Atelier nord" });
        await SaveActorAsync("Atelier nord");
        Assert.Equal(("Workshop", false, true), await ActorAsync());

        Assert.Equal((1, 0, 0), Counts(await ImportAsync(project, scope, Row(2, "lane", lane, "name", "Atelier nord", "Workshop"))));
        Assert.Equal(("Workshop", "manual", false), await ShownAsync(project, lane, "name"));
        Assert.Equal(("Workshop", false, false), await ActorAsync());

        // Rewritten in the workbook, the translation of the lane and the one of the actor are automatic, both.
        await ImportAsync(project, "all", Row(2, "lane", lane, "name", "Atelier nord", "North workshop"));
        Assert.Equal(("North workshop", "auto", false), await ShownAsync(project, lane, "name"));
        Assert.Equal(("North workshop", true, false), await ActorAsync());
    }

    /// <summary>
    /// The same workbook brought back twice, as when a few more cells were filled in between: its row says the same thing
    /// again, and what the first import confirmed is neither written nor taken from the one who typed it.
    /// </summary>
    [Theory]
    [MemberData(nameof(Scopes))]
    public async Task The_same_workbook_brought_back_again_changes_nothing_to_what_it_confirmed(EngineKind kind, string scope)
    {
        var project = await ApiProject.CreateAsync(await hosts.OfAsync(kind));
        var step = await StepToReviewAsync(project, 0, "Saisir", "Saisir la facture", "Enter the invoice");
        var row = Row(2, "step", step, "label", "Saisir la facture", "Enter the invoice");
        Assert.Equal((1, 0, 0), Counts(await ImportAsync(project, scope, row)));

        // Under "auto" the row is left aside, as any translation typed by hand; under "all" it is a translation already so.
        var again = Counts(await ImportAsync(project, scope, row));
        Assert.Equal(("Enter the invoice", "manual", false), await ShownAsync(project, step, "label"));
        Assert.Equal(scope == "auto" ? (0, 0, 1) : (0, 1, 0), again);
    }

    [Theory]
    [MemberData(nameof(Engines.All), MemberType = typeof(Engines))]
    public async Task A_translation_typed_by_hand_that_is_not_to_review_is_still_left_aside_without_the_scope_all(EngineKind kind)
    {
        var project = await ApiProject.CreateAsync(await hosts.OfAsync(kind));
        using var facilitator = project.Facilitator;
        var step = (await project.AddStepAsync(0, "Saisir")).Id;
        (await facilitator.PutAsync($"/api/steps/{step}/translations", new { translations = new { en = "Enter" } }, await project.StepVersionAsync(step))).Ok();
        foreach (var english in new[] { "Enter", "Type" })
        {
            var reply = await ImportAsync(project, "auto", Row(2, "step", step, "label", "Saisir", english));
            Assert.Equal((0, 0, 1), Counts(reply));
            Assert.Equal("TRADUCTION_MANUELLE", reply.GetProperty("ignored")[0].GetProperty("reason").GetString());
            Assert.Equal(("Enter", "manual", false), await ShownAsync(project, step, "label"));
        }
        // Under "all" a cell rewritten replaces it, as before.
        Assert.Equal((1, 0, 0), Counts(await ImportAsync(project, "all", Row(2, "step", step, "label", "Saisir", "Type"))));
        Assert.Equal(("Type", "auto", false), await ShownAsync(project, step, "label"));
    }
}
