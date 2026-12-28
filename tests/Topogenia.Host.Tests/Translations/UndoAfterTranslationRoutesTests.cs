// UndoAfterTranslationRoutesTests.cs
// Ctrl+Z and Ctrl+Y after a translation, through the whole host on the sample project: a translation is no operation of the map, so the text that changes back drops the automatic ones, marks those typed by hand « to review », takes back the one it had, and the history of the map is never emptied.

using Topogenia.Host.Tests.Infrastructure;
using Topogenia.Persistence.Tests.Infrastructure;

namespace Topogenia.Host.Tests.Translations;

public sealed class UndoAfterTranslationRoutesTests(ApiHosts hosts) : IClassFixture<ApiHosts>
{
    /// <summary>The second step of the sample as it is shipped, its English made by an assistant.</summary>
    private const string Shipped = "Saisir la demande | en = Enter the request auto";

    private const string Renamed = "Saisir la demande urgente";

    /// <summary>The first two steps renamed: two operations to undo, the second one on a step that has an automatic translation into English.</summary>
    private async Task<OpenedSample> RenamedAsync(EngineKind kind)
    {
        var sample = await OpenedSample.OpenAsync(await hosts.OfAsync(kind));
        Assert.Equal(Shipped, await sample.LabelAsync("E002"));
        await sample.RenameAsync("E001", "Besoin urgent de congés");
        await sample.RenameAsync("E002", Renamed);
        Assert.Equal(Renamed, await sample.LabelAsync("E002"));
        return sample;
    }

    /// <summary>A language the step had no translation in: nothing of it is in the operation undone.</summary>
    [Theory]
    [MemberData(nameof(Engines.All), MemberType = typeof(Engines))]
    public async Task A_translation_typed_after_a_rename_is_to_review_once_the_rename_is_undone_and_right_again_once_it_is_redone(EngineKind kind)
    {
        using var sample = await RenamedAsync(kind);
        await sample.TranslateAsync("E002", "es", "Introducir la solicitud urgente");

        Assert.Equal((1, 1), await sample.ReplayAsync("undo"));
        Assert.Equal($"{Shipped} | es = Introducir la solicitud urgente manual stale", await sample.LabelAsync("E002"));

        Assert.Equal((2, 0), await sample.ReplayAsync("redo"));
        Assert.Equal($"{Renamed} | es = Introducir la solicitud urgente manual", await sample.LabelAsync("E002"));
    }

    /// <summary>The language whose automatic translation the rename dropped, typed again by hand: the undo was refused and the history emptied.</summary>
    [Theory]
    [MemberData(nameof(Engines.All), MemberType = typeof(Engines))]
    public async Task A_text_translated_again_after_its_rename_is_undone_with_the_whole_history_kept(EngineKind kind)
    {
        using var sample = await RenamedAsync(kind);
        await sample.TranslateAsync("E002", "en", "Submit urgent request");

        Assert.Equal((1, 1), await sample.ReplayAsync("undo"));
        Assert.Equal("Saisir la demande | en = Submit urgent request manual stale", await sample.LabelAsync("E002"));
        Assert.Equal((2, 0), await sample.ReplayAsync("redo"));
        Assert.Equal($"{Renamed} | en = Submit urgent request manual", await sample.LabelAsync("E002"));

        Assert.Equal((1, 1), await sample.ReplayAsync("undo"));
        Assert.Equal((0, 2), await sample.ReplayAsync("undo"));
        Assert.StartsWith("Besoin de congés | en = ", await sample.LabelAsync("E001"), StringComparison.Ordinal);
    }

    /// <summary>An automatic translation written since, by a workbook here: it goes with the text it translates, and the one of before comes back.</summary>
    [Theory]
    [MemberData(nameof(Engines.All), MemberType = typeof(Engines))]
    public async Task An_automatic_translation_written_after_a_rename_gives_its_place_back_to_the_one_of_before(EngineKind kind)
    {
        using var sample = await RenamedAsync(kind);
        var step = await sample.StepIdAsync("E002");
        foreach (var (language, text) in new[] { ("en", "Submit urgent request"), ("es", "Introducir la solicitud urgente") })
            await sample.ImportAsync("missing", "step", step, "label", Renamed, language, text);
        var translated = $"{Renamed} | en = Submit urgent request auto | es = Introducir la solicitud urgente auto";
        Assert.Equal(translated, await sample.LabelAsync("E002"));

        Assert.Equal((1, 1), await sample.ReplayAsync("undo"));
        Assert.Equal(Shipped, await sample.LabelAsync("E002"));
        Assert.Equal((2, 0), await sample.ReplayAsync("redo"));
        Assert.Equal(translated, await sample.LabelAsync("E002"));
    }

