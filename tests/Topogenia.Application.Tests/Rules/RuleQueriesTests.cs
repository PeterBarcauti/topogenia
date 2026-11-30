// RuleQueriesTests.cs
// The preview of a load and the reading of the rule set through the query template: the numbers cited as each person may read the sheets, step by step, each text and the label of each step in the language asked (plan 3.5, ADR 118, ADR 125).

using Topogenia.Application.Ports;
using Topogenia.Application.Rules;
using Topogenia.Application.Tests.Support;
using Topogenia.Domain.Model;
using Topogenia.Domain.Values;

namespace Topogenia.Application.Tests.Rules;

public sealed class RuleQueriesTests
{
    private static CancellationToken Token => TestContext.Current.CancellationToken;

    private static Task<RulesView> ReadAsync(TestProject project, string language = "fr") =>
        project.Queries.RunAsync(new GetRulesQuery(project.ProjectId, language), Token);

    private static Task<RulesPreview> PreviewAsync(TestProject project, RulesUpload upload) =>
        project.Queries.RunAsync(new PreviewRulesQuery(project.ProjectId, upload), Token);

    private static IReadOnlyList<Guid> StepsOf(RulesView view, string id) =>
        [.. view.Rules.Single(rule => rule.Id == id).Steps.Select(step => step.StepId)];

    [Fact]
    public async Task The_preview_writes_nothing_and_lists_added_modified_removed_and_still_cited()
    {
        var project = new TestProject();
        MuseumRules.Loaded(project, "fr", MuseumRules.Stored(project, "PRET-001", "Prêt d’une œuvre"),
            MuseumRules.Stored(project, "PRET-002", "Retour d’une œuvre"), MuseumRules.Stored(project, "ASSUR-1", "Assurance"));
        MuseumRules.Sheet(project, project.Step(0), "ASSUR-1,pret-002", []);
        var upload = MuseumRules.Upload(MuseumRules.Input("PRET-001", "Prêt d’une œuvre ou d’un objet"),
            MuseumRules.Input("PRET-002", "Retour d’une œuvre"), MuseumRules.Input("PRET-003", "Constat"),
            MuseumRules.Input("pret-002", "Ancien retour", "retired"));

        var preview = await PreviewAsync(project, upload);

        Assert.Equal((4, 3), (preview.Count, preview.CurrentCount));
        Assert.Equal(["PRET-003", "pret-002"], preview.Added);
        Assert.Equal(["PRET-001"], preview.Modified);
        Assert.Equal(["ASSUR-1"], preview.Removed);
        Assert.Equal(["ASSUR-1"], preview.RemovedStillCited);
        Assert.Equal(["pret-002"], preview.RetiredStillCited);
        Assert.Equal(["ASSUR-1", "PRET-001", "PRET-002"], MuseumRules.RuleIds(project));
        Assert.Equal("Prêt d’une œuvre", project.Database.Get<Rule>(Rule.KeyOf(project.ProjectId, "PRET-001")).Title.Entries[0].Text);
        Assert.Equal((1, 0), (project.Project.Version, project.Database.Commits));
    }

    [Fact]
    public async Task The_preview_counts_the_numbers_the_drafts_cite_for_the_facilitator()
    {
        var project = new TestProject();
        MuseumRules.Loaded(project, "fr", MuseumRules.Stored(project, "ASSUR-1", "Assurance"));
        MuseumRules.Sheet(project, project.Step(0), "ASSUR-1");

        var preview = await PreviewAsync(project, MuseumRules.Upload(MuseumRules.Input("PRET-001", "Prêt d’une œuvre")));

        Assert.Equal(["ASSUR-1"], preview.Removed);
        Assert.Equal(["ASSUR-1"], preview.RemovedStillCited);
    }

    [Fact]
    public async Task A_reader_sees_the_steps_whose_validated_version_cites_a_rule()
    {
        var project = new TestProject();
        var header = MuseumRules.Loaded(project, "fr", MuseumRules.Stored(project, "PRET-001", "Prêt d’une œuvre") with
        {
            Example = MuseumRules.Text(("en", "A loan to another museum.")),
            SourceVersion = 2,
            ApprovedBy = "Conservation ",
            ApprovedOn = new DateOnly(2026, 11, 25),
            UpdatedOn = new DateOnly(2026, 11, 26),
            Url = "https://intranet.example/regles/PRET-001",
        });
        var second = project.Step(1);
        var first = project.Step(0);
        MuseumRules.Sheet(project, second, "PRET-001", ["PRET-001"]);
        MuseumRules.Sheet(project, first, null, ["PRET-001"]);
        MuseumRules.Sheet(project, project.Step(2), "PRET-001", []);
        project.ActingAs(project.Reader);

        var view = await ReadAsync(project);

        Assert.Equal((1, "fr"), (view.ProjectVersion, view.Language));
        Assert.Equal(new RuleSetView(header.LoadedAt, "anciennes règles.json", "2026-11-20T08:00:00Z", "fr", 1), view.RuleSet);
        var rule = Assert.Single(view.Rules);
        Assert.Equal(("PRET-001", RuleStatus.Approved, new RuleTextEntry("fr", "Prêt d’une œuvre"), new RuleTextEntry("fr", MuseumRules.Body)),
            (rule.Id, rule.Status, rule.Title, rule.Text));
        Assert.Equal((new RuleTextEntry("en", "A loan to another museum."), 2, "Conservation "), (rule.Example, rule.SourceVersion, rule.ApprovedBy));
        Assert.Equal((new DateOnly(2026, 11, 25), new DateOnly(2026, 11, 26), "https://intranet.example/regles/PRET-001"),
            (rule.ApprovedOn, rule.UpdatedOn, rule.Url));
        var step = project.Database.Get<Step>(Step.KeyOf(first));
        Assert.Equal([new RuleStepView(first, project.RootMapId, step.Code, step.Label), new RuleStepView(second, project.RootMapId, "PRJ-E002", "Étape 1")],
            rule.Steps);
        Assert.Empty(view.Unknown);
        Assert.Empty(view.RetiredStillCited);
    }

