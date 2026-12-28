// TextNormalizer.cs
// The text of a sentence made ready for an engine of the local voice: cleaned of what cannot be said, written out by the rules of its language, and cut into segments of a bounded length.

using System.Text;
using System.Text.RegularExpressions;

namespace Topogenia.LocalVoice;

/// <summary>The single entry of the normalisation of a text and of its cutting, for the three languages.</summary>
public static partial class TextNormalizer
{
    /// <summary>
    /// <paramref name="text"/> cleaned, then written out by the rules of <paramref name="language"/>;
    /// <paramref name="japaneseWords"/> adds readings in katakana to those the Japanese rules know (the name of a product).
    /// </summary>
    public static string Normalize(string text, string language, IReadOnlyDictionary<string, string>? japaneseWords = null)
    {
        if (string.IsNullOrWhiteSpace(text))
            return string.Empty;
        var cleaned = Sanitize(text);
        if (cleaned.Length == 0)
            return string.Empty;
        return VoiceLanguages.Normalize(language) switch
        {
            VoiceLanguages.French => FrenchNormalizer.Normalize(cleaned),
            VoiceLanguages.English => EnglishNormalizer.Normalize(cleaned),
            _ => JapaneseNormalizer.Normalize(cleaned, japaneseWords),
        };
    }

    /// <summary>
    /// Whether an engine has something to say of <paramref name="text"/>: a letter or a number once it is cleaned. A line of
    /// dashes, a pictograph alone or an ellipsis has none; what an engine makes of such a text is not known.
    /// </summary>
    public static bool HasWords(string text) => Sanitize(text).EnumerateRunes().Any(rune => Rune.IsLetter(rune) || Rune.IsNumber(rune));

    /// <summary>
    /// The text without its control characters, the HTML tags a paste left in it, its pictographs and its runs of spaces.
    /// Only a tag of HTML is taken away, known by its name: what stands between a sign « less than » and a sign « more
    /// than » is a part of the sentence, a note between angle brackets loses its brackets, never its words, and a heart is not said.
    /// </summary>
    public static string Sanitize(string text)
    {
        ArgumentNullException.ThrowIfNull(text);
        var plain = ComparisonSigns.WithoutBrackets(HtmlTag().Replace(text.Normalize(NormalizationForm.FormC), " "));
        var kept = new StringBuilder(plain.Length);
        foreach (var rune in plain.EnumerateRunes())
        {
            var point = rune.Value;
            if (point is '\r' or '\n' or '\t')
                kept.Append(' ');
            else if (!IsUnspoken(point))
                kept.Append(rune.ToString());
        }
        return Spaces().Replace(kept.ToString(), " ").Trim();
    }

    /// <summary>A control character (C0, C1), an invisible mark of formatting, an emoji or a pictograph.</summary>
    private static bool IsUnspoken(int point) =>
        point < 0x20 || (point >= 0x7F && point <= 0x9F) || point is 0x200B or 0x200C or 0x200D or 0xFEFF
        || (point >= 0x1F000 && point <= 0x1FAFF) || (point >= 0x2600 && point <= 0x27BF);

    /// <summary>
    /// A long text cut into segments of <paramref name="maxChars"/> characters at most (80 at least), at the end of a
    /// sentence when there is one, else at a pause, else at a space, else at the bound: the prosody stays stable and no
    /// engine is given more than its context holds.
    /// </summary>
    public static IReadOnlyList<string> SplitForSynthesis(string normalizedText, int maxChars = 420)
    {
        if (string.IsNullOrWhiteSpace(normalizedText))
            return [];
        maxChars = Math.Max(80, maxChars);
        if (normalizedText.Length <= maxChars)
            return [normalizedText];
        var segments = new List<string>();
        var start = 0;
        while (start < normalizedText.Length)
        {
            var cut = normalizedText.Length - start <= maxChars ? normalizedText.Length : FindBestBreak(normalizedText, start, start + maxChars);
            var piece = normalizedText[start..cut].Trim();
            if (piece.Length > 0)
                segments.Add(piece);
            start = cut;
            while (start < normalizedText.Length && char.IsWhiteSpace(normalizedText[start]))
                start++;
        }
        return segments;
    }

    private static int FindBestBreak(string text, int start, int limit)
    {
        for (var index = limit - 1; index > start + 40; index--)
        {
            if (text[index] is '.' or '!' or '?' or '\u3002' or '\uFF01' or '\uFF1F')
                return index + 1;
        }
        for (var index = limit - 1; index > start + 40; index--)
        {
            if (text[index] is ';' or '\uFF1B' or ',' or '\u3001' or ':' or '\uFF1A')
                return index + 1;
        }
        for (var index = limit - 1; index > start + 40; index--)
        {
            if (char.IsWhiteSpace(text[index]))
                return index;
        }
        // A text without punctuation nor space (Japanese): cut at the bound, never inside a surrogate pair.
        return char.IsLowSurrogate(text[limit]) ? limit - 1 : limit;
    }

    /// <summary>A tag of HTML by its name, opening or closing, with its attributes (they hold an equals sign) or none, or a comment; `HR` in capitals is a team, not a line.</summary>
    [GeneratedRegex(@"<!--[^<>]{0,400}-->|</?(?:a|b|i|u|s|p|br|(?-i:hr)|em|strong|span|div|font|ul|ol|li|dl|dt|dd|sub|sup|small|mark|code|pre|h[1-6]|blockquote|img|table|thead|tbody|tr|td|th|o:p)" +
        @"(?:\s[^<>=]{1,60}=[^<>]{0,400})?\s*/?>", RegexOptions.IgnoreCase)]
    private static partial Regex HtmlTag();

    [GeneratedRegex(@"\s{2,}")]
    private static partial Regex Spaces();
}
