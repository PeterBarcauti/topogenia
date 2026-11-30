// PmapReader.Rules.cs
// What a .pmap 1.6 adds (ADR 118, ADR 128): the rule set of the project and the numbers of the rules a sheet cites; a dropped character in any string of the file is a fault, the guards of the file are checked before the core reads the rules.

using System.Globalization;
using System.Text;
using System.Text.Json;
using System.Text.RegularExpressions;
using Topogenia.Domain.Errors;
using Topogenia.Domain.Rules;
using Topogenia.Domain.Values;
using Topogenia.Interchange.Rules;

namespace Topogenia.Interchange.Pmap;

internal sealed partial class PmapReading
{
    private const string RulesField = "rules";
    private const string ItemsField = "items";
    private const string SourceNameField = "source_name";
    private const string LoadedAtField = "loaded_at";

    /// <summary>The code points the name of the file of rules may not pass (format 2.1).</summary>
    private const int SourceNameMax = 255;

    /// <summary>The characters the instant of the load may not pass (format 2.1).</summary>
    private const int LoadedAtMax = 40;

    /// <summary>The digits of a fraction of a second a <see cref="DateTime"/> holds.</summary>
    private const int TickDigits = 7;

    private static readonly string[] RuleSetProperties = ["default_language", "generated_at", SourceNameField, LoadedAtField, ItemsField];

    private static readonly string[] RuleProperties =
        ["id", "title", "text", "example", "status", "version", "approved_by", "approved_on", "updated_on", "url"];

    /// <summary>The file is of the version 1.6: it may carry a rule set and the numbers a sheet cites.</summary>
    private bool rules;

    /// <summary>The faults found, those beyond the 30 kept included: what tells whether a part of the file had one.</summary>
    private int found;

    /// <summary>
    /// True when the rule set and the numbers are read and kept: a file 1.6, not a proposal. A proposal of the assistant
    /// knows the properties and keeps none of their values, as it keeps no comment (ADR 105).
    /// </summary>
    private bool KeepsRules => rules && !settings.Proposal;

    // The instant of a load as the format writes it: universal time, T and Z in capitals, ASCII digits only.
    [GeneratedRegex(@"^[0-9]{4}-[0-9]{2}-[0-9]{2}T[0-9]{2}:[0-9]{2}:[0-9]{2}(\.[0-9]+)?Z\z", RegexOptions.CultureInvariant)]
    private static partial Regex LoadedAtShape();

    /// <summary>The version a root declares, read ahead of its checks; null when it writes none as a text.</summary>
    private static string? Declared(JsonElement root) =>
        root.TryGetProperty("version", out var version) && version.ValueKind == JsonValueKind.String ? version.GetString() : null;

    /// <summary>
    /// A file 1.6 is refused when one of its strings, a value or a name, carries a dropped character (format 2.5): each is a
    /// fault at its place, before anything is cleaned. Under a name at fault nothing more is read, so that no place shows the
    /// character. The rule set is left to its own reading, where every string has a rule that refuses such a character.
    /// </summary>
    private void Dropped(JsonElement element, string path, string field = "")
    {
        switch (element.ValueKind)
        {
            case JsonValueKind.Object:
                foreach (var property in element.EnumerateObject())
                {
                    if (path.Length == 0 && property.Name == RulesField)
                        continue;
                    if (TextRules.CarriesDropped(property.Name))
                        Fault(path, DomainException.InvalidValue(field));
                    else
                        Dropped(property.Value, Join(path, property.Name), property.Name);
                }
                break;
            case JsonValueKind.Array:
                var index = 0;
                foreach (var item in element.EnumerateArray())
                    Dropped(item, string.Create(CultureInfo.InvariantCulture, $"{path}[{index++}]"), field);
                break;
            case JsonValueKind.String:
                if (TextRules.CarriesDropped(element.GetString()!))
                    Fault(path, DomainException.InvalidValue(field));
                break;
        }
    }

    /// <summary>
    /// The rule set of a file 1.6: its types, its properties and the guards of the file first (no carriage return, a title by
    /// language, a file name and an instant of the format), then, without a fault of its own, the reading of the core
    /// (<see cref="RuleSetReading.Read"/>), whose every fault becomes a fault of the file at its place. Null without one,
    /// with a fault, or for a file of another version or a proposal.
    /// </summary>
    private PmapRules? RuleSet(JsonElement root)
    {
        if (!KeepsRules || Object(root, RulesField, "", required: false) is not { } ruleSet)
            return null;
        var before = found;
        Properties(ruleSet, RulesField, RuleSetProperties);
        var defaultLanguage = RuleString(ruleSet, "default_language", RulesField, null);
        var generatedAt = RuleString(ruleSet, "generated_at", RulesField, null);
        var sourceName = SourceName(ruleSet);
        var loadedAt = LoadedAt(ruleSet);
        var items = Items(ruleSet);
        if (found > before || items is null)
            return null;
        var document = new RuleSetDocument(defaultLanguage, generatedAt, items);
        var reading = RuleSetReading.Read(Guid.Empty, document);
        foreach (var fault in reading.Faults)
            Fault(PathOf(fault), fault.Code, [.. ValuesOf(fault.RuleId, fault.Reason, fault.Max)]);
        return reading.FaultCount > 0 ? null : new PmapRules(document, sourceName, loadedAt);
    }

