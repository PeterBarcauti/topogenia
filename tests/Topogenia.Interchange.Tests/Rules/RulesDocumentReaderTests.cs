// RulesDocumentReaderTests.cs
// The reading of the bytes of a document of business rules (contract regles-1.0, sections 1 and 3): the size, strict UTF-8, strict JSON, keys written twice, the root, the format version and the types, each fault with its place.

using System.Text;
using Topogenia.Application.Ports;
using Topogenia.Domain.Errors;
using Topogenia.Domain.Rules;
using Topogenia.Interchange.Rules;

namespace Topogenia.Interchange.Tests.Rules;

public sealed class RulesDocumentReaderTests
{
    private static readonly RulesDocumentReader Reader = new();

    private static readonly byte[] Mark = [0xEF, 0xBB, 0xBF];

    /// <summary>A document of one rule of a museum, every text written with its escapes.</summary>
    private const string Loan = """
        {
          "formatVersion": "1.0",
          "defaultLanguage": "fr",
          "rules": [
            { "id": "PRET-001", "title": "Pr\u00EAt d'une \u0153uvre", "text": "Une \u0153uvre ne sort qu'avec un constat d'\u00E9tat.", "status": "approved" }
          ]
        }
        """;

    private static byte[] Utf8(string text) => Encoding.UTF8.GetBytes(text);

    private static RulesDocumentRead Read(string json) => Reader.Read(Utf8(json));

    private static string Describe(RulesDocumentRead read) =>
        string.Join("\n", read.Faults.Select(fault => $"{fault.Path} : {fault.Code} {string.Join(", ", fault.Values.Select(pair => $"{pair.Key}={pair.Value}"))}"));

    private static RuleSetDocument Document(string json)
    {
        var read = Read(json);
        Assert.True(read.Document is not null, Describe(read));
        Assert.Empty(read.Faults);
        Assert.Equal(0, read.FaultCount);
        return read.Document!;
    }

    /// <summary>The single fault of a file refused by the reader, the document not handed.</summary>
    private static FileError Refusal(RulesDocumentRead read)
    {
        Assert.Null(read.Document);
        Assert.False(read.TooLarge);
        Assert.Equal(1, read.FaultCount);
        return Assert.Single(read.Faults);
    }

    /// <summary>The document padded with spaces after its JSON up to the given number of bytes, a byte order mark before it or not.</summary>
    private static byte[] Padded(string json, int size, bool mark = false)
    {
        byte[] head = mark ? [.. Mark, .. Utf8(json)] : Utf8(json);
        var bytes = new byte[size];
        Array.Fill(bytes, (byte)' ');
        head.CopyTo(bytes, 0);
        return bytes;
    }

    /// <summary>A document whose root carries the given members after the format version 1.0.</summary>
    private static string Root(string members) => $$"""{ "formatVersion": "1.0", {{members}} }""";

    /// <summary>A document of the given rules, each written as a JSON object.</summary>
    private static string Rules(params string[] rules) => Root($"\"rules\": [ {string.Join(", ", rules)} ]");

    [Fact]
    public void A_file_of_exactly_5_242_880_bytes_is_read()
    {
        var bytes = Padded(Loan, RulesDocumentRead.MaxBytes);

        var read = Reader.Read(bytes);

        Assert.Equal(5_242_880, bytes.Length);
        Assert.False(read.TooLarge);
        Assert.True(read.Document is not null, Describe(read));
        Assert.Equal("PRET-001", Assert.Single(read.Document!.Rules!)!.Id);
    }

    [Fact]
    public void A_file_of_5_242_881_bytes_is_too_large_and_not_read()
    {
        // Bytes that are no UTF-8 at all: a reading would refuse them; a file too large is not read.
        var garbage = new byte[RulesDocumentRead.MaxBytes + 1];
        Array.Fill(garbage, (byte)0xFF);

        foreach (var bytes in new[] { Padded(Loan, RulesDocumentRead.MaxBytes + 1), garbage })
        {
            var read = Reader.Read(bytes);

            Assert.Equal(5_242_881, bytes.Length);
            Assert.True(read.TooLarge);
            Assert.Null(read.Document);
            Assert.Empty(read.Faults);
            Assert.Equal(0, read.FaultCount);
        }
    }

