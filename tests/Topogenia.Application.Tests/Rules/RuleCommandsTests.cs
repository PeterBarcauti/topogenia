// RuleCommandsTests.cs
// The load and the removal of the rule set of a project through the command template: the right, the version of the project, all or nothing, outside the operation log (plan 3.5, ADR 118, ADR 125).

using Topogenia.Application.Audit;
using Topogenia.Application.Ports;
using Topogenia.Application.Rules;
using Topogenia.Application.Tests.Support;
using Topogenia.Domain.Errors;
using Topogenia.Domain.Model;
using Topogenia.Domain.Rules;
using Topogenia.Domain.Sheets;
using Topogenia.Domain.Values;

namespace Topogenia.Application.Tests.Rules;

/// <summary>
/// Fictional rules of a museum: as a document a reader of the file handed over (no reader is run here), as a rule set
/// already loaded, and the sheets that cite them, written outside any unit.
/// </summary>
internal static class MuseumRules
{
    public const string GeneratedAt = "2026-11-24T10:00:00.125+02:00";

    public const string FileName = "règles des prêts.json";

    public const string Body = "Toute sortie d’une œuvre demande un constat d’état.";

    public static RuleTextInput Plain(string text) => new(text, null);

    /// <summary>A rule of a document, with a plain title and a plain text.</summary>
    public static RuleInput Input(string id, string title, string status = "approved") =>
        new(id, Plain(title), Plain(Body), null, status, null, null, null, null, null);

    /// <summary>A document read without fault of its file, in French by default.</summary>
    public static RulesUpload Upload(params RuleInput?[] rules) => UploadIn("fr", rules);

    public static RulesUpload UploadIn(string? defaultLanguage, params RuleInput?[] rules) =>
        new(new RulesDocumentRead(new RuleSetDocument(defaultLanguage, GeneratedAt, rules), [], 0, false), FileName);

    /// <summary>A rule as a French document without fault gives it: what a load of <see cref="Input"/> writes.</summary>
    public static Rule Stored(TestProject project, string id, string title, RuleStatus status = RuleStatus.Approved) =>
        new(project.ProjectId, id, Text(("fr", title)), Text(("fr", Body)), status);

    public static RuleText Text(params (string Language, string Text)[] entries) =>
        new(entries.Select(entry => new RuleTextEntry(entry.Language, entry.Text)));

    /// <summary>A rule set already loaded: its header and its rules.</summary>
    public static RuleSet Loaded(TestProject project, string? defaultLanguage, params Rule[] rules)
    {
        var header = new RuleSet(project.ProjectId, TestProject.Now.AddDays(-2), project.Facilitator.Id)
        {
            DefaultLanguage = defaultLanguage,
            GeneratedAt = "2026-11-20T08:00:00Z",
            SourceName = "anciennes règles.json",
        };
        project.Database.Add(header);
        project.Database.Add(rules);
        return header;
    }

    /// <summary>
    /// The sheet of a step: its draft cites <paramref name="draft"/> (null: none); a validated version, when
    /// <paramref name="validated"/> is given, cites those numbers.
    /// </summary>
    public static void Sheet(TestProject project, Guid stepId, string? draft, string[]? validated = null)
    {
        var sheetId = project.NextId();
        project.Database.Add(new StepSheet(sheetId, stepId, SheetStatus.Draft, null, "Prêter une œuvre", null, null, null, null, "fr", null,
            TestProject.Now, project.Facilitator.Id, null, null, 1) { RuleIds = draft });
        if (validated is null)
            return;
        var content = new SheetContent(null, "Prêter une œuvre", null, null, null, [], null) { RuleIds = validated };
        project.Database.Add(new StepSheetVersion(project.NextId(), sheetId, 1, SheetJson.Freeze(content), null, null,
            project.Facilitator.Id, TestProject.Now) { SourceLanguage = "fr" });
    }

    public static IReadOnlyList<string> RuleIds(TestProject project) =>
        [.. project.Database.All<Rule>().Select(rule => rule.Id).Order(StringComparer.Ordinal)];

