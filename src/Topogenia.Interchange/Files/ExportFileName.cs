// ExportFileName.cs
// The name of an exported file (A-1.2-16, 1.x Codes.NomDossier; ADR 148 point 5): the code, a short name that keeps the writing of the label, the day; the rules of Windows on the whole name.

using System.Globalization;
using System.Text;
using System.Text.RegularExpressions;

namespace Topogenia.Interchange.Files;

/// <summary>
/// The rule of the 1.x export (`ServiceFichiers.cs:45`, `Codes.NomDossier`): <c>CODE_Short-name_yyyy-mm-dd.ext</c>, kept for
/// the Latin script and opened to every writing (ADR 148, point 5). The label is recomposed, then read character by
/// character: a letter whose decomposition starts with a letter of the Latin alphabet gives that letter (the accents go,
/// as in 3.5), the ligatures and the Latin letters the decomposition leaves whole are spelled (oe, ae, ss, o, l, d, i); any
/// other letter, decimal digit or letter-number is kept as typed, its width too, unless a decomposition of compatibility
/// of its own makes it another (an exponent, an ordinal, a roman numeral: dropped as in 3.5); a mark is kept only after a
/// character kept as typed; spaces, dashes, underscores and the middle dot of the kana give one dash; any other character
/// is dropped. The short name keeps at most 30 whole characters, never cut before a mark nor a half-width voicing mark,
/// never ending with a dash, and is recomposed. An empty short name leaves the code alone. The rules of Windows
/// (<see cref="WindowsNames"/>) hold on the whole name: what it forbids or does not show is dropped from the code, no final
/// dot nor space, and a name Windows would still refuse (a device) gets an underscore before it. The day is the UTC day of the
/// export (D08; the 1.x took the local day). The interface holds the same rule (`download.ts`), kept equal by the table of
/// cases `web/src/test/oracle/file-names.json`.
/// </summary>
public static partial class ExportFileName
{
    public const int ShortNameMax = 30;

    /// <summary>The ligatures and the Latin letters the decomposition leaves whole, spelled with the Latin alphabet (the table of the fold, `fold.ts`, in both cases).</summary>
    private static readonly Dictionary<int, string> Spelled = new()
    {
        [0x00DF] = "ss", [0x1E9E] = "SS", [0x0153] = "oe", [0x0152] = "OE", [0x00E6] = "ae", [0x00C6] = "AE", [0x00F8] = "o",
        [0x00D8] = "O", [0x0142] = "l", [0x0141] = "L", [0x0111] = "d", [0x0110] = "D", [0x0131] = "i",
    };

    /// <summary>The separators that give one dash: the space, the dash, the underscore, the middle dot of the kana and the ideographic space, each in its two widths.</summary>
    private static readonly int[] Separators = [0x20, 0x2D, 0x5F, 0x30FB, 0x3000, 0xFF0D, 0xFF3F, 0xFF65];

    /// <summary>The voicing marks of half width, which Unicode files among the letters: a cut never falls before them.</summary>
    private static readonly int[] HalfWidthVoicing = [0xFF9E, 0xFF9F];

    [GeneratedRegex("-{2,}")]
    private static partial Regex RepeatedDashes();

    public static string Of(string code, string name, DateTime exportedAt, string extension) =>
        OutOfRefusal(BaseName(code, name) + "_" + exportedAt.ToString("yyyy'-'MM'-'dd", CultureInfo.InvariantCulture) + extension);

    /// <summary>The code and the short name of a label, joined by an underscore (the 1.x suggested folder name); never a device of Windows.</summary>
    public static string ShortName(string code, string label) => OutOfRefusal(BaseName(code, label));

    /// <summary>
    /// A name Windows would still refuse once its forbidden signs and its final dots and spaces are gone, which is a
    /// device of Windows (a reserved code alone, `CON`), gets an underscore before it, as the browser names such a download.
    /// </summary>
    private static string OutOfRefusal(string name) => WindowsNames.Refused(name) ? "_" + name : name;

    private static string BaseName(string code, string label)
    {
        ArgumentNullException.ThrowIfNull(code);
        ArgumentNullException.ThrowIfNull(label);
        var cleaned = string.Concat(code.EnumerateRunes().Where(rune => !WindowsNames.Hidden(rune) && !WindowsNames.Forbidden(rune)));
        var shortName = ShortLabel(label);
        var name = shortName.Length == 0 ? cleaned : cleaned + "_" + shortName;
        while (name.Length > 0 && (name[^1] == '.' || char.GetUnicodeCategory(name[^1]) == UnicodeCategory.SpaceSeparator))
            name = name[..^1];
        return name;
    }

    private static string ShortLabel(string label)
    {
        var kept = new StringBuilder();
        var afterTyped = false;
        foreach (var rune in label.Normalize(NormalizationForm.FormC).EnumerateRunes())
        {
            var (part, typed) = PartOf(rune, afterTyped);
            kept.Append(part);
            afterTyped = typed;
        }
        return Cut(RepeatedDashes().Replace(kept.ToString(), "-").Trim('-')).Normalize(NormalizationForm.FormC);
    }

    /// <summary>What one character gives to the short name, and whether it is kept as typed (a mark that follows it is then kept).</summary>
    private static (string Part, bool Typed) PartOf(Rune rune, bool afterTyped)
    {
        if (WindowsNames.Hidden(rune))
            return ("", afterTyped);
        if (Separators.Contains(rune.Value))
            return ("-", false);
        if (Mark(rune))
            return afterTyped ? (rune.ToString(), true) : ("", false);
        var decomposed = rune.ToString().Normalize(NormalizationForm.FormD);
        var first = Rune.GetRuneAt(decomposed, 0);
        if (Spelled.TryGetValue(first.Value, out var spelled))
            return (spelled, false);
        if (first.IsAscii && Rune.IsLetterOrDigit(first))
            return (first.ToString(), false);
        return KeptAsTyped(rune, decomposed) ? (rune.ToString(), true) : ("", false);
    }

    /// <summary>
    /// A letter, a decimal digit or a letter-number kept as typed: one without a decomposition of compatibility of its own
    /// (an exponent, an ordinal, a ligature, a roman numeral, a micro sign keep the rule of 3.5 and are dropped), the forms
    /// of full and half width aside (their width is kept), and no modifier letter of the Latin alphabet (U+02B0 to U+02FF).
    /// </summary>
    private static bool KeptAsTyped(Rune rune, string decomposed) =>
        (Rune.IsLetter(rune) || Rune.GetUnicodeCategory(rune) is UnicodeCategory.DecimalDigitNumber or UnicodeCategory.LetterNumber)
        && rune.Value is not (>= 0x02B0 and <= 0x02FF)
        && (rune.Value is >= 0xFF00 and <= 0xFFEF || rune.ToString().Normalize(NormalizationForm.FormKD) == decomposed);

    private static bool Mark(Rune rune) =>
        Rune.GetUnicodeCategory(rune) is UnicodeCategory.NonSpacingMark or UnicodeCategory.SpacingCombiningMark or UnicodeCategory.EnclosingMark;

    /// <summary>A short name of more than thirty whole characters cut at thirty, never before a mark nor a half-width voicing mark, never ending with a dash.</summary>
    private static string Cut(string shortName)
    {
        var runes = shortName.EnumerateRunes().ToList();
        if (runes.Count <= ShortNameMax)
            return shortName;
        var end = ShortNameMax;
        while (end > 0 && (Mark(runes[end]) || HalfWidthVoicing.Contains(runes[end].Value)))
            end--;
        return string.Concat(runes.Take(end)).TrimEnd('-');
    }
}
