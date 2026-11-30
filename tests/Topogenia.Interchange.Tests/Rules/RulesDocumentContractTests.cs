// RulesDocumentContractTests.cs
// The examples of the contract regles-1.0 (sections 7 and 8) and the cases of its schema, read from the bytes by the reader then checked by the core: what the contract accepts is accepted, what it refuses is refused.

using System.Text;
using System.Text.Json;
using Topogenia.Application.Ports;
using Topogenia.Domain.Errors;
using Topogenia.Domain.Rules;
using Topogenia.Domain.Values;
using Topogenia.Interchange.Rules;
using Topogenia.Interchange.Tests.Support;

namespace Topogenia.Interchange.Tests.Rules;

public sealed class RulesDocumentContractTests
{
    private static readonly RulesDocumentReader Reader = new();

    private static readonly Guid ProjectId = Guid.Parse("6f1d2a7e-0b4c-4e8a-9d3f-5a6b7c8d9e01");

    /// <summary>The rule of the example of section 7 of the contract; its field owner is not read.</summary>
    private const string Purchase = """
        {
          "id": "ACH-001",
          "title": { "fr": "Trois devis au-del\u00E0 d'un seuil", "en": "Three quotes above a threshold" },
          "text": { "fr": "Tout achat au-del\u00E0 du seuil fix\u00E9 par la direction demande trois devis compar\u00E9s.", "en": null },
          "example": "Seuil de 5 000 EUR : un achat de 7 200 EUR demande trois devis.",
          "status": "approved",
          "version": 2,
          "approvedBy": "Direction des achats",
          "approvedOn": "2026-11-25",
          "updatedOn": "2026-11-25",
          "url": "https://example.com/rules?rule=ACH-001",
          "owner": "ignor\u00E9 par le lecteur"
        }
        """;

    /// <summary>The text of the rule of section 7, as written in it.</summary>
    private const string PurchaseText =
        "\"text\": { \"fr\": \"Tout achat au-del\\u00E0 du seuil fix\\u00E9 par la direction demande trois devis compar\\u00E9s.\", \"en\": null }";

    private static string Example(string rules) =>
        $$"""{ "formatVersion": "1.0", "defaultLanguage": "fr", "generatedAt": "2026-11-24T08:00:00Z", "rules": [ {{rules}} ] }""";

    /// <summary>The example of section 7 of the contract, every character out of ASCII written as its escape.</summary>
    private static readonly string Section7 = Example(Purchase);

    private static byte[] Utf8(string text) => Encoding.UTF8.GetBytes(text);

    /// <summary>The example of section 7 with one change, the text changed being found in it.</summary>
    private static byte[] Changed(string from, string to)
    {
        Assert.Contains(from, Section7, StringComparison.Ordinal);
        return Utf8(Section7.Replace(from, to, StringComparison.Ordinal));
    }

    /// <summary>What the reading of a file gives: "accepted", "too large", the code of the fault of the reader, or the code and the reason of each fault of the core.</summary>
    private static string Verdict(byte[] bytes)
    {
        var read = Reader.Read(bytes);
        if (read.TooLarge)
            return "too large";
        if (read.Document is null)
            return string.Join("; ", read.Faults.Select(fault => fault.Code));
        var reading = RuleSetReading.Read(ProjectId, read.Document);
        return reading.FaultCount == 0 ? "accepted" : string.Join("; ", reading.Faults.Select(fault => $"{fault.Code} {fault.Reason}"));
    }