    [Fact]
    public void A_byte_order_mark_is_taken_out_and_counts_in_the_size()
    {
        var marked = Reader.Read([.. Mark, .. Utf8(Loan)]);
        var full = Reader.Read(Padded(Loan, RulesDocumentRead.MaxBytes, mark: true));
        var over = Reader.Read(Padded(Loan, RulesDocumentRead.MaxBytes + 1, mark: true));

        Assert.True(marked.Document is not null, Describe(marked));
        Assert.Equal("fr", marked.Document!.DefaultLanguage);
        Assert.Equal("PRET-001", Assert.Single(marked.Document.Rules!)!.Id);
        Assert.True(full.Document is not null, Describe(full));
        Assert.True(over.TooLarge);
        Assert.Null(over.Document);
    }

    /// <summary>A document of one rule whose title holds the given bytes between two letters.</summary>
    private static byte[] Around(params byte[] middle) =>
        [.. Utf8("{ \"formatVersion\": \"1.0\", \"rules\": [ { \"id\": \"PRET-001\", \"title\": \"Pr"), .. middle, .. Utf8("t\", \"text\": \"x\", \"status\": \"approved\" } ] }")];

    public static TheoryData<string, byte[]> NotUtf8 => new()
    {
        { "UTF-16 with its byte order mark", [0xFF, 0xFE, .. Encoding.Unicode.GetBytes(Loan)] },
        // 0xEA is an accented letter in Windows-1252, alone it is no UTF-8.
        { "Windows-1252", Around(0xEA) },
        // The half of a surrogate pair U+D800 encoded as if it were a character.
        { "an encoded surrogate", Around(0xED, 0xA0, 0x80) },
        // The slash written on two bytes instead of one.
        { "an overlong form", Around(0xC0, 0xAF) },
        { "a lone continuation byte", Around(0x80) },
        { "a sequence cut short", Around(0xE2, 0x82) },
        { "a byte order mark of UTF-8 then UTF-16", [.. Mark, 0xFF, 0xFE, .. Encoding.Unicode.GetBytes(Loan)] },
    };

    [Theory]
    [MemberData(nameof(NotUtf8))]
    public void A_file_that_is_not_utf8_is_refused(string kind, byte[] bytes)
    {
        var fault = Refusal(Reader.Read(bytes));

        Assert.True(RuleFileErrors.Encoding == fault.Code, kind);
        Assert.Equal("", fault.Path);
        Assert.Empty(fault.Values);
    }

    [Fact]
    public void The_same_letter_written_in_utf8_is_read()
    {
        var read = Reader.Read(Around(0xC3, 0xAA));

        Assert.True(read.Document is not null, Describe(read));
        Assert.Equal("Pr\u00EAt", read.Document!.Rules![0]!.Title!.Plain);
    }

    [Theory]
    [InlineData("{\n  // a comment\n  \"formatVersion\": \"1.0\", \"rules\": []\n}", 2, 3)]
    [InlineData("/* a comment */ { \"formatVersion\": \"1.0\", \"rules\": [] }", 1, 1)]
    [InlineData("{ \"formatVersion\": \"1.0\", \"rules\": [], }", 1, 40)]
    [InlineData("{ \"formatVersion\": \"1.0\",\n  \"rules\": [ null, ] }", 2, 20)]
    [InlineData("{ \"formatVersion\": \"1.0\", \"rules\": [] } {}", 1, 41)]
    [InlineData("", 1, 1)]
    [InlineData("   ", 1, 4)]
    [InlineData("{ 'formatVersion': '1.0' }", 1, 3)]
    public void A_comment_or_a_trailing_comma_is_refused_with_its_place(string json, long line, long column)
    {
        var fault = Refusal(Read(json));

        Assert.Equal(RuleFileErrors.NotJson, fault.Code);
        Assert.Equal("", fault.Path);
        Assert.Equal((line, column), ((long)fault.Values["line"]!, (long)fault.Values["column"]!));
    }

