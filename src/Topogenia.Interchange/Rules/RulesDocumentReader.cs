// RulesDocumentReader.cs
// Reading of the bytes of a document of business rules (format 1.0): size, strict UTF-8, strict JSON, keys written twice, root, format version and types, into the neutral document the core checks.

using System.Globalization;
using System.Text;
using System.Text.Json;
using System.Text.Unicode;
using Topogenia.Application.Ports;
using Topogenia.Domain.Errors;
using Topogenia.Domain.Rules;
using Topogenia.Interchange.Json;

namespace Topogenia.Interchange.Rules;

/// <summary>
/// Reads a file of business rules (contract regles-1.0, sections 1 and 3; ADR 118: the reader of the file holds what
/// belongs to the file). In this order, the first fault of the first five steps ending the reading: the size
/// (<see cref="RulesDocumentRead.MaxBytes"/>, byte order mark included, nothing read beyond it); strict UTF-8 once a
/// UTF-8 byte order mark is taken out; strict JSON (no comment, no trailing comma, 64 levels at most) with no key
/// written twice in one object; every text readable (no half of a surrogate pair); a root object of the format 1.
/// Then the types of the fields the format reads, every fault gathered (the first 500 kept, all counted). A file
/// without fault gives the values as it writes them, for <see cref="RuleSetReading.Read"/> to check; every other field
/// is ignored, at every level.
/// </summary>
public sealed class RulesDocumentReader : IRulesDocumentReader
{
    private static ReadOnlySpan<byte> ByteOrderMark => [0xEF, 0xBB, 0xBF];

    /// <summary>The levels of nesting a document may have (contract, section 1: a document of rules needs five).</summary>
    private const int DepthMax = 64;

    private static readonly JsonDocumentOptions DocumentOptions = new()
    {
        AllowTrailingCommas = false,
        AllowDuplicateProperties = false,
        CommentHandling = JsonCommentHandling.Disallow,
        MaxDepth = DepthMax,
    };

    /// <summary>The same options, for the reading again that finds where a key is written twice.</summary>
    private static readonly JsonReaderOptions ReaderOptions = new()
    {
        AllowTrailingCommas = false,
        CommentHandling = JsonCommentHandling.Disallow,
        MaxDepth = DepthMax,
    };

    public RulesDocumentRead Read(byte[] content)
    {
        ArgumentNullException.ThrowIfNull(content);
        if (content.Length > RulesDocumentRead.MaxBytes)
            return new RulesDocumentRead(null, [], 0, TooLarge: true);
        var text = content.AsMemory(content.AsSpan().StartsWith(ByteOrderMark) ? ByteOrderMark.Length : 0);
        if (!Utf8.IsValid(text.Span))
            return Refused("", RuleFileErrors.Encoding);
        JsonDocument json;
        try
        {
            json = JsonDocument.Parse(text, DocumentOptions);
        }
        catch (JsonException exception)
        {
            return NotJson(text.Span, exception);
        }
        catch (InvalidOperationException)
        {
            // Half of a surrogate pair in a name, met by the check of the keys written twice: a text that does not read.
            return Refused("", RuleFileErrors.UnreadableText);
        }
        using (json)
            return Read(json.RootElement);
    }

    /// <summary>
    /// The fault of a text that does not parse. The check of the keys written twice follows the parsing and its fault has
    /// no line: the place of the second key is found again (as the reader of a `.pmap` does).
    /// </summary>
    private static RulesDocumentRead NotJson(ReadOnlySpan<byte> text, JsonException exception)
    {
        if (exception.LineNumber is { } line)
            return Refused("", RuleFileErrors.NotJson, ("line", line + 1), ("column", (exception.BytePositionInLine ?? 0) + 1));
        // No place found: the names of the object do not read as texts (half of a surrogate pair).
        return JsonDuplicateKeys.Place(Encoding.UTF8.GetString(text), ReaderOptions) is { } twice
            ? Refused("", RuleFileErrors.DuplicateKey, ("line", twice.Line), ("column", twice.Column))
            : Refused("", RuleFileErrors.UnreadableText);
    }

    private static RulesDocumentRead Read(JsonElement root)
    {
        if (!JsonText.Reads(root))
            return Refused("", RuleFileErrors.UnreadableText);
        if (root.ValueKind != JsonValueKind.Object)
            return Refused("", RuleFileErrors.NotObject);
        // A document of another format need not follow this one: nothing else of it is read.
        if (!root.TryGetProperty("formatVersion", out var version) || version.ValueKind != JsonValueKind.String || !IsFormatOne(version.GetString()!))
            return Refused("formatVersion", RuleFileErrors.Format);
        return new RulesDocumentTypes().Read(root);
    }

