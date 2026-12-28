// PmapSchemaTests.cs
// The published schema of the .pmap file, by itself and not only the reader of the host, refuses the faults common in a file written by hand or by an AI, and imposes its format and version (ADR 054).

using System.Text.Json;
using System.Text.Json.Nodes;
using System.Text.RegularExpressions;
using Topogenia.Interchange.Pmap;
using Topogenia.Interchange.Schemas;
using Topogenia.Interchange.Tests.Support;
using static Topogenia.Interchange.Tests.Pmap.PmapReaderTests;

namespace Topogenia.Interchange.Tests.Schemas;

public sealed class PmapSchemaTests
{
    private static readonly SchemaValidator Schema =
        new(JsonDocument.Parse(File.ReadAllText(Path.Combine(RepositoryRoot.Path, "schemas", PublishedSchemas.PmapFile))).RootElement);

    /// <summary>The errors of the schema on <c>samples/minimal.pmap</c> changed as told, written « pointer:keyword ».</summary>
    private static List<string> Errors(Action<JsonObject> change)
    {
        var document = JsonNode.Parse(Sample("minimal.pmap"))!.AsObject();
        document["version"] = PmapFormat.Version;
        change(document);
        return [.. Schema.Validate(JsonSerializer.SerializeToElement(document)).Select(error => error.Path + ":" + error.Keyword)];
    }

    private static JsonObject Item(JsonObject document, string list, int index) => document["map"]![list]![index]!.AsObject();

    [Fact]
    public void The_schema_by_itself_refuses_the_common_faults_of_a_file_written_by_hand_or_by_an_ai()
    {
        var faults = new (string Fault, Action<JsonObject> Change)[]
        {
            ("unknown property", document => Item(document, "steps", 0)["lable"] = "x"),
            ("name missing", document => document["project"]!.AsObject().Remove("name")),
            ("unknown type", document => Item(document, "steps", 0)["type"] = "rectangle"),
            ("negative column", document => Item(document, "steps", 0)["column"] = -1),
            ("colour", document => Item(document, "lanes", 0)["color"] = "bleu"),
            ("HTML tag", document => Item(document, "lanes", 0)["name"] = "<b>x</b>"),
            ("blank label", document => Item(document, "steps", 0)["label"] = "  "),
            ("flow label too long", document => Item(document, "flows", 0)["label"] = new string('x', 61)),
            ("no lane", document => document["map"]!["lanes"] = new JsonArray()),
            ("RACI role", document => Item(document, "steps", 1)["raci"] = new JsonObject { ["c2"] = "X" }),
            ("route side", document => Item(document, "flows", 0)["route"] = new JsonObject { ["from"] = "up" }),
            ("route unknown", document => Item(document, "flows", 0)["route"] = new JsonObject { ["via"] = new JsonObject { ["col"] = 2 } }),
            ("route aisle", document => Item(document, "flows", 0)["route"] = new JsonObject { ["via"] = new JsonObject { ["aisle"] = -2 } }),
            ("route empty", document => Item(document, "flows", 0)["route"] = new JsonObject()),
            ("route edge", document => Item(document, "flows", 0)["route"] = new JsonObject
            {
                ["via"] = new JsonObject { ["lane"] = "c1", ["row"] = 0, ["edge"] = "left" },
            }),
        };

        Assert.Empty(Errors(_ => { }));
        Assert.Equal(
            [
                "unknown property: /map/steps/0/lable:additionalProperties",
                "name missing: /project/name:required",
                "unknown type: /map/steps/0/type:enum",
                "negative column: /map/steps/0/column:minimum",
                "colour: /map/lanes/0/color:pattern",
                "HTML tag: /map/lanes/0/name:not",
                "blank label: /map/steps/0/label:pattern",
                "flow label too long: /map/flows/0/label:maxLength",
                "no lane: /map/lanes:minItems",
                "RACI role: /map/steps/1/raci/c2:enum",
                "route side: /map/flows/0/route/from:enum",
                "route unknown: /map/flows/0/route/via/col:additionalProperties, /map/flows/0/route/via:not",
                "route aisle: /map/flows/0/route/via/aisle:minimum",
                "route empty: /map/flows/0/route:not",
                "route edge: /map/flows/0/route/via/edge:enum",
            ],
            faults.Select(fault => fault.Fault + ": " + string.Join(", ", Errors(fault.Change))));
    }

