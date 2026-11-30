// SchemaCasesTests.cs
// The cases of the agreed format replayed against the code: each one has, by the validator of the application, the verdict of the published validator, and each one the reader refuses is refused by the reader.

using System.Text;
using System.Text.Json;
using System.Text.Json.Nodes;
using System.Text.RegularExpressions;
using Topogenia.Application.Ports;
using Topogenia.Domain.Errors;
using Topogenia.Domain.Model;
using Topogenia.Domain.Projects;
using Topogenia.Domain.Rules;
using Topogenia.Domain.Values;
using Topogenia.Domain.Workspace;
using Topogenia.Interchange.Json;
using Topogenia.Interchange.Packages;
using Topogenia.Interchange.Pmap;
using Topogenia.Interchange.Rules;
using Topogenia.Interchange.Schemas;
using Topogenia.Interchange.Tests.Pmap;
using Topogenia.Interchange.Tests.Support;

namespace Topogenia.Interchange.Tests.Format;

/// <summary>
/// `Format/Data/schema-cases.json` holds every case of the test of the schemas of the agreed format, each with the verdict of
/// ajv (the validator the format publishes its schemas for, ECMA-262 patterns) and whether the reader of the application
/// refuses it (a rule the schema cannot say). A case that differs is a finding to give back, never a case to remove. The
/// validator of the application reads the schemas of the files it validates, the package and the `.pmap`; the schema of a
/// document of rules is published for the tools that write one (it says its rules by keywords that validator does not
/// read, `oneOf` among them), and the application checks such a document by its reader and the core alone.
/// </summary>
public sealed class SchemaCasesTests
{
    private const string Inline = "inline";

    private const string RulesDocument = "regles-1.0";

    private static readonly Lazy<IReadOnlyList<JsonElement>> AllCases = new(LoadCases);

    private static readonly Dictionary<string, SchemaValidator> Validators = [];

    private static IReadOnlyList<JsonElement> LoadCases()
    {
        var path = Path.Combine(RepositoryRoot.Path, "tests", "Topogenia.Interchange.Tests", "Format", "Data", "schema-cases.json");
        using var document = JsonDocument.Parse(File.ReadAllBytes(path));
        return [.. document.RootElement.GetProperty("cases").EnumerateArray().Select(item => item.Clone())];
    }

    private static string Schema(JsonElement item) => item.GetProperty("schema").GetString()!;

    private static string Name(JsonElement item) => item.GetProperty("name").GetString()!;

    private static TheoryData<int, string> Indexes(Func<JsonElement, bool> keep)
    {
        var data = new TheoryData<int, string>();
        for (var index = 0; index < AllCases.Value.Count; index++)
        {
            if (keep(AllCases.Value[index]))
                data.Add(index, Name(AllCases.Value[index]));
        }
        return data;
    }

    public static TheoryData<int, string> SchemaCases => Indexes(item => Schema(item) is not Inline and not RulesDocument);

    public static TheoryData<int, string> RulesDocumentRefusals =>
        Indexes(item => Schema(item) == RulesDocument && item.GetProperty("readerRefuses").GetBoolean());

    public static TheoryData<int, string> PmapRefusals =>
        Indexes(item => Schema(item) == Pmap && item.GetProperty("readerRefuses").GetBoolean());

    private const string Pmap = "pmap-1.6";

    /// <summary>The faults the reader of a `.pmap` finds in a document, the languages of the tests of the reader installed.</summary>
    private static int PmapFaults(JsonElement document) =>
        PmapReader.Read(document.GetRawText(), new PmapReadSettings(PmapReaderTests.Languages, "ACI")).Errors.Count;

    private static JsonElement Example(string schema, string name) =>
        Assert.Single(AllCases.Value, item => Schema(item) == schema && Name(item) == name).GetProperty("document");

    private const string Package = "topogenia-package-2.5";

    /// <summary>The entries of a package whose cases a reader refuses: the rule set, the sheets and the milestones (T05, T07, T09).</summary>
    private static readonly Dictionary<string, string> PackageEntries = new(StringComparer.Ordinal)
    {
        ["rules"] = PackageFormat.Rules, ["sheets"] = PackageFormat.Sheets, ["milestones"] = PackageFormat.Milestones,
    };