    [Fact]
    public void A_document_deeper_than_64_levels_is_refused_as_no_strict_json()
    {
        var deep = Root($"\"rules\": [], \"x\": {new string('[', 64)}{new string(']', 64)}");

        Assert.Equal(RuleFileErrors.NotJson, Refusal(Read(deep)).Code);
        Assert.NotNull(Read(Root($"\"rules\": [], \"x\": {new string('[', 62)}{new string(']', 62)}")).Document);
    }

    [Theory]
    [InlineData("{\n  \"formatVersion\": \"1.0\",\n  \"rules\": [],\n  \"rules\": []\n}", 4, 3)]
    [InlineData("{\n \"formatVersion\": \"1.0\",\n \"rules\": [\n  { \"id\": \"PRET-001\", \"id\": \"PRET-002\" }\n ]\n}", 4, 23)]
    [InlineData("{\n \"formatVersion\": \"1.0\",\n \"rules\": [\n  { \"title\": { \"fr\": \"a\", \"fr\": \"b\" } }\n ]\n}", 4, 27)]
    [InlineData("{ \"formatVersion\": \"1.0\", \"rules\": [], \"x\": { \"y\": [ { \"z\": 1, \"z\": 2 } ] } }", 1, 64)]
    [InlineData("{ \"formatVersion\": \"1.0\", \"rules\": [], \"rul\\u0065s\": [] }", 1, 40)]
    public void A_key_written_twice_at_any_depth_is_refused_with_its_place(string json, long line, long column)
    {
        var fault = Refusal(Read(json));

        Assert.Equal(RuleFileErrors.DuplicateKey, fault.Code);
        Assert.Equal("", fault.Path);
        Assert.Equal((line, column), ((long)fault.Values["line"]!, (long)fault.Values["column"]!));
    }

    [Theory]
    [InlineData("""{ "formatVersion": "1.0", "rules": [ { "id": "PRET-001", "title": "\uD800" } ] }""")]
    [InlineData("""{ "formatVersion": "1.0", "rules": [], "\uDC00": 1 }""")]
    [InlineData("""{ "formatVersion": "1.0", "rules": [], "x": [ "a\uDBFF" ] }""")]
    [InlineData("""{ "formatVersion": "1.0", "rules": [], "\uD800": 1, "\uD800": 2 }""")]
    [InlineData("""{ "formatVersion": "1.0", "rules": [], "x": "\uDE00\uD83D" }""")]
    public void An_escaped_lone_surrogate_is_refused(string json)
    {
        var fault = Refusal(Read(json));

        Assert.Equal(RuleFileErrors.UnreadableText, fault.Code);
        Assert.Equal("", fault.Path);
    }

    [Fact]
    public void An_escaped_surrogate_pair_is_read_as_its_character()
    {
        var document = Document(Rules("""{ "id": "PRET-001", "title": "\uD83D\uDDBC", "text": "x", "status": "approved" }"""));

        Assert.Equal("\U0001F5BC", Assert.Single(document.Rules!)!.Title!.Plain);
    }

    [Theory]
    [InlineData("[]")]
    [InlineData("[ { \"formatVersion\": \"1.0\", \"rules\": [] } ]")]
    [InlineData("\"1.0\"")]
    [InlineData("1")]
    [InlineData("null")]
    [InlineData("true")]
    public void A_root_that_is_no_object_is_refused(string json)
    {
        var fault = Refusal(Read(json));

        Assert.Equal(RuleFileErrors.NotObject, fault.Code);
        Assert.Equal("", fault.Path);
    }

