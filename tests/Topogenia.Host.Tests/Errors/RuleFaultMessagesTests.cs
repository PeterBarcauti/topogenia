// RuleFaultMessagesTests.cs
// The faults of a document of business rules told to a person: a fault of the content by its reason, its path and its bound, a fault of the file by its place, a fault of a .pmap file as before (ADR 125).

using System.Text;
using Topogenia.Domain.Errors;
using Topogenia.Domain.Rules;
using Topogenia.Host.Errors;
using Topogenia.Interchange.Rules;

namespace Topogenia.Host.Tests.Errors;

public sealed class RuleFaultMessagesTests
{
    private static readonly DateTime Now = new(2026, 11, 29, 9, 0, 0, DateTimeKind.Utc);
    private static readonly Guid ProjectId = Guid.Parse("6f1d2a7e-0b4c-4e8a-9d3f-5a6b7c8d9e02");
    private static readonly ErrorMessages Messages = ErrorMessages.Embedded();
    private static readonly ErrorResponses Responses = new(Messages);
    private static readonly RulesDocumentReader Reader = new();

    public static TheoryData<string> Languages() => [.. Messages.Languages.Order(StringComparer.Ordinal)];

    private static IEnumerable<string> Constants(Type codes) => codes.GetFields()
        .Where(field => field.IsLiteral && field.FieldType == typeof(string))
        .Select(field => (string)field.GetRawConstantValue()!);

    /// <summary>A loan rule of a museum with one field changed.</summary>
    private static string Rule(string id = "\"PRET-001\"", string title = "\"Pr\\u00EAt d'une \\u0153uvre\"", string status = "\"approved\"") =>
        $$"""{ "id": {{id}}, "title": {{title}}, "text": "Toute sortie d'une \u0153uvre demande un constat d'\u00E9tat.", "status": {{status}} }""";

    private static string Document(params string[] rules) =>
        $$"""{ "formatVersion": "1.0", "defaultLanguage": "fr", "rules": [ {{string.Join(", ", rules)}} ] }""";

    /// <summary>The faults of the content of a document, refused by the core, as the body of the refusal tells them.</summary>
    private static List<Dictionary<string, object?>> ContentFaults(string document, string language)
    {
        var read = Reader.Read(Encoding.UTF8.GetBytes(document));
        Assert.Empty(read.Faults);
        var reading = RuleSetReading.Read(ProjectId, read.Document!);
        return Told(reading.Refusal(), language);
    }

    /// <summary>The faults of the file found by its reader, refused as the application refuses them, as the body tells them.</summary>
    private static (List<Dictionary<string, object?>> Told, IReadOnlyList<FileError> Found) FileFaults(string document, string language)
    {
        var read = Reader.Read(Encoding.UTF8.GetBytes(document));
        Assert.Null(read.Document);
        Assert.NotEmpty(read.Faults);
        var refusal = new DomainException(ErrorCodes.InvalidFile, RefusalKind.Invalid, new Dictionary<string, object?>
        {
            ["count"] = read.FaultCount,
            [FileError.DetailsKey] = read.Faults.ToList(),
        });
        return (Told(refusal, language), read.Faults);
    }

    private static void Same(object?[] expected, object?[] actual) => Assert.Equal(expected, actual);

    private static List<Dictionary<string, object?>> Told(DomainException refusal, string language)
    {
        var body = Responses.BodyOf(refusal, language, Now, _ => null);
        Assert.Equal(ErrorCodes.InvalidFile, body.Code);
        return [.. Assert.IsAssignableFrom<IEnumerable<Dictionary<string, object?>>>(body.Details[FileError.DetailsKey])];
    }

    [Theory]
    [MemberData(nameof(Languages))]
    public void Every_reason_of_the_core_has_its_message_in_every_language(string language) =>
        Assert.All(Constants(typeof(RuleFaultReasons)), reason =>
        {
            Assert.True(Messages.Of(language).TryGetValue(RuleFaultMessages.KeyOf(reason), out var message), reason);
            Assert.Contains("path", ErrorMessages.PlaceholdersOf(message!));
        });

    [Fact]
    public void The_key_of_a_reason_is_the_reason_in_capitals()
    {
        Assert.Equal("REGLE_TOO_LONG", RuleFaultMessages.KeyOf(RuleFaultReasons.TooLong));
        Assert.Equal("REGLE_LANGUAGE_DUPLICATE", RuleFaultMessages.KeyOf(RuleFaultReasons.LanguageDuplicate));
    }

    [Fact]
    public void Every_code_of_the_reader_is_known_as_a_fault_of_the_file() =>
        Assert.Equal(Constants(typeof(RuleFileErrors)).Order(StringComparer.Ordinal), RuleFaultMessages.FileCodes.Order(StringComparer.Ordinal));

    [Theory]
    [InlineData("fr", "rules[0].title.fr : plus de 200 caract\u00E8res.", "rules[1].status : l'\u00E9tat vaut proposed, approved ou retired.")]
    [InlineData("en", "rules[0].title.fr: more than 200 characters.", "rules[1].status: the status is proposed, approved or retired.")]
    public void A_fault_of_a_rule_is_told_by_its_reason_with_its_path_and_its_bound(string language, string tooLong, string status)
    {
        var told = ContentFaults(Document(
            Rule(title: $$"""{ "fr": "{{new string('a', 201)}}" }"""),
            Rule(id: "\"PRET-002\"", status: "\"lost\"")), language);
        Assert.Equal([tooLong, status], told.Select(fault => (string?)fault["message"]));
    }