    /// <summary>
    /// A milestones entry whose every mark is made again on its content (ADR 128, point 3): a case that changes a content
    /// keeps the mark of the example, and would be refused for its mark rather than for its own defect.
    /// </summary>
    private static string Marked(JsonElement document)
    {
        var entry = JsonNode.Parse(document.GetRawText())!;
        foreach (var milestone in entry["milestones"]!.AsArray())
        {
            var documents = milestone!["content"]!.AsObject()
                .Select(pair => new PackageText(pair.Key + ".json", Encoding.UTF8.GetString(CanonicalJson.Write(pair.Value!)))).ToList();
            var mark = ContentMarks.Mark(new FrozenContent(PackageFormat.Version, documents));
            // The header carries the hash only: the reader counts the bytes again.
            milestone["contentSha256"] = mark.Sha256;
        }
        return entry.ToJsonString();
    }

    public static TheoryData<int, string> PackageRefusals =>
        Indexes(item => Schema(item) == Package && item.GetProperty("readerRefuses").GetBoolean()
            && PackageEntries.ContainsKey(item.GetProperty("definition").GetString()!));

    private static readonly LanguageSettings PackageLanguages =
        new(["fr", "en"], "fr", new Dictionary<string, string> { ["fr"] = "Acteur", ["en"] = "Actor" });

    /// <summary>
    /// Why the application refuses to import the fictional project with this entry in place of its own: the reason of the
    /// refusal of the reading or of the rebuilding of its records, <c>core</c> when the rules of the core find a fault in
    /// the workspace rebuilt; null when it is imported.
    /// </summary>
    private static string? PackageRefusal(string definition, JsonElement document)
    {
        var sample = new SampleProject();
        sample.Add(new RuleSet(sample.Project, SampleProject.At(200), sample.Alice) { DefaultLanguage = "fr" });
        sample.Add(new Rule(sample.Project, "ACH-001", new RuleText([new RuleTextEntry("fr", "Trois devis")]),
            new RuleText([new RuleTextEntry("fr", "Trois devis comparés.")]), RuleStatus.Approved));
        var path = PackageEntries[definition];
        var text = path == PackageFormat.Milestones ? Marked(document) : document.GetRawText();
        var forge = new PackageForge(sample: sample).Raw(path, Encoding.UTF8.GetBytes(text)).Announce(path);
        try
        {
            var importer = new PackageImporter();
            var read = importer.Read(forge.Bytes());
            var context = new OperationContext(Guid.Parse("00000000-0000-0000-0000-0000000000f8"), SampleProject.At(1000), "fr", AppSettings.Default);
            var records = importer.Build(read, new ImportPlan(context, read.ProjectCode, _ => null, WithMembers: false));
            return ImportedRecords.Violations(new ProjectWorkspace(((Project)records[0]).Id, records), PackageLanguages).Count == 0 ? null : "core";
        }
        catch (DomainException refusal)
        {
            return refusal.Details.TryGetValue("reason", out var reason) ? reason?.ToString() ?? refusal.Code : refusal.Code;
        }
    }

    /// <summary>The example each reader starts from is read without a fault: a refusal of a case is the fault of the case.</summary>
    [Fact]
    public void The_example_of_each_case_is_read_without_a_fault()
    {
        Assert.Equal(0, PmapFaults(Example(Pmap, "l'exemple demande-achat.pmap")));
        Assert.Equal(0, RulesDocumentFaults(Example(RulesDocument, "document de règles : l'exemple")));
        Assert.Null(PackageRefusal("rules", Example(Package, "l'exemple rules.json")));
        Assert.Null(PackageRefusal("sheets", Example(Package, "une fiche qui cite deux règles")));
        Assert.Null(PackageRefusal("milestones", Example(Package, "l'exemple milestones.json")));
    }

    [Theory]
    [MemberData(nameof(PackageRefusals))]
    public void Every_case_the_reader_refuses_is_refused_by_the_reader_of_a_package(int index, string name)
    {
        var item = AllCases.Value[index];

        var refusal = PackageRefusal(item.GetProperty("definition").GetString()!, item.GetProperty("document"));

        Assert.True(item.GetProperty("expected").GetBoolean(), name);
        Assert.True(refusal is not null and not "hash", name + " : " + (refusal ?? "imported"));
    }

    [Theory]
    [MemberData(nameof(PmapRefusals))]
    public void Every_case_the_reader_refuses_is_refused_by_the_reader_of_a_pmap(int index, string name)
    {
        var item = AllCases.Value[index];

        Assert.True(item.GetProperty("expected").GetBoolean(), name);
        Assert.True(PmapFaults(item.GetProperty("document")) > 0, name);
    }

    private static SchemaValidator Validator(string schema)
    {
        lock (Validators)
        {
            if (!Validators.TryGetValue(schema, out var validator))
            {
                using var document = JsonDocument.Parse(File.ReadAllBytes(Path.Combine(RepositoryRoot.Path, "schemas", schema + ".schema.json")));
                Validators[schema] = validator = new SchemaValidator(document.RootElement);
            }
            return validator;
        }
    }