    [Fact]
    public void The_schema_takes_the_additions_of_a_whole_copy_and_refuses_their_common_faults()
    {
        static JsonObject Use(string status) => new()
        {
            ["document"] = "d1", ["pain_point"] = "Incomplet", ["pain_point_code"] = "ACH-I001", ["pain_point_status"] = status,
        };
        Assert.Empty(Errors(document =>
        {
            document["project"]!["glossary"] = "facture = invoice";
            Item(document, "steps", 1)["comment"] = new JsonObject { ["text"] = "On saisit.", ["translations"] = new JsonObject { ["en"] = "It is entered." } };
            Item(document, "flows", 0)["comment"] = new JsonObject { ["translations"] = new JsonObject { ["en"] = "Then." } };
            Item(document, "steps", 2)["sheet"] = new JsonObject { ["uses"] = new JsonArray(Use("dropped")) };
        }));
        Assert.Equal(["/map/steps/1/comment:not"], Errors(document => Item(document, "steps", 1)["comment"] = new JsonObject()));
        Assert.Equal(["/map/steps/1/comment/text:maxLength"], Errors(document => Item(document, "steps", 1)["comment"] = new JsonObject { ["text"] = new string('a', 501) }));
        Assert.Equal(["/map/steps/2/sheet/uses/0/pain_point_status:enum"],
            Errors(document => Item(document, "steps", 2)["sheet"] = new JsonObject { ["uses"] = new JsonArray(Use("lost")) }));
        var statuses = JsonNode.Parse(File.ReadAllText(Path.Combine(RepositoryRoot.Path, "schemas", PublishedSchemas.PmapFile)))!["$defs"]!["use"]!["properties"]!["pain_point_status"]!["enum"]!;
        Assert.Equal(Domain.Values.Codes.All<Domain.Values.PainPointStatus>(), statuses.AsArray().Select(code => code!.GetValue<string>()));
    }

    /// <summary>
    /// The colour of a felt pen of a note is an open code, without any bound of length: the reader takes an unknown one as
    /// `other`. As every open string of the file, it carries no control of direction and no non-character: the reader
    /// refuses them at the same place.
    /// </summary>
    [Theory]
    [InlineData("red", true)]
    [InlineData("Turquoise du feutre neuf", true)]
    [InlineData(null, true)]
    [InlineData("red\u202E", false)]
    [InlineData("\u2066red", false)]
    [InlineData("red\uFFFE", false)]
    [InlineData("\uFFFF", false)]
    public void The_ink_colour_of_a_note_takes_any_code_but_no_control_of_direction_nor_non_character(string? ink, bool taken)
    {
        // No bound: a code of 5 000 characters is taken by both (null stands for it here).
        var code = ink ?? new string('x', 5_000);
        void Ink(JsonObject document) => document["map"]!["notes"] = new JsonArray(new JsonObject { ["text"] = "Relevé", ["ink_color"] = code });
        var file = JsonNode.Parse(Sample("minimal.pmap"))!.AsObject();
        file["version"] = PmapFormat.Version;
        Ink(file);

        var read = PmapReader.Read(file.ToJsonString(), new PmapReadSettings(Languages, "ACI"));

        Assert.Equal(taken ? [] : ["/map/notes/0/ink_color:not"], Errors(Ink));
        Assert.Equal(taken ? [] : ["map.notes[0].ink_color"], read.Errors.Select(error => error.Path));
        if (taken)
            Assert.Equal(ink == "red" ? "red" : "other", Assert.Single(read.Document!.Map.Notes).InkColor);
    }

    /// <summary>
    /// Entries of the names of tools of a project, each with the place refused, null when it is taken: a slash and a middle
    /// dot tie the parts of one name; a line break at an end is trimmed by the reader before it looks; a separator joins two
    /// tools, in a name as in a translation.
    /// </summary>
    public static TheoryData<string, string?> ToolNames => new()
    {
        { """{ "name": "Excel / Calc", "translations": { "en": "Spreadsheet / Calc", "ja": "\u8868\u8A08\u7B97\u30FB\u96C6\u8A08" } }""", null },
        { """{ "name": "Jauge-étalon (atelier 2)", "translations": { "en": "Master gauge (bay 2)", "ja": "\u30B2\u30FC\u30B8\uFF65\u6E2C\u5B9A\u5668" } }""", null },
        { """{ "name": "Tableur\n", "translations": { "en": "  Spreadsheet\r\n", "de": "" } }""", null },
        { """{ "name": "Tableur, Messagerie", "translations": { "en": "Spreadsheet" } }""", "name" },
        { """{ "name": "Tableur", "translations": { "ja": "\u8868\u8A08\u7B97\u3001\u30E1\u30FC\u30EB" } }""", "translations/ja" },
        { """{ "name": "Tableur", "translations": { "en": "Spreadsheet\nMail" } }""", "translations/en" },
    };