    public static RuleSet? Header(TestProject project) => project.Database.All<RuleSet>().SingleOrDefault();
}

public sealed class RuleCommandsTests
{
    private static CancellationToken Token => TestContext.Current.CancellationToken;

    [Fact]
    public async Task A_facilitator_loads_a_document_and_the_version_of_the_project_moves_on()
    {
        var project = new TestProject();
        var upload = MuseumRules.Upload(MuseumRules.Input("PRET-001", "Prêt d’une œuvre"), MuseumRules.Input("PRET-002", "Retour d’une œuvre", "proposed"));

        var outcome = await project.Runner.RunAsync(ImportRulesCommand.WithVersion(project.ProjectId, upload, 1), Token);

        Assert.Equal(new RuleSetChange(2, 0, 0), outcome.Result);
        Assert.Equal(2, project.Project.Version);
        var header = MuseumRules.Header(project)!;
        Assert.Equal((TestProject.Now, project.Facilitator.Id, "fr", MuseumRules.GeneratedAt, MuseumRules.FileName),
            (header.LoadedAt, header.LoadedBy, header.DefaultLanguage, header.GeneratedAt, header.SourceName));
        Assert.Equal(["PRET-001", "PRET-002"], MuseumRules.RuleIds(project));
        Assert.Equal(MuseumRules.Stored(project, "PRET-002", "Retour d’une œuvre", RuleStatus.Proposed),
            project.Database.Get<Rule>(Rule.KeyOf(project.ProjectId, "PRET-002")));
    }

    [Fact]
    public async Task A_document_with_a_fault_writes_nothing_and_names_every_fault()
    {
        var project = new TestProject();
        MuseumRules.Loaded(project, "fr", MuseumRules.Stored(project, "PRET-001", "Prêt d’une œuvre"));
        var untitled = MuseumRules.Input("PRET-002", "Retour") with { Title = null };
        var upload = MuseumRules.Upload(untitled, MuseumRules.Input("PRET-003", "Assurance", "valide"));

        var refusal = await Assert.ThrowsAsync<DomainException>(() =>
            project.Runner.RunAsync(ImportRulesCommand.WithVersion(project.ProjectId, upload, 1), Token));

        Assert.Equal(ErrorCodes.InvalidFile, refusal.Code);
        Assert.Equal(2, refusal.Details["count"]);
        var errors = Assert.IsAssignableFrom<IEnumerable<FileError>>(refusal.Details[FileError.DetailsKey]).ToList();
        Assert.Equal(["rules[0].title", "rules[1].status"], errors.Select(error => error.Path));
        Assert.Equal([ErrorCodes.RequiredField, ErrorCodes.InvalidValue], errors.Select(error => error.Code));
        AssertUnchanged(project, ["PRET-001"]);
    }

    [Fact]
    public async Task A_file_refused_by_its_reader_writes_nothing()
    {
        var project = new TestProject();
        MuseumRules.Loaded(project, "fr", MuseumRules.Stored(project, "PRET-001", "Prêt d’une œuvre"));
        FileError[] faults =
        [
            new("", "REGLES_JSON", new Dictionary<string, object?> { ["line"] = 3, ["column"] = 9 }),
            new("rules[0].version", "REGLES_TYPE", new Dictionary<string, object?> { ["expected"] = "integer" }),
        ];
        var upload = new RulesUpload(new RulesDocumentRead(null, faults, 7, false), MuseumRules.FileName);

        foreach (var run in new Func<Task>[]
        {
            () => project.Runner.RunAsync(ImportRulesCommand.WithVersion(project.ProjectId, upload, 1), Token),
            () => project.Queries.RunAsync(new PreviewRulesQuery(project.ProjectId, upload), Token),
        })
        {
            var refusal = await Assert.ThrowsAsync<DomainException>(run);
            Assert.Equal((ErrorCodes.InvalidFile, (object?)7), (refusal.Code, refusal.Details["count"]));
            Assert.Equal(faults, Assert.IsAssignableFrom<IEnumerable<FileError>>(refusal.Details[FileError.DetailsKey]));
        }
        AssertUnchanged(project, ["PRET-001"]);
    }