    [Theory]
    [InlineData("""{ "rules": {}, "defaultLanguage": 4 }""")]
    [InlineData("""{ "formatVersion": "2.0", "rules": {}, "defaultLanguage": 4 }""")]
    [InlineData("""{ "formatVersion": "10.0", "rules": {}, "defaultLanguage": 4 }""")]
    [InlineData("""{ "formatVersion": "1.0\n", "rules": {}, "defaultLanguage": 4 }""")]
    [InlineData("""{ "formatVersion": "1.000000000000000", "rules": {}, "defaultLanguage": 4 }""")]
    [InlineData("""{ "formatVersion": 1, "rules": {}, "defaultLanguage": 4 }""")]
    [InlineData("""{ "formatVersion": null, "rules": {}, "defaultLanguage": 4 }""")]
    [InlineData("""{ "formatVersion": ["1.0"], "rules": {}, "defaultLanguage": 4 }""")]
    [InlineData("""{ "formatVersion": "1.", "rules": {}, "defaultLanguage": 4 }""")]
    [InlineData("""{ "formatVersion": "1..0", "rules": {}, "defaultLanguage": 4 }""")]
    [InlineData("""{ "formatVersion": "01.0", "rules": {}, "defaultLanguage": 4 }""")]
    [InlineData("""{ "formatVersion": " 1.0", "rules": {}, "defaultLanguage": 4 }""")]
    [InlineData("""{ "formatVersion": "1.0a", "rules": {}, "defaultLanguage": 4 }""")]
    [InlineData("""{ "formatVersion": "", "rules": {}, "defaultLanguage": 4 }""")]
    [InlineData("""{ "formatVersion": "\uFF11.0", "rules": {}, "defaultLanguage": 4 }""")]
    [InlineData("""{ "formatVersion": "1.\u0660", "rules": {}, "defaultLanguage": 4 }""")]
    [InlineData("""{ "FormatVersion": "1.0", "rules": {}, "defaultLanguage": 4 }""")]
    public void A_format_version_other_than_one_is_refused_and_nothing_else_is_read(string json)
    {
        var fault = Refusal(Read(json));

        Assert.Equal(RuleFileErrors.Format, fault.Code);
        Assert.Equal("formatVersion", fault.Path);
        Assert.Empty(fault.Values);
    }

    [Theory]
    [InlineData("1")]
    [InlineData("1.0")]
    [InlineData("1.3")]
    [InlineData("1.0.0")]
    [InlineData("1.10.200")]
    [InlineData("1.00000000000000")]
    public void A_format_version_of_the_format_one_is_read(string version)
    {
        var document = Document($$"""{ "formatVersion": "{{version}}", "rules": [] }""");

        Assert.Empty(document.Rules!);
    }

    [Fact]
    public void Every_value_of_the_wrong_type_is_named_at_its_path()
    {
        var read = Read("""
            {
              "formatVersion": "1.0",
              "defaultLanguage": 4,
              "generatedAt": [ "2026-11-24T08:00:00Z" ],
              "rules": [
                { "id": 1, "title": 2, "text": [], "example": true, "status": {}, "version": "3", "approvedBy": false, "approvedOn": 20261125, "updatedOn": [], "url": {} },
                7,
                { "id": "PRET-002", "title": { "fr": 1, "en": null, "pt-BR": "Devolu\u00E7\u00E3o", "x y": [] }, "text": "Retour d'une \u0153uvre", "status": "proposed", "version": 3.5 },
                "PRET-003"
              ]
            }
            """);

        Assert.Null(read.Document);
        Assert.False(read.TooLarge);
        Assert.All(read.Faults, fault => Assert.Equal(RuleFileErrors.WrongType, fault.Code));
        (string Path, string Expected)[] expected =
            [
                ("defaultLanguage", "text"), ("generatedAt", "text"),
                ("rules[0].id", "text"), ("rules[0].title", "text_or_object"), ("rules[0].text", "text_or_object"), ("rules[0].example", "text_or_object"),
                ("rules[0].status", "text"), ("rules[0].version", "integer"), ("rules[0].approvedBy", "text"), ("rules[0].approvedOn", "text"),
                ("rules[0].updatedOn", "text"), ("rules[0].url", "text"),
                ("rules[1]", "object"),
                // A key that is no short code of letters, digits and hyphens is not shown: the fault is at its text.
                ("rules[2].title.fr", "text"), ("rules[2].title", "text"), ("rules[2].version", "integer"),
                ("rules[3]", "object"),
            ];
        Assert.Equal(expected, read.Faults.Select(fault => (fault.Path, (string)fault.Values["expected"]!)));
        Assert.Equal(17, read.FaultCount);
        Assert.All(read.Faults, fault => Assert.Single(fault.Values));
    }

