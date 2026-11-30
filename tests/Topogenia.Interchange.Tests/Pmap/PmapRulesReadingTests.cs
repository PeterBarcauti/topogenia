// PmapRulesReadingTests.cs
// The reading of a .pmap 1.6 (ADR 118, ADR 128): its rule set and the numbers its sheets cite, a dropped character refused anywhere, the guards of the file before the core, a file 1.5 still read and cleaned, a proposal keeping no rule.

using System.Text.Json.Nodes;
using Topogenia.Domain.Errors;
using Topogenia.Domain.Values;
using Topogenia.Interchange.Pmap;
using static Topogenia.Interchange.Tests.Pmap.PmapReaderTests;

namespace Topogenia.Interchange.Tests.Pmap;

public sealed class PmapRulesReadingTests
{
    private static readonly Guid ProjectId = Guid.Parse("6b2f0d1e-3c4a-4b5d-8e6f-7a8b9c0d1e2f");

    /// <summary>The published example of a file 1.6, changed as told.</summary>
    private static string Example(Action<JsonObject>? change = null)
    {
        var document = JsonNode.Parse(Sample("demande-achat.pmap"))!.AsObject();
        change?.Invoke(document);
        return document.ToJsonString();
    }

    private static JsonObject RuleSet(JsonObject document) => document["rules"]!.AsObject();

    private static JsonObject Rule(JsonObject document, int index) => RuleSet(document)["items"]![index]!.AsObject();

    private static JsonObject Step(JsonObject document, int index) => document["map"]!["steps"]![index]!.AsObject();

    private static List<(string Path, string Code)> Places(string text) => [.. Faults(text).Select(fault => (fault.Path, fault.Code))];

    private static string Whole15(string label = "Recevoir", string glossary = "demande = request", string comment = "On reçoit la demande.",
        string location = "https://example.com/demande", string code = "COM-I001") => $$"""
        {
          "format": "topogenia",
          "version": "1.5",
          "project": { "name": "Commentaires", "glossary": "{{glossary}}" },
          "map": {
            "lanes": [{{TwoLanes}}],
            "steps": [
              { "id": "e1", "lane": "c1", "label": "{{label}}", "comment": { "text": "{{comment}}" },
                "sheet": { "outputs": [ { "id": "d1", "name": "Demande", "location": "{{location}}" } ] } },
              { "id": "e2", "lane": "c2", "label": "Traiter",
                "sheet": { "uses": [ { "document": "d1", "pain_point": "Demande incomplète", "pain_point_code": "{{code}}", "pain_point_status": "dropped" } ] } }
            ],
            "flows": [ { "source": "e1", "target": "e2", "comment": { "text": "La demande passe." } } ]
          }
        }
        """;

    [Fact]
    public void A_file_1_5_keeps_its_comments_and_glossary()
    {
        var document = Read(Whole15());

        Assert.Equal("demande = request", document.Project.Glossary);
        Assert.Equal("On reçoit la demande.", document.Map.Steps[0].Comment!.Text);
        Assert.Equal("La demande passe.", document.Map.Flows[0].Comment!.Text);
        var use = Assert.Single(document.Map.Steps[1].Sheet!.Uses);
        Assert.Equal(("COM-I001", "dropped"), (use.PainPointCode, use.PainPointStatus));
        Assert.Null(document.Rules);
        Assert.All(document.Map.Steps, step => Assert.Empty(step.Sheet!.Rules));
    }

    [Fact]
    public void The_rules_of_a_file_1_6_are_read()
    {
        var document = Read(Example());

        var rules = document.Rules!;
        Assert.Equal((2, "regles-achats.json", new DateTime(2026, 11, 25, 9, 12, 0, DateTimeKind.Utc), DateTimeKind.Utc),
            (rules.Count, rules.SourceName, rules.LoadedAt, rules.LoadedAt!.Value.Kind));
        var content = rules.ContentFor(ProjectId);
        Assert.Equal(("fr", "2026-11-24T08:00:00Z"), (content.DefaultLanguage, content.GeneratedAt));
        Assert.Equal(["ACH-001", "ACH-007"], content.Rules.Select(rule => rule.Id));
        Assert.All(content.Rules, rule => Assert.Equal(ProjectId, rule.ProjectId));
        var first = content.Rules[0];
        Assert.Equal([("en", "Three quotes above a threshold"), ("fr", "Trois devis au-delà d'un seuil")], first.Title.Entries.Select(entry => (entry.Language, entry.Text)));
        Assert.Equal((RuleStatus.Approved, 2, "Direction des achats", new DateOnly(2026, 11, 25), "https://example.com/rules?rule=ACH-001"),
            (first.Status, first.SourceVersion!.Value, first.ApprovedBy, first.ApprovedOn!.Value, first.Url));
        Assert.Equal("Aucune livraison n'est acceptée sans une commande signée.\nL'exception se demande par écrit.", content.Rules[1].Text.Entries.Single().Text);
        Assert.Equal(["ACH-001", "ACH-007", "ACH-012"], document.Map.Steps[2].Sheet!.Rules);

        var handWritten = Read(Example(document => RuleSet(document).Remove("loaded_at")));
        Assert.Null(handWritten.Rules!.LoadedAt);
        var sheetOnly = Read(Example(document => document.Remove("rules")));
        Assert.Null(sheetOnly.Rules);
        Assert.Equal(3, sheetOnly.Map.Steps[2].Sheet!.Rules.Count);
    }

