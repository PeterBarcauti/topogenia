// PmapWriter.Rules.cs
// What the writer of a .pmap adds for the 1.6 (ADR 118, ADR 128): the rule set and the numbers a sheet cites, the texts of a rule as they are, the version that carries them.

using System.Globalization;
using System.Text.Json;
using Topogenia.Domain.Model;
using Topogenia.Domain.Values;

namespace Topogenia.Interchange.Pmap;

public static partial class PmapWriter
{
    /// <summary>
    /// The rule set (1.6): what its source says of itself, the name of its file and the instant of its load, then its rules
    /// in ordinal order of their numbers. The texts of a rule are those of the source, written as they are: never trimmed,
    /// never taken through the rule of the entered texts, `&lt;` allowed; their languages in the single order of the codes.
    /// </summary>
    private static void RuleSet(Utf8JsonWriter writer, PmapRules? rules)
    {
        if (rules is null)
            return;
        var content = rules.ContentFor(Guid.Empty);
        writer.WriteStartObject("rules");
        Optional(writer, "default_language", content.DefaultLanguage);
        Optional(writer, "generated_at", content.GeneratedAt);
        Optional(writer, "source_name", rules.SourceName);
        Optional(writer, "loaded_at", rules.LoadedAt?.ToString("yyyy'-'MM'-'dd'T'HH':'mm':'ss.FFFFFFF'Z'", CultureInfo.InvariantCulture));
        writer.WriteStartArray("items");
        foreach (var rule in content.Rules.OrderBy(rule => rule.Id, StringComparer.Ordinal))
            Rule(writer, rule);
        writer.WriteEndArray();
        writer.WriteEndObject();
    }

    private static void Rule(Utf8JsonWriter writer, Rule rule)
    {
        writer.WriteStartObject();
        Text(writer, "id", rule.Id);
        Texts(writer, "title", rule.Title);
        Texts(writer, "text", rule.Text);
        Texts(writer, "example", rule.Example);
        Text(writer, "status", Codes.Of(rule.Status));
        if (rule.SourceVersion is { } version)
            writer.WriteNumber("version", version);
        Optional(writer, "approved_by", rule.ApprovedBy);
        Optional(writer, "approved_on", rule.ApprovedOn?.ToString("yyyy'-'MM'-'dd", CultureInfo.InvariantCulture));
        Optional(writer, "updated_on", rule.UpdatedOn?.ToString("yyyy'-'MM'-'dd", CultureInfo.InvariantCulture));
        Optional(writer, "url", rule.Url);
        writer.WriteEndObject();
    }

    /// <summary>A text of a rule by language, `{ "en": "...", "fr": "..." }`; nothing for the empty text (a rule without example).</summary>
    private static void Texts(Utf8JsonWriter writer, string name, RuleText text)
    {
        if (text.IsEmpty)
            return;
        writer.WriteStartObject(name);
        foreach (var entry in text.Entries)
            Text(writer, entry.Language, entry.Text);
        writer.WriteEndObject();
    }

    /// <summary>The numbers of the rules a sheet cites (1.6), in the order entered; nothing without one.</summary>
    private static void SheetRules(Utf8JsonWriter writer, PmapSheet sheet)
    {
        if (sheet.Rules.Count == 0)
            return;
        writer.WriteStartArray("rules");
        foreach (var id in sheet.Rules)
            Value(writer, id);
        writer.WriteEndArray();
    }

    /// <summary>True when the document carries what only the 1.6 holds: a rule set, or a sheet that cites a number.</summary>
    private static bool CarriesRules(PmapDocument document) => document.Rules is not null || CarriesRules(document.Map);

    private static bool CarriesRules(PmapMap map) =>
        map.Steps.Any(step => step.Sheet is { Rules.Count: > 0 } || (step.SubMap is { } subMap && CarriesRules(subMap)));
}
