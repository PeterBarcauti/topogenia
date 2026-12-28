// ComparisonSigns.cs
// The signs « less than » and « more than » of a sentence, told apart: a comparison said before or after its number, a note between angle brackets that loses its brackets, a heart that is not said.

using System.Globalization;
using System.Text.RegularExpressions;

namespace Topogenia.LocalVoice;

/// <summary>What the three languages share about the signs of comparison; the words are those of each language.</summary>
internal static partial class ComparisonSigns
{
    /// <summary>
    /// A sign of comparison (its group 1), in ASCII, in full width or of mathematics. An arrow (`->`, `=>`, `&lt;-`), a pair
    /// of signs (`>>`, `&lt;>`) are none; `&lt;-5` reads as an arrow, `&lt; -5` and `>-5` do not.
    /// </summary>
    internal const string Sign = @"(?<![-=<>\u2013\u2014\u2212\uFF0D\uFF1D\uFF1C\uFF1E])([<\uFF1C](?![-\uFF0D])[=\uFF1D]?|[>\uFF1E][=\uFF1D]?|[\u2264-\u2267\u2A7D\u2A7E])(?![=<>\uFF1D\uFF1C\uFF1E])";

    /// <summary>The start of a number: its own sign, its currency when it is written before it.</summary>
    internal const string NumberStart = @"[-+]?(?:[\u20AC$\u00A3\u00A5\uFFE5]\s*)?[0-9]";

    /// <summary>A digit as it is written, in full width too: the brackets go before the digits take their ASCII form.</summary>
    private const string Digit = @"[0-9\uFF10-\uFF19]";

    /// <summary>A number or a date between brackets, with two words at most after it (`24 h`, `2026-03-15`, `5 jours pleins`).</summary>
    private const string OneValue = "[-+]?" + Digit + @"(?:[0-9\uFF10-\uFF19\s.,:/\uFF0C-\uFF0F\uFF1A-]{0,30}" + Digit + @")?(?:\s?(?:\p{L}{1,12}|[%\u00B0\u20AC$\u00A3\u00A5\uFFE5])){0,2}";

    /// <summary>A value, or a Japanese list or range of them (group `list`), which two comparisons never are.</summary>
    private const string ValueNote = OneValue + @"(?<list>(?:\s?[\u3001\uFF0C~\uFF5E\u301C]\s?" + OneValue + ")+)?";

    /// <summary>One word or an address, else a few words, which touch both brackets.</summary>
    private const string WordNote = @"[#@_]?\p{L}(?:[^\s<>\uFF1C\uFF1E]{0,400}|[^<>\uFF1C\uFF1E]{0,118}[^<>\uFF1C\uFF1E\s])";

    /// <summary>The Japanese particles (no, wo, ni, de, to, ya, he, mo) after which a bracket opens a name, for a rule compares a noun.</summary>
    private const string Particles = "\u306E\u3092\u306B\u3067\u3068\u3084\u3078\u3082";

    /// <summary>The word of a language for a sign.</summary>
    internal static string Choose(string sign, string below, string above, string atMost, string atLeast) => sign[0] switch
    {
        '<' or '\uFF1C' => sign.Length == 1 ? below : atMost,
        '>' or '\uFF1E' => sign.Length == 1 ? above : atLeast,
        '\u2264' or '\u2266' or '\u2A7D' => atMost,
        _ => atLeast,
    };

    /// <summary>The words of a language said in place of every sign <paramref name="comparison"/> finds before a number.</summary>
    internal static string SayBefore(Regex comparison, string text, Func<string, string> words) =>
        comparison.Replace(text, match => $"{SpaceBefore(text, match.Index)}{words(match.Groups[1].Value)} ");

    /// <summary>The text without its hearts, and without the angle brackets around a note, whose words stay.</summary>
    internal static string WithoutBrackets(string text)
    {
        var kept = Heart().Replace(text, string.Empty);
        return Note().Replace(kept, match =>
        {
            if (AreTwoComparisons(match, kept))
                return match.Value;
            var end = match.Index + match.Length;
            return SpaceBefore(kept, match.Index) + match.Groups["note"].Value + (end < kept.Length && (char.IsLetterOrDigit(kept[end]) || char.IsSymbol(kept[end]) && kept[end] is not ('<' or '\uFF1C')) ? " " : string.Empty);
        });
    }