    /// <summary>The bound of the length of the format version (contract, section 3).</summary>
    private const int FormatVersionMax = 16;

    /// <summary>A version of the format 1: 16 characters at most, of the form 1(.digits)* to the end of the text, ASCII digits only.</summary>
    private static bool IsFormatOne(string version)
    {
        if (version.Length is 0 or > FormatVersionMax || version[0] != '1')
            return false;
        for (var index = 1; index < version.Length; index++)
        {
            if (version[index] != '.' || index + 1 == version.Length || !char.IsAsciiDigit(version[index + 1]))
                return false;
            while (index + 1 < version.Length && char.IsAsciiDigit(version[index + 1]))
                index++;
        }
        return true;
    }

    private static RulesDocumentRead Refused(string path, string code, params (string Key, object? Value)[] values) =>
        new(null, [new FileError(path, code, values.ToDictionary(pair => pair.Key, pair => pair.Value, StringComparer.Ordinal))], 1, TooLarge: false);
}

/// <summary>
/// The types of the fields a document of rules is read for, every fault gathered in the order of the document: its root,
/// then each rule, its fields in the order of the contract, the languages of a text in the order of the file. A value
/// absent or null is handed as null; a value of another type is a fault at its path, with the type expected.
/// </summary>
internal sealed class RulesDocumentTypes
{
    /// <summary>The faults kept to be named, the others counted only: the bound of the core (RuleSetReading), which is internal to it.</summary>
    private const int FaultsMax = 500;

    // A key of a language is named in a path only when it is short and made of letters, digits, hyphens and
    // underscores, as the core names it: a key of another form may carry any character, which a message must not show.
    private const int ShownKeyMax = 64;

    private const string ExpectText = "text";
    private const string ExpectObject = "object";
    private const string ExpectList = "list";
    private const string ExpectInteger = "integer";
    private const string ExpectTextOrObject = "text_or_object";

    private readonly List<FileError> faults = [];
    private int faultCount;

    public RulesDocumentRead Read(JsonElement root)
    {
        var defaultLanguage = Text(root, "defaultLanguage", "defaultLanguage");
        var generatedAt = Text(root, "generatedAt", "generatedAt");
        var rules = Rules(root);
        return faultCount > 0
            ? new RulesDocumentRead(null, faults, faultCount, TooLarge: false)
            : new RulesDocumentRead(new RuleSetDocument(defaultLanguage, generatedAt, rules), [], 0, TooLarge: false);
    }

    private List<RuleInput?>? Rules(JsonElement root)
    {
        if (Value(root, "rules") is not { } list)
            return null;
        if (list.ValueKind != JsonValueKind.Array)
        {
            Fault("rules", ExpectList);
            return null;
        }
        var rules = new List<RuleInput?>(list.GetArrayLength());
        var index = 0;
        foreach (var item in list.EnumerateArray())
        {
            var path = string.Create(CultureInfo.InvariantCulture, $"rules[{index++}]");
            if (item.ValueKind == JsonValueKind.Object)
                rules.Add(Rule(item, path));
            else
            {
                if (item.ValueKind != JsonValueKind.Null)
                    Fault(path, ExpectObject);
                rules.Add(null);
            }
        }
        return rules;
    }

    private RuleInput Rule(JsonElement rule, string path) => new(
        Text(rule, "id", path + ".id"),
        Translatable(rule, "title", path + ".title"),
        Translatable(rule, "text", path + ".text"),
        Translatable(rule, "example", path + ".example"),
        Text(rule, "status", path + ".status"),
        Version(rule, path + ".version"),
        Text(rule, "approvedBy", path + ".approvedBy"),
        Text(rule, "approvedOn", path + ".approvedOn"),
        Text(rule, "updatedOn", path + ".updatedOn"),
        Text(rule, "url", path + ".url"));

    /// <summary>The value of a field; null when the object does not have it or gives it null.</summary>
    private static JsonElement? Value(JsonElement owner, string name) =>
        owner.TryGetProperty(name, out var value) && value.ValueKind != JsonValueKind.Null ? value : null;

    private string? Text(JsonElement owner, string name, string path)
    {
        if (Value(owner, name) is not { } value)
            return null;
        if (value.ValueKind == JsonValueKind.String)
            return value.GetString();
        Fault(path, ExpectText);
        return null;
    }

