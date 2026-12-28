// PackageImportTests.Deposits.cs
// The preview of a package whose validated versions carry translations deposited (lot 13): those of a language not configured here are left out, their language is named, and they never enter the count of the live translations.

using Topogenia.Domain.Model;
using Topogenia.Domain.Sheets;
using Topogenia.Domain.Values;

namespace Topogenia.Application.Tests.Exchange;

public sealed partial class PackageImportTests
{
    /// <summary>A validated sheet in French on a step, its operation, its version and one translation deposited of its purpose for each language given; nothing without a language.</summary>
    private static IEnumerable<IRecord> DepositsOf(Guid sheetId, Guid operationId, Guid versionId, Guid step, DateTime at, Guid author, IReadOnlyList<string> languages)
    {
        if (languages.Count == 0)
            yield break;
        yield return new StepSheet(sheetId, step, SheetStatus.Validated, "Guide", "Accueillir le groupe", null, Frequency.Weekly, 15m, null, "fr", null, at, author, null, null, 1);
        yield return new SheetOperation(operationId, sheetId, 1, "Compter les visiteurs", null, null);
        var content = new SheetContent("Guide", "Accueillir le groupe", null, Frequency.Weekly, 15m, [new ProcedureTask("Compter les visiteurs", null, null)], null);
        yield return new StepSheetVersion(versionId, sheetId, 1, SheetJson.Freeze(content), Frequency.Weekly, 15m, author, at) { SourceLanguage = "fr" };
        foreach (var language in languages)
            yield return new StepSheetVersionTranslation(versionId, TranslationField.Purpose, -1, language, "Texte déposé", TranslationSource.Manual, false);
    }

    /// <summary>
    /// The count of the preview is of what the import writes, the translations deposited with the live ones: those the
    /// import leaves out never make it negative (relecture, M-PAQ-6), and their language is named among those left out.
    /// </summary>
    [Fact]
    public async Task A_package_without_live_translation_and_with_deposits_of_a_language_not_configured_previews_no_translation_and_names_the_language()
    {
        var (fixture, _, import) = Arrange(new FakeImporter { Deposits = ["de", "it", "es"] });
        fixture.ActingAs(fixture.Project.Admin);

        var preview = await import.PreviewAsync([1], "ACH", withMembers: false, Token);

        Assert.Equal(0, preview.Counts.Translations);
        Assert.Equal(["de", "es", "it"], preview.IgnoredLanguages);

        var (other, _, kept) = Arrange(new FakeImporter { Deposits = ["de", "en", "es"] });
        other.ActingAs(other.Project.Admin);
        var one = await kept.PreviewAsync([1], "ACH", withMembers: false, Token);
        Assert.Equal(1, one.Counts.Translations);
        Assert.Equal(["de", "es"], one.IgnoredLanguages);
    }

    /// <summary>The import then keeps the deposits of the configured languages alone.</summary>
    [Fact]
    public async Task An_import_keeps_the_deposits_of_the_configured_languages_alone()
    {
        var (fixture, _, import) = Arrange(new FakeImporter { Deposits = ["de", "es", "en"] });
        fixture.ActingAs(fixture.Project.Admin);

        await import.ImportAsync([1], null, withMembers: false, Token);

        Assert.Equal(["en"], fixture.Database.All<StepSheetVersionTranslation>().Select(row => row.Language));
    }
}
