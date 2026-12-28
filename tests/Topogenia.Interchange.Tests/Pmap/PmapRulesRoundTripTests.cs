// PmapRulesRoundTripTests.cs
// A .pmap 1.6 opened, duplicated, inserted and proposed (ADR 118, ADR 128, cadrage of the lot 3, 2.2 and 2.8): the rule set goes with a whole copy, a duplication and a proposal, never with an insertion, and the numbers of the sheets always.

using Topogenia.Application.Ports;
using Topogenia.Domain.Model;
using Topogenia.Domain.Rules;
using Topogenia.Domain.Sheets;
using Topogenia.Domain.Workspace;
using Topogenia.Interchange.Pmap;
using static Topogenia.Interchange.Tests.Pmap.PmapBuildTests;
using static Topogenia.Interchange.Tests.Pmap.PmapReaderTests;
using static Topogenia.Interchange.Tests.Pmap.PmapRulesCopyTests;

namespace Topogenia.Interchange.Tests.Pmap;

public sealed class PmapRulesRoundTripTests
{
    private static readonly DateTime At = new(2026, 11, 29, 9, 0, 0, DateTimeKind.Utc);

    private static readonly SheetViewer Facilitator = new(true, true);

    private static readonly PmapFiles Format = new();

    /// <summary>A title of 200 code points beyond the basic plane: the longest title, 400 units of UTF-16.</summary>
    private static readonly string LongTitle = string.Concat(Enumerable.Repeat("\uD83D\uDCC4", 200));

    /// <summary>The project of the copies, its rule set replaced by texts a person would not enter: tags, leading spaces, points beyond the basic plane.</summary>
    private static ProjectWorkspace Origin()
    {
        var workspace = Project();
        static RuleTextInput Texts(params (string Language, string Text)[] entries) => new(null, [.. entries.Select(entry => new RuleLanguageInput(entry.Language, entry.Text))]);
        var document = new RuleSetDocument("fr", "2026-11-24T10:00:00+02:00",
        [
            new RuleInput("ACH-001", Texts(("fr", LongTitle), ("en", "  <Three> quotes & more")), Texts(("fr", "a < b > c\n  puis la suite \uD835\uDC9C")),
                Texts(("fr", "   Seuil de 5 000 EUR.")), "approved", 2, "  Direction <achats>", "2026-11-25", "2026-11-26", "https://example.com/rules?rule=ACH-001"),
            new RuleInput("ACH-007", Texts(("fr", "Commande signée")), Texts(("fr", "Aucune livraison sans commande.")), null, "retired", null, null, null, null, null),
            new RuleInput("ACH-020", Texts(("pt-BR", "Fornecedor"), ("pt", "Fornecedor aprovado")), Texts(("und", "Sans langue.")), null, "proposed", null, null, null, null, null),
        ]);
        RuleSetRules.Replace(workspace, Context(), RuleSetReading.Read(workspace.ProjectId, document).Content!, "règles des achats.json", LoadedAt);
        return workspace;
    }

    private static ProjectWorkspace Opened(PmapProjectBuild built) =>
        new(built.Project.Id, [built.Project, .. built.Changes.Changes.Select(change => change.After!)]);

    /// <summary>The rules of a project without the project they belong to: what a copy must give back.</summary>
    private static List<Rule> Rules(ProjectWorkspace workspace) => [.. RuleSetRules.RulesOf(workspace).Select(rule => rule with { ProjectId = Guid.Empty })];

    private static (string? Source, DateTime LoadedAt, string? Language, string? GeneratedAt) Header(ProjectWorkspace workspace)
    {
        var header = RuleSetRules.Of(workspace)!;
        return (header.SourceName, header.LoadedAt, header.DefaultLanguage, header.GeneratedAt);
    }

    private static string? Cited(ProjectWorkspace workspace, string label) =>
        workspace.All<StepSheet>().Single(sheet => sheet.StepId == StepOf(workspace, label).Id).RuleIds;

    [Fact]
    public void A_whole_copy_opened_again_keeps_the_rule_set_and_the_numbers()
    {
        var origin = Origin();
        var text = Format.Write(Format.Outline(origin, _ => Facilitator, new PmapExtras([], [])).Document, "Test", At);

        var opened = Opened(Format.Build(Context(), Format.Read(text, Languages, "ACI"), "COP", "Copie", Inputs()));

        Assert.Equal(Rules(origin), Rules(opened));
        Assert.Equal(LongTitle, RuleSetRules.RulesOf(opened)[0].Title.Entries.Single(entry => entry.Language == "fr").Text);
        Assert.Equal(Header(origin), Header(opened));
        Assert.Equal(DateTimeKind.Utc, RuleSetRules.Of(opened)!.LoadedAt.Kind);
        Assert.Equal(("ACH-001,ACH-007", "ACH-099"), (Cited(opened, "Saisir la demande"), Cited(opened, "Comparer les devis")));
    }

