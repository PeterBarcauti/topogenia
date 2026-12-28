// PmapRulesCopyTests.cs
// What each copy of a project carries of its business rules (1.6, ADR 128, cadrage of the lot 3, 2.2): the numbers of the sheets as the viewer sees them, and the rule set whole, the rules cited only, or nothing, by method of the port.

using Topogenia.Application.Ports;
using Topogenia.Domain.Model;
using Topogenia.Domain.Rules;
using Topogenia.Domain.Sheets;
using Topogenia.Domain.Workspace;
using Topogenia.Interchange.Pmap;
using static Topogenia.Interchange.Tests.Pmap.PmapBuildTests;
using static Topogenia.Interchange.Tests.Pmap.PmapReaderTests;

namespace Topogenia.Interchange.Tests.Pmap;

public sealed class PmapRulesCopyTests
{
    public static readonly DateTime LoadedAt = new(2026, 11, 25, 9, 12, 0, DateTimeKind.Utc);

    private static readonly SheetViewer Facilitator = new(true, true);

    private static readonly SheetViewer Reader = new(false, false);

    private static readonly PmapFiles Format = new();

    private static readonly PmapExtras NoExtras = new([], []);

    private const string File = """
        {
          "format": "topogenia",
          "version": "1.5",
          "project": { "name": "Demande d'achat", "code": "ACH" },
          "map": {
            "lanes": [ { "id": "c1", "name": "Demandeur" }, { "id": "c2", "name": "Acheteur" } ],
            "steps": [
              { "id": "e1", "lane": "c1", "label": "Saisir la demande" },
              { "id": "e2", "lane": "c2", "label": "Comparer les devis" },
              { "id": "e3", "lane": "c2", "label": "Commander", "sub_map": {
                  "lanes": [ { "id": "c3", "name": "Acheteur" } ],
                  "steps": [ { "id": "e4", "lane": "c3", "label": "Signer", "sheet": { "purpose": "Engager la commande." } } ],
                  "flows": [] } }
            ],
            "flows": [ { "source": "e1", "target": "e2" }, { "source": "e2", "target": "e3" } ]
          }
        }
        """;

    public static RuleInput Rule(string id, string title) => new(id, new RuleTextInput(null, [new RuleLanguageInput("fr", title)]),
        new RuleTextInput(null, [new RuleLanguageInput("fr", "Le texte de " + id + ".")]), null, "approved", null, null, null, null, null);

    /// <summary>
    /// The project of the file with a rule set of three rules (ACH-001, ACH-007, ACH-020) and its sheets citing: the first,
    /// ACH-001 in its validated version, ACH-001 and ACH-007 in its draft; the second, ACH-099, which the rule set does not
    /// know, in a draft never validated; the step of the detail, none.
    /// </summary>
    public static ProjectWorkspace Project()
    {
        var (_, workspace) = Build(Read(File));
        var context = Context();
        var document = new RuleSetDocument("fr", "2026-11-24T08:00:00Z", [Rule("ACH-020", "Fournisseur agréé"), Rule("ACH-001", "Trois devis"), Rule("ACH-007", "Commande signée")]);
        RuleSetRules.Replace(workspace, context, RuleSetReading.Read(workspace.ProjectId, document).Content!, "regles-achats.json", LoadedAt);
        var first = StepOf(workspace, "Saisir la demande");
        Save(workspace, context, first, ["ACH-001"]);
        SheetWorkflow.Validate(workspace, context, first.Id);
        Save(workspace, context, first, ["ACH-001", "ACH-007"]);
        Save(workspace, context, StepOf(workspace, "Comparer les devis"), ["ACH-099"]);
        return workspace;
    }

    public static Step StepOf(ProjectWorkspace workspace, string label) => workspace.All<Step>().Single(step => step.Label == label);

    private static void Save(ProjectWorkspace workspace, OperationContext context, Step step, IReadOnlyList<string?> rules) =>
        SheetWorkflow.Save(workspace, context, step.Id, new SheetInput(new Dictionary<string, SheetFieldValue?>
        {
            [SheetContentReader.PurposeKey] = new("Le but de " + step.Label + ".", null),
        }, null, null) { Rules = rules });

