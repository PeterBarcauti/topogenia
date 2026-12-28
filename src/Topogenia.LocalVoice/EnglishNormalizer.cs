// EnglishNormalizer.cs
// The English text of a sentence written out for the engine that reads it: step codes spelled, ISO dates, amounts and short units in words; the engine reads the plain numbers itself.

using System.Globalization;
using System.Text.RegularExpressions;

namespace Topogenia.LocalVoice;

/// <summary>
/// A deterministic rewriting, in this order: the codes of the steps (`LEAVE-E004`), the signs of comparison before a
/// number, the ISO dates, the amounts written with the sign of a currency before or after the number, the short units of a
/// duration (`h`, `min`; `s` and `d` when a space sets them apart, for `1990s`, `5s` and `2d shift` are no duration).
/// </summary>
public static partial class EnglishNormalizer
{
    private static readonly string[] Digits = ["zero", "one", "two", "three", "four", "five", "six", "seven", "eight", "nine"];

    private static readonly string[] Months =
        ["", "January", "February", "March", "April", "May", "June", "July", "August", "September", "October", "November", "December"];

    public static string Normalize(string text)
    {
        if (string.IsNullOrWhiteSpace(text))
            return string.Empty;
        var spoken = StepCode().Replace(text, match =>
            $"{match.Groups[1].Value}, {match.Groups[2].Value} {string.Join(' ', match.Groups[3].Value.Select(digit => Digits[digit - '0']))}");
        spoken = ComparisonSigns.SayBefore(Comparison(), spoken, Compared);
        spoken = IsoDate().Replace(spoken, SpokenDate);
        spoken = PrefixCurrency().Replace(spoken, match => Amount(match.Groups[2].Value, match.Groups[1].Value));
        spoken = SuffixCurrency().Replace(spoken, match => Amount(match.Groups[1].Value, match.Groups[2].Value));
        spoken = Unit().Replace(spoken, SpokenUnit);
        return spoken.Trim();
    }

    /// <summary>`2026-03-15` as « March 15, 2026 »; a date that is none is left as written.</summary>
    private static string SpokenDate(Match match)
    {
        var year = int.Parse(match.Groups[1].Value, CultureInfo.InvariantCulture);
        var month = int.Parse(match.Groups[2].Value, CultureInfo.InvariantCulture);
        var day = int.Parse(match.Groups[3].Value, CultureInfo.InvariantCulture);
        return month is < 1 or > 12 || day is < 1 or > 31 ? match.Value : string.Create(CultureInfo.InvariantCulture, $"{Months[month]} {day}, {year}");
    }

    /// <summary>A sign of comparison as it is said before a number: a threshold is never read without its side.</summary>
    private static string Compared(string sign) => ComparisonSigns.Choose(sign, "less than", "more than", "at most", "at least");

    private static string Amount(string number, string sign)
    {
        var one = number == "1";
        var unit = sign switch
        {
            "\u20AC" => one ? "euro" : "euros",
            "$" => one ? "dollar" : "dollars",
            "\u00A3" => one ? "pound" : "pounds",
            "\u00A5" or "\uFFE5" => "yen",
            _ => sign,
        };
        return $"{number} {unit}";
    }

    private static string SpokenUnit(Match match)
    {
        var number = match.Groups[1].Value;
        var one = number == "1";
        var unit = match.Groups[2].Value switch
        {
            "h" => one ? "hour" : "hours",
            "min" => one ? "minute" : "minutes",
            "s" => one ? "second" : "seconds",
            "d" => one ? "day" : "days",
            var other => other,
        };
        return $"{number} {unit}";
    }

    [GeneratedRegex(@"\b([A-Z]{2,8})-([A-Z])([0-9]{2,4})\b")]
    private static partial Regex StepCode();

    [GeneratedRegex(@"\b([0-9]{4})-([0-9]{2})-([0-9]{2})\b")]
    private static partial Regex IsoDate();

    /// <summary>A sign of comparison before a number or its currency, by its sign or by its code.</summary>
    [GeneratedRegex(ComparisonSigns.Sign + @"\s*(?=[-+]?(?:(?:(?:US)?[\u20AC$\u00A3\u00A5\uFFE5]|USD|EUR|GBP|JPY|CHF)\s*)?\.?[0-9])")]
    private static partial Regex Comparison();

    [GeneratedRegex(@"([\u20AC$\u00A3\u00A5\uFFE5])\s*([0-9](?:[0-9,]*[0-9])?(?:\.[0-9]+)?)")]
    private static partial Regex PrefixCurrency();

    [GeneratedRegex(@"\b([0-9][0-9,]*(?:\.[0-9]+)?)\s*([\u20AC$\u00A3\u00A5\uFFE5])")]
    private static partial Regex SuffixCurrency();

    [GeneratedRegex(@"\b([0-9]+(?:\.[0-9]+)?)(?:\s*(?=h|min)|\s+)(h|min|s|d)\b")]
    private static partial Regex Unit();
}