    [Fact]
    public void Loaded_at_is_kept_and_missing_takes_the_time_of_the_import()
    {
        var sample = Sample("demande-achat.pmap");

        var kept = Opened(Format.Build(Context(), Format.Read(sample, Languages, "ACI"), "ACH", "Achats", Inputs()));
        var missing = Opened(Format.Build(Context(), Format.Read(sample.Replace("\"loaded_at\": \"2026-11-25T09:12:00Z\",", "", StringComparison.Ordinal), Languages, "ACI"),
            "ACH", "Achats", Inputs()));

        Assert.Equal(("regles-achats.json", new DateTime(2026, 11, 25, 9, 12, 0, DateTimeKind.Utc), Creator), (RuleSetRules.Of(kept)!.SourceName, RuleSetRules.Of(kept)!.LoadedAt, RuleSetRules.Of(kept)!.LoadedBy));
        Assert.Equal((Context().Now, DateTimeKind.Utc), (RuleSetRules.Of(missing)!.LoadedAt, RuleSetRules.Of(missing)!.LoadedAt.Kind));
    }

    [Fact]
    public void A_duplication_keeps_the_rule_set()
    {
        var origin = Origin();

        var duplicate = Opened(Format.Build(Context(), Format.Model(origin, new PmapExtras([], [])).Document, "DUP", "Double", Inputs()));

        Assert.Equal(Rules(origin), Rules(duplicate));
        Assert.Equal(Header(origin), Header(duplicate));
        Assert.Empty(duplicate.All<StepSheet>());
    }

    [Fact]
    public void An_insertion_ignores_the_rule_set_and_keeps_the_numbers()
    {
        var target = Origin();
        var (rules, header) = (Rules(target), Header(target));
        var inserted = Format.ReadInsertion(Sample("demande-achat.pmap"), Languages, "ACI");
        var host = StepOf(target, "Signer");

        Format.Detail(Context(), target, inserted.Document, host.Id, Languages, withSheets: true);

        Assert.Equal(2, inserted.Document.RuleCount);
        Assert.Equal(rules, Rules(target));
        Assert.Equal(header, Header(target));
        var compared = target.StepsOf(target.SubMapOf(host.Id)!.Id).Single(step => step.Label == "Comparer les devis");
        Assert.Equal("ACH-001,ACH-007,ACH-012", target.All<StepSheet>().Single(sheet => sheet.StepId == compared.Id).RuleIds);
    }

    /// <summary>
    /// The three cases of an insertion into a project that has its own rule set (cadrage of the lot 3, 2.2 and 2.8: the rule
    /// set of the file is ignored, the numbers are kept): a number the project already has with another text keeps the text
    /// of the project; a number the file cites without a rule (ACH-012) adds no rule and stays cited, shown as a rule to be
    /// defined; a number of a rule the project retired (ACH-007) stays cited and the rule stays retired.
    /// </summary>
    [Fact]
    public void An_insertion_keeps_the_rules_of_the_project_for_a_number_taken_unknown_or_retired()
    {
        var target = Origin();
        var host = StepOf(target, "Signer");
        var file = Format.ReadInsertion(Sample("demande-achat.pmap"), Languages, "ACI");

        Format.Detail(Context(), target, file.Document, host.Id, Languages, withSheets: true);

        var rules = RuleSetRules.RulesOf(target).ToDictionary(rule => rule.Id, StringComparer.Ordinal);
        Assert.Equal(LongTitle, rules["ACH-001"].Title.Entries.Single(entry => entry.Language == "fr").Text);
        Assert.False(rules.ContainsKey("ACH-012"));
        Assert.Equal(Domain.Values.RuleStatus.Retired, rules["ACH-007"].Status);
        var compared = target.StepsOf(target.SubMapOf(host.Id)!.Id).Single(step => step.Label == "Comparer les devis");
        Assert.Equal(["ACH-001", "ACH-007", "ACH-012"], Domain.Values.RuleIdList.Split(target.All<StepSheet>().Single(sheet => sheet.StepId == compared.Id).RuleIds));
    }

    [Fact]
    public void A_proposal_opened_as_a_project_takes_the_rule_set_of_its_origin()
    {
        var origin = Origin();
        var code = StepOf(origin, "Saisir la demande").Code;
        var proposal = Format.ReadProposal($$"""
            { "format": "topogenia", "version": "1.6", "project": { "name": "Proposition" },
              "rules": { "items": [ { "id": "X-1", "title": { "fr": "Une règle de la proposition" }, "text": { "fr": "Jamais reprise." }, "status": "proposed" } ] },
              "map": { "lanes": [ { "id": "c1", "name": "Acheteur" } ],
                "steps": [ { "id": "{{code}}", "lane": "c1", "label": "Saisir la demande" }, { "id": "N1", "lane": "c1", "label": "Nouvelle", "sheet": { "rules": ["X-1"] } } ],
                "flows": [] } }
            """, Languages, "ACI");

        var opened = Opened(Format.Build(Context(), Format.Carry(proposal, origin, origin.RootMap.Id, _ => Facilitator, new PmapExtras([], [])), "PRO", "Proposition", Inputs()));

        Assert.Equal(Rules(origin), Rules(opened));
        Assert.Equal(Header(origin), Header(opened));
        Assert.Equal("ACH-001,ACH-007", Cited(opened, "Saisir la demande"));
        var added = StepOf(opened, "Nouvelle");
        Assert.DoesNotContain(opened.All<StepSheet>(), sheet => sheet.StepId == added.Id);
    }
}
