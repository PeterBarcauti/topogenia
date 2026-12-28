// PmapDocumentationTests.cs
// The examples of the .pmap documents open as they are and follow the published schema; the prompt for a sketch carries a copy of it (S-7.5-01, T-UPMA-03, T-FICR-01).

using System.Text.Json;
using System.Text.Json.Nodes;
using System.Text.RegularExpressions;
using Topogenia.Domain.Model;
using Topogenia.Domain.Values;
using Topogenia.Interchange.Pmap;
using Topogenia.Interchange.Schemas;
using Topogenia.Interchange.Tests.Schemas;
using Topogenia.Interchange.Tests.Support;
using static Topogenia.Interchange.Tests.Pmap.PmapBuildTests;
using static Topogenia.Interchange.Tests.Pmap.PmapReaderTests;

namespace Topogenia.Interchange.Tests.Pmap;

public sealed partial class PmapDocumentationTests
{
    /// <summary>The heading of the section of the prompt for a sketch that carries the copy of the published schema.</summary>
    private const string SchemaSection = "\n## Schéma du fichier\n";

    [GeneratedRegex("```json\\n(?<json>.*?)\\n```", RegexOptions.Singleline)]
    private static partial Regex JsonBlock();

    private static string Text(params string[] path) => File.ReadAllText(Path.Combine([RepositoryRoot.Path, .. path])).ReplaceLineEndings("\n");

    private static List<string> Blocks(string text) => [.. JsonBlock().Matches(text).Select(match => match.Groups["json"].Value)];

    private static List<string> Examples(params string[] path) => Blocks(Text(path));

    /// <summary>The JSON blocks of the prompt for a sketch on either side of its section of the schema: the examples before it, the copy of the schema in it.</summary>
    private static (List<string> Examples, List<string> Schema) PromptBlocks()
    {
        var text = Text("docs", "pmap", "PROMPT_croquis_vers_pmap.md");
        var section = text.IndexOf(SchemaSection, StringComparison.Ordinal);
        Assert.True(section >= 0, "The prompt for a sketch has no section of the schema.");
        return (Blocks(text[..section]), Blocks(text[section..]));
    }

    private static SchemaValidator Schema() =>
        new(JsonDocument.Parse(Text("schemas", PublishedSchemas.PmapFile)).RootElement);

    /// <summary>The published schema of the version a text declares: a copy without a route is written in 1.2 (ADR 091).</summary>
    private static SchemaValidator SchemaOf(string text) =>
        new(JsonDocument.Parse(Text("schemas", PublishedSchemas.For(JsonNode.Parse(text)!["version"]!.GetValue<string>()))).RootElement);

    private static int Steps(PmapMap map) => map.Steps.Count + map.Steps.Sum(step => step.SubMap is null ? 0 : Steps(step.SubMap));

    [Fact]
    public void The_example_of_the_guide_for_an_ai_opens_as_it_is_with_its_rows_sheets_and_uncertainties()
    {
        var examples = Examples("docs", "pmap", "PMAP_GUIDE_IA.md");
        Assert.Equal(2, examples.Count);

        var document = Read(examples[0]);

        Assert.Equal(17, Steps(document.Map));
        Assert.Equal([0, 1], document.Map.Steps.Where(step => step.Column == 5 && step.Lane == "com").Select(step => step.Row));
        Assert.Equal(3, document.Uncertainties.Count);
        Assert.Equal(["saisir", "archiver"], document.Map.Steps.Where(step => step.Sheet is not null).Select(step => step.Id));
        var (built, workspace) = Build(document);
        Assert.Equal((2, 17, 2), (built.Counts.Maps, built.Counts.Steps, built.Counts.Sheets));
        var programmer = workspace.All<Step>().Single(step => step.Label == "Programmer le paiement");
        Assert.Equal([RaciRole.A, RaciRole.I], workspace.All<StepRaci>().Where(role => role.StepId == programmer.Id).Select(role => role.Role).Order());
        Assert.Equal("La pièce arrive sans le bon de réception.", Assert.Single(workspace.All<PainPoint>()).Description);
    }

    [Fact]
    public void The_story_converted_by_the_guide_opens_with_its_sheets_and_the_pain_point_of_the_use()
    {
        var document = Read(Examples("docs", "pmap", "PMAP_GUIDE_IA.md")[1]);

        var (built, workspace) = Build(document);

        Assert.Equal((4, 2), (built.Counts.Steps, built.Counts.Sheets));
        var count = workspace.All<Step>().Single(step => step.Label.StartsWith("Compter", StringComparison.Ordinal));
        var sheet = workspace.All<StepSheet>().Single(item => item.StepId == count.Id);
        Assert.Equal((Frequency.Weekly, 30m, SheetStatus.Draft), (sheet.Frequency!.Value, sheet.DurationMinutes!.Value, sheet.Status));
        var use = Assert.Single(workspace.All<DocumentUse>());
        Assert.Equal((80, 24m), (use.PercentCompleteAccurate!.Value, use.WaitHours!.Value));
        Assert.Equal((count.Id, 2m), (Assert.Single(workspace.All<PainPoint>()).StepId!.Value, workspace.All<PainPoint>().Single().LostHoursPerMonth!.Value));
    }

