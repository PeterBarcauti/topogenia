// RuleAuditTests.cs
// The audit of a load and of a removal of the rule set: counts and the date the source gives, never a text of a rule, a number nor the name of the file (plan 3.5, ADR 118, ADR 125).

using System.Text.Json;
using Topogenia.Application.Audit;
using Topogenia.Application.Rules;
using Topogenia.Application.Tests.Support;
using Topogenia.Domain.Model;

namespace Topogenia.Application.Tests.Rules;

public sealed class RuleAuditTests
{
    private static CancellationToken Token => TestContext.Current.CancellationToken;

    [Fact]
    public async Task A_load_writes_its_counts_and_its_date_and_never_a_text_a_number_nor_the_file_name()
    {
        var project = new TestProject();
        MuseumRules.Loaded(project, "fr", MuseumRules.Stored(project, "PRET-001", "Prêt d’une œuvre"),
            MuseumRules.Stored(project, "PRET-002", "Retour d’une œuvre"), MuseumRules.Stored(project, "ASSUR-1", "Assurance"));
        var upload = MuseumRules.Upload(MuseumRules.Input("PRET-001", "Prêt d’une œuvre ou d’un objet"),
            MuseumRules.Input("PRET-002", "Retour d’une œuvre"), MuseumRules.Input("PRET-003", "Constat"), MuseumRules.Input("PRET-004", "Emballage"));

        await project.Runner.RunAsync(ImportRulesCommand.WithVersion(project.ProjectId, upload, 1), Token);

        var audit = Assert.Single(project.Database.All<AuditEvent>());
        Assert.Equal((AuditKinds.RulesImported, (Guid?)project.Facilitator.Id, (Guid?)project.ProjectId, TestProject.Now),
            (audit.Kind, audit.UserId, audit.ProjectId, audit.At));
        using var details = JsonDocument.Parse(audit.Details!);
        Assert.Equal(["added", "modified", "removed", "generated_at"], details.RootElement.EnumerateObject().Select(property => property.Name));
        Assert.Equal((2, 1, 1), (details.RootElement.GetProperty("added").GetInt32(), details.RootElement.GetProperty("modified").GetInt32(),
            details.RootElement.GetProperty("removed").GetInt32()));
        Assert.Equal(MuseumRules.GeneratedAt, details.RootElement.GetProperty("generated_at").GetString());
        foreach (var secret in new[] { "PRET", "ASSUR", "Prêt", "Constat", "Pr\\u00EA", "règles", "r\\u00E8gles", ".json" })
            Assert.DoesNotContain(secret, audit.Details!, StringComparison.OrdinalIgnoreCase);
    }

    [Fact]
    public async Task A_load_of_a_document_without_date_writes_a_null_date()
    {
        var project = new TestProject();
        var upload = MuseumRules.Upload(MuseumRules.Input("PRET-001", "Prêt d’une œuvre"));
        upload = upload with { Read = upload.Read with { Document = upload.Read.Document! with { GeneratedAt = null } } };

        await project.Runner.RunAsync(ImportRulesCommand.WithVersion(project.ProjectId, upload, 1), Token);

        Assert.Equal("""{"added":1,"modified":0,"removed":0,"generated_at":null}""", Assert.Single(project.Database.All<AuditEvent>()).Details);
    }

    [Fact]
    public async Task A_removal_writes_its_count()
    {
        var project = new TestProject();
        MuseumRules.Loaded(project, "fr", MuseumRules.Stored(project, "PRET-001", "Prêt d’une œuvre"), MuseumRules.Stored(project, "PRET-002", "Retour"));

        await project.Runner.RunAsync(RemoveRulesCommand.WithVersion(project.ProjectId, 1), Token);

        var audit = Assert.Single(project.Database.All<AuditEvent>());
        Assert.Equal((AuditKinds.RulesRemoved, (Guid?)project.Facilitator.Id, (Guid?)project.ProjectId), (audit.Kind, audit.UserId, audit.ProjectId));
        Assert.Equal("""{"removed":2}""", audit.Details);
    }

    [Fact]
    public async Task A_removal_that_changes_nothing_writes_no_event()
    {
        var project = new TestProject();

        await project.Runner.RunAsync(RemoveRulesCommand.WithVersion(project.ProjectId, 1), Token);

        Assert.Empty(project.Database.All<AuditEvent>());
        Assert.Equal(1, project.Project.Version);
    }

    [Fact]
    public void The_kinds_of_the_rule_set_are_those_of_a_project()
    {
        Assert.Equal("project.rules_imported", AuditKinds.RulesImported);
        Assert.Equal("project.rules_removed", AuditKinds.RulesRemoved);
    }
}
