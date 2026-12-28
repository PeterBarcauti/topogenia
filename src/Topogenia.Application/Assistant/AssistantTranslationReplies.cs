// AssistantTranslationReplies.cs
// The reply of a batch of a translation checked entry by entry (lot 13, cadrage 6.1), the same for the reply of a model and for the reply pasted from the AI of the person: each translation read by its key, a text at fault (missing, empty, too long, with a tag) set aside with its reason to ask it again alone, never cut, never the batch refused for it.

using System.Text.Json;
using Topogenia.Application.Presentation;
using Topogenia.Domain.Errors;
using Topogenia.Domain.Values;

namespace Topogenia.Application.Assistant;

/// <summary>A translation of a reply of the form `translations`, as written: the key it names and its text, neither trimmed nor cut.</summary>
public sealed record AssistantKeyedText(string Key, string Text);

/// <summary>
/// The reasons a translation of a batch is at fault (data the panel names in its language, never a refusal): no entry for
/// its key, a key given twice with two texts, an empty text, a text longer than the translation of its field takes, a
/// tag, or another rule of the texts broken.
/// </summary>
public static class BatchFaults
{
    public const string Missing = "missing";

    public const string Twice = "twice";

    public const string Empty = "empty";

    public const string TooLong = "too_long";

    public const string Markup = "markup";

    public const string Invalid = "invalid";

    /// <summary>The reply of a text asked alone was cut by the bound of the output of the model.</summary>
    public const string Truncated = "truncated";

    /// <summary>The words that tell the model why an entry is asked again, in the language of the instructions.</summary>
    public static string RetryOf(string reason, int max) => reason switch
    {
        Missing => "your former reply had no translation for this key: give it",
        Twice => "your former reply gave this key twice with two texts: give one translation",
        Empty => "your former reply gave an empty text: give the translation",
        TooLong => $"your former reply was longer than {max.ToString(System.Globalization.CultureInfo.InvariantCulture)} characters: write it shorter, every piece of information kept",
        Markup => "your former reply held a tag in angle brackets: write the plain text",
        _ => "your former reply held a character a text does not take: write the plain text",
    };
}

/// <summary>A translation of a batch that is right: its entry and its text, cleaned as the rules of the texts clean it.</summary>
public sealed record CheckedTranslation(BatchItem Item, string Text);

/// <summary>An entry of a batch whose translation is at fault, with its reason (<see cref="BatchFaults"/>).</summary>
public sealed record BatchFault(BatchItem Item, string Reason);

/// <summary>
/// A reply of a batch checked: the translations that are right, in the order of the batch; the entries at fault; the
/// translations that name no key of the batch, left aside.
/// </summary>
public sealed record BatchCheck(IReadOnlyList<CheckedTranslation> Right, IReadOnlyList<BatchFault> Faults, int Unrecognized);

/// <summary>The reading of the translations of a reply, and their check against the entries of the batch asked.</summary>
public static class AssistantTranslationReplies
{
    /// <summary>The most translations read from one reply: a batch never asks more (beyond, the rest is left aside).</summary>
    public const int EntriesMax = 1000;

    /// <summary>The longest text read for one translation: the longest translation a field takes and a margin; beyond, the entry is too long, never cut.</summary>
    public const int TextReadMax = 40_000;

    /// <summary>
    /// The translations of the field `translations` of a reply: each object with a key and a text, as written; an entry
    /// without a key or whose text is no string is left out (its key, if any, will be missing). Null when the field is no list.
    /// </summary>
    public static IReadOnlyList<AssistantKeyedText>? Read(JsonElement root)
    {
        if (root.ValueKind != JsonValueKind.Object || !root.TryGetProperty("translations", out var list) || list.ValueKind != JsonValueKind.Array)
            return null;
        var entries = new List<AssistantKeyedText>();
        foreach (var item in list.EnumerateArray().Take(EntriesMax))
        {
            if (item.ValueKind != JsonValueKind.Object || !item.TryGetProperty("key", out var key) || key.ValueKind != JsonValueKind.String
                || !item.TryGetProperty("text", out var text) || text.ValueKind != JsonValueKind.String)
                continue;
            var written = text.GetString() ?? string.Empty;
            entries.Add(new AssistantKeyedText((key.GetString() ?? string.Empty).Trim(), written.Length > TextReadMax ? written[..TextReadMax] + "…" : written));
        }
        return entries;
    }

    /// <summary>
    /// The translations of a reply checked against the entries of the batch, each by its key: a key without an entry is
    /// missing; a key given twice with two texts is at fault (twice with the same text is one); a text is cleaned and
    /// checked by the rule of its field (the rules of every text, or those of a comment of presentation), its length against
    /// the longest translation of its field. A translation that names no key of the batch is counted and left aside.
    /// </summary>
    public static BatchCheck Check(IReadOnlyList<BatchItem> items, IReadOnlyList<AssistantKeyedText> reply)
    {
        ArgumentNullException.ThrowIfNull(items);
        ArgumentNullException.ThrowIfNull(reply);
        var asked = items.Select(item => item.Key).ToHashSet(StringComparer.Ordinal);
        var given = reply.Where(entry => asked.Contains(entry.Key)).ToLookup(entry => entry.Key, entry => entry.Text, StringComparer.Ordinal);
        var right = new List<CheckedTranslation>();
        var faults = new List<BatchFault>();
        foreach (var item in items)
        {
            var texts = given[item.Key].Distinct(StringComparer.Ordinal).ToList();
            if (texts.Count != 1)
            {
                faults.Add(new BatchFault(item, texts.Count == 0 ? BatchFaults.Missing : BatchFaults.Twice));
                continue;
            }
            var reason = ReasonOf(item, texts[0], out var cleaned);
            if (reason is null)
                right.Add(new CheckedTranslation(item, cleaned!));
            else
                faults.Add(new BatchFault(item, reason));
        }
        return new BatchCheck(right, faults, reply.Count(entry => !asked.Contains(entry.Key)));
    }

    /// <summary>
    /// The text of a translation cleaned by the rule of its field, or the reason it is at fault. A part of a long text is
    /// checked against its share of the field (<see cref="BatchItem.Max"/>), and the text put together against the field
    /// again before it is written.
    /// </summary>
    public static string? ReasonOf(BatchItem item, string text, out string? cleaned)
    {
        ArgumentNullException.ThrowIfNull(item);
        cleaned = null;
        try
        {
            cleaned = IsComment(item.Text.Type) ? PresentationCommentRules.Text(text) : TextRules.Optional(text, "text", item.Max);
        }
        catch (DomainException refusal)
        {
            return refusal.Code switch
            {
                ErrorCodes.TextTooLong => BatchFaults.TooLong,
                ErrorCodes.HtmlForbidden => BatchFaults.Markup,
                _ => BatchFaults.Invalid,
            };
        }
        return cleaned is null ? BatchFaults.Empty : null;
    }

    /// <summary>True for the type of a comment of presentation, of a step or of a flow: a text kept beside the closed core.</summary>
    public static bool IsComment(string type) =>
        type is PresentationCommentRules.ObjectType or FlowPresentationCommentRules.ObjectType;
}