    /// <summary>
    /// Whether a sign « less than » and a sign « more than » compare each with its own threshold (`a&lt;b et c> 500`) instead
    /// of holding a note (`&lt;nom et date> 2 fois`): something stands before the first, and the words between join two rules
    /// or, after a number and other words, the last sign touches its number.
    /// </summary>
    private static bool AreTwoComparisons(Match match, string text)
    {
        var note = match.Groups["note"].Value;
        var joint = Joint().Match(note);
        var before = text.AsSpan(0, match.Index).TrimEnd(' ');
        var compared = before.Length > 0 && !Particles.Contains(before[^1], StringComparison.Ordinal)
            && (char.IsLetterOrDigit(before[^1]) || before[^1] is ')' or '%' or '\u20AC' or '$');
        var value = char.IsDigit(note[0]) || note[0] is '-' or '+';
        if (char.IsWhiteSpace(match.Value[1]) && !value)
            return compared || joint.Success;
        var number = NumberAfter().Match(text, match.Index + match.Length);
        var touchesNumber = number.Success && !char.IsWhiteSpace(number.Value[0]);
        if (value)
            return !match.Groups["list"].Success && ((joint.Success && (number.Success || !joint.Groups["condition"].Success)) || (compared && touchesNumber && note.Any(char.IsWhiteSpace)));
        return joint.Success && compared && number.Success && (touchesNumber || before.Length == match.Index);
    }

    /// <summary>A space, unless the text has one there, starts there or opens a parenthesis or a quotation.</summary>
    private static string SpaceBefore(string text, int index) =>
        index == 0 || char.IsWhiteSpace(text[index - 1]) || text[index - 1] is '"' or '\''
        || char.GetUnicodeCategory(text[index - 1]) is UnicodeCategory.OpenPunctuation or UnicodeCategory.InitialQuotePunctuation
            ? string.Empty
            : " ";

    /// <summary>A note between angle brackets, a closing tag of XML too; in full width, spaces may set it apart from its brackets.</summary>
    [GeneratedRegex(@"[<\uFF1C]/?(?<note>" + WordNote + "|" + ValueNote + @")(?<![-=\u2013\u2014])[>\uFF1E](?![=\uFF1D])|\uFF1C\s+(?<note>[\p{L}0-9\uFF10-\uFF19][^<>\uFF1C\uFF1E]{0,60}?)\s+\uFF1E")]
    private static partial Regex Note();

    /// <summary>A number right after a bracket, but the one of a list (`1. `, `2)`).</summary>
    [GeneratedRegex(@"\G\s*(?!" + Digit + @"{1,2}[.)\uFF0E\uFF09](?!" + Digit + "))(?:" + NumberStart + "|" + Digit + ")")]
    private static partial Regex NumberAfter();

    /// <summary>
    /// What joins two rules: a word, or a mark of punctuation which is none of a number nor of a list of numbers. The words of
    /// a condition in Japanese also end a heading (« in the case of 30 days »), hence their group.
    /// </summary>
    [GeneratedRegex(@"\b(?:et|ou|puis|si|sinon|alors|and|or|then|if|else)\b|[,;\uFF0C](?!\s?[0-9\uFF10-\uFF19])|[.!?:](?=\s)|[\u3001\u3002\uFF01\uFF1B\uFF1F]|" +
        @"\u304B\u3064|\u307E\u305F\u306F|(?<condition>\u306E\u3068\u304D|\u5834\u5408|\u306A\u3089)", RegexOptions.IgnoreCase)]
    private static partial Regex Joint();

    /// <summary>
    /// A heart (`&lt;3`) which ends a sentence right after an exclamation mark or a word of thanks and those it is said to;
    /// anywhere else `&lt;3` is a threshold, for a rule that loses its side costs more than a heart said in words.
    /// </summary>
    [GeneratedRegex(@"(?<=[!\uFF01]|\b(?:merci|bravo|f\u00E9licitations|thanks|thank\s+you|congrats|congratulations)" +
        @"(?:\s+(?:\u00E0|et|tous|toutes|toute|vous|l['\u2019]\u00E9quipe|beaucoup|bien|to|all|you|the|team|everyone|so|very|much)){0,6}" +
        @"|\u3042\u308A\u304C\u3068\u3046(?:\u3054\u3056\u3044\u307E\u3059|\u3054\u3056\u3044\u307E\u3057\u305F)?)" +
        @"(?:\s*<3+)+(?![.,]?[0-9])(?=\s*(?:$|[.,!?)\u2026\u3001\u3002\uFF01\uFF1F\r\n]|\p{So}|\p{Cs}))", RegexOptions.IgnoreCase)]
    private static partial Regex Heart();
}