    [Fact]
    public void A_rules_block_in_a_file_1_5_is_an_unknown_property()
    {
        var faults = Places(Example(document => document["version"] = "1.5"));

        Assert.Equal([("rules", FileErrorCodes.UnknownProperty), ("map.steps[2].sheet.rules", FileErrorCodes.UnknownProperty)], faults);
    }

    [Fact]
    public void A_dropped_character_anywhere_in_a_file_1_6_is_a_fault()
    {
        var faults = Faults(Example(document =>
        {
            document["generated_by"] = "outil\u202E";
            document["project"]!["name"] = "Demande\u2066 d'achat";
            document["map"]!["lanes"]![0]!["name"] = "Deman\uFFFFdeur";
            Step(document, 1)["translations"] = new JsonObject { ["en\u202B"] = "Enter the request" };
            Step(document, 2)["label"] = "Comparer\u202D les devis";
            document["uncertainties"] = new JsonArray("A v\u202Aerifier");
        }));

        Assert.Equal(
            [("project.name", "name"), ("map.lanes[0].name", "name"), ("map.steps[1].translations", "translations"), ("map.steps[2].label", "label"),
                ("generated_by", "generated_by"), ("uncertainties[0]", "uncertainties")],
            faults.Where(fault => fault.Code == ErrorCodes.InvalidValue).Select(fault => (fault.Path, (string)fault.Values["field"]!)));
        // The marks of direction and the joiners are kept: they carry no state.
        Assert.Equal("Comparer\u200E\u200F\u200C\u200D", Read(Example(document => Step(document, 2)["label"] = "Comparer\u200E\u200F\u200C\u200D")).Map.Steps[2].Label);
    }

    [Fact]
    public void A_file_1_5_with_a_dropped_character_is_read_cleaned()
    {
        var document = Read(Whole15(label: "\u202ARecevoir", glossary: "demande\u202E = request", comment: "On re\u2066çoit la demande.",
            location: "https://example.com/de\u202Bmande", code: "COM-\uFFFFI001"));

        Assert.Equal(("Recevoir", "demande = request", "On reçoit la demande."), (document.Map.Steps[0].Label, document.Project.Glossary, document.Map.Steps[0].Comment!.Text));
        Assert.Equal("https://example.com/demande", document.Map.Steps[0].Sheet!.Outputs[0].Location);
        Assert.Equal("COM-I001", document.Map.Steps[1].Sheet!.Uses[0].PainPointCode);
    }

    [Fact]
    public void A_carriage_return_in_a_rule_text_is_a_fault()
    {
        var faults = Faults(Example(document =>
        {
            Rule(document, 1)["text"]!["fr"] = "Aucune livraison.\r\nL'exception se demande par écrit.";
            Rule(document, 0)["example"]!["fr"] = "Seuil\rde 5 000 EUR.";
        }));

        Assert.Equal(
            [("rules.items[0].example.fr", "ACH-001", "character"), ("rules.items[1].text.fr", "ACH-007", "character")],
            faults.Select(fault => (fault.Path, (string)fault.Values["id"]!, (string)fault.Values["reason"]!)).Order());
        Assert.All(faults, fault => Assert.Equal(ErrorCodes.InvalidValue, fault.Code));
    }

    [Theory]
    [InlineData("dossier/regles.json")]
    [InlineData("C:regles.json")]
    [InlineData("dossier\\regles.json")]
    [InlineData(" regles.json")]
    [InlineData("regles.json ")]
    [InlineData("regles\u00A0")]
    [InlineData("")]
    [InlineData("regles\u0007.json")]
    [InlineData("regles\uFEFF.json")]
    public void A_file_name_with_a_path_or_a_blank_is_a_fault(string name)
    {
        var fault = Assert.Single(Faults(Example(document => RuleSet(document)["source_name"] = name)));

        Assert.Equal(("rules.source_name", ErrorCodes.InvalidValue), (fault.Path, fault.Code));
        Assert.Equal("règles des achats.json", Read(Example(document => RuleSet(document)["source_name"] = "règles des achats.json")).Rules!.SourceName);
        Assert.Equal(new string('r', 255), Read(Example(document => RuleSet(document)["source_name"] = new string('r', 255))).Rules!.SourceName);
        Assert.Single(Faults(Example(document => RuleSet(document)["source_name"] = new string('r', 256))));
    }

