// ConfirmedByWorkbookTests.cs
// What the import of a workbook owes to the translations typed by hand that it brings back as they are (lot 13, cadrage 2.4 and 6.2): who confirmed and when, the maps that follow, the rows of several languages, the rows left aside, and what is counted.

using Topogenia.Application.Tests.Support;
using Topogenia.Application.Translations;
using Topogenia.Domain.Model;
using Topogenia.Domain.Translations;
using Topogenia.Domain.Values;
using static Topogenia.Application.Tests.Sheets.SheetFixture;

namespace Topogenia.Application.Tests.Translations;

public sealed class ConfirmedByWorkbookTests
{
    private const string Name = "Achats fournisseurs";

    private static readonly DateTime Before = TestProject.Now.AddDays(-3);

    private static readonly LanguageSettings Three = new(["fr", "en", "de"], "fr", new Dictionary<string, string> { ["fr"] = "Acteur 1" });

    /// <summary>A translation in place before the import, typed by the administrator three days ago unless told otherwise.</summary>
    private static void Held(TestProject project, TranslationObject type, Guid id, string text, bool stale, string language = "en",
        TranslationSource source = TranslationSource.Manual) =>
        project.Database.Add(new Translation(type, id, TranslationRules.FieldOf(type), language, text, source, Before, project.Admin.Id) { Stale = stale });

    private static TranslationRow Row(int line, TranslationObject type, Guid id, string original, params (string Language, string? Text)[] cells) =>
        new(line, Codes.Of(type), id, original, cells.ToDictionary(cell => cell.Language, cell => cell.Text));

    private static async Task<TranslationImportResult> ImportAsync(TestProject project, string scope, params TranslationRow[] rows) =>
        (await project.Runner.RunAsync(new ImportTranslationsCommand(project.ProjectId, scope, rows, Three), Token)).Result;

    private static (string Text, TranslationSource Source, bool Stale) Now(TestProject project, TranslationObject type, Guid id, string language = "en")
    {
        var translation = project.Database.Get<Translation>(TranslationRules.KeyOf(type, id, language));
        return (translation.Text, translation.Source, translation.Stale);
    }

    [Theory]
    [InlineData("auto")]
    [InlineData("all")]
    public async Task The_name_of_the_project_its_root_map_and_a_text_nothing_follows_are_confirmed_by_the_one_who_imports_at_the_time_of_the_import(string scope)
    {
        var project = new TestProject();
        var flow = Flow(project, project.Step(0), project.Step(1), "si urgent");
        Held(project, TranslationObject.Project, project.ProjectId, "Supplier purchasing", stale: true);
        Held(project, TranslationObject.Map, project.RootMapId, "Supplier purchasing", stale: true);
        Held(project, TranslationObject.Flow, flow, "if urgent", stale: true);

        var result = await ImportAsync(project, scope, Row(2, TranslationObject.Project, project.ProjectId, Name, ("en", "Supplier purchasing")),
            Row(3, TranslationObject.Flow, flow, "si urgent", ("en", "if urgent")));
        Assert.Equal((2, 0), (result.Written, result.Unchanged));
        Assert.Empty(result.Ignored);
        foreach (var (type, id, text) in new[]
        {
            (TranslationObject.Project, project.ProjectId, "Supplier purchasing"), (TranslationObject.Map, project.RootMapId, "Supplier purchasing"),
            (TranslationObject.Flow, flow, "if urgent"),
        })
        {
            Assert.Equal((text, TranslationSource.Manual, false), Now(project, type, id));
            var written = project.Database.Get<Translation>(TranslationRules.KeyOf(type, id, "en"));
            Assert.Equal((TestProject.Now, (Guid?)project.Facilitator.Id), (written.UpdatedAt, written.UpdatedBy));
        }
    }

    /// <summary>The line ends of a text and the characters no text keeps are no other text: the cell was not rewritten.</summary>
    [Theory]
    [InlineData("Enter\r\nthe invoice", "Enter\nthe invoice", "Enter\r\nthe invoice")]
    [InlineData("Enter\rthe invoice", "Enter\nthe invoice", "Enter\rthe invoice")]
    [InlineData("Enter\u202A the invoice", "Enter\u202A the invoice", "Enter the invoice")]
    public async Task A_text_that_comes_back_the_same_but_for_its_line_ends_is_confirmed(string held, string cell, string expected)
    {
        var project = new TestProject();
        var step = project.Step(0);
        Held(project, TranslationObject.Step, step, held, stale: true);
        Assert.Equal(1, (await ImportAsync(project, "auto", Row(2, TranslationObject.Step, step, "Étape 0", ("en", cell)))).Written);
        Assert.Equal((expected, TranslationSource.Manual, false), Now(project, TranslationObject.Step, step));
    }

