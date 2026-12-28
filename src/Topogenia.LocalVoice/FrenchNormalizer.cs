// FrenchNormalizer.cs
// The French text of a sentence written out for the engine that reads it: step codes, dates, amounts, decimals, durations, percentages and whole numbers in words, since the French model does not read digits.

using System.Globalization;
using System.Text.RegularExpressions;

namespace Topogenia.LocalVoice;

/// <summary>
/// A deterministic rewriting, in this order: the codes of the steps, the signs of comparison before a number, the dates
/// (day/month/year, then ISO), the spaces that separate thousands, the short ordinals, the decimals and the whole numbers
/// followed by a unit or a currency, the other decimals, the numbers left. No ASCII digit is left in the result.
/// </summary>
public static partial class FrenchNormalizer
{
    private static readonly string[] Units =
    [
        "z\u00E9ro", "un", "deux", "trois", "quatre", "cinq", "six", "sept", "huit", "neuf",
        "dix", "onze", "douze", "treize", "quatorze", "quinze", "seize", "dix-sept", "dix-huit", "dix-neuf",
    ];

    private static readonly string[] Tens = ["", "dix", "vingt", "trente", "quarante", "cinquante", "soixante", "soixante", "quatre-vingt", "quatre-vingt"];

    private static readonly string[] Months =
    [
        "", "janvier", "f\u00E9vrier", "mars", "avril", "mai", "juin", "juillet", "ao\u00FBt", "septembre", "octobre", "novembre", "d\u00E9cembre",
    ];

    private const string Minus = "moins ";

    private const string Point = " virgule ";

    public static string Normalize(string text)
    {
        if (string.IsNullOrWhiteSpace(text))
            return string.Empty;
        var spoken = StepCode().Replace(text, SpokenStepCode);
        spoken = ComparisonSigns.SayBefore(Comparison(), spoken, Compared);
        spoken = SlashDate().Replace(spoken, match => SpokenDate(match, match.Groups[1].Value, match.Groups[2].Value, match.Groups[3].Value));
        spoken = IsoDate().Replace(spoken, match => SpokenDate(match, match.Groups[3].Value, match.Groups[2].Value, match.Groups[1].Value));
        while (ThousandsSpace().IsMatch(spoken))
            spoken = ThousandsSpace().Replace(spoken, "$1$2");
        spoken = Ordinal().Replace(spoken, SpokenOrdinal);
        spoken = DecimalUnit().Replace(spoken, match =>
            $"{Sign(match)}{Number(match.Groups[2].Value)}{Point}{DecimalPart(match.Groups[3].Value)} {ExpandUnit(match.Groups[4].Value, plural: true)}");
        spoken = WholeUnit().Replace(spoken, match =>
            $"{Sign(match)}{Number(match.Groups[2].Value)} {ExpandUnit(match.Groups[3].Value, plural: match.Groups[2].Value.TrimStart('0') != "1")}");
        spoken = Decimal().Replace(spoken, match => $"{Sign(match)}{Number(match.Groups[2].Value)}{Point}{DecimalPart(match.Groups[3].Value)}");
        spoken = PlainNumber().Replace(spoken, match => Sign(match) + Number(match.Groups[2].Value));
        return spoken.Trim();
    }

    /// <summary>A sign of comparison as it is said before a number: a threshold is never read without its side.</summary>
    private static string Compared(string sign) => ComparisonSigns.Choose(sign, "inf\u00E9rieur \u00E0", "sup\u00E9rieur \u00E0",
        "inf\u00E9rieur ou \u00E9gal \u00E0", "sup\u00E9rieur ou \u00E9gal \u00E0");

    private static string Sign(Match match) => match.Groups[1].Value == "-" ? Minus : string.Empty;

    /// <summary>The digits of a whole number in words; a number too long to be one is spelled digit by digit.</summary>
    private static string Number(string digits) =>
        long.TryParse(digits, NumberStyles.None, CultureInfo.InvariantCulture, out var value) ? IntToFrench(value) : Spelled(digits);

    private static string Spelled(string digits) => string.Join(' ', digits.Select(digit => Units[digit - '0']));

    /// <summary>The code of a step: its prefix in lower case, its letter, its digits one by one.</summary>
    private static string SpokenStepCode(Match match)
    {
        var prefix = match.Groups[1].Value;
        var word = prefix.Equals("CONGES", StringComparison.OrdinalIgnoreCase) ? "cong\u00E9s" : prefix.ToLowerInvariant();
        return $"{word}, {match.Groups[2].Value} {Spelled(match.Groups[3].Value)}";
    }

    /// <summary>A date in words; a date that is none is left as written.</summary>
    private static string SpokenDate(Match match, string dayText, string monthText, string yearText)
    {
        var day = int.Parse(dayText, CultureInfo.InvariantCulture);
        var month = int.Parse(monthText, CultureInfo.InvariantCulture);
        var year = int.Parse(yearText, CultureInfo.InvariantCulture);
        if (month is < 1 or > 12 || day is < 1 or > 31)
            return match.Value;
        return $"{(day == 1 ? "premier" : IntToFrench(day))} {Months[month]} {IntToFrench(year)}";
    }