    /// <summary>A translatable text: one plain text, or its texts by language in the order of the file, each text or null.</summary>
    private RuleTextInput? Translatable(JsonElement rule, string name, string path)
    {
        if (Value(rule, name) is not { } value)
            return null;
        if (value.ValueKind == JsonValueKind.String)
            return new RuleTextInput(value.GetString(), null);
        if (value.ValueKind != JsonValueKind.Object)
        {
            Fault(path, ExpectTextOrObject);
            return null;
        }
        var languages = new List<RuleLanguageInput>();
        foreach (var language in value.EnumerateObject())
        {
            if (language.Value.ValueKind is JsonValueKind.String or JsonValueKind.Null)
                languages.Add(new RuleLanguageInput(language.Name, language.Value.GetString()));
            else
                Fault(Shown(language.Name) ? path + "." + language.Name : path, ExpectText);
        }
        return new RuleTextInput(null, languages);
    }

    private long? Version(JsonElement rule, string path)
    {
        if (Value(rule, "version") is not { } value)
            return null;
        if (value.ValueKind == JsonValueKind.Number && WholeNumbers.Of(value.GetRawText()) is { } whole)
            return whole;
        Fault(path, ExpectInteger);
        return null;
    }

    private static bool Shown(string key) =>
        key is { Length: > 0 and <= ShownKeyMax } && key.All(c => char.IsAsciiLetterOrDigit(c) || c is '-' or '_');

    private void Fault(string path, string expected)
    {
        faultCount++;
        if (faults.Count < FaultsMax)
            faults.Add(new FileError(path, RuleFileErrors.WrongType, new Dictionary<string, object?>(StringComparer.Ordinal) { ["expected"] = expected }));
    }
}

/// <summary>
/// The whole number a JSON number writes, its value read exactly from its text: 3, 3.0 and 30e-1 are 3; 3.5 and 1e-30
/// are not whole. A whole number out of a long is held to <see cref="long.MinValue"/> or <see cref="long.MaxValue"/>,
/// for the core to say it is out of its range.
/// </summary>
internal static class WholeNumbers
{
    /// <summary>An exponent beyond this is as good as infinite: the digits of a file of 5 MiB cannot make up for it.</summary>
    private const long ExponentMax = 1_000_000_000_000;

    /// <summary>The digits of <see cref="ExponentMax"/>: an exponent of more digits is beyond it.</summary>
    private const int ExponentDigits = 13;

    /// <summary>The digits of a long at most (9 223 372 036 854 775 807).</summary>
    private const int LongDigits = 19;

    /// <summary>The value of a number of JSON (its grammar already checked by the parser) when it is whole; null otherwise.</summary>
    public static long? Of(string number)
    {
        var negative = number.StartsWith('-');
        var body = negative ? number[1..] : number;
        var mark = body.IndexOfAny(['e', 'E']);
        var mantissa = mark < 0 ? body : body[..mark];
        var exponent = mark < 0 ? 0 : Exponent(body[(mark + 1)..]);
        var point = mantissa.IndexOf('.', StringComparison.Ordinal);
        if (point >= 0)
        {
            exponent -= mantissa.Length - point - 1;
            mantissa = string.Concat(mantissa.AsSpan(0, point), mantissa.AsSpan(point + 1));
        }
        // The value is digits times ten to the exponent: the zeros on the left count for nothing, those on the right move it.
        var digits = mantissa.TrimStart('0');
        var significant = digits.TrimEnd('0');
        if (significant.Length == 0)
            return 0;
        exponent += digits.Length - significant.Length;
        if (exponent < 0)
            return null;
        var bound = negative ? long.MinValue : long.MaxValue;
        if (significant.Length + exponent > LongDigits)
            return bound;
        var text = (negative ? "-" : "") + significant + new string('0', (int)exponent);
        return long.TryParse(text, NumberStyles.AllowLeadingSign, CultureInfo.InvariantCulture, out var value) ? value : bound;
    }

    /// <summary>The exponent written after e, held within plus or minus <see cref="ExponentMax"/>.</summary>
    private static long Exponent(string text)
    {
        var negative = text.StartsWith('-');
        var digits = text.TrimStart('+', '-').TrimStart('0');
        if (digits.Length > ExponentDigits)
            return negative ? -ExponentMax : ExponentMax;
        var value = digits.Length == 0 ? 0 : long.Parse(digits, NumberStyles.None, CultureInfo.InvariantCulture);
        return Math.Clamp(negative ? -value : value, -ExponentMax, ExponentMax);
    }
}
