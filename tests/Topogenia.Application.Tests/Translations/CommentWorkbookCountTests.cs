// CommentWorkbookCountTests.cs
// What an import of a workbook counts (consignes 2.24 and 2.25, F-143): the translations retained that changed something are written, the others unchanged, for the texts of the core and for the comments of the steps and of the flows alike; a refused workbook keeps its errors under the key of the core (B-5).

using Topogenia.Application.Presentation;
using Topogenia.Application.Tests.Support;
using Topogenia.Application.Translations;
using Topogenia.Domain.Errors;
using Topogenia.Domain.Model;
using Topogenia.Domain.Translations;
using Topogenia.Domain.Values;

namespace Topogenia.Application.Tests.Translations;

public sealed class CommentWorkbookCountTests
{
    private static readonly LanguageSettings Languages = new(["fr", "en", "de"], "fr", new Dictionary<string, string> { ["fr"] = "Acteur 1" });

    private static CancellationToken Token => TestContext.Current.CancellationToken;

    private static PresentationComment StepLine(TestProject project, Guid step, string language, string text, CommentSource source = CommentSource.Manual) =>
        new(step, text, language, source, 1, TestProject.Now, project.Facilitator.Id);

    private static FlowPresentationComment FlowLine(TestProject project, Guid flow, string language, string text, CommentSource source = CommentSource.Manual) =>
        new(flow, text, language, source, 1, TestProject.Now, project.Facilitator.Id);

    private static TranslationRow Row(int line, string type, Guid id, string? original, params (string Language, string? Text)[] cells) =>
        new(line, type, id, original, cells.ToDictionary(cell => cell.Language, cell => cell.Text));

    private static async Task<(int Written, int Unchanged)> CountAsync(TestProject project, string scope, params TranslationRow[] rows)
    {
        var result = (await project.Runner.RunAsync(new ImportTranslationsCommand(project.ProjectId, scope, rows, Languages), Token)).Result;
        return (result.Written, result.Unchanged);
    }

    [Fact]
    public async Task A_workbook_played_again_writes_nothing_and_counts_its_comment_rows_as_unchanged()
    {
        var project = new TestProject();
        var step = project.Step(0);
        project.Database.AddComment(StepLine(project, step, "fr", "Le salarié saisit sa demande."));
        TranslationRow[] workbook =
        [
            Row(2, Codes.Of(TranslationObject.Step), step, "Étape 0", ("en", "Step 0")),
            Row(3, CommentWorkbook.RowType, step, "Le salarié saisit sa demande.", ("en", "The employee enters the request."), ("de", "Der Mitarbeiter erfasst.")),
        ];

        Assert.Equal((3, 0), await CountAsync(project, "all", workbook));
        var (writes, lines, versions) = (project.Comments.Writes, project.Comments.Lines, project.Database.Comments[(step, "en")].Version);

        Assert.Equal((0, 3), await CountAsync(project, "all", workbook));
        Assert.Equal((0, 3), await CountAsync(project, "auto", workbook));
        // Nothing more was written: the lines of the comment and their versions are those of the first import.
        Assert.Equal((writes, lines, versions), (project.Comments.Writes, project.Comments.Lines, project.Database.Comments[(step, "en")].Version));
        Assert.Equal(("The employee enters the request.", CommentSource.Workbook), (project.Database.Comments[(step, "en")].Text, project.Database.Comments[(step, "en")].Source));
    }

    [Fact]
    public async Task A_comment_row_that_changes_is_written_and_one_that_does_not_is_unchanged()
    {
        var project = new TestProject();
        var (kept, typed) = (project.Step(0), project.Step(1));
        project.Database.AddComment(StepLine(project, kept, "fr", "Original."));
        project.Database.AddComment(StepLine(project, kept, "en", "Same.", CommentSource.Workbook));
        project.Database.AddComment(StepLine(project, kept, "de", "Alt.", CommentSource.Workbook));
        project.Database.AddComment(StepLine(project, typed, "fr", "Original."));
        project.Database.AddComment(StepLine(project, typed, "en", "Typed.", CommentSource.Manual));

        // The same text written by a workbook changes nothing; another text changes the line; the same text typed by hand,
        // replaced under the scope `all`, changes its source.
        var counted = await CountAsync(project, "all",
            Row(2, CommentWorkbook.RowType, kept, "Original.", ("en", "Same."), ("de", "Neu.")),
            Row(3, CommentWorkbook.RowType, typed, "Original.", ("en", "Typed.")));

        Assert.Equal((2, 1), counted);
        Assert.Equal(("Same.", "Neu.", CommentSource.Workbook),
            (project.Database.Comments[(kept, "en")].Text, project.Database.Comments[(kept, "de")].Text, project.Database.Comments[(typed, "en")].Source));
        Assert.Equal(1, project.Database.Comments[(kept, "en")].Version);
    }

    [Fact]
    public async Task The_flow_comments_are_counted_the_same_way()
    {
        var project = new TestProject();
        var (a, b, c) = (project.Step(0), project.Step(1), project.Step(2));
        var (first, second) = (project.Flow(a, b), project.Flow(b, c));
        project.Database.AddFlowComment(FlowLine(project, first, "fr", "La demande part."));
        project.Database.AddFlowComment(FlowLine(project, first, "en", "The request leaves.", CommentSource.Workbook));
        project.Database.AddFlowComment(FlowLine(project, second, "fr", "Le responsable répond."));
        project.Database.AddComment(StepLine(project, a, "fr", "Le salarié saisit."));
        TranslationRow[] workbook =
        [
            Row(2, FlowCommentWorkbook.RowType, first, "La demande part.", ("en", "The request leaves.")),
            Row(3, FlowCommentWorkbook.RowType, second, "Le responsable répond.", ("en", "The manager answers.")),
            Row(4, CommentWorkbook.RowType, a, "Le salarié saisit.", ("en", "The employee enters.")),
        ];

        Assert.Equal((2, 1), await CountAsync(project, "all", workbook));
        var version = project.Database.FlowComments[(second, "en")].Version;
        Assert.Equal((0, 3), await CountAsync(project, "all", workbook));
        Assert.Equal((version, 1), (project.Database.FlowComments[(second, "en")].Version, project.Database.FlowComments[(first, "en")].Version));
    }

    [Fact]
    public async Task The_errors_of_a_refused_workbook_stay_under_the_key_of_the_core()
    {
        var project = new TestProject();
        var step = project.Step(0);
        project.Database.AddComment(StepLine(project, step, "fr", "Original."));

        var refusal = await Assert.ThrowsAsync<DomainException>(() => CountAsync(project, "all",
            Row(2, Codes.Of(TranslationObject.Step), step, "Étape 0", ("en", "<i>Step</i>")),
            Row(3, CommentWorkbook.RowType, step, "Original.", ("de", "<b>fett</b>"))));

        Assert.Equal(ErrorCodes.InvalidTranslations, refusal.Code);
        Assert.Equal([TranslationImport.ErrorsDetail], refusal.Details.Keys);
        Assert.Equal([(2, "en"), (3, "de")],
            ((IEnumerable<TranslationRowError>)refusal.Details[TranslationImport.ErrorsDetail]!).Select(error => (error.Line, error.Language)));
        Assert.Empty(project.Database.All<Translation>());
    }
}