    /// <summary>
    /// An ordinal, in capitals too (`1ER`, `1RE`); but a number stuck to a capital `E` or `RE` is a name (a building
    /// 2E, a form 12E), said as its number, then its letters.
    /// </summary>
    private static string SpokenOrdinal(Match match)
    {
        var first = match.Groups[1].Value.TrimStart('0') == "1";
        if (match.Groups[2].Value == "E" || (match.Groups[2].Value == "RE" && !first))
            return $"{Number(match.Groups[1].Value)} {match.Groups[2].Value}";
        if (!first)
            return $"{Number(match.Groups[1].Value)}i\u00E8me";
        return match.Groups[2].Value.ToLowerInvariant() is "re" or "\u00E8re" ? "premi\u00E8re" : "premier";
    }

    /// <summary>The digits after the decimal mark: one by one after a zero or beyond three digits, else as a number.</summary>
    private static string DecimalPart(string digits) =>
        digits.StartsWith('0') || digits.Length > 3 ? Spelled(digits) : IntToFrench(long.Parse(digits, CultureInfo.InvariantCulture));

    private static string ExpandUnit(string unit, bool plural) => unit switch
    {
        "h" => plural ? "heures" : "heure",
        "min" => plural ? "minutes" : "minute",
        "s" => plural ? "secondes" : "seconde",
        "j" => plural ? "jours" : "jour",
        "%" => "pour cent",
        "\u20AC" or "EUR" => plural ? "euros" : "euro",
        "$" or "USD" => plural ? "dollars" : "dollar",
        "\u00A5" or "\uFFE5" or "JPY" => plural ? "yens" : "yen",
        "Ko" => plural ? "kilooctets" : "kilooctet",
        "Mo" => plural ? "m\u00E9gaoctets" : "m\u00E9gaoctet",
        "Go" => plural ? "gigaoctets" : "gigaoctet",
        _ => unit,
    };

    /// <summary>A whole number in French words, up to a thousand millions; beyond, its digits one by one.</summary>
    public static string IntToFrench(long number)
    {
        if (number < 0)
            return Minus + IntToFrench(-number);
        if (number < 100)
            return BelowHundred(number);
        if (number < 1000)
        {
            var hundreds = number / 100 == 1 ? "cent" : $"{Units[number / 100]} cent";
            return number % 100 == 0 ? (number / 100 > 1 ? hundreds + "s" : hundreds) : $"{hundreds} {IntToFrench(number % 100)}";
        }
        if (number < 1_000_000)
        {
            var thousands = number / 1000 == 1 ? "mille" : $"{IntToFrench(number / 1000)} mille";
            return number % 1000 == 0 ? thousands : $"{thousands} {IntToFrench(number % 1000)}";
        }
        if (number < 1_000_000_000)
        {
            var millions = number / 1_000_000 == 1 ? "un million" : $"{IntToFrench(number / 1_000_000)} millions";
            return number % 1_000_000 == 0 ? millions : $"{millions} {IntToFrench(number % 1_000_000)}";
        }
        return Spelled(number.ToString(CultureInfo.InvariantCulture));
    }

    private static string BelowHundred(long number)
    {
        if (number < 20)
            return Units[number];
        var (ten, unit) = (number / 10, number % 10);
        if (ten is 7 or 9)
            return ten == 7 && unit == 1 ? "soixante et onze" : $"{Tens[ten]}-{Units[unit + 10]}";
        if (unit == 0)
            return ten == 8 ? "quatre-vingts" : Tens[ten];
        return unit == 1 && ten != 8 ? $"{Tens[ten]} et un" : $"{Tens[ten]}-{Units[unit]}";
    }

    [GeneratedRegex(@"\b([A-Z\u00C0-\u00D6\u00D8-\u00DE]{2,8})-([A-Z])([0-9]{2,4})\b")]
    private static partial Regex StepCode();

    [GeneratedRegex(@"\b([0-9]{1,2})/([0-9]{1,2})/([0-9]{4})\b")]
    private static partial Regex SlashDate();

    [GeneratedRegex(@"\b([0-9]{4})-([0-9]{2})-([0-9]{2})\b")]
    private static partial Regex IsoDate();

    /// <summary>A sign of comparison before a number or its currency, with the preposition that may stand between the two.</summary>
    [GeneratedRegex(ComparisonSigns.Sign + @"\s*(?:\u00E0\s+)?(?=" + ComparisonSigns.NumberStart + ")")]
    private static partial Regex Comparison();

    [GeneratedRegex(@"\b([0-9]+)[\s\u00a0\u202f]([0-9]{3})\b")]
    private static partial Regex ThousandsSpace();

    [GeneratedRegex(@"\b([0-9]+)(er|re|\u00E8re|e|\u00E8me)\b", RegexOptions.IgnoreCase)]
    private static partial Regex Ordinal();

    [GeneratedRegex(@"(?<![\w,])(-?)([0-9]+)[,\.]([0-9]+)\s*(%|\u20AC|\$|\u00A5|\uFFE5|(?:h|min|s|j|EUR|USD|JPY|Ko|Mo|Go)\b)")]
    private static partial Regex DecimalUnit();

    [GeneratedRegex(@"(?<![\w,])(-?)([0-9]+)\s*(%|\u20AC|\$|\u00A5|\uFFE5|(?:h|min|s|j|EUR|USD|JPY|Ko|Mo|Go)\b)")]
    private static partial Regex WholeUnit();

    [GeneratedRegex(@"(?<![\w,])(-?)([0-9]+)[,\.]([0-9]+)\b")]
    private static partial Regex Decimal();

    [GeneratedRegex(@"(?<!\w)(-?)([0-9]+)\b")]
    private static partial Regex PlainNumber();
}