    [Fact]
    public async Task A_file_too_large_is_refused_with_its_bound_in_megabytes()
    {
        var project = new TestProject();
        var upload = new RulesUpload(new RulesDocumentRead(null, [], 0, true), MuseumRules.FileName);

        var refusal = await Assert.ThrowsAsync<DomainException>(() =>
            project.Runner.RunAsync(ImportRulesCommand.WithVersion(project.ProjectId, upload, 1), Token));

        Assert.Equal((ErrorCodes.FileTooLarge, (object?)5), (refusal.Code, refusal.Details["max"]));
        Assert.Equal(5, RulesDocumentRead.MaxBytes / (1024 * 1024));
        AssertUnchanged(project, []);
    }

    [Fact]
    public async Task A_stale_version_of_the_project_refuses_the_load()
    {
        var project = new TestProject();
        MuseumRules.Loaded(project, "fr", MuseumRules.Stored(project, "PRET-001", "Prêt d’une œuvre"));
        var upload = MuseumRules.Upload(MuseumRules.Input("PRET-002", "Retour d’une œuvre"));

        foreach (var stale in new Func<Task>[]
        {
            () => project.Runner.RunAsync(ImportRulesCommand.WithVersion(project.ProjectId, upload, 7), Token),
            () => project.Runner.RunAsync(RemoveRulesCommand.WithVersion(project.ProjectId, 7), Token),
        })
        {
            var refusal = await Assert.ThrowsAsync<DomainException>(stale);
            Assert.Equal(ErrorCodes.VersionConflict, refusal.Code);
        }
        AssertUnchanged(project, ["PRET-001"]);
        await project.Runner.RunAsync(ImportRulesCommand.WithVersion(project.ProjectId, upload, null), Token);
        Assert.Equal(["PRET-002"], MuseumRules.RuleIds(project));
    }

    [Fact]
    public async Task A_load_is_no_operation_of_a_map_and_leaves_nothing_to_undo()
    {
        var project = new TestProject();

        var outcome = await project.Runner.RunAsync(
            ImportRulesCommand.WithVersion(project.ProjectId, MuseumRules.Upload(MuseumRules.Input("PRET-001", "Prêt d’une œuvre")), 1), Token);
        var removal = await project.Runner.RunAsync(RemoveRulesCommand.WithVersion(project.ProjectId, 2), Token);

        Assert.Null(outcome.OperationId);
        Assert.Null(outcome.View);
        Assert.Null(outcome.History);
        Assert.Null(removal.OperationId);
        Assert.Null(removal.View);
        Assert.Empty(project.Database.Entries);
        Assert.Null(new ImportRulesCommand(project.ProjectId, MuseumRules.Upload()).LogKind);
        Assert.Null(new RemoveRulesCommand(project.ProjectId).LogKind);
    }

    [Fact]
    public async Task An_empty_list_of_rules_takes_the_rule_set_away()
    {
        var project = new TestProject();
        MuseumRules.Loaded(project, "fr", MuseumRules.Stored(project, "PRET-001", "Prêt d’une œuvre"), MuseumRules.Stored(project, "PRET-002", "Retour"));

        var outcome = await project.Runner.RunAsync(ImportRulesCommand.WithVersion(project.ProjectId, MuseumRules.Upload(), 1), Token);

        Assert.Equal(new RuleSetChange(0, 0, 2), outcome.Result);
        Assert.Null(MuseumRules.Header(project));
        Assert.Empty(MuseumRules.RuleIds(project));
        Assert.Equal(2, project.Project.Version);
        Assert.Equal(AuditKinds.RulesImported, Assert.Single(project.Database.All<AuditEvent>()).Kind);
    }