    private static PmapDocument Held(PmapOutlineResult result) => Document(result.Document);

    /// <summary>The document a port gives, as the format holds it: its class is private to the format, its property is read.</summary>
    private static PmapDocument Document(IPmapDocument document) =>
        (PmapDocument)document.GetType().GetProperty("Document")!.GetValue(document)!;

    private static List<string> RuleIds(PmapDocument document) =>
        document.Rules is { } rules ? [.. rules.ContentFor(Guid.Empty).Rules.Select(rule => rule.Id)] : [];

    private static IReadOnlyList<string> Cited(PmapDocument document, int step) => document.Map.Steps[step].Sheet?.Rules ?? [];

    [Fact]
    public void A_whole_copy_carries_the_numbers_and_the_whole_rule_set()
    {
        var workspace = Project();

        var copy = Held(Format.Outline(workspace, _ => Facilitator, NoExtras));

        Assert.Equal(["ACH-001", "ACH-007", "ACH-020"], RuleIds(copy));
        Assert.Equal(("regles-achats.json", LoadedAt), (copy.Rules!.SourceName, copy.Rules.LoadedAt));
        var content = copy.Rules.ContentFor(Guid.Empty);
        Assert.Equal(("fr", "2026-11-24T08:00:00Z"), (content.DefaultLanguage, content.GeneratedAt));
        Assert.Equal(["ACH-001", "ACH-007"], Cited(copy, 0));
        Assert.Equal(["ACH-099"], Cited(copy, 1));
        // A whole copy without the sheets still carries the rule set.
        Assert.Equal(3, Format.Outline(workspace, null, NoExtras).Document.RuleCount);
    }

    [Fact]
    public void The_whole_copy_given_to_the_assistant_carries_neither_numbers_nor_rules()
    {
        var copy = Held(Format.Outline(Project(), _ => Facilitator, null));

        Assert.Null(copy.Rules);
        Assert.NotNull(copy.Map.Steps[0].Sheet);
        Assert.All(copy.Map.Steps, step => Assert.Empty(step.Sheet?.Rules ?? []));
    }

    [Fact]
    public void A_copy_of_a_map_carries_its_numbers_and_the_rules_they_cite()
    {
        var workspace = Project();

        var copy = Held(Format.OutlineBranch(workspace, workspace.RootMap.Id, _ => Facilitator, NoExtras));

        Assert.Equal(["ACH-001", "ACH-007"], RuleIds(copy));
        Assert.Equal(("regles-achats.json", LoadedAt), (copy.Rules!.SourceName, copy.Rules.LoadedAt));
        Assert.Equal(["ACH-001", "ACH-007"], Cited(copy, 0));
        Assert.Equal(["ACH-099"], Cited(copy, 1));
    }

    [Fact]
    public void The_project_as_pdf_carries_its_numbers_and_the_rules_they_cite()
    {
        var workspace = Project();

        var copy = Held(Format.OutlinePrint(workspace, workspace.RootMap.Id, _ => Reader));

        Assert.Equal(["ACH-001"], RuleIds(copy));
        Assert.Equal(["ACH-001"], Cited(copy, 0));
    }

    [Fact]
    public void The_view_in_bpmn_carries_the_numbers_and_never_the_rule_set()
    {
        var workspace = Project();

        var view = Held(Format.OutlineView(workspace, workspace.RootMap.Id, _ => Facilitator));

        Assert.Null(view.Rules);
        Assert.Equal(["ACH-001", "ACH-007"], Cited(view, 0));
    }

    [Fact]
    public void The_model_of_a_duplication_carries_the_whole_rule_set()
    {
        var model = Held(Format.Model(Project(), NoExtras));

        Assert.Equal(["ACH-001", "ACH-007", "ACH-020"], RuleIds(model));
        Assert.Equal(("regles-achats.json", LoadedAt), (model.Rules!.SourceName, model.Rules.LoadedAt));
        Assert.All(model.Map.Steps, step => Assert.Null(step.Sheet));
    }

