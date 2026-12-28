// SchemaValidatorStrictTests.cs
// The strict readings of the validator: a final $ is the end of the text, an integer is exact, and the places of a definition are found in a document.

using System.Text.Json;
using Topogenia.Interchange.Packages;
using Topogenia.Interchange.Schemas;
using Topogenia.Interchange.Tests.Support;

namespace Topogenia.Interchange.Tests.Schemas;

public sealed class SchemaValidatorStrictTests
{
    private static SchemaValidator Validator(string schema) => new(JsonDocument.Parse(schema).RootElement);

    private static string Errors(string schema, string document) => string.Join('|',
        Validator(schema).Validate(JsonDocument.Parse(document).RootElement).Select(error => error.Path + ":" + error.Keyword));

    /// <summary>The places found, written « pointer » for a required one and « pointer? » for an optional one, in ordinal order.</summary>
    private static List<string> Places(string schema, string document, string? definition = null, string target = "text") =>
        [.. Validator(schema).Locate(JsonDocument.Parse(document).RootElement, definition, target)
            .Select(place => place.Path + (place.Required ? "" : "?")).Order(StringComparer.Ordinal)];

    /// <summary>A JSON string of the given text, line breaks escaped.</summary>
    private static string Json(string text) => JsonSerializer.Serialize(text);

    [Theory]
    [InlineData("^a$", "a", "")]
    [InlineData("^a$", "a\n", ":pattern")]
    [InlineData("a$", "ba", "")]
    [InlineData("a$", "ba\n", ":pattern")]
    [InlineData("^a\\$", "a$", "")]
    [InlineData("^a\\$", "a$\n", "")]
    [InlineData("^a\\\\$", "a\\", "")]
    [InlineData("^a\\\\$", "a\\\n", ":pattern")]
    [InlineData("^[^@]+$", "a\n", "")]
    public void A_final_dollar_is_the_end_of_the_text(string pattern, string text, string expected)
    {
        Assert.Equal(expected, Errors("{\"pattern\":" + Json(pattern) + "}", Json(text)));
    }

    /// <summary>The patterns of the published schemas for a day, a number of a step, a version and a hash.</summary>
    [Theory]
    [InlineData("^[0-9]{4}-[0-9]{2}-[0-9]{2}$", "2026-11-28")]
    [InlineData("^[0-9]{4}-[0-9]{2}-[0-9]{2}T[0-9]{2}:[0-9]{2}:[0-9]{2}\\.[0-9]{7}Z$", "2026-11-28T10:00:00.0000000Z")]
    [InlineData("^[A-Z]{3,6}-E[0-9]{2,9}$", "PRET-E01")]
    [InlineData("^[0-9]+\\.[0-9]+$", "2.4")]
    [InlineData("^[0-9a-f]{64}$", "0123456789abcdef0123456789abcdef0123456789abcdef0123456789abcdef")]
    public void A_line_break_after_a_number_or_a_date_is_refused(string pattern, string text)
    {
        var schema = "{\"pattern\":" + Json(pattern) + "}";

        Assert.Equal("", Errors(schema, Json(text)));
        Assert.Equal(":pattern", Errors(schema, Json(text + "\n")));
        Assert.Equal(":pattern", Errors(schema, Json(text + "\n\n")));
    }

    /// <summary>
    /// A pattern whose time runs out has said nothing of the text: the document is refused, never let in, and never an
    /// exception of the engine. Under <c>not</c>, where the schemas write what a text must not hold, a pattern taken as not
    /// found would let the forbidden text in. The pattern of the test never ends on its text, whatever the machine.
    /// </summary>
    [Theory]
    [InlineData("""{"$ref":"#/$defs/endless"}""")]
    [InlineData("""{"not":{"$ref":"#/$defs/endless"}}""")]
    [InlineData("""{"not":{"not":{"$ref":"#/$defs/endless"}}}""")]
    [InlineData("""{"allOf":[{"type":"string"},{"not":{"$ref":"#/$defs/endless"}}]}""")]
    public void A_pattern_that_runs_out_of_time_refuses_the_document_under_not_as_well(string rule)
    {
        var schema = """{"$defs":{"endless":{"pattern":"^(a+)+$"}},"properties":{"name":""" + rule + "}}";
        var document = JsonDocument.Parse("""{"name":""" + Json(new string('a', 60) + "!") + "}").RootElement;

        var errors = new SchemaValidator(JsonDocument.Parse(schema).RootElement, TimeSpan.FromMilliseconds(20)).Validate(document);

        Assert.Equal([new SchemaError("", "pattern")], errors);
    }