    [Theory]
    [InlineData("{}")]
    [InlineData("\"PRET-001\"")]
    [InlineData("3")]
    [InlineData("true")]
    public void A_list_of_rules_that_is_no_list_is_named(string rules)
    {
        var fault = Refusal(Read(Root($"\"rules\": {rules}")));

        Assert.Equal((RuleFileErrors.WrongType, "rules", "list"), (fault.Code, fault.Path, (string)fault.Values["expected"]!));
    }

    [Fact]
    public void Five_hundred_faults_are_kept_and_all_are_counted()
    {
        var read = Read(Rules([.. Enumerable.Repeat("""{ "id": 1 }""", 600)]));

        Assert.Null(read.Document);
        Assert.Equal(500, read.Faults.Count);
        Assert.Equal(600, read.FaultCount);
        Assert.Equal("rules[499].id", read.Faults[^1].Path);
    }

    [Theory]
    [InlineData("3", 3L)]
    [InlineData("3.0", 3L)]
    [InlineData("30e-1", 3L)]
    [InlineData("0.3E+1", 3L)]
    [InlineData("300E-2", 3L)]
    [InlineData("-2", -2L)]
    [InlineData("0", 0L)]
    [InlineData("-0.0", 0L)]
    [InlineData("2147483648", 2147483648L)]
    [InlineData("9223372036854775807", long.MaxValue)]
    [InlineData("-9223372036854775808", long.MinValue)]
    [InlineData("9223372036854775808", long.MaxValue)]
    [InlineData("1e30", long.MaxValue)]
    [InlineData("-1e30", long.MinValue)]
    [InlineData("1e99999999999999999999", long.MaxValue)]
    [InlineData("0e99999999999999999999", 0L)]
    [InlineData("3.5", null)]
    [InlineData("1e-30", null)]
    [InlineData("1e-99999999999999999999", null)]
    [InlineData("3.000000000000000000000000000000001", null)]
    [InlineData("\"3\"", null)]
    [InlineData("true", null)]
    [InlineData("[3]", null)]
    public void A_version_written_as_a_whole_number_is_read_as_one(string version, long? expected)
    {
        var json = Rules($$"""{ "id": "PRET-001", "title": "Pr\u00EAt", "text": "x", "status": "approved", "version": {{version}} }""");

        var read = Read(json);

        if (expected is { } whole)
        {
            Assert.True(read.Document is not null, Describe(read));
            Assert.Equal(whole, Assert.Single(read.Document!.Rules!)!.Version);
        }
        else
        {
            var fault = Refusal(read);
            Assert.Equal((RuleFileErrors.WrongType, "rules[0].version", "integer"), (fault.Code, fault.Path, (string)fault.Values["expected"]!));
        }
    }