    [Fact]
    public void The_example_of_the_prompt_for_a_sketch_and_the_one_of_the_format_open_as_they_are()
    {
        var sketch = Read(Assert.Single(PromptBlocks().Examples));
        Assert.Equal((4, 10m), (sketch.Map.Steps.Count, sketch.Map.Steps[1].Sheet!.DurationMinutes!.Value));
        Assert.Equal(4, Read(Examples("docs", "format-pmap.md")[0]).Map.Steps.Count);
    }

    [Fact]
    public void The_prompt_for_a_sketch_carries_an_exact_copy_of_the_published_schema_after_its_valid_example()
    {
        var (examples, schema) = PromptBlocks();
        Assert.Equal(2, Examples("docs", "pmap", "PROMPT_croquis_vers_pmap.md").Count);
        var copy = Assert.Single(schema);

        Assert.True(JsonNode.DeepEquals(JsonNode.Parse(copy), JsonNode.Parse(Text("schemas", PublishedSchemas.PmapFile))),
            "The schema copied in the prompt for a sketch is not the published one.");
        var example = JsonDocument.Parse(Assert.Single(examples)).RootElement;
        Assert.Empty(Schema().Validate(example));
        Assert.Empty(new SchemaValidator(JsonDocument.Parse(copy).RootElement).Validate(example));
    }

    /// <summary>
    /// The copy of the schema a prompt gives an AI refuses two tools in one name as the published schema does, and the prompt
    /// says it in words; the format no longer lists it among what the schema takes and the reader refuses.
    /// </summary>
    [Theory]
    [MemberData(nameof(PmapSchemaTests.ToolNames), MemberType = typeof(PmapSchemaTests))]
    public void The_prompt_for_a_sketch_and_the_format_say_that_a_name_of_tool_is_one_tool(string entry, string? refused)
    {
        var copy = new SchemaValidator(JsonDocument.Parse(Assert.Single(PromptBlocks().Schema)).RootElement);
        Assert.Equal(refused is null ? [] : [$"/project/tool_translations/0/{refused}"],
            copy.Validate(JsonSerializer.SerializeToElement(PmapSchemaTests.WithToolName(entry))).Select(error => error.Path));

        var prompt = Text("docs", "pmap", "PROMPT_croquis_vers_pmap.md");
        var spoken = prompt[..prompt.IndexOf(SchemaSection, StringComparison.Ordinal)];
        Assert.All(["`project.tool_translations`", "un seul outil par nom", "`\u3001`", "`\uFF0C`", "`\uFF1B`", "`U+FF64`"], words => Assert.Contains(words, spoken, StringComparison.Ordinal));
        var format = Text("docs", "format-pmap.md");
        var taken = format[format.IndexOf("### 14.3 ", StringComparison.Ordinal)..format.IndexOf("### 14.4 ", StringComparison.Ordinal)];
        Assert.DoesNotContain("séparateur", taken, StringComparison.Ordinal);
        Assert.Contains("**Aucun séparateur dans un nom d'outil.**", format, StringComparison.Ordinal);
    }

    /// <summary>The half-day example converts with the workday of the project (7 h by default), never with a fixed 8 h day (3.6, lot 0).</summary>
    [Theory]
    [InlineData("docs/pmap/PMAP_GUIDE_IA.md")]
    [InlineData("src/Topogenia.Assistant/Formats/PMAP_GUIDE_IA-1.5.md")]
    public void The_half_day_example_of_each_guide_converts_with_the_workday_of_the_project(string path)
    {
        var line = Assert.Single(Text(path.Split('/')).Split('\n'), row => row.StartsWith("| `duration_minutes` |", StringComparison.Ordinal));

        Assert.Contains("210", line, StringComparison.Ordinal);
        Assert.Contains("225", line, StringComparison.Ordinal);
        Assert.Contains("7,5", line, StringComparison.Ordinal);
        Assert.DoesNotContain("\u2192 240", line, StringComparison.Ordinal);
    }

    /// <summary>Every letter of the RACI is told to an AI, whatever the setting of an installation, which it does not know (T-FICR-09 revised, ADR 105 point 7).</summary>
    [Theory]
    [InlineData("docs/pmap/PMAP_GUIDE_IA.md")]
    [InlineData("src/Topogenia.Assistant/Formats/PMAP_GUIDE_IA-1.5.md")]
    public void Each_guide_gives_every_letter_of_the_raci_without_a_condition(string path)
    {
        var guide = Text(path.Split('/'));
        var section = guide[guide.IndexOf("## 5. RACI", StringComparison.Ordinal)..guide.IndexOf("## 6. ", StringComparison.Ordinal)];

        Assert.All(Domain.Raci.RaciRules.KnownLetters, letter => Assert.Contains($"`{letter}`", section, StringComparison.Ordinal));
        Assert.DoesNotContain("RASCI", section, StringComparison.Ordinal);
    }