    /// <summary>
    /// The time is that of the whole document: many texts, each read in a small part of it, would otherwise hold the machine
    /// for as long as their number asks, and no pattern would ever run out of time. Each document has its own: the same
    /// validator then lets in a short one (tried again, since a machine under load may pause during one of them).
    /// </summary>
    [Fact]
    public void Patterns_that_each_end_in_time_refuse_the_document_when_they_run_out_of_it_together()
    {
        const string slow = """{"not":{"pattern":"^[^ ]([\\s\\S]*[^ ])?$"}}""";
        var schema = """{"allOf":[""" + string.Join(',', Enumerable.Repeat(slow, 1200)) + "]}";
        var validator = new SchemaValidator(JsonDocument.Parse(schema).RootElement, TimeSpan.FromMilliseconds(250));

        var errors = validator.Validate(JsonDocument.Parse(Json(new string('a', 20_000) + " ")).RootElement);

        Assert.Equal([new SchemaError("", "pattern")], errors);
        Assert.Contains(Enumerable.Range(0, 50), _ => validator.Validate(JsonDocument.Parse("\" \"").RootElement).Count == 0);
    }

    [Theory]
    [InlineData("1e-30")]
    [InlineData("-1e-30")]
    [InlineData("0.00000000000000000000000000001")]
    [InlineData("1.00000000000000000000000000000001")]
    [InlineData("1e-400")]
    [InlineData("123456789012345678901234567890.5")]
    public void A_fraction_too_small_for_a_decimal_is_not_an_integer(string number)
    {
        Assert.Equal(":type", Errors("""{"type":"integer"}""", number));
        Assert.Equal("", Errors("""{"type":"number"}""", number));
    }

    [Theory]
    [InlineData("2.0")]
    [InlineData("2.000")]
    [InlineData("-0.0")]
    [InlineData("1e2")]
    [InlineData("1E+2")]
    [InlineData("1.5e1")]
    [InlineData("100e-2")]
    [InlineData("-3.000e3")]
    [InlineData("0e-400")]
    [InlineData("1e400")]
    [InlineData("12345678901234567890123456789012345")]
    public void An_integer_written_with_an_exponent_or_a_zero_fraction_is_an_integer(string number)
    {
        Assert.Equal("", Errors("""{"type":"integer"}""", number));
    }

    /// <summary>
    /// A number is an integer by the reading of the engine (64 bits) or by its exact written value: the two never part,
    /// whatever the writing. Each of these is an integer for ajv, the validator the format publishes its schemas for, and
    /// for the format (`regles-1.0.md`: `3.0` is read 3); the bounds read the same value as the type.
    /// </summary>
    [Theory]
    [InlineData("1.0", "1", "1.01")]
    [InlineData("1e0", "1", "1e-1")]
    [InlineData("1.0e0", "1", "1.01e0")]
    [InlineData("-0", "0", "-0.5")]
    [InlineData("10E-1", "1", "11E-1")]
    [InlineData("123456789012345678901", "123456789012345678901", "123456789012345678901.5")]
    public void The_two_readings_of_an_integer_agree_on_every_writing(string number, string value, string fraction)
    {
        Assert.Equal("", Errors("""{"type":"integer"}""", number));
        Assert.Equal("", Errors("{\"type\":\"integer\",\"minimum\":" + value + ",\"maximum\":" + value + "}", number));
        Assert.Equal(":type", Errors("""{"type":"integer"}""", fraction));
    }

    [Theory]
    [InlineData("""{"maximum":0}""", "1e-30", ":maximum")]
    [InlineData("""{"minimum":0}""", "-1e-30", ":minimum")]
    [InlineData("""{"minimum":0}""", "1e-30", "")]
    [InlineData("""{"maximum":1}""", "1.00000000000000000000000000000001", ":maximum")]
    [InlineData("""{"minimum":1}""", "0.99999999999999999999999999999999", ":minimum")]
    [InlineData("""{"minimum":1,"maximum":1}""", "1.000e0", "")]
    [InlineData("""{"minimum":1e-30}""", "0", ":minimum")]
    [InlineData("""{"maximum":-1e-30}""", "0", ":maximum")]
    [InlineData("""{"maximum":100000}""", "1e400", ":maximum")]
    [InlineData("""{"minimum":0}""", "-1e400", ":minimum")]
    [InlineData("""{"maximum":0}""", "-1e400", "")]
    [InlineData("""{"maximum":2147483647}""", "2147483648", ":maximum")]
    [InlineData("""{"maximum":2147483647}""", "2147483647", "")]
    [InlineData("""{"minimum":-5,"maximum":-2}""", "-3.5", "")]
    [InlineData("""{"minimum":-5,"maximum":-2}""", "-5.0000000000000000000000000000001", ":minimum")]
    public void A_number_beyond_a_decimal_keeps_its_order(string schema, string number, string expected)
    {
        Assert.Equal(expected, Errors(schema, number));
    }

    private const string Nested = """
        {
          "$defs": {
            "text": { "type": "string" },
            "short": { "allOf": [{ "$ref": "#/$defs/text" }, { "maxLength": 5 }] },
            "login": { "type": "string" },
            "step": { "type": "object", "properties": { "name": { "$ref": "#/$defs/short" }, "actor": { "$ref": "#/$defs/login" } } }
          },
          "type": "object",
          "properties": {
            "title": { "$ref": "#/$defs/text" },
            "steps": { "type": "array", "items": { "$ref": "#/$defs/step" } },
            "names": { "type": "object", "additionalProperties": { "$ref": "#/$defs/text" } },
            "owner": { "allOf": [{ "type": "string" }, { "$ref": "#/$defs/text" }] },
            "code": { "type": "string" },
            "open": true
          }
        }
        """;