    /// <summary>The rules of the rule set, each an object; one rule at least (format 2.1), the bound of their number the core's.</summary>
    private List<RuleInput?>? Items(JsonElement ruleSet)
    {
        if (List(ruleSet, ItemsField, RulesField, required: true) is not { } list)
            return null;
        var place = Join(RulesField, ItemsField);
        if (list.GetArrayLength() == 0)
        {
            Fault(place, FileErrorCodes.Required, ("name", ItemsField));
            return null;
        }
        var items = new List<RuleInput?>(list.GetArrayLength());
        var index = 0;
        foreach (var item in list.EnumerateArray())
        {
            var at = string.Create(CultureInfo.InvariantCulture, $"{place}[{index++}]");
            if (item.ValueKind == JsonValueKind.Object)
                items.Add(Rule(item, at));
            else
                Fault(at, FileErrorCodes.NotAnObject, ("name", ItemsField));
        }
        return items;
    }

    /// <summary>One rule, each value as the file writes it, its types and its carriage returns checked.</summary>
    private RuleInput Rule(JsonElement rule, string place)
    {
        Properties(rule, place, RuleProperties);
        var id = RuleString(rule, "id", place, null);
        var shown = RuleIdList.IsValid(id) ? id : null;
        return new RuleInput(
            id,
            Translatable(rule, "title", place, shown),
            Translatable(rule, "text", place, shown),
            Translatable(rule, "example", place, shown),
            RuleString(rule, "status", place, shown),
            Version(rule, place),
            RuleString(rule, "approved_by", place, shown),
            RuleString(rule, "approved_on", place, shown),
            RuleString(rule, "updated_on", place, shown),
            RuleString(rule, "url", place, shown));
    }

    /// <summary>
    /// A text of a rule by language, `{ "fr": "..." }` (format 2.1): a text given plain is a fault of the file (3.18), never
    /// kept under a language as the load of a document of rules keeps it; each language a text, without a carriage return.
    /// </summary>
    private RuleTextInput? Translatable(JsonElement rule, string name, string place, string? id)
    {
        if (!rule.TryGetProperty(name, out var value) || value.ValueKind == JsonValueKind.Null)
            return null;
        var path = Join(place, name);
        if (value.ValueKind != JsonValueKind.Object)
        {
            Fault(path, FileErrorCodes.NotAnObject, ("name", name));
            return null;
        }
        var languages = new List<RuleLanguageInput>();
        foreach (var language in value.EnumerateObject())
        {
            var at = IsShown(language.Name) ? Join(path, language.Name) : path;
            if (language.Value.ValueKind != JsonValueKind.String)
                Fault(at, FileErrorCodes.NotAText, ("name", name));
            else if (WithoutCarriageReturn(language.Value.GetString()!, at, id) is { } text)
                languages.Add(new RuleLanguageInput(language.Name, text));
        }
        return new RuleTextInput(null, languages);
    }

    /// <summary>A text of the rule set as written, null when absent; a value of another type or with a carriage return is a fault.</summary>
    private string? RuleString(JsonElement owner, string name, string place, string? id) =>
        Text(owner, name, place, required: false) is { } text ? WithoutCarriageReturn(text, Join(place, name), id) : null;

    /// <summary>
    /// No carriage return in the rule set of a file, even before a line feed (format 2.1, 3.17): the load of a document reads
    /// one followed by a line feed as a line feed, a file written by an application never carries one. The fault is the one
    /// the core gives a refused character.
    /// </summary>
    private string? WithoutCarriageReturn(string text, string path, string? id)
    {
        if (!text.Contains('\r', StringComparison.Ordinal))
            return text;
        Fault(path, ErrorCodes.InvalidValue, [.. ValuesOf(id, RuleFaultReasons.Character, null)]);
        return null;
    }

    /// <summary>The version a source gives a rule: a whole number as JSON writes it (3 and 3.0), its range the core's.</summary>
    private long? Version(JsonElement rule, string place)
    {
        if (!rule.TryGetProperty("version", out var value) || value.ValueKind == JsonValueKind.Null)
            return null;
        if (value.ValueKind == JsonValueKind.Number && WholeNumbers.Of(value.GetRawText()) is { } whole)
            return whole;
        Fault(Join(place, "version"), FileErrorCodes.NotANumber, ("name", "version"));
        return null;
    }