    /// <summary>Translations written between the undo and the redo: the redo was refused in the same way.</summary>
    [Theory]
    [MemberData(nameof(Engines.All), MemberType = typeof(Engines))]
    public async Task A_text_translated_after_an_undo_is_redone_and_its_translations_are_to_review(EngineKind kind)
    {
        using var sample = await RenamedAsync(kind);
        Assert.Equal((1, 1), await sample.ReplayAsync("undo"));
        await sample.TranslateAsync("E002", "en", "File the request");
        await sample.TranslateAsync("E002", "es", "Introducir la solicitud");

        Assert.Equal((2, 0), await sample.ReplayAsync("redo"));
        Assert.Equal($"{Renamed} | en = File the request manual stale | es = Introducir la solicitud manual stale", await sample.LabelAsync("E002"));
        // Undone again, the witness of each goes: they are the translations of the text brought back.
        Assert.Equal((1, 1), await sample.ReplayAsync("undo"));
        Assert.Equal("Saisir la demande | en = File the request manual | es = Introducir la solicitud manual", await sample.LabelAsync("E002"));
    }

    /// <summary>A translation typed by hand that the rename marked: written again by a machine it comes back as it was, confirmed as it stands too.</summary>
    [Theory]
    [MemberData(nameof(Engines.All), MemberType = typeof(Engines))]
    public async Task A_translation_typed_before_the_rename_comes_back_whatever_became_of_it_since(EngineKind kind)
    {
        using var sample = await OpenedSample.OpenAsync(await hosts.OfAsync(kind));
        await sample.TranslateAsync("E002", "en", "File the request");
        var before = "Saisir la demande | en = File the request manual";
        await sample.RenameAsync("E002", Renamed);
        Assert.Equal($"{Renamed} | en = File the request manual stale", await sample.LabelAsync("E002"));
        await sample.ImportAsync("auto", "step", await sample.StepIdAsync("E002"), "label", Renamed, "en", "Submit urgent request");
        Assert.Equal($"{Renamed} | en = Submit urgent request auto", await sample.LabelAsync("E002"));
        Assert.Equal((0, 1), await sample.ReplayAsync("undo"));
        Assert.Equal(before, await sample.LabelAsync("E002"));

        Assert.Equal((1, 0), await sample.ReplayAsync("redo"));
        await sample.TranslateAsync("E002", "en", "File the request");
        Assert.Equal($"{Renamed} | en = File the request manual", await sample.LabelAsync("E002"));
        Assert.Equal((0, 1), await sample.ReplayAsync("undo"));
        Assert.Equal(before, await sample.LabelAsync("E002"));
    }

    /// <summary>Filing a note into the sheet is an operation of the map: the free text translated again after it no longer refuses its undo.</summary>
    [Theory]
    [MemberData(nameof(Engines.All), MemberType = typeof(Engines))]
    public async Task A_note_filed_into_a_sheet_whose_free_text_was_translated_since_is_undone(EngineKind kind)
    {
        using var sample = await OpenedSample.OpenAsync(await hosts.OfAsync(kind));
        var step = await sample.StepIdAsync("E003");
        var sheet = await sample.SaveFreeTextAsync(step, "Contrôler le solde.");
        await sample.TranslateFreeTextAsync(step, "Check the balance.");
        await sample.FileNoteAsync(step, "Voir le planning.");
        Assert.Equal("Contrôler le solde.\n\nVoir le planning. | en = Check the balance. manual stale", await sample.TextAsync(sheet, "free_text"));
        await sample.TranslateFreeTextAsync(step, "Check the balance, see the schedule.");

        Assert.Equal((1, 1), await sample.ReplayAsync("undo"));

        Assert.Equal("Contrôler le solde. | en = Check the balance, see the schedule. manual stale", await sample.TextAsync(sheet, "free_text"));
        Assert.Single((await sample.Client.GetAsync($"/api/maps/{sample.MapId}/notes")).Ok().EnumerateArray());
    }
}