    [Fact]
    public void A_proposal_carried_takes_the_numbers_of_the_sheets_it_takes_and_the_whole_rule_set_of_its_origin()
    {
        var workspace = Project();
        var code = StepOf(workspace, "Saisir la demande").Code;
        var proposal = Format.ReadProposal($$"""
            { "format": "topogenia", "version": "1.5", "project": { "name": "Proposition" },
              "map": { "lanes": [ { "id": "c1", "name": "Acheteur" } ],
                "steps": [ { "id": "{{code}}", "lane": "c1", "label": "Saisir la demande" }, { "id": "N1", "lane": "c1", "label": "Nouvelle" } ],
                "flows": [] } }
            """, Languages, "ACI");

        var carried = Document(Format.Carry(proposal, workspace, workspace.RootMap.Id, _ => Facilitator, NoExtras));

        Assert.Equal(["ACH-001", "ACH-007", "ACH-020"], RuleIds(carried));
        Assert.Equal(["ACH-001", "ACH-007"], Cited(carried, 0));
        Assert.Null(carried.Map.Steps[1].Sheet);
    }

    [Fact]
    public void A_map_that_cites_no_rule_has_no_rules_field()
    {
        var workspace = Project();
        var detail = workspace.SubMapOf(StepOf(workspace, "Commander").Id)!;

        var copy = Held(Format.OutlineBranch(workspace, detail.Id, _ => Facilitator, NoExtras));
        var print = Held(Format.OutlinePrint(workspace, detail.Id, _ => Facilitator));

        Assert.NotNull(copy.Map.Steps[0].Sheet);
        Assert.Null(copy.Rules);
        Assert.Null(print.Rules);
        Assert.DoesNotContain("\"rules\"", Format.Write(Format.OutlineBranch(workspace, detail.Id, _ => Facilitator, NoExtras).Document, "Test", LoadedAt), StringComparison.Ordinal);
    }

    [Fact]
    public void Cited_numbers_are_those_the_person_sees()
    {
        var workspace = Project();

        var forReader = Held(Format.OutlineBranch(workspace, workspace.RootMap.Id, _ => Reader, NoExtras));
        var forFacilitator = Held(Format.OutlineBranch(workspace, workspace.RootMap.Id, _ => Facilitator, NoExtras));

        Assert.Equal(["ACH-001"], Cited(forReader, 0));
        Assert.Equal(["ACH-001"], RuleIds(forReader));
        Assert.Equal(["ACH-001", "ACH-007"], Cited(forFacilitator, 0));
        Assert.Equal(["ACH-001", "ACH-007"], RuleIds(forFacilitator));
        // The second step has no validated version: the reader sees no sheet, and none of its numbers.
        Assert.Null(forReader.Map.Steps[1].Sheet);
    }

    [Fact]
    public void An_unknown_number_adds_no_rule()
    {
        var workspace = Project();
        var first = StepOf(workspace, "Saisir la demande");
        SheetWorkflow.Save(workspace, Context(), first.Id, new SheetInput(new Dictionary<string, SheetFieldValue?>
        {
            [SheetContentReader.PurposeKey] = new("Le but.", null),
        }, null, null));

        var copy = Held(Format.OutlineBranch(workspace, workspace.RootMap.Id, _ => Facilitator, NoExtras));

        Assert.Empty(Cited(copy, 0));
        Assert.Equal(["ACH-099"], Cited(copy, 1));
        Assert.Null(copy.Rules);
    }

    [Fact]
    public void The_assistant_outlines_carry_neither_numbers_nor_rules()
    {
        var workspace = Project();

        var outlines = new[]
        {
            Held(Format.Outline(workspace, _ => Facilitator, null)),
            Held(Format.OutlineMap(workspace, workspace.RootMap.Id, _ => Facilitator, null)),
            Held(Format.OutlineTree(workspace, workspace.RootMap.Id)),
        };

        Assert.All(outlines, outline => Assert.Null(outline.Rules));
        Assert.All(outlines.SelectMany(outline => outline.Map.Steps), step => Assert.Empty(step.Sheet?.Rules ?? []));
        Assert.NotNull(outlines[1].Map.Steps[0].Sheet);
    }
}