    [Fact]
    public void The_example_of_the_format_is_the_minimal_sample()
    {
        Assert.True(JsonNode.DeepEquals(JsonNode.Parse(Examples("docs", "format-pmap.md")[0]), JsonNode.Parse(Sample("minimal.pmap"))),
            "The example of docs/format-pmap.md is not samples/minimal.pmap.");
    }

    [Fact]
    public void The_published_schema_loads_and_every_example_and_every_copy_follows_it()
    {
        var schema = Schema();
        var texts = Examples("docs", "pmap", "PMAP_GUIDE_IA.md").Concat(PromptBlocks().Examples)
            .Concat([Examples("docs", "format-pmap.md")[0], Sample("minimal.pmap"), Sample("cloture-mensuelle.pmap"), Sample("demande-achat.pmap")]).ToList();
        var (_, workspace) = Build(Read(Sample("cloture-mensuelle.pmap")));
        texts.Add(PmapWriter.Write(PmapOutline.Of(workspace, new PmapOutlineOptions(true, _ => new Domain.Sheets.SheetViewer(false, true))).Document, "Test",
            new DateTime(2026, 10, 25, 0, 0, 0, DateTimeKind.Utc)));

        Assert.All(texts, text => Assert.Empty(SchemaOf(text).Validate(JsonDocument.Parse(text).RootElement)));
        Assert.Equal(["1.2", "1.5", "1.6", "1.7"], texts.Select(text => JsonNode.Parse(text)!["version"]!.GetValue<string>()).Distinct().Order(StringComparer.Ordinal));
        var unknown = Sample("minimal.pmap").Replace("\"label\": \"Saisir la demande\"", "\"label\": \"Saisir\", \"lable\": \"x\"", StringComparison.Ordinal);
        Assert.NotEmpty(schema.Validate(JsonDocument.Parse(unknown).RootElement));
        Assert.NotEmpty(schema.Validate(JsonDocument.Parse(Sample("minimal.pmap").Replace("\"1.2\"", "\"1.0\"", StringComparison.Ordinal)).RootElement));
    }

    /// <summary>
    /// Audit 3.1 V3, C4: the description of the version of the published schemas names every content that makes the writers
    /// choose it (`PmapWriter.CarriesMakigami`, `PackageWriter`): the summary and each property of the Makigami.
    /// </summary>
    [Fact]
    public void The_description_of_the_version_of_each_schema_names_every_content_that_makes_it_written()
    {
        var pmap = JsonNode.Parse(Text("schemas", PublishedSchemas.For(PmapFormat.VersionWithoutRules)))!["properties"]!["version"]!["description"]!.GetValue<string>();
        var rules = JsonNode.Parse(Text("schemas", PublishedSchemas.For(PmapFormat.VersionWithoutNotes)))!["properties"]!["version"]!["description"]!.GetValue<string>();
        var notes = JsonNode.Parse(Text("schemas", PublishedSchemas.PmapFile))!["properties"]!["version"]!["description"]!.GetValue<string>();
        var package = JsonNode.Parse(Text("schemas", "topogenia-package-2.3.schema.json"))!["description"]!.GetValue<string>();
        string[] makigami = ["classe de valeur", "support", "bornes de la durée", "plan d'actions"];
        // The additions of a whole copy (1.5, `PmapWriter.CarriesExtras`) are named too.
        string[] extras = ["commentaire de présentation", "glossaire", "code ou l'état d'un irritant"];
        Assert.All(makigami.Append("résumé").Concat(extras), content => Assert.Contains(content, pmap, StringComparison.Ordinal));
        // The 1.6 is written for a rule set or a number cited by a sheet (`PmapWriter`, ADR 128), and names the older versions.
        Assert.All(["référentiel de règles", "numéro de règle", "1.5 à 1.2"], content => Assert.Contains(content, rules, StringComparison.Ordinal));
        // The 1.7 is written for a note, a mark, a translation of the 3.6 or a name of tool translated (`PmapAdditions.In`, lot 13
        // cadrage 5.2), never for the identifier of a line alone, and names the older versions.
        Assert.All(["une note", "marque « à vérifier »", "traduction d'un texte que la 3.6 traduit", "nom d'outil traduit", "identifiant d'une ligne", "1.6 à 1.2"],
            content => Assert.Contains(content, notes, StringComparison.Ordinal));
        Assert.All(makigami.Append("résumé").Append("photos"), content => Assert.Contains(content, package, StringComparison.Ordinal));
    }
}