    [Theory]
    [InlineData("2026-11-25T09:12:00+02:00")]
    [InlineData("2026-11-25t09:12:00z")]
    [InlineData("2026-02-30T09:12:00Z")]
    [InlineData("2026-11-25T24:00:00Z")]
    [InlineData("2026-11-25T09:12:00.12345678901234567890123Z")]
    public void A_loaded_at_that_is_not_a_universal_instant_of_the_format_is_a_fault(string loadedAt)
    {
        var fault = Assert.Single(Faults(Example(document => RuleSet(document)["loaded_at"] = loadedAt)));

        Assert.Equal(("rules.loaded_at", ErrorCodes.InvalidValue), (fault.Path, fault.Code));
        Assert.Equal(new DateTime(2026, 11, 25, 9, 12, 0, DateTimeKind.Utc).AddTicks(1234567),
            Read(Example(document => RuleSet(document)["loaded_at"] = "2026-11-25T09:12:00.12345678Z")).Rules!.LoadedAt);
    }

    [Fact]
    public void A_plain_title_is_a_fault()
    {
        var fault = Assert.Single(Faults(Example(document => Rule(document, 0)["title"] = "Trois devis au-delà d'un seuil")));

        Assert.Equal(("rules.items[0].title", FileErrorCodes.NotAnObject), (fault.Path, fault.Code));
    }

    [Fact]
    public void A_title_without_language_or_with_FR_is_a_fault()
    {
        var none = Assert.Single(Faults(Example(document => Rule(document, 0)["title"] = new JsonObject())));
        var upper = Assert.Single(Faults(Example(document => Rule(document, 1)["title"] = new JsonObject { ["FR"] = "Commande signée" })));

        Assert.Equal(("rules.items[0].title", ErrorCodes.RequiredField, "no_language"), (none.Path, none.Code, (string)none.Values["reason"]!));
        Assert.Equal(("rules.items[1].title.FR", ErrorCodes.InvalidLanguage, "language"), (upper.Path, upper.Code, (string)upper.Values["reason"]!));
    }

    [Fact]
    public void A_number_cited_twice_is_a_fault()
    {
        var fault = Assert.Single(Faults(Example(document => Step(document, 2)["sheet"]!["rules"] = new JsonArray("ACH-001", "ACH-007", "ACH-001"))));

        Assert.Equal(("map.steps[2].sheet", ErrorCodes.InvalidValue, "rules"), (fault.Path, fault.Code, (string)fault.Values["field"]!));
        Assert.Equal(("map.steps[2].sheet.rules[1]", FileErrorCodes.NotAText),
            Places(Example(document => Step(document, 2)["sheet"]!["rules"] = new JsonArray("ACH-001", 7))).Single());
    }

    [Fact]
    public void A_rule_fault_names_its_rule_and_field()
    {
        var faults = Faults(Example(document =>
        {
            Rule(document, 0)["approved_on"] = "2026-02-30";
            Rule(document, 1)["id"] = "ACH-001";
            Rule(document, 1)["url"] = "https://example.com:0/r";
            RuleSet(document)["default_language"] = "FR";
        }));

        Assert.Equal(
            [
                ("rules.default_language", ErrorCodes.InvalidLanguage, null, "language"),
                ("rules.items[0].approved_on", ErrorCodes.InvalidValue, "ACH-001", "date"),
                ("rules.items[1].id", ErrorCodes.InvalidValue, "ACH-001", "duplicate"),
                ("rules.items[1].url", ErrorCodes.InvalidAddress, "ACH-001", "address"),
            ],
            faults.Select(fault => (fault.Path, fault.Code, (string?)fault.Values.GetValueOrDefault("id"), (string)fault.Values["reason"]!)));
        var tooLong = Assert.Single(Faults(Example(document => Rule(document, 0)["title"]!["en"] = new string('t', 201))));
        Assert.Equal(("rules.items[0].title.en", ErrorCodes.TextTooLong, 200), (tooLong.Path, tooLong.Code, (int)tooLong.Values["max"]!));
        Assert.Equal(("rules.items", FileErrorCodes.Required), Places(Example(document => RuleSet(document)["items"] = new JsonArray())).Single());
        Assert.Equal(("rules.items[1].colour", FileErrorCodes.UnknownProperty), Places(Example(document => Rule(document, 1)["colour"] = "red")).Single());
    }

    [Fact]
    public void A_proposal_keeps_no_rule()
    {
        var read = PmapReader.Read(Example(), new PmapReadSettings(Languages, "ACI", Proposal: true));

        Assert.True(read.Document is not null, string.Join("\n", read.Errors.Select(error => $"{error.Path} : {error.Code}")));
        Assert.Null(read.Document.Rules);
        Assert.Empty(read.Document.Map.Steps[2].Sheet!.Rules);
    }
}