    /// <summary>A row is said left aside once a language of it is protected, and its other languages are written all the same: the one "to review" is confirmed.</summary>
    [Fact]
    public async Task A_row_left_aside_for_one_language_confirms_the_other_one()
    {
        var project = new TestProject();
        var step = project.Step(0);
        Held(project, TranslationObject.Step, step, "Step", stale: false);
        Held(project, TranslationObject.Step, step, "Schritt", stale: true, language: "de");

        var result = await ImportAsync(project, "auto", Row(2, TranslationObject.Step, step, "Étape 0", ("en", "Step"), ("de", "Schritt")));
        Assert.Equal((1, 0), (result.Written, result.Unchanged));
        Assert.Equal([new IgnoredRow(2, IgnoredRowReasons.ManualTranslation)], result.Ignored);
        Assert.Equal(("Step", TranslationSource.Manual, false), Now(project, TranslationObject.Step, step));
        Assert.Equal(("Schritt", TranslationSource.Manual, false), Now(project, TranslationObject.Step, step, "de"));
    }

    /// <summary>
    /// A row left aside confirms nothing: its original changed since, or it names a map that follows its project, which is
    /// no text of the list. That map takes what the workbook writes on the project, with the source written there.
    /// </summary>
    [Fact]
    public async Task A_row_left_aside_confirms_nothing()
    {
        var project = new TestProject();
        var step = project.Step(0);
        Held(project, TranslationObject.Step, step, "Step", stale: true);
        Held(project, TranslationObject.Map, project.RootMapId, "Supplier purchasing", stale: true);

        var result = await ImportAsync(project, "all", Row(2, TranslationObject.Step, step, "Ancien libellé", ("en", "Step")),
            Row(3, TranslationObject.Map, project.RootMapId, Name, ("en", "Supplier purchasing")),
            Row(4, TranslationObject.Project, project.ProjectId, Name, ("en", "Supplier purchasing")));
        Assert.Equal([new IgnoredRow(2, IgnoredRowReasons.TextChanged), new IgnoredRow(3, IgnoredRowReasons.ObjectNotFound)], result.Ignored);
        Assert.Equal((1, 0), (result.Written, result.Unchanged));
        Assert.Equal(("Step", TranslationSource.Manual, true), Now(project, TranslationObject.Step, step));
        Assert.Equal(("Supplier purchasing", TranslationSource.Auto, false), Now(project, TranslationObject.Project, project.ProjectId));
        Assert.Equal(("Supplier purchasing", TranslationSource.Auto, false), Now(project, TranslationObject.Map, project.RootMapId));
    }

    /// <summary>Two rows of one text are written one after the other: the last one says whether the cell was rewritten.</summary>
    [Theory]
    [InlineData("Step", "Stage", "Stage", TranslationSource.Auto)]
    [InlineData("Stage", "Step", "Step", TranslationSource.Manual)]
    public async Task Of_two_rows_of_one_text_the_last_one_decides(string first, string second, string expected, TranslationSource source)
    {
        var project = new TestProject();
        var step = project.Step(0);
        Held(project, TranslationObject.Step, step, "Step", stale: true);
        await ImportAsync(project, "auto", Row(2, TranslationObject.Step, step, "Étape 0", ("en", first)), Row(3, TranslationObject.Step, step, "Étape 0", ("en", second)));
        Assert.Equal((expected, source, false), Now(project, TranslationObject.Step, step));
    }

    /// <summary>
    /// Under "all" a translation typed by hand, confirmed already, comes back as it is with the same workbook: it is not
    /// written, its author and its date stay, and it counts as unchanged (ADR 123, point 4), unless the map that follows
    /// had been left behind, which the import brings back.
    /// </summary>
    [Fact]
    public async Task A_translation_typed_by_hand_brought_back_under_all_is_unchanged_unless_what_follows_it_was_left_behind()
    {
        var project = new TestProject();
        var step = project.Step(0);
        Held(project, TranslationObject.Project, project.ProjectId, "Supplier purchasing", stale: false);
        Held(project, TranslationObject.Map, project.RootMapId, "Purchasing", stale: false, source: TranslationSource.Auto);
        Held(project, TranslationObject.Step, step, "Step", stale: false);
        TranslationRow[] workbook =
        [
            Row(2, TranslationObject.Project, project.ProjectId, Name, ("en", "Supplier purchasing")),
            Row(3, TranslationObject.Step, step, "Étape 0", ("en", "Step"), ("de", "Schritt")),
        ];

        var first = await ImportAsync(project, "all", workbook);
        Assert.Equal((2, 1), (first.Written, first.Unchanged));
        Assert.Equal(("Supplier purchasing", TranslationSource.Manual, false), Now(project, TranslationObject.Map, project.RootMapId));
        Assert.Equal(("Schritt", TranslationSource.Auto, false), Now(project, TranslationObject.Step, step, "de"));

        var second = await ImportAsync(project, "all", workbook);
        Assert.Equal((0, 3), (second.Written, second.Unchanged));
        foreach (var (type, id, text) in new[] { (TranslationObject.Project, project.ProjectId, "Supplier purchasing"), (TranslationObject.Step, step, "Step") })
        {
            Assert.Equal((text, TranslationSource.Manual, false), Now(project, type, id));
            var kept = project.Database.Get<Translation>(TranslationRules.KeyOf(type, id, "en"));
            Assert.Equal((Before, (Guid?)project.Admin.Id), (kept.UpdatedAt, kept.UpdatedBy));
        }
    }
}
