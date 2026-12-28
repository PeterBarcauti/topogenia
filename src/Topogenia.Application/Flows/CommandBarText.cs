// CommandBarText.cs
// The fold of the text of the command bar before the core reads it (3.6, decision 153 points 7 to 11): on each line, before the first colon, the full width forms of the ASCII signs, the ideographic space, the dashes, the prolonged sound mark and the arrow become the signs of the grammar; the label is kept as written, kana and ideographs are never folded.

namespace Topogenia.Application.Flows;

/// <summary>
/// The text of the command bar as the core reads it (decision 153): a family of forms that an input method typing in full
/// width, whatever its language, or a paste gives to the step codes, folded to the signs of the grammar, never a script.
/// Each line on its own (a line ends at a line feed, as for the core): the first colon, ASCII or full width, separates the
/// label, kept as written, and a full width colon there becomes the ASCII colon; before it, the full width forms of the
/// ASCII signs become those signs, the ideographic space a space, the dashes, the minus sign and the prolonged sound mark
/// the hyphen-minus, the rightwards arrow the greater-than sign; a line without colon is folded whole. One character for
/// one: the lines, their number and their endings stay those of the text. Kana, ideographs, hangul and the half width
/// katakana are never folded: a line typed in kana is refused by the core with its message. The case is left to the
/// core, which reads a step code in capitals. The single caller is <see cref="ApplyCommandBarCommand"/>; the core keeps
/// the single grammar, and the fold goes into it at its next opening (decision 153, point 12).
/// </summary>
public static class CommandBarText
{
    /// <summary>U+FF01 FULLWIDTH EXCLAMATION MARK, the first full width form of an ASCII sign.</summary>
    private const char FirstFullWidthForm = '\uFF01';

    /// <summary>U+FF5E FULLWIDTH TILDE, the last full width form of an ASCII sign.</summary>
    private const char LastFullWidthForm = '\uFF5E';

    /// <summary>What separates a full width form from its ASCII sign, U+0021 EXCLAMATION MARK to U+007E TILDE.</summary>
    private const int FullWidthOffset = 0xFEE0;

    /// <summary>U+FF1A FULLWIDTH COLON, which separates the label as the ASCII colon does.</summary>
    private const char FullWidthColon = '\uFF1A';

    /// <summary>U+3000 IDEOGRAPHIC SPACE.</summary>
    private const char IdeographicSpace = '\u3000';

    /// <summary>U+2010 HYPHEN, the first of the dashes.</summary>
    private const char FirstDash = '\u2010';

    /// <summary>U+2015 HORIZONTAL BAR, the last of the dashes.</summary>
    private const char LastDash = '\u2015';

    /// <summary>U+2212 MINUS SIGN.</summary>
    private const char MinusSign = '\u2212';

    /// <summary>U+30FC KATAKANA-HIRAGANA PROLONGED SOUND MARK.</summary>
    private const char ProlongedSoundMark = '\u30FC';

    /// <summary>U+2192 RIGHTWARDS ARROW.</summary>
    private const char RightwardsArrow = '\u2192';

    /// <summary>The text folded, the same instance when nothing changes (a text all ASCII); null stays null.</summary>
    public static string? Folded(string? text)
    {
        if (text is null)
            return null;
        char[]? folded = null;
        var inLabel = false;
        for (var at = 0; at < text.Length; at++)
        {
            var character = text[at];
            if (character == '\n')
            {
                inLabel = false;
                continue;
            }
            if (inLabel)
                continue;
            inLabel = character is ':' or FullWidthColon;
            var sign = SignOf(character);
            if (sign == character)
                continue;
            folded ??= text.ToCharArray();
            folded[at] = sign;
        }
        return folded is null ? text : new string(folded);
    }

    /// <summary>The sign of the grammar a character of a step code stands for, or the character itself.</summary>
    private static char SignOf(char character) => character switch
    {
        >= FirstFullWidthForm and <= LastFullWidthForm => (char)(character - FullWidthOffset),
        IdeographicSpace => ' ',
        (>= FirstDash and <= LastDash) or MinusSign or ProlongedSoundMark => '-',
        RightwardsArrow => '>',
        _ => character,
    };
}