    [Fact]
    public async Task A_contributor_sees_the_draft_of_his_step_and_the_validated_version_of_the_others()
    {
        var project = new TestProject();
        MuseumRules.Loaded(project, "fr", MuseumRules.Stored(project, "PRET-001", "Prêt d’une œuvre"), MuseumRules.Stored(project, "PRET-002", "Retour"));
        var his = project.Step(0, assignee: project.Contributor.Id);
        var other = project.Step(1);
        MuseumRules.Sheet(project, his, "PRET-001", ["PRET-002"]);
        MuseumRules.Sheet(project, other, "ASSUR-7", ["PRET-002"]);
        project.ActingAs(project.Contributor);

        var view = await ReadAsync(project);

        Assert.Equal([his], StepsOf(view, "PRET-001"));
        Assert.Equal([other], StepsOf(view, "PRET-002"));
        Assert.Empty(view.Unknown);
    }

    [Fact]
    public async Task A_reader_never_learns_a_number_that_only_a_draft_cites()
    {
        var project = new TestProject();
        MuseumRules.Loaded(project, "fr", MuseumRules.Stored(project, "PRET-001", "Prêt d’une œuvre"));
        var step = project.Step(0);
        MuseumRules.Sheet(project, step, "ASSUR-7,PRET-001", []);

        project.ActingAs(project.Reader);
        var read = await ReadAsync(project);
        project.ActingAs(project.Facilitator);
        var facilitated = await ReadAsync(project);

        Assert.Empty(read.Unknown);
        Assert.Empty(StepsOf(read, "PRET-001"));
        Assert.Equal("ASSUR-7", Assert.Single(facilitated.Unknown).Id);
        Assert.Equal([step], StepsOf(facilitated, "PRET-001"));
    }

    [Fact]
    public async Task An_unknown_number_is_listed_with_its_steps()
    {
        var project = new TestProject();
        var step = project.Step(0);
        MuseumRules.Sheet(project, step, null, ["ASSUR-7", "PRET-001"]);
        project.ActingAs(project.Reader);

        var view = await ReadAsync(project);

        Assert.Null(view.RuleSet);
        Assert.Empty(view.Rules);
        Assert.Equal(["ASSUR-7", "PRET-001"], view.Unknown.Select(unknown => unknown.Id));
        Assert.All(view.Unknown, unknown => Assert.Equal(step, Assert.Single(unknown.Steps).StepId));
    }

    [Fact]
    public async Task A_retired_rule_still_cited_is_listed()
    {
        var project = new TestProject();
        MuseumRules.Loaded(project, "fr", MuseumRules.Stored(project, "PRET-002", "Retour"),
            MuseumRules.Stored(project, "pret-002", "Ancien retour", RuleStatus.Retired), MuseumRules.Stored(project, "PRET-009", "Ancien prêt", RuleStatus.Retired));
        var step = project.Step(0);
        MuseumRules.Sheet(project, step, null, ["pret-002"]);
        project.ActingAs(project.Reader);

        var view = await ReadAsync(project);

        Assert.Equal(["PRET-002", "PRET-009", "pret-002"], view.Rules.Select(rule => rule.Id));
        Assert.Equal(["pret-002"], view.RetiredStillCited);
        Assert.Equal(RuleStatus.Retired, view.Rules[2].Status);
        Assert.Equal([step], StepsOf(view, "pret-002"));
    }

