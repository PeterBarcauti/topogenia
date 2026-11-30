// ChangeSetJsonRulesTests.cs
// The operation log gives back the rules, their header and the numbers of a sheet exactly, and reads a sheet written by 3.4 (plan 3.5, ADR 118).

using System.Text.Json.Nodes;
using Topogenia.Application.OperationLog;
using Topogenia.Domain.Model;
using Topogenia.Domain.Values;
using Topogenia.Domain.Workspace;

namespace Topogenia.Application.Tests.OperationLog;

public sealed class ChangeSetJsonRulesTests
{
    private static readonly Guid ProjectId = new("00000000-0000-0000-0000-0000000000a1");

    [Fact]
    public void A_sheet_entry_written_by_3_4_without_rule_ids_reads_back_with_no_rule_and_equal()
    {
        var sheet = (StepSheet)ChangeSetJsonTests.Sample(typeof(StepSheet), 1);
        var json = JsonNode.Parse(ChangeSetJson.Write(Modified(sheet, sheet)))!.AsArray();
        foreach (var change in json)
        {
            Assert.True(change!["before"]!.AsObject().Remove("rule_ids"));
            Assert.True(change["after"]!.AsObject().Remove("rule_ids"));
        }
        var written = json.ToJsonString();
        Assert.DoesNotContain("rule_ids", written, StringComparison.Ordinal);

        var read = ChangeSetJson.Read(written).Changes.Single();

        var before = Assert.IsType<StepSheet>(read.Before);
        var after = Assert.IsType<StepSheet>(read.After);
        Assert.Null(before.RuleIds);
        Assert.Null(after.RuleIds);
        Assert.Equal(sheet, before);
        Assert.Equal(sheet, after);
    }

    [Fact]
    public void The_numbers_of_a_sheet_come_back_as_written()
    {
        var sheet = (StepSheet)ChangeSetJsonTests.Sample(typeof(StepSheet), 1) with { RuleIds = "PRET-001,INCONNU-9" };

        var read = ChangeSetJson.Read(ChangeSetJson.Write(Modified(sheet, sheet))).Changes.Single();

        Assert.Equal("PRET-001,INCONNU-9", Assert.IsType<StepSheet>(read.After).RuleIds);
        Assert.Equal(sheet, read.Before);
    }

    [Fact]
    public void A_rule_comes_back_with_its_example_its_texts_and_their_order()
    {
        var rule = Loan() with
        {
            Example = Text(("fr", "Le musée prête une œuvre"), ("en", "The museum lends a work")),
            SourceVersion = 3,
            ApprovedBy = "Conservation ",
            ApprovedOn = new DateOnly(2026, 11, 2),
            UpdatedOn = new DateOnly(2026, 11, 24),
            Url = "https://rules.example.invalid/PRET-001",
        };
        var before = rule with { Status = RuleStatus.Proposed, Example = default };

        var json = ChangeSetJson.Write(Modified(before, rule));
        var read = ChangeSetJson.Read(json).Changes.Single();

        var after = Assert.IsType<Rule>(read.After);
        Assert.Equal(rule, after);
        Assert.Equal(before, read.Before);
        Assert.Equal(["en", "fr"], after.Title.Entries.Select(entry => entry.Language));
        Assert.Equal(rule.Text.Entries, after.Text.Entries);
        Assert.Equal(rule.Example.Entries, after.Example.Entries);
        Assert.Equal("Conservation ", after.ApprovedBy);
        Assert.Contains("\"title\":[{\"language\":\"en\",\"text\":\"Loan of a work\"},{\"language\":\"fr\",", json, StringComparison.Ordinal);
    }

    [Fact]
    public void An_empty_example_comes_back_empty()
    {
        var rule = Loan();

        var json = ChangeSetJson.Write(new ChangeSet([new RecordChange(ChangeKind.Created, null, rule)]));
        var read = Assert.IsType<Rule>(ChangeSetJson.Read(json).Changes.Single().After);

        Assert.Contains("\"example\":[]", json, StringComparison.Ordinal);
        Assert.True(read.Example.IsEmpty);
        Assert.Equal(rule, read);
    }

    [Fact]
    public void The_rule_set_comes_back_with_its_optional_texts_left_null()
    {
        var bare = new RuleSet(ProjectId, new DateTime(2026, 11, 24, 8, 0, 0, DateTimeKind.Utc).AddTicks(1234567), new Guid("00000000-0000-0000-0000-0000000000b2"));
        var full = bare with { DefaultLanguage = "sl-rozaj-biske", GeneratedAt = "2026-11-24T10:00:00.125+02:00", SourceName = "règles des prêts.json" };

        var read = ChangeSetJson.Read(ChangeSetJson.Write(Modified(bare, full))).Changes.Single();

        var before = Assert.IsType<RuleSet>(read.Before);
        Assert.Null(before.DefaultLanguage);
        Assert.Null(before.GeneratedAt);
        Assert.Null(before.SourceName);
        Assert.Equal(bare, before);
        Assert.Equal(full, read.After);
        Assert.Equal(DateTimeKind.Utc, before.LoadedAt.Kind);
    }

    private static Rule Loan() =>
        new(ProjectId, "PRET-001", Text(("fr", "Prêt d'une œuvre"), ("en", "Loan of a work")),
            Text(("en", "A work leaves the museum only with a signed loan agreement.")), RuleStatus.Approved);

    private static RuleText Text(params (string Language, string Text)[] entries) =>
        new(entries.Select(entry => new RuleTextEntry(entry.Language, entry.Text)));

    private static ChangeSet Modified(IRecord before, IRecord after) =>
        new([new RecordChange(ChangeKind.Modified, before, after)]);
}