    [Fact]
    public void The_places_of_a_definition_are_found_through_refs_all_of_items_and_properties()
    {
        const string document = """
            {"title":"T","steps":[{"name":"a","actor":"camille"},{"actor":"x"},{"name":"b"}],
             "names":{"fr":"n","en":"m"},"owner":"o","code":"PRET","open":"free","other":"z"}
            """;

        Assert.Equal(["/names/en?", "/names/fr?", "/owner?", "/steps/0/name?", "/steps/2/name?", "/title?"], Places(Nested, document));
        Assert.Equal(["/name?"], Places(Nested, """{"name":"a","actor":"camille"}""", "step"));
        Assert.Equal(["/steps/0/actor?", "/steps/1/actor?"], Places(Nested, document, target: "login"));
        Assert.Empty(Places(Nested, """{"title":1,"steps":{"name":"a"},"names":["n"]}"""));
        Assert.Throws<SchemaDefinitionException>(() => Places(Nested, document, target: "absent"));
    }

    [Fact]
    public void A_place_says_whether_its_property_is_required()
    {
        const string schema = """
            {
              "$defs": { "text": { "type": "string" }, "base": { "required": ["b"] } },
              "type": "object",
              "required": ["a"],
              "allOf": [{ "$ref": "#/$defs/base" }],
              "properties": {
                "a": { "$ref": "#/$defs/text" },
                "b": { "$ref": "#/$defs/text" },
                "c": { "$ref": "#/$defs/text" },
                "list": { "type": "array", "items": { "$ref": "#/$defs/text" } },
                "inner": { "type": "object", "required": ["c"], "properties": { "c": { "$ref": "#/$defs/text" } } }
              }
            }
            """;

        Assert.Equal(["/a", "/b", "/c?", "/inner/c", "/list/0", "/list/1"],
            Places(schema, """{"a":"x","b":"y","c":"z","list":["p","q"],"inner":{"c":"w"}}"""));
        Assert.Equal([""], Places("""{"$defs":{"text":{"type":"string"}},"$ref":"#/$defs/text"}""", "\"t\""));
        Assert.Equal([""], Places("""{"$defs":{"text":{"type":"string"}}}""", "\"t\"", "text"));
    }

    [Fact]
    public void A_value_under_not_is_never_a_place()
    {
        const string schema = """
            {
              "$defs": { "text": { "type": "string" } },
              "properties": {
                "a": { "not": { "$ref": "#/$defs/text" } },
                "b": { "allOf": [{ "not": { "properties": { "c": { "$ref": "#/$defs/text" } } } }] },
                "d": { "not": { "items": { "$ref": "#/$defs/text" } } },
                "e": { "$ref": "#/$defs/text" }
              }
            }
            """;

        Assert.Equal(["/e?"], Places(schema, """{"a":"x","b":{"c":"y"},"d":["z"],"e":"t"}"""));
    }

    /// <summary>
    /// The guard of the compatibility: every package of the repository, the samples and the exports of the demonstration,
    /// written by the application, follows the schema of the version it declares, read by the strict validator.
    /// </summary>
    [Fact]
    public void Every_published_package_of_the_samples_stays_valid()
    {
        var packages = new[] { "samples", "docs" }
            .SelectMany(folder => Directory.EnumerateFiles(Path.Combine(RepositoryRoot.Path, folder), "*" + PackageFormat.Extension, SearchOption.AllDirectories))
            .Order(StringComparer.Ordinal).ToList();
        var errors = new List<string>();
        foreach (var package in packages)
        {
            var files = new PackageFiles(File.ReadAllBytes(package));
            var version = (string)files.Json(PackageFormat.Manifest)["formatVersion"]!;
            var schema = Path.Combine(RepositoryRoot.Path, "schemas", PackageFormat.Name + "-" + version + ".schema.json");
            var validator = new SchemaValidator(JsonDocument.Parse(File.ReadAllBytes(schema)).RootElement);
            foreach (var path in files.Paths)
            {
                var definition = path == PackageFormat.Manifest ? null : path[..^".json".Length];
                errors.AddRange(validator.Validate(files.Element(path), definition)
                    .Select(error => Path.GetFileName(package) + " " + path + error.Path + ":" + error.Keyword));
            }
        }

        Assert.Contains(packages, package => Path.GetFileName(package) == "conges" + PackageFormat.Extension);
        Assert.Contains(packages, package => Path.GetFileName(package) == "leave" + PackageFormat.Extension);
        Assert.Contains(packages, package => Path.GetFileName(package) == "kyuka" + PackageFormat.Extension);
        Assert.True(packages.Count >= (DemonstrationExports.ArePresent ? 4 : 3), "The exports of the demonstration are not found.");
        Assert.Empty(errors);
    }
}