    [Fact]
    public void The_example_accepted_by_the_contract_is_read_and_checked_by_the_core()
    {
        var read = Reader.Read(Utf8(Section7));

        Assert.NotNull(read.Document);
        var reading = RuleSetReading.Read(ProjectId, read.Document!);
        Assert.Equal(0, reading.FaultCount);
        var content = reading.Content!;
        Assert.Equal(("fr", "2026-11-24T08:00:00Z"), (content.DefaultLanguage, content.GeneratedAt));
        var rule = Assert.Single(content.Rules);
        Assert.Equal(("ACH-001", RuleStatus.Approved, 2), (rule.Id, rule.Status, rule.SourceVersion));
        RuleTextEntry[] title = [new("en", "Three quotes above a threshold"), new("fr", "Trois devis au-del\u00E0 d'un seuil")];
        Assert.Equal(title, rule.Title.Entries);
        Assert.Equal([new RuleTextEntry("fr", "Tout achat au-del\u00E0 du seuil fix\u00E9 par la direction demande trois devis compar\u00E9s.")], rule.Text.Entries);
        Assert.Equal([new RuleTextEntry("fr", "Seuil de 5 000 EUR : un achat de 7 200 EUR demande trois devis.")], rule.Example.Entries);
        Assert.Equal("Direction des achats", rule.ApprovedBy);
        Assert.Equal((new DateOnly(2026, 11, 25), new DateOnly(2026, 11, 25)), (rule.ApprovedOn, rule.UpdatedOn));
        Assert.Equal("https://example.com/rules?rule=ACH-001", rule.Url);
    }

    /// <summary>The other values the contract accepts (end of its section 7), each in the example.</summary>
    private static readonly Dictionary<string, Func<byte[]>> OtherAccepted = new(StringComparer.Ordinal)
    {
        ["defaultLanguage null"] = () => Changed("\"defaultLanguage\": \"fr\"", "\"defaultLanguage\": null"),
        ["version 2.0, read 2"] = () => Changed("\"version\": 2", "\"version\": 2.0"),
        ["a text with < and a tab"] = () => Changed(PurchaseText, "\"text\": \"Montant < 5 000 EUR\\tpar commande\""),
        ["an address of an intranet"] = () => Changed("https://example.com/rules?rule=ACH-001", "https://intranet/regles/ACH-001"),
        ["an address with a port"] = () => Changed("https://example.com/rules?rule=ACH-001", "https://intranet:8443/regles/ACH-001"),
        ["a title under und"] = () => Changed("\"title\": { \"fr\": \"Trois devis au-del\\u00E0 d'un seuil\", \"en\": \"Three quotes above a threshold\" }", "\"title\": { \"und\": \"Titre sans langue connue\" }"),
        ["generatedAt with an offset"] = () => Changed("2026-11-24T08:00:00Z", "2026-11-24T10:00:00.125+02:00"),
        ["lines that end with a carriage return then a line feed"] = () => Changed("\"Seuil de 5 000 EUR : un achat", "\"Seuil de 5 000 EUR :\\r\\nun achat"),
        ["a byte order mark"] = () => [0xEF, 0xBB, 0xBF, .. Utf8(Section7)],
    };

    public static TheoryData<string> OtherAcceptedNames => [.. OtherAccepted.Keys];

    [Theory]
    [MemberData(nameof(OtherAcceptedNames))]
    public void Each_other_example_accepted_by_the_contract_is_accepted(string name)
    {
        Assert.Equal("accepted", Verdict(OtherAccepted[name]()));
    }

    /// <summary>A title in 201 languages and more: the two of the example and 201 others.</summary>
    private static string ManyLanguages() =>
        "\"title\": { " + string.Join(", ", Enumerable.Range(1000, 201).Select(code => $"\"fr-{code}\": \"Titre\"")) + ", ";

    /// <summary>The bytes of the example where its accented letters are written in Windows-1252.</summary>
    private static byte[] Windows1252() =>
        Encoding.Latin1.GetBytes(Section7.Replace("\\u00E0", "\u00E0", StringComparison.Ordinal).Replace("\\u00E9", "\u00E9", StringComparison.Ordinal));

    private static byte[] TooLarge()
    {
        var bytes = new byte[RulesDocumentRead.MaxBytes + 1];
        Array.Fill(bytes, (byte)' ');
        Utf8(Section7).CopyTo(bytes, 0);
        return bytes;
    }

    private static string Core(string code, string reason) => $"{code} {reason}";