    private static bool Accepted(string schema, string definition, JsonElement document) =>
        Validator(schema).Validate(document, definition.Length == 0 ? null : definition).Count == 0;

    /// <summary>The faults the application finds in a document of rules: its reader, then the reading of the core.</summary>
    private static int RulesDocumentFaults(JsonElement document)
    {
        var read = new RulesDocumentReader().Read(Encoding.UTF8.GetBytes(document.GetRawText()));
        if (read.Document is null)
            return Math.Max(1, read.FaultCount);
        return RuleSetReading.Read(Guid.NewGuid(), read.Document).FaultCount;
    }

    [Fact]
    public void The_cases_are_those_the_format_counts()
    {
        Assert.Equal(302, AllCases.Value.Count);
        Assert.Equal(46, AllCases.Value.Count(item => item.GetProperty("readerRefuses").GetBoolean()));
        Assert.Single(AllCases.Value, item => Schema(item) == Inline);
    }

    [Theory]
    [MemberData(nameof(SchemaCases))]
    public void Every_case_of_the_format_has_the_verdict_of_the_published_validator(int index, string name)
    {
        var item = AllCases.Value[index];

        var accepted = Accepted(Schema(item), item.GetProperty("definition").GetString()!, item.GetProperty("document"));

        Assert.True(item.GetProperty("expected").GetBoolean() == accepted, name);
    }

    [Theory]
    [MemberData(nameof(RulesDocumentRefusals))]
    public void Every_case_the_reader_refuses_is_refused_by_the_reader_of_a_document_of_rules(int index, string name)
    {
        var item = AllCases.Value[index];

        Assert.True(item.GetProperty("expected").GetBoolean(), name);
        Assert.True(RulesDocumentFaults(item.GetProperty("document")) > 0, name);
    }

    /// <summary>The hosts written in a short numeric form (lot 1, A-T7e), which a browser opens as another address.</summary>
    public static TheoryData<string> NumericHosts => new() { "https://1.2.3/r", "https://3232235777/r", "https://0x7f.1/r", "https://1.2.3./r" };

    [Theory]
    [MemberData(nameof(NumericHosts))]
    public void Numeric_hosts_pass_the_schema_and_are_refused_by_the_reader_of_a_document_of_rules(string address)
    {
        using var url = JsonDocument.Parse(JsonSerializer.Serialize(address));
        Assert.True(Accepted("pmap-1.6", "rule_url", url.RootElement), address);
        Assert.True(Accepted("topogenia-package-2.5", "ruleUrl", url.RootElement), address);
        var rules = "{\"formatVersion\":\"1.0\",\"defaultLanguage\":\"fr\",\"rules\":[{\"id\":\"PRET-001\",\"title\":\"Constat\",\"text\":\"Un constat.\",\"status\":\"approved\",\"url\":"
            + JsonSerializer.Serialize(address) + "}]}";
        using var document = JsonDocument.Parse(rules);
        using var sameWithoutUrl = JsonDocument.Parse(rules.Replace(",\"url\":" + JsonSerializer.Serialize(address), "", StringComparison.Ordinal));

        Assert.Equal(0, RulesDocumentFaults(sameWithoutUrl.RootElement));
        Assert.True(RulesDocumentFaults(document.RootElement) > 0, address);
    }

    /// <summary>
    /// The inline case says why no published schema writes a class of a Unicode category: ajv reads it by code point, the
    /// engine of .NET by UTF-16 unit, and they do not say the same of a tag character beyond the basic plane.
    /// </summary>
    [Fact]
    public void A_class_of_a_category_is_read_otherwise_by_the_engine_and_no_schema_writes_one()
    {
        var item = Assert.Single(AllCases.Value, item => Schema(item) == Inline);
        var tag = item.GetProperty("document").GetString()!;

        Assert.Equal(("pattern-Cf", true, char.ConvertFromUtf32(0xE0001)), (item.GetProperty("definition").GetString(), item.GetProperty("expected").GetBoolean(), tag));
        Assert.False(Regex.IsMatch(tag, @"^\p{Cf}$", RegexOptions.CultureInvariant, TimeSpan.FromSeconds(1)));
        Assert.All(Directory.GetFiles(Path.Combine(RepositoryRoot.Path, "schemas"), "*.schema.json"),
            file => Assert.DoesNotContain(@"\\p{", File.ReadAllText(file), StringComparison.Ordinal));
    }
}