    [Fact]
    public void A_fault_of_a_rule_carries_its_reason_its_number_and_its_bound()
    {
        var told = ContentFaults(Document(
            Rule(title: $$"""{ "fr": "{{new string('a', 201)}}" }"""),
            Rule(id: "\"PRET 002\"")), "fr");
        Assert.Equal(2, told.Count);
        Assert.Equal(
            ["path", "code", "message", "reason", "id", "max"],
            told[0].Keys);
        Same(["rules[0].title.fr", ErrorCodes.TextTooLong, RuleFaultReasons.TooLong, "PRET-001", 200],
            [told[0]["path"], told[0]["code"], told[0]["reason"], told[0]["id"], told[0]["max"]]);
        Assert.Equal(["path", "code", "message", "reason"], told[1].Keys);
        Same(["rules[1].id", ErrorCodes.InvalidValue, RuleFaultReasons.Shape], [told[1]["path"], told[1]["code"], told[1]["reason"]]);
        Assert.Equal("rules[1].id : un num\u00E9ro s'\u00E9crit avec 1 \u00E0 40 lettres latines sans accent, chiffres, points, tirets ou traits bas.",
            told[1]["message"]);
    }

    [Theory]
    [InlineData("fr", "rules[0].version : la valeur n'a pas le type attendu.")]
    [InlineData("en", "rules[0].version: the value does not have the expected type.")]
    public void A_fault_of_the_type_of_a_value_is_told_with_its_path_and_carries_the_type_expected(string language, string message)
    {
        var (told, _) = FileFaults("""{ "formatVersion": "1.0", "rules": [ { "id": "PRET-001", "version": "3" } ] }""", language);
        var fault = Assert.Single(told);
        Assert.Equal(["path", "code", "message", "expected"], fault.Keys);
        Same(["rules[0].version", RuleFileErrors.WrongType, "integer", message], [fault["path"], fault["code"], fault["expected"], fault["message"]]);
    }

    [Theory]
    [InlineData("{\n  \"formatVersion\": \"1.0\",\n  \"rules\": [],\n}", RuleFileErrors.NotJson, "Le contenu n'est pas du JSON strict (ligne {0}, colonne {1}).")]
    [InlineData("{\n  \"formatVersion\": \"1.0\",\n  \"rules\": [],\n  \"rules\": []\n}", RuleFileErrors.DuplicateKey, "Une cl\u00E9 est \u00E9crite deux fois dans un m\u00EAme objet (ligne {0}, colonne {1}).")]
    public void A_fault_of_the_reader_is_told_with_its_place(string document, string code, string message)
    {
        var (told, found) = FileFaults(document, "fr");
        var fault = Assert.Single(told);
        var line = found[0].Values["line"];
        var column = found[0].Values["column"];
        Assert.Equal(["path", "code", "message", "line", "column"], fault.Keys);
        Same(["", code, line, column], [fault["path"], fault["code"], fault["line"], fault["column"]]);
        Assert.True(line is long number && number >= 3, $"line {line}");
        Assert.Equal(string.Format(System.Globalization.CultureInfo.InvariantCulture, message, line, column), fault["message"]);
    }

    [Theory]
    [InlineData("\"2.0\"", "Ce n'est pas un document de r\u00E8gles au format 1 : \u00AB formatVersion \u00BB vaut 1, 1.0 ou 1.2.3 (16 caract\u00E8res au plus).")]
    [InlineData("1", "Ce n'est pas un document de r\u00E8gles au format 1 : \u00AB formatVersion \u00BB vaut 1, 1.0 ou 1.2.3 (16 caract\u00E8res au plus).")]
    public void A_document_of_another_format_is_told_so_at_its_format_version(string version, string message)
    {
        var (told, _) = FileFaults($$"""{ "formatVersion": {{version}}, "rules": [] }""", "fr");
        var fault = Assert.Single(told);
        Same(["formatVersion", RuleFileErrors.Format, message], [fault["path"], fault["code"], fault["message"]]);
        Assert.Equal(["path", "code", "message"], fault.Keys);
    }

    [Fact]
    public void A_fault_of_a_pmap_file_is_told_as_before()
    {
        var refusal = new DomainException(ErrorCodes.InvalidFile, RefusalKind.Invalid, new Dictionary<string, object?>
        {
            ["count"] = 2,
            [FileError.DetailsKey] = new List<FileError>
            {
                new("map.steps[3].id", FileErrorCodes.InvalidId, new Dictionary<string, object?> { ["id"] = " e3", ["max"] = 64 }),
                new("map.steps[4].lane", FileErrorCodes.UnknownLane, new Dictionary<string, object?> { ["lane"] = "c9", ["reason"] = "unknown" }),
            },
        });
        var told = Told(refusal, "fr");
        Assert.All(told, fault => Assert.Equal(["path", "code", "message"], fault.Keys));
        Same(["map.steps[3].id", FileErrorCodes.InvalidId], [told[0]["path"], told[0]["code"]]);
        Assert.Equal(Messages.Format(FileErrorCodes.InvalidId, "fr", new Dictionary<string, object?> { ["id"] = " e3", ["max"] = 64 }), told[0]["message"]);
        Assert.Equal(Messages.Format(FileErrorCodes.UnknownLane, "fr", new Dictionary<string, object?> { ["lane"] = "c9" }), told[1]["message"]);
        Assert.Equal("Le couloir \u00AB c9 \u00BB n'existe pas dans cette carte.", told[1]["message"]);
    }
}