    [Fact]
    public void Unknown_fields_are_ignored_at_every_level()
    {
        var plain = Document(Loan);

        var document = Document("""
            {
              "$schema": 3,
              "formatVersion": "1.0",
              "owner": { "x": [ 1, "\u00E9", null ] },
              "defaultLanguage": "fr",
              "Rules": 4,
              "rules": [
                { "id": "PRET-001", "Title": 4, "title": "Pr\u00EAt d'une \u0153uvre", "owner": 12, "text": "Une \u0153uvre ne sort qu'avec un constat d'\u00E9tat.", "status": "approved", "tags": [ {} ] }
              ],
              "generated": false
            }
            """);

        Assert.Equal((plain.DefaultLanguage, plain.GeneratedAt), (document.DefaultLanguage, document.GeneratedAt));
        Assert.Equal(Assert.Single(plain.Rules!), Assert.Single(document.Rules!));
    }

    [Fact]
    public void The_languages_of_a_text_are_handed_in_the_order_of_the_file()
    {
        var document = Document(Rules("""
            { "id": "PRET-001", "title": { "pt-BR": "Empr\u00E9stimo", "en": "Loan", "fr": null, "und": "Pr\u00EAt" }, "text": "Une \u0153uvre sort.", "status": "approved" }
            """));

        var rule = Assert.Single(document.Rules!)!;
        Assert.Null(rule.Title!.Plain);
        RuleLanguageInput[] languages =
            [new("pt-BR", "Empr\u00E9stimo"), new("en", "Loan"), new("fr", null), new("und", "Pr\u00EAt")];
        Assert.Equal(languages, rule.Title.ByLanguage!);
        Assert.Equal(new RuleTextInput("Une \u0153uvre sort.", null), rule.Text);
        Assert.Empty(Document(Rules("""{ "id": "PRET-001", "title": {}, "text": "x", "status": "approved" }""")).Rules![0]!.Title!.ByLanguage!);
    }

    [Fact]
    public void A_null_rule_and_a_null_optional_field_are_handed_as_null()
    {
        var document = Document("""
            {
              "formatVersion": "1.0",
              "defaultLanguage": null,
              "generatedAt": null,
              "rules": [
                null,
                { "id": null, "title": null, "text": "Retour d'une \u0153uvre", "example": null, "status": null, "version": null, "approvedBy": null, "approvedOn": null, "updatedOn": null, "url": null },
                { "text": "Retour" }
              ]
            }
            """);

        Assert.Null(document.DefaultLanguage);
        Assert.Null(document.GeneratedAt);
        Assert.Equal(3, document.Rules!.Count);
        Assert.Null(document.Rules[0]);
        var empty = new RuleInput(null, null, null, null, null, null, null, null, null, null);
        Assert.Equal(empty with { Text = new RuleTextInput("Retour d'une \u0153uvre", null) }, document.Rules[1]);
        Assert.Equal(empty with { Text = new RuleTextInput("Retour", null) }, document.Rules[2]);
        Assert.Null(Document(Root("\"rules\": null")).Rules);
        Assert.Null(Document("""{ "formatVersion": "1.0" }""").Rules);
    }

    [Fact]
    public void The_dates_the_address_and_the_texts_are_handed_as_written()
    {
        var document = Document("""
            {
              "formatVersion": "1.0",
              "defaultLanguage": "pt-BR",
              "generatedAt": "2026-11-24T10:00:00.125+02:00",
              "rules": [
                { "id": "PRET-002", "title": " Retour ", "text": "Ligne 1\r\nLigne 2\tfin", "example": "Montant < 5 000 EUR", "status": "Retired", "version": 7,
                  "approvedBy": "Conservation", "approvedOn": "2026-02-30", "updatedOn": "25/11/2026", "url": "http://intranet/regle" }
              ]
            }
            """);

        Assert.Equal(("pt-BR", "2026-11-24T10:00:00.125+02:00"), (document.DefaultLanguage, document.GeneratedAt));
        var rule = new RuleInput(
            "PRET-002", new(" Retour ", null), new("Ligne 1\r\nLigne 2\tfin", null), new("Montant < 5 000 EUR", null),
            "Retired", 7, "Conservation", "2026-02-30", "25/11/2026", "http://intranet/regle");
        Assert.Equal(rule, Assert.Single(document.Rules!));
    }
}