    /// <summary>The minimal file with one entry of the names of tools.</summary>
    internal static JsonObject WithToolName(string entry)
    {
        var file = JsonNode.Parse(Sample("minimal.pmap"))!.AsObject();
        file["version"] = PmapFormat.Version;
        file["project"]!["tool_translations"] = new JsonArray(JsonNode.Parse(entry));
        return file;
    }

    [Theory]
    [MemberData(nameof(ToolNames))]
    public void A_name_of_tool_that_holds_two_tools_is_refused_by_the_schema_where_the_reader_refuses_it(string entry, string? refused)
    {
        var file = WithToolName(entry);
        var languages = new Domain.Values.LanguageSettings(["fr", "en", "ja", "de"], "fr", new Dictionary<string, string> { ["fr"] = "Acteur 1" });

        var read = PmapReader.Read(file.ToJsonString(), new PmapReadSettings(languages, "ACI"));

        Assert.Equal(refused is null ? [] : ["project.tool_translations[0]." + refused.Replace('/', '.')], read.Errors.Select(error => error.Path));
        Assert.Equal(refused is null ? [] : [$"/project/tool_translations/0/{refused}:not"],
            Schema.Validate(JsonSerializer.SerializeToElement(file)).Select(error => error.Path + ":" + error.Keyword));
    }

    /// <summary>
    /// The schema refuses a text for its separators when the reader does, and never more: the reader trims a text, then
    /// looks for a separator in it. Every text of four signs at most from those that decide (a letter, blanks, line breaks,
    /// separators, a middle dot), then every character of the plane on either side of a line break, which proves that the
    /// blanks of the schema are those the reader trims. The published pattern is read here without the second of clock the
    /// validator gives to one match, which a loaded machine may use up once among so many.
    /// </summary>
    [Fact]
    public void The_schema_refuses_the_separators_the_reader_refuses_and_no_other_text()
    {
        const string Signs = "a \n\r\u3000\u0085,;\u3001\uFF64\uFEFF\u30FB";
        var texts = new List<string> { "" };
        for (int length = 0, from = 0; length < 4; length++)
        {
            var until = texts.Count;
            for (; from < until; from++)
                texts.AddRange(Signs.Select(sign => texts[from] + sign));
        }
        var plane = Enumerable.Range(0, 0x10000).Select(code => (char)code).Where(character => !char.IsSurrogate(character))
            .SelectMany(character => new[] { $"{character}\nb", $"b\r{character}", $"b{character}b" });

        var rule = JsonNode.Parse(File.ReadAllText(Path.Combine(RepositoryRoot.Path, "schemas", PublishedSchemas.PmapFile)))!["$defs"]!["without_tool_separator"]!.AsObject();
        Assert.Equal(["description", "not"], rule.Select(keyword => keyword.Key));
        var pattern = Assert.Single(rule["not"]!.AsObject());
        Assert.Equal("pattern", pattern.Key);
        var separated = new Regex(pattern.Value!.GetValue<string>(), RegexOptions.CultureInvariant);

        var wrong = texts.Concat(plane).Where(text =>
            !separated.IsMatch(text)
            != Domain.Translations.TranslationRules.MayTranslate(Domain.Values.TranslationObject.Tool, text.Trim()));

        Assert.Empty(wrong.Take(10).Select(text => string.Join(' ', text.Select(character => $"U+{(int)character:X4}"))));
    }

    [Fact]
    public void The_schema_imposes_its_format_and_the_version_1_3_present_both()
    {
        Assert.Empty(Errors(document => Item(document, "flows", 0)["route"] = new JsonObject
        {
            ["from"] = "top", ["to"] = "bottom", ["via"] = new JsonObject { ["lane"] = "c1", ["row"] = 0, ["edge"] = "top" },
        }));
        Assert.Equal(["/version:const"], Errors(document => document["version"] = "1.2"));
        Assert.Empty(Errors(document => document["format"] = PmapFormat.Name));
        Assert.Equal(["/format:const"], Errors(document => document["format"] = "bpmn"));
        Assert.Equal(["/format:required"], Errors(document => document.Remove("format")));
        Assert.Equal(["/version:required"], Errors(document => document.Remove("version")));
        Assert.Equal(["/version:const"], Errors(document => document["version"] = "2.0"));
        Assert.Equal(["/version:const"], Errors(document => document["version"] = "1.1"));
    }
}