    /// <summary>
    /// The examples refused by section 8 of the contract, each with its single fault; the addresses are replayed by the
    /// core (RuleReadingAddressTests) and by the cases of the schema below.
    /// </summary>
    private static readonly Dictionary<string, (Func<byte[]> File, string Fault)> Refused = new(StringComparer.Ordinal)
    {
        ["formatVersion 2.0"] = (() => Changed("\"formatVersion\": \"1.0\"", "\"formatVersion\": \"2.0\""), RuleFileErrors.Format),
        ["two rules ACH-001"] = (() => Utf8(Example(Purchase + ", " + Purchase)), Core(ErrorCodes.InvalidValue, RuleFaultReasons.Duplicate)),
        ["an id with a space"] = (() => Changed("\"id\": \"ACH-001\"", "\"id\": \"ACH 001\""), Core(ErrorCodes.InvalidValue, RuleFaultReasons.Shape)),
        ["an id with an accented letter"] = (() => Changed("\"id\": \"ACH-001\"", "\"id\": \"Achat-\\u00E9\""), Core(ErrorCodes.InvalidValue, RuleFaultReasons.Shape)),
        ["an id with a final line feed"] = (() => Changed("\"id\": \"ACH-001\"", "\"id\": \"ACH-001\\n\""), Core(ErrorCodes.InvalidValue, RuleFaultReasons.Shape)),
        ["status Approved"] = (() => Changed("\"status\": \"approved\"", "\"status\": \"Approved\""), Core(ErrorCodes.InvalidValue, RuleFaultReasons.Status)),
        ["version \"2\""] = (() => Changed("\"version\": 2", "\"version\": \"2\""), RuleFileErrors.WrongType),
        ["version 2.5"] = (() => Changed("\"version\": 2", "\"version\": 2.5"), RuleFileErrors.WrongType),
        ["approvedOn 25/11/2026"] = (() => Changed("\"approvedOn\": \"2026-11-25\"", "\"approvedOn\": \"25/11/2026\""), Core(ErrorCodes.InvalidValue, RuleFaultReasons.Date)),
        ["generatedAt without a time zone"] = (() => Changed("2026-11-24T08:00:00Z", "2026-11-24T08:00:00"), Core(ErrorCodes.InvalidValue, RuleFaultReasons.Date)),
        ["generatedAt with t and z in small letters"] = (() => Changed("2026-11-24T08:00:00Z", "2026-11-24t08:00:00z"), Core(ErrorCodes.InvalidValue, RuleFaultReasons.Date)),
        ["an empty title"] = (() => Changed("\"title\": {", "\"title\": \"\", \"x\": {"), Core(ErrorCodes.RequiredField, RuleFaultReasons.Blank)),
        ["a title without language"] = (() => Changed("\"title\": {", "\"title\": {}, \"x\": {"), Core(ErrorCodes.RequiredField, RuleFaultReasons.NoLanguage)),
        ["a title whose language has no text"] = (() => Changed("\"title\": {", "\"title\": { \"fr\": null }, \"x\": {"), Core(ErrorCodes.RequiredField, RuleFaultReasons.NoLanguage)),
        ["a tab in a title"] = (() => Changed("\"title\": {", "\"title\": \"Un\\tDeux\", \"x\": {"), Core(ErrorCodes.InvalidValue, RuleFaultReasons.Character)),
        ["U+2028 in a title"] = (() => Changed("\"title\": {", "\"title\": \"Un\\u2028Deux\", \"x\": {"), Core(ErrorCodes.InvalidValue, RuleFaultReasons.Character)),
        ["a lone carriage return in a text"] = (() => Changed("\"Seuil de 5 000 EUR : un achat", "\"Seuil de 5 000 EUR :\\run achat"), Core(ErrorCodes.InvalidValue, RuleFaultReasons.Character)),
        ["U+202E in a text"] = (() => Changed("\"Seuil de 5 000 EUR : un achat", "\"Seuil de 5 000 EUR \\u202E: un achat"), Core(ErrorCodes.InvalidValue, RuleFaultReasons.Character)),
        ["U+2066 in a title"] = (() => Changed("Three quotes", "Three \\u2066quotes"), Core(ErrorCodes.InvalidValue, RuleFaultReasons.Character)),
        ["U+202E in an address"] = (() => Changed("https://example.com/rules?rule=ACH-001", "https://example.com/\\u202Erules"), Core(ErrorCodes.InvalidAddress, RuleFaultReasons.Address)),
        ["U+FFFE in a title"] = (() => Changed("Three quotes", "Three \\uFFFEquotes"), Core(ErrorCodes.InvalidValue, RuleFaultReasons.Character)),
        ["U+FFFF in a text"] = (() => Changed("\"Seuil de 5 000 EUR : un achat", "\"Seuil de 5 000 EUR \\uFFFF: un achat"), Core(ErrorCodes.InvalidValue, RuleFaultReasons.Character)),
        ["defaultLanguage FR"] = (() => Changed("\"defaultLanguage\": \"fr\"", "\"defaultLanguage\": \"FR\""), Core(ErrorCodes.InvalidLanguage, RuleFaultReasons.Language)),
        ["two codes equal without case"] = (() => Changed("\"title\": {", "\"title\": { \"pt-BR\": \"T\", \"pt-br\": \"T\" }, \"x\": {"), Core(ErrorCodes.InvalidLanguage, RuleFaultReasons.LanguageDuplicate)),
        ["a formatVersion of 17 characters"] = (() => Changed("\"formatVersion\": \"1.0\"", "\"formatVersion\": \"1.000000000000000\""), RuleFileErrors.Format),
        ["a generatedAt of 41 characters"] = (() => Changed("2026-11-24T08:00:00Z", "2026-11-24T08:00:00.11111111111111111111Z"), Core(ErrorCodes.TextTooLong, RuleFaultReasons.TooLong)),
        ["a title in more than 200 languages"] = (() => Changed("\"title\": { ", ManyLanguages()), Core(ErrorCodes.InvalidValue, RuleFaultReasons.TooMany)),
        ["a file of more than 5 MiB"] = (TooLarge, "too large"),
        ["a file in Windows-1252"] = (Windows1252, RuleFileErrors.Encoding),
    };

