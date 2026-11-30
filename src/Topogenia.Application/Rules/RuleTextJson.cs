// RuleTextJson.cs
// The JSON form of a text of a business rule (plan 3.5, ADR 118): the list of its entries, language and text, in their order; the one form the database and the operation log keep.

using System.Text.Encodings.Web;
using System.Text.Json;
using System.Text.Json.Nodes;
using Topogenia.Domain.Values;

namespace Topogenia.Application.Rules;

/// <summary>
/// Writes and reads a <see cref="RuleText"/> as a JSON list of objects `{"language": "...", "text": "..."}`, in the
/// order of <see cref="RuleText.Entries"/>, with the relaxed escaping (the accents, the apostrophes and the signs of
/// markup are written as they are). It is a form of storage, not a format: nothing outside the database and the operation
/// log reads it. The database and the operation log keep the empty text as the empty list (<see cref="WriteList"/>),
/// where the value of a structure is never null; <see cref="Write"/> gives null for it, for a text that may be absent. A
/// text read back goes through the constructor of <see cref="RuleText"/>, which puts its entries in their single order:
/// it equals the text written, whatever the order stored. What is not a list of entries is a corrupted value and is
/// refused.
/// </summary>
public static class RuleTextJson
{
    private const string LanguageKey = "language";
    private const string TextKey = "text";

    private static readonly JsonSerializerOptions WriterOptions = new() { Encoder = JavaScriptEncoder.UnsafeRelaxedJsonEscaping };

    private static readonly JsonDocumentOptions ReaderOptions = new()
    {
        AllowTrailingCommas = false,
        CommentHandling = JsonCommentHandling.Disallow,
        AllowDuplicateProperties = false,
    };

    /// <summary>The list of the entries, or null for the empty text (a text that may be absent), never `[]`.</summary>
    public static string? Write(RuleText text) => text.IsEmpty ? null : WriteList(text);

    /// <summary>The list of the entries, `[]` for the empty text: the form of the columns of a rule and of the operation log.</summary>
    public static string WriteList(RuleText text)
    {
        var list = new JsonArray();
        foreach (var entry in text.Entries)
            list.Add(new JsonObject { [LanguageKey] = entry.Language, [TextKey] = entry.Text });
        return list.ToJsonString(WriterOptions);
    }

    /// <summary>The text of a column or of the log: the empty text for `[]` or null; a value that is not a list of entries is refused.</summary>
    public static RuleText Read(string? json)
    {
        if (json is null)
            return default;
        try
        {
            using var document = JsonDocument.Parse(json, ReaderOptions);
            return new RuleText(Entries(document.RootElement));
        }
        catch (JsonException failure)
        {
            throw Corrupted(failure);
        }
    }

    private static List<RuleTextEntry> Entries(JsonElement root)
    {
        if (root.ValueKind != JsonValueKind.Array)
            throw Corrupted(null);
        var entries = new List<RuleTextEntry>(root.GetArrayLength());
        foreach (var item in root.EnumerateArray())
        {
            if (item.ValueKind != JsonValueKind.Object || item.EnumerateObject().Count() != 2
                || !item.TryGetProperty(LanguageKey, out var language) || language.ValueKind != JsonValueKind.String
                || !item.TryGetProperty(TextKey, out var text) || text.ValueKind != JsonValueKind.String)
                throw Corrupted(null);
            entries.Add(new RuleTextEntry(language.GetString()!, text.GetString()!));
        }
        return entries;
    }

    private static InvalidOperationException Corrupted(Exception? inner) =>
        new("A stored text of a rule is not a list of entries, each a language and a text.", inner);
}