    /// <summary>The four examples of the contract `regles-1.0`, section 5, where the six steps choose the language shown.</summary>
    [Theory]
    [InlineData("pt", "en", "en,pt-BR", "pt-BR")]
    [InlineData("fr", "pt", "es,pt-BR", "pt-BR")]
    [InlineData("en", null, "fr,und", "und")]
    [InlineData("fr", null, "pt-BR,pt-ao", "pt-ao")]
    public async Task Each_text_is_shown_by_the_six_steps_for_the_language_asked(string asked, string? defaultLanguage, string keys, string shown)
    {
        var project = new TestProject();
        var text = MuseumRules.Text([.. keys.Split(',').Select(key => (key, "Texte " + key))]);
        MuseumRules.Loaded(project, defaultLanguage, new Rule(project.ProjectId, "PRET-001", text, text, RuleStatus.Approved) { Example = text });

        var rule = Assert.Single((await ReadAsync(project, asked)).Rules);

        Assert.Equal(new RuleTextEntry(shown, "Texte " + shown), rule.Title);
        Assert.Equal((shown, shown), (rule.Text.Language, rule.Example!.Value.Language));
    }

    [Fact]
    public async Task A_language_asked_that_is_no_code_starts_at_the_default_language()
    {
        var project = new TestProject();
        var text = MuseumRules.Text(("en", "Loan"), ("pt", "Empréstimo"), ("pt-BR", "Empréstimo de obra"));
        MuseumRules.Loaded(project, "en", new Rule(project.ProjectId, "PRET-001", text, text, RuleStatus.Approved));

        var asCode = await ReadAsync(project, "pt-BR");
        var noCode = await ReadAsync(project, "pt_BR");

        Assert.Equal("pt-BR", asCode.Rules[0].Title.Language);
        Assert.Equal(("en", "pt_BR"), (noCode.Rules[0].Title.Language, noCode.Language));
        Assert.Null(noCode.Rules[0].Example);
    }

    [Fact]
    public async Task The_preview_says_the_default_language_before_and_after()
    {
        var project = new TestProject();
        MuseumRules.Loaded(project, "fr", MuseumRules.Stored(project, "PRET-001", "Prêt d’une œuvre"));

        var changed = await PreviewAsync(project, MuseumRules.UploadIn("en", MuseumRules.Input("PRET-001", "Prêt d’une œuvre")));
        var emptied = await PreviewAsync(project, MuseumRules.UploadIn("en"));
        project.Database.RemoveWhere<IRecord>(record => record is RuleSet or Rule);
        var first = await PreviewAsync(project, MuseumRules.UploadIn(null, MuseumRules.Input("PRET-001", "Prêt d’une œuvre")));

        Assert.Equal(("fr", "en", MuseumRules.GeneratedAt), (changed.DefaultLanguageBefore, changed.DefaultLanguageAfter, changed.GeneratedAt));
        Assert.Equal(["PRET-001"], changed.Modified);
        Assert.Equal(("fr", (string?)null, 0), (emptied.DefaultLanguageBefore, emptied.DefaultLanguageAfter, emptied.Count));
        Assert.Equal(["PRET-001"], emptied.Removed);
        Assert.Equal(((string?)null, (string?)null, 0), (first.DefaultLanguageBefore, first.DefaultLanguageAfter, first.CurrentCount));
    }

    [Fact]
    public async Task The_label_of_a_step_follows_the_language_asked_when_it_is_translated_into_it()
    {
        var project = new TestProject();
        MuseumRules.Loaded(project, "fr", MuseumRules.Stored(project, "PRET-001", "Prêt d’une œuvre"));
        var translated = project.Step(0);
        var untranslated = project.Step(1);
        MuseumRules.Sheet(project, translated, "PRET-001", ["PRET-001"]);
        MuseumRules.Sheet(project, untranslated, "PRET-001", ["PRET-001"]);
        project.Database.Add(new Translation(TranslationObject.Step, translated, TranslationField.Label, "en", "Prepare the loan",
            TranslationSource.Manual, TestProject.Now, project.Facilitator.Id));
        // A translation into the language of origin is never shown: the text entered is (LocalizedText).
        project.Database.Add(new Translation(TranslationObject.Step, translated, TranslationField.Label, "fr", "Préparer le prêt",
            TranslationSource.Manual, TestProject.Now, project.Facilitator.Id));
        project.ActingAs(project.Reader);

        IReadOnlyList<string> Labels(RulesView view) => [.. view.Rules.Single().Steps.Select(step => step.Label)];

        Assert.Equal(["Prepare the loan", "Étape 1"], Labels(await ReadAsync(project, "en")));
        Assert.Equal(["Étape 0", "Étape 1"], Labels(await ReadAsync(project, "de")));
        Assert.Equal(["Étape 0", "Étape 1"], Labels(await ReadAsync(project, "fr")));
        Assert.Equal(["Étape 0", "Étape 1"], Labels(await ReadAsync(project, "EN")));
    }

    [Fact]
    public async Task The_queries_ask_for_the_rules_the_sheets_and_for_the_reading_the_translations()
    {
        var project = new TestProject();
        var both = WorkspaceContent.Rules | WorkspaceContent.Sheets;

        await ReadAsync(project);
        Assert.Equal(both | WorkspaceContent.Translations, project.Database.LoadedContents[^1]);
        await PreviewAsync(project, MuseumRules.Upload(MuseumRules.Input("PRET-001", "Prêt d’une œuvre")));
        Assert.Equal(both, project.Database.LoadedContents[^1]);
    }
}