    [Fact]
    public async Task Removing_takes_the_rules_then_the_header_and_moves_the_version_on()
    {
        var project = new TestProject();
        MuseumRules.Loaded(project, "fr", MuseumRules.Stored(project, "PRET-001", "Prêt d’une œuvre"), MuseumRules.Stored(project, "pret-002", "Retour"));
        var step = project.Step(0);
        MuseumRules.Sheet(project, step, "PRET-001", ["PRET-001"]);

        var outcome = await project.Runner.RunAsync(RemoveRulesCommand.WithVersion(project.ProjectId, 1), Token);

        Assert.Equal(new RuleSetChange(0, 0, 2), outcome.Result);
        Assert.Null(MuseumRules.Header(project));
        Assert.Empty(MuseumRules.RuleIds(project));
        Assert.Equal(2, project.Project.Version);
        // The sheets keep their numbers, which become unknown to the rule set.
        Assert.Equal("PRET-001", Assert.Single(project.Database.All<StepSheet>()).RuleIds);
    }

    [Fact]
    public async Task Removing_without_rule_set_changes_nothing()
    {
        var project = new TestProject();

        var outcome = await project.Runner.RunAsync(RemoveRulesCommand.WithVersion(project.ProjectId, 1), Token);

        Assert.Equal(new RuleSetChange(0, 0, 0), outcome.Result);
        AssertUnchanged(project, []);
    }

    [Fact]
    public async Task The_file_name_is_handed_to_the_core_as_received()
    {
        var project = new TestProject();
        var rule = MuseumRules.Input("PRET-001", "Prêt d’une œuvre");
        var named = MuseumRules.Upload(rule) with { FileName = "export/" + MuseumRules.FileName };

        await project.Runner.RunAsync(ImportRulesCommand.WithVersion(project.ProjectId, named, 1), Token);
        Assert.Equal(MuseumRules.FileName, MuseumRules.Header(project)!.SourceName);

        await project.Runner.RunAsync(ImportRulesCommand.WithVersion(project.ProjectId, named with { FileName = null }, 2), Token);
        Assert.Null(MuseumRules.Header(project)!.SourceName);
    }

    [Fact]
    public async Task The_load_and_the_removal_ask_for_the_rule_set_only()
    {
        var project = new TestProject();
        var load = new ImportRulesCommand(project.ProjectId, MuseumRules.Upload(MuseumRules.Input("PRET-001", "Prêt d’une œuvre")));
        var removal = new RemoveRulesCommand(project.ProjectId);

        Assert.Equal((WorkspaceContent.Rules, WorkspaceContent.Rules), (load.Content, removal.Content));
        await project.Runner.RunAsync(load, Token);
        Assert.True(project.Database.LoadedContents[^1].HasFlag(WorkspaceContent.Rules));
        await project.Runner.RunAsync(removal, Token);
        Assert.True(project.Database.LoadedContents[^1].HasFlag(WorkspaceContent.Rules));
        Assert.Null(load.MapOf(null!));
        Assert.Null(removal.MapOf(null!));
    }

    [Fact]
    public async Task A_contributor_and_a_reader_may_neither_preview_nor_load_nor_remove()
    {
        var project = new TestProject();
        var upload = MuseumRules.Upload(MuseumRules.Input("PRET-001", "Prêt d’une œuvre"));
        foreach (var user in new[] { project.Contributor, project.Reader })
        {
            project.ActingAs(user);
            foreach (var run in new Func<Task>[]
            {
                () => project.Queries.RunAsync(new PreviewRulesQuery(project.ProjectId, upload), Token),
                () => project.Runner.RunAsync(new ImportRulesCommand(project.ProjectId, upload), Token),
                () => project.Runner.RunAsync(new RemoveRulesCommand(project.ProjectId), Token),
            })
                Assert.Equal(ErrorCodes.AccessDenied, (await Assert.ThrowsAsync<DomainException>(run)).Code);
        }
        AssertUnchanged(project, []);
        project.ActingAs(project.Admin);
        await project.Runner.RunAsync(new ImportRulesCommand(project.ProjectId, upload), Token);
        Assert.Equal(["PRET-001"], MuseumRules.RuleIds(project));
    }

    private static void AssertUnchanged(TestProject project, IReadOnlyList<string> ruleIds)
    {
        Assert.Equal(ruleIds, MuseumRules.RuleIds(project));
        Assert.Equal(1, project.Project.Version);
        Assert.Empty(project.Database.All<AuditEvent>());
        Assert.Empty(project.Database.Entries);
    }
}
