// LiveTexts.cs
// The removal of the dropped characters from the live texts of an entry of the package (format 2.5, ADR 122 and 128): the texts located by the schema 2.5, cleaned by the rule of every entered text.

using System.Globalization;
using System.Text.Json;
using System.Text.Json.Nodes;
using Topogenia.Domain.Errors;
using Topogenia.Domain.Projects;
using Topogenia.Domain.Values;
using Topogenia.Interchange.Packages;
using Topogenia.Interchange.Schemas;

namespace Topogenia.Interchange.Json;

/// <summary>
/// A live text is what the schema 2.5 describes by <c>#/$defs/text</c> (format 2.5): the single list of them is the
/// schema, read by <see cref="SchemaValidator.Locate"/>; a login, the frozen form of a version, the texts of a rule, the
/// codes and the languages are not live texts and are never touched. A text that carries a dropped character goes through
/// the rule of every entered text (<see cref="TextRules"/>), an address of a document through the rule of an address
/// (<see cref="ContentEntries.CleanedLocation"/>): a required text emptied refuses (CHAMP_OBLIGATOIRE), a tag revealed refuses
/// (TEXTE_HTML_INTERDIT), an address made invalid refuses (ADRESSE_INVALIDE), each with its field named as the core names
/// it (<c>step.label</c>, constat P0-3D); an optional text emptied is left out. A text without a dropped character is kept
/// as it is. The frozen content of a milestone is never entered (constat P0-3B): it is written once, when the milestone is
/// set, by this very path.
/// </summary>
internal static class LiveTexts
{
    private const string Text = "text";

    /// <summary>The names of the arrays and objects of an entry that hold one record each, by the name the core gives that record.</summary>
    private static readonly Dictionary<string, string> Records = new(StringComparer.Ordinal)
    {
        ["project"] = "project", ["members"] = "member", ["maps"] = "map", ["lanes"] = "lane", ["steps"] = "step", ["step"] = "step",
        ["flows"] = "flow", ["sheets"] = "sheet", ["documents"] = "document", ["painPoints"] = "painPoint", ["translations"] = "translation",
        ["snapshots"] = "snapshot", ["voices"] = "voice", ["milestones"] = "milestone",
        // The records of the format 2.6 (lot 13): a name of tool of the project, a note, the header of an attachment.
        ["tools"] = "tool", ["notes"] = "note", ["attachments"] = "attachment",
    };

    /// <summary>
    /// Cleans in place the live texts of an entry, before it is written; true when a text changed, so that an order made on
    /// the texts is made again. A refusal is the one of the rule, its field named.
    /// </summary>
    public static bool Clean(string path, JsonObject entry) => Clean(path, entry, converting: false);

    /// <summary>
    /// The same, at the conversion of a package written by an earlier version: a refusal is PAQUET_INVALIDE, reason
    /// <c>values</c>, with the field (format 2.5, consigne 3.03).
    /// </summary>
    public static bool CleanReceived(string path, JsonObject entry) => Clean(path, entry, converting: true);

    private static bool Clean(string path, JsonObject entry, bool converting)
    {
        ArgumentException.ThrowIfNullOrEmpty(path);
        ArgumentNullException.ThrowIfNull(entry);
        var definition = path[..^".json".Length];
        var places = PackageSchema.Validator.Locate(JsonSerializer.SerializeToElement(entry), definition, Text);
        var changed = false;
        foreach (var place in places)
        {
            var segments = Segments(place.Path);
            if (definition == "milestones" && segments.Length > 2 && segments[2] == "content")
                continue;
            if (Find(entry, segments) is not JsonValue node || !node.TryGetValue<string>(out var text) || !TextRules.CarriesDropped(text))
                continue;
            var field = FieldOf(segments);
            string? cleaned;
            try
            {
                cleaned = Cleaned(text, field, segments[^1] == "location" && segments.Contains("documents"));
                if (cleaned is null && place.Required)
                    throw DomainException.Invalid(ErrorCodes.RequiredField, field);
            }
            catch (DomainException) when (converting)
            {
                throw ImportedRecords.Refusal([field]);
            }
            Replace(entry, segments, cleaned);
            changed = true;
        }
        return changed;
    }

    /// <summary>The text by the rule of every entered text, or the address of a document by its own rule; null when nothing is left.</summary>
    private static string? Cleaned(string text, string field, bool location) =>
        location ? ContentEntries.CleanedLocation(text, field) : TextRules.Optional(text, field, int.MaxValue);

    private static string[] Segments(string pointer) =>
        pointer.Length == 0 ? [] : [.. pointer[1..].Split('/').Select(part => part.Replace("~1", "/", StringComparison.Ordinal).Replace("~0", "~", StringComparison.Ordinal))];

    private static JsonNode? Find(JsonNode node, IEnumerable<string> segments)
    {
        JsonNode? current = node;
        foreach (var segment in segments)
            current = current is JsonArray array ? array[int.Parse(segment, CultureInfo.InvariantCulture)] : current?[segment];
        return current;
    }

    /// <summary>The text put in its place, or its property removed (an optional text emptied).</summary>
    private static void Replace(JsonObject entry, string[] segments, string? cleaned)
    {
        var parent = Find(entry, segments[..^1]);
        var name = segments[^1];
        if (parent is JsonArray array)
            array[int.Parse(name, CultureInfo.InvariantCulture)] = cleaned;
        else if (cleaned is null)
            parent!.AsObject().Remove(name);
        else
            parent![name] = cleaned;
    }

    /// <summary>
    /// The field as the core names it: the record that holds the text (the last array or object of a record on the path),
    /// then the names under it, the indices left out: <c>/maps/0/steps/2/label</c> is <c>step.label</c>,
    /// <c>/sheets/0/procedure/1/text</c> is <c>sheet.procedure.text</c>, <c>/project/tools/0/name</c> is <c>tool.name</c>.
    /// </summary>
    private static string FieldOf(string[] segments)
    {
        var names = segments.Where(segment => !segment.All(char.IsAsciiDigit)).ToList();
        // The translations deposited for a validated version are no record of their own: the core names them under
        // their sheet (<c>sheet.versions.translations.text</c>, format 2.6).
        var deposited = names.IndexOf("versions");
        var record = names.FindLastIndex(name => Records.ContainsKey(name) && name != names[^1]
            && !(name == "translations" && deposited >= 0 && names.IndexOf(name) == deposited + 1));
        return record < 0 ? string.Join('.', names) : string.Join('.', names.Skip(record + 1).Prepend(Records[names[record]]));
    }
}
