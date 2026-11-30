// PmapCollection16Tests.cs
// A template collection carries .pmap 1.6 as it carries the versions before (ADR 114, ADR 128), and the published example of a .pmap 1.6 opens with its rule set and the numbers of its sheets.

using System.Text.Json;
using Topogenia.Domain.Errors;
using Topogenia.Domain.Model;
using Topogenia.Domain.Raci;
using Topogenia.Domain.Rules;
using Topogenia.Domain.Values;
using Topogenia.Domain.Workspace;
using Topogenia.Interchange.Pmap;
using Topogenia.Interchange.Schemas;
using Topogenia.Interchange.Tests.Support;
using static Topogenia.Interchange.Tests.Pmap.PmapBuildTests;
using static Topogenia.Interchange.Tests.Pmap.PmapCollectionReaderTests;
using static Topogenia.Interchange.Tests.Pmap.PmapReaderTests;

namespace Topogenia.Interchange.Tests.Pmap;

public sealed class PmapCollection16Tests
{
    [Fact]
    public void A_collection_holds_a_pmap_1_6()
    {
        var example = Sample("demande-achat.pmap");
        var faulty = example.Replace("\"label\": \"Saisir la demande\"", "\"label\": \"Saisir\\u202E la demande\"", StringComparison.Ordinal);
        var text = Collection([example, Process("Un"), faulty]);

        var read = PmapCollectionReader.Read(text, Settings);
        var collection = new PmapFiles().ReadCollection(text, Languages, RaciRules.KnownLetters);

        Assert.Empty(read.Errors);
        Assert.Equal((2, 3), (read.Processes[0].Read.Document!.Rules!.Count, read.Processes[0].Read.Document!.Map.Steps[2].Sheet!.Rules.Count));
        Assert.Null(read.Processes[1].Read.Document!.Rules);
        // A fault of a process 1.6 refuses that process only, as any fault of a process.
        Assert.Null(read.Processes[2].Read.Document);
        Assert.Equal(("map.steps[1].label", ErrorCodes.InvalidValue), (read.Processes[2].Read.Errors.Single().Path, read.Processes[2].Read.Errors.Single().Code));
        Assert.Equal((2, 0), (collection.Processes[0].Document!.RuleCount, collection.Processes[1].Document!.RuleCount));
        var schema = new SchemaValidator(JsonDocument.Parse(File.ReadAllText(Path.Combine(RepositoryRoot.Path, "schemas", "topogenia-collection-1.0.schema.json"))).RootElement);
        Assert.Empty(schema.Validate(JsonDocument.Parse(text).RootElement));
    }

    [Fact]
    public void The_example_demande_achat_opens_with_its_rules()
    {
        var format = new PmapFiles();

        var built = format.Build(Context(), format.Read(Sample("demande-achat.pmap"), Languages, "ACI"), "ACH", "Demande d'achat", Inputs());

        var workspace = new ProjectWorkspace(built.Project.Id, [built.Project, .. built.Changes.Changes.Select(change => change.After!)]);
        var header = RuleSetRules.Of(workspace)!;
        Assert.Equal(("fr", "2026-11-24T08:00:00Z", "regles-achats.json", new DateTime(2026, 11, 25, 9, 12, 0, DateTimeKind.Utc)),
            (header.DefaultLanguage, header.GeneratedAt, header.SourceName, header.LoadedAt));
        var rules = RuleSetRules.RulesOf(workspace);
        Assert.Equal([("ACH-001", RuleStatus.Approved), ("ACH-007", RuleStatus.Proposed)], rules.Select(rule => (rule.Id, rule.Status)));
        Assert.Equal(("Direction des achats", new DateOnly(2026, 11, 25), "https://example.com/rules?rule=ACH-001"), (rules[0].ApprovedBy, rules[0].ApprovedOn!.Value, rules[0].Url));
        var compare = workspace.All<Step>().Single(step => step.Label == "Comparer les devis");
        // ACH-012 is cited without being in the rule set: the sheet keeps it, the screen shows it as a rule to be defined.
        Assert.Equal("ACH-001,ACH-007,ACH-012", workspace.All<StepSheet>().Single(sheet => sheet.StepId == compare.Id).RuleIds);
        Assert.Equal(2, format.Read(Sample("demande-achat.pmap"), Languages, "ACI").RuleCount);
    }
}
