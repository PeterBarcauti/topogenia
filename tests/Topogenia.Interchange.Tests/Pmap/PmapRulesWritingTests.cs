// PmapRulesWritingTests.cs
// The writing of a .pmap (ADR 118, ADR 128): the 1.6 only for a rule set or a number cited, the oldest version otherwise, the texts of a rule as they are, every live text through the rule of removal in every version, a file that its reading would refuse never written.

using System.Text.Json;
using System.Text.Json.Nodes;
using Topogenia.Domain.Errors;
using Topogenia.Interchange.Pmap;
using Topogenia.Interchange.Schemas;
using Topogenia.Interchange.Tests.Support;
using static Topogenia.Interchange.Tests.Pmap.PmapReaderTests;

namespace Topogenia.Interchange.Tests.Pmap;

public sealed class PmapRulesWritingTests
{
    private static readonly DateTime At = new(2026, 11, 29, 9, 0, 0, DateTimeKind.Utc);

    private static string Write(PmapDocument document) => PmapWriter.Write(document, "Test", At);

    private static string VersionOf(string text) => JsonNode.Parse(text)!["version"]!.GetValue<string>();

    private static PmapDocument Example() => Read(Sample("demande-achat.pmap"));

    /// <summary>The example without its rule set nor the numbers of its sheet: a document of the 1.2.</summary>
    private static PmapDocument WithoutRules(PmapDocument document) => document with
    {
        Rules = null,
        Map = document.Map with { Steps = [.. document.Map.Steps.Select(step => step with { Sheet = step.Sheet is { } sheet ? sheet with { Rules = [] } : null })] },
    };

    private static PmapDocument WithLabel(PmapDocument document, int step, string label) => document with
    {
        Map = document.Map with { Steps = [.. document.Map.Steps.Select((item, index) => index == step ? item with { Label = label } : item)] },
    };

    private static DomainException Refusal(PmapDocument document) => Assert.Throws<DomainException>(() => Write(document));

    [Fact]
    public void A_document_with_rules_is_written_in_1_6()
    {
        var document = Example();

        var text = Write(document);

        Assert.Equal("1.6", VersionOf(text));
        var read = Read(text);
        Assert.Equal(["ACH-001", "ACH-007"], read.Rules!.ContentFor(Guid.Empty).Rules.Select(rule => rule.Id));
        Assert.Equal(("regles-achats.json", new DateTime(2026, 11, 25, 9, 12, 0, DateTimeKind.Utc)), (read.Rules.SourceName, read.Rules.LoadedAt));
        Assert.Contains("\"loaded_at\": \"2026-11-25T09:12:00Z\"", text, StringComparison.Ordinal);
        Assert.Equal(["ACH-001", "ACH-007", "ACH-012"], read.Map.Steps[2].Sheet!.Rules);
        // A number cited alone, without a rule set, is a content of the 1.6 too.
        Assert.Equal("1.6", VersionOf(Write(document with { Rules = null })));
    }

    [Fact]
    public void A_document_without_rules_keeps_its_older_version()
    {
        var plain = WithoutRules(Example());
        var glossary = plain with { Project = plain.Project with { Glossary = "devis = quote" } };
        var summary = plain with { Map = plain.Map with { Summary = new PmapSummary("La demande devient une commande.", new Dictionary<string, string>()) } };

        Assert.Equal(["1.2", "1.5", "1.4"], new[] { plain, glossary, summary }.Select(document => VersionOf(Write(document))));
        Assert.DoesNotContain("\"rules\"", Write(glossary), StringComparison.Ordinal);
    }

    [Fact]
    public void Rule_texts_are_written_as_they_are()
    {
        var text = Write(Example()).Replace("Trois devis au-delà d'un seuil", "  <b>Trois</b> devis & \uD83D\uDCC4 au-delà  ", StringComparison.Ordinal);
        var document = Read(text);

        var again = Read(Write(document));

        var title = again.Rules!.ContentFor(Guid.Empty).Rules[0].Title.Entries.Single(entry => entry.Language == "fr").Text;
        Assert.Equal("  <b>Trois</b> devis & \uD83D\uDCC4 au-delà  ", title);
        Assert.Equal(["en", "fr"], again.Rules.ContentFor(Guid.Empty).Rules[0].Title.Entries.Select(entry => entry.Language));
    }