    /// <summary>
    /// The name of the file of rules (format 2.1): a name shown, never a path. Unlike the load of a document, which cleans it,
    /// the reading of a file refuses a name that does not follow the rule (3.17).
    /// </summary>
    private string? SourceName(JsonElement ruleSet)
    {
        if (RuleString(ruleSet, SourceNameField, RulesField, null) is not { } name)
            return null;
        if (IsKeptName(name))
            return name;
        Fault(Join(RulesField, SourceNameField), DomainException.InvalidValue(SourceNameField));
        return null;
    }

    /// <summary>
    /// True for the name a load keeps of a file (format 2.1): 1 to 255 code points, no blank at either end, no `/`, `\` nor
    /// `:`, no control, no U+2028, U+2029 nor U+FEFF, no dropped character. The blanks of <see cref="string.Trim()"/> are
    /// those of the format once the controls and the two separators are refused.
    /// </summary>
    private static bool IsKeptName(string name) =>
        name.Length > 0 && !TextRules.CarriesDropped(name) && name.EnumerateRunes().Count() <= SourceNameMax && name == name.Trim()
        && !name.Any(c => char.IsControl(c) || c is '\\' or '/' or ':' or '\u2028' or '\u2029' or '\uFEFF');

    /// <summary>
    /// The instant the rule set was loaded in its project (format 2.1): universal time, 40 characters at most, a real day
    /// and hour; kept by an opening (3.15). Null when absent or at fault.
    /// </summary>
    private DateTime? LoadedAt(JsonElement ruleSet)
    {
        if (RuleString(ruleSet, LoadedAtField, RulesField, null) is not { } text)
            return null;
        if (text.Length <= LoadedAtMax && LoadedAtShape().IsMatch(text)
            && DateTime.TryParseExact(text[..19], "yyyy'-'MM'-'dd'T'HH':'mm':'ss", CultureInfo.InvariantCulture,
                DateTimeStyles.AssumeUniversal | DateTimeStyles.AdjustToUniversal, out var seconds))
            return seconds.AddTicks(Ticks(text[19..^1]));
        Fault(Join(RulesField, LoadedAtField), DomainException.InvalidValue(LoadedAtField));
        return null;
    }

    /// <summary>The ticks of the fraction of a second written (`.5`), the digits beyond a tick left out; none without a fraction.</summary>
    private static long Ticks(string fraction)
    {
        if (fraction.Length == 0)
            return 0;
        var digits = fraction[1..];
        digits = digits.Length > TickDigits ? digits[..TickDigits] : digits.PadRight(TickDigits, '0');
        return long.Parse(digits, NumberStyles.None, CultureInfo.InvariantCulture);
    }

    /// <summary>
    /// The numbers of the rules a sheet cites (1.6), as written and in their order, for the core to check them with the sheet
    /// (<c>SheetContentReader</c>: a number twice is its fault); null for a file of another version or a proposal.
    /// </summary>
    private List<string?>? SheetRules(JsonElement sheet, string place)
    {
        if (!KeepsRules || List(sheet, RulesField, place, required: false) is not { } list)
            return null;
        var cited = new List<string?>(list.GetArrayLength());
        var index = 0;
        foreach (var element in list.EnumerateArray())
        {
            if (element.ValueKind == JsonValueKind.String)
                cited.Add(element.GetString());
            else
                Fault(string.Create(CultureInfo.InvariantCulture, $"{Join(place, RulesField)}[{index}]"), FileErrorCodes.NotAText, ("name", RulesField));
            index++;
        }
        return cited;
    }

    /// <summary>
    /// The place of a fault of the core in the file: `rules.items[3].approved_by.fr` for `rules[3].approvedBy.fr`, the fields
    /// written as the file writes them, `rules.items` for the list of rules itself.
    /// </summary>
    private static string PathOf(RuleFault fault)
    {
        var field = fault.Field == RulesField ? ItemsField : SnakeCase(fault.Field);
        var path = fault.Index is { } index ? string.Create(CultureInfo.InvariantCulture, $"{RulesField}.{ItemsField}[{index}]") : RulesField;
        if (field.Length > 0)
            path = Join(path, field);
        return fault.Language is { } language ? Join(path, language) : path;
    }

    private static string SnakeCase(string name)
    {
        var written = new StringBuilder(name.Length + 4);
        foreach (var c in name)
            written.Append(char.IsAsciiLetterUpper(c) ? "_" + char.ToLowerInvariant(c) : c.ToString());
        return written.ToString();
    }

    /// <summary>The values of a fault of the rule set, as the core gives them: the number of its rule when valid, its reason, its bound.</summary>
    private static IEnumerable<(string Key, object? Value)> ValuesOf(string? id, string reason, int? max)
    {
        if (id is not null)
            yield return ("id", id);
        yield return ("reason", reason);
        if (max is { } bound)
            yield return ("max", bound);
    }

    // A key of a language is named in a place only when it is short and made of letters, digits, hyphens and underscores,
    // as the core names it: a key of another form may carry any character, which a message must not show.
    private static bool IsShown(string key) =>
        key is { Length: > 0 and <= 64 } && key.All(c => char.IsAsciiLetterOrDigit(c) || c is '-' or '_');
}