    public static TheoryData<string> RefusedNames => [.. Refused.Keys];

    [Theory]
    [MemberData(nameof(RefusedNames))]
    public void Each_example_refused_by_the_contract_is_refused_by_the_reader_or_the_core(string name)
    {
        var (file, fault) = Refused[name];

        Assert.Equal(fault, Verdict(file()));
    }

    /// <summary>
    /// The cases of the schema of a document of rules (file of the cases of the format): each is accepted by the reader and
    /// the core when the schema accepts it, and refused when the schema refuses it or when the case says the reader is
    /// stricter than the schema.
    /// </summary>
    [Fact]
    public void Each_case_of_the_schema_of_a_rules_document_is_judged_by_the_reader_and_the_core_as_the_case_says()
    {
        var path = Path.Combine(RepositoryRoot.Path, "tests", "Topogenia.Interchange.Tests", "Format", "Data", "schema-cases.json");
        using var cases = JsonDocument.Parse(File.ReadAllBytes(path));
        var rules = cases.RootElement.GetProperty("cases").EnumerateArray()
            .Where(item => item.GetProperty("schema").GetString() == "regles-1.0").ToList();

        var wrong = rules
            .Select(item => (
                Name: item.GetProperty("name").GetString(),
                Expected: item.GetProperty("expected").GetBoolean() && !item.GetProperty("readerRefuses").GetBoolean(),
                Verdict: Verdict(Utf8(item.GetProperty("document").GetRawText()))))
            .Where(item => item.Expected != (item.Verdict == "accepted"))
            .Select(item => $"{item.Name}: {item.Verdict}")
            .ToList();

        Assert.Equal(71, rules.Count);
        Assert.True(wrong.Count == 0, string.Join("\n", wrong));
    }
}