    [Theory]
    [InlineData("1.2")]
    [InlineData("1.5")]
    [InlineData("1.6")]
    public void Every_text_leaves_cleaned_in_every_version(string version)
    {
        var plain = WithoutRules(Example());
        var document = version switch
        {
            "1.6" => Example(),
            "1.5" => plain with { Project = plain.Project with { Glossary = "devis\u202E = quote" } },
            _ => plain,
        };
        var sheet = document.Map.Steps[2].Sheet!;
        var dirty = WithLabel(document, 1, "\u202ASaisir la demande\u2069") with
        {
            Project = document.Project with { Name = "Demande\uFFFF d'achat", Description = "\u202B", Translations = new Dictionary<string, string> { ["en"] = "Purchase\u2066 request" } },
            Uncertainties = ["A v\u202Derifier"],
        };
        dirty = dirty with
        {
            Map = dirty.Map with
            {
                Lanes = [.. dirty.Map.Lanes.Select(lane => lane with { Name = lane.Name + "\u202C" })],
                Steps = [.. dirty.Map.Steps.Select((step, index) => index == 2 ? step with
                {
                    Sheet = sheet with { Actor = "\uFFFEL'acheteur", Outputs = [new PmapDocumentEntry(null, "Devis\u2067", "https://example.com/de\u202Evis", false, null)] },
                } : step)],
            },
        };

        var text = Write(dirty);

        Assert.Equal(version, VersionOf(text));
        Assert.DoesNotContain(text, c => c is >= '\u202A' and <= '\u202E' or >= '\u2066' and <= '\u2069' or '\uFFFE' or '\uFFFF');
        Assert.DoesNotContain("\\u202", text, StringComparison.Ordinal);
        var read = Read(text);
        Assert.Equal(("Demande d'achat", (string?)null, "Purchase request"), (read.Project.Name, read.Project.Description, read.Project.Translations["en"]));
        Assert.Equal(("Saisir la demande", "Demandeur"), (read.Map.Steps[1].Label, read.Map.Lanes[0].Name));
        Assert.Equal(("L'acheteur", "Devis", "https://example.com/devis"),
            (read.Map.Steps[2].Sheet!.Actor, read.Map.Steps[2].Sheet!.Outputs[0].Name, read.Map.Steps[2].Sheet!.Outputs[0].Location));
        Assert.Equal(["A verifier"], read.Uncertainties);
        if (version == "1.5")
            Assert.Equal("devis = quote", read.Project.Glossary);
    }

    [Fact]
    public void A_required_text_emptied_refuses_the_writing()
    {
        var document = Example();
        var sheet = document.Map.Steps[2].Sheet!;
        PmapDocument WithOutput(string name, string? location) => document with
        {
            Map = document.Map with
            {
                Steps = [.. document.Map.Steps.Select((step, index) => index == 2
                    ? step with { Sheet = sheet with { Outputs = [new PmapDocumentEntry(null, name, location, false, null)] } } : step)],
            },
        };

        var label = Refusal(WithLabel(document, 1, " \u202E "));
        var tag = Refusal(WithLabel(document, 1, "<\u202Eb>Saisir"));
        var address = Refusal(WithOutput("Devis", "\\\\\u202E"));
        var name = Refusal(WithOutput("\u2066\u2069", null));

        Assert.Equal(
            [(ErrorCodes.RequiredField, "step.label"), (ErrorCodes.HtmlForbidden, "step.label"), (ErrorCodes.InvalidAddress, "document.location"), (ErrorCodes.RequiredField, "document.name")],
            new[] { label, tag, address, name }.Select(refusal => (refusal.Code, (string)refusal.Details["field"]!)));
        // An optional text emptied is left out.
        Assert.DoesNotContain("\"description\"", Write(document with { Project = document.Project with { Description = "\u202E" } }), StringComparison.Ordinal);
    }

    [Fact]
    public void The_written_file_1_6_follows_its_schema()
    {
        var schema = new SchemaValidator(JsonDocument.Parse(File.ReadAllText(Path.Combine(RepositoryRoot.Path, "schemas", "pmap-1.6.schema.json"))).RootElement);

        var text = Write(Example());

        Assert.Equal("1.6", VersionOf(text));
        Assert.Empty(schema.Validate(JsonDocument.Parse(text).RootElement));
    }

    [Fact]
    public void A_written_file_escapes_its_strings_by_the_table_of_the_format()
    {
        var text = Write(WithLabel(Example(), 1, "Saisir\u00A0la\u2028demande \u0378 \uE000"));

        Assert.Contains("\"label\": \"Saisir\\u00A0la\\u2028demande \u0378 \\uE000\"", text, StringComparison.Ordinal);
        Assert.Contains("\"Trois devis au-delà d'un seuil\"", text, StringComparison.Ordinal);
        Assert.Contains("\"Seuil de 5 000 EUR : un achat de 7 200 EUR demande trois devis.\"", text, StringComparison.Ordinal);
        Assert.Equal("Saisir\u00A0la\u2028demande \u0378 \uE000", Read(text).Map.Steps[1].Label);
    }

    [Fact]
    public void A_lone_surrogate_is_never_written()
    {
        var document = Example();
        var lane = document.Map.Lanes[0] with { Id = "c\uD800" };

        Assert.Throws<ArgumentException>(() => Write(document with { Map = document.Map with { Lanes = [lane, .. document.Map.Lanes.Skip(1)] } }));
    }

    [Fact]
    public void A_file_its_reading_would_refuse_for_its_size_is_not_written()
    {
        var document = WithoutRules(Example());
        var line = new string('x', 1024 * 1024);

        var refusal = Assert.Throws<DomainException>(() => Write(document with { Uncertainties = [.. Enumerable.Repeat(line, 8)] }));

        Assert.Equal((ErrorCodes.FileTooLarge, (object?)8), (refusal.Code, refusal.Details["max"]));
        Assert.Equal("1.2", VersionOf(Write(document with { Uncertainties = [.. Enumerable.Repeat(line, 7)] })));
    }
}
