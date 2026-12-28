// CommandBarTextTests.cs
// The fold of the command bar before the core (3.6, decision 153 points 7 to 11): the twelve signs measured, the dashes, the prolonged sound mark and the arrow folded before the first colon, the label kept as written, each line on its own, kana, ideographs and hangul never folded.

using Topogenia.Application.Flows;

namespace Topogenia.Application.Tests.Flows;

public sealed class CommandBarTextTests
{
    /// <summary>
    /// The twelve distinct signs out of ASCII a step code received in the bar under the real input method (measure M5 of
    /// lot 0): the full width letters, the full width digits, the full width greater-than sign, U+FF0D FULLWIDTH
    /// HYPHEN-MINUS and U+3000 IDEOGRAPHIC SPACE; with the ASCII sign each becomes.
    /// </summary>
    private static readonly (string Sign, string Ascii)[] Measured =
    [
        ("Ｅ", "E"), ("ｅ", "e"), ("ｂ", "b"), ("ｚ", "z"), ("ｌ", "l"),
        ("１", "1"), ("２", "2"), ("３", "3"), ("４", "4"),
        ("＞", ">"), ("\uFF0D", "-"), ("\u3000", " "),
    ];

    /// <summary>U+FF1A FULLWIDTH COLON, as the input method sends the colon.</summary>
    private const string FullWidthColon = "：";

    [Fact]
    public void The_twelve_signs_measured_are_folded_before_the_first_colon()
    {
        Assert.Equal(12, Measured.Select(pair => pair.Sign).Distinct().Count());
        foreach (var (sign, ascii) in Measured)
            Assert.Equal($"{ascii}:{sign}", CommandBarText.Folded($"{sign}{FullWidthColon}{sign}"));
        // The lines of the measure as the input method sent them (Shift, F9, the dash between kana, z then l, a Space).
        Assert.Equal("E2>E4:はい", CommandBarText.Folded("Ｅ２＞Ｅ４：はい"));
        Assert.Equal("e1>e3:はい", CommandBarText.Folded("ｅ１＞ｅ３：はい"));
        Assert.Equal("いめb-え1>いめb-え4", CommandBarText.Folded("いめｂ\uFF0Dえ１＞いめｂ\uFF0Dえ４"));
        Assert.Equal("zl", CommandBarText.Folded("ｚｌ"));
        Assert.Equal(" ", CommandBarText.Folded("\u3000"));
        // Every full width form of an ASCII sign, U+FF01 to U+FF5E, the colon aside as it separates: its ASCII sign.
        foreach (var form in Enumerable.Range(0xFF01, 0x5E).Where(code => code != 0xFF1A))
            Assert.Equal(((char)(form - 0xFEE0)).ToString(), CommandBarText.Folded(((char)form).ToString()));
    }

    [Fact]
    public void The_dashes_the_prolonged_sound_mark_and_the_arrow_become_the_signs_of_the_grammar()
    {
        // U+2010 HYPHEN to U+2015 HORIZONTAL BAR, U+2212 MINUS SIGN and U+30FC KATAKANA-HIRAGANA PROLONGED SOUND MARK: the
        // hyphen-minus of a project prefix, before the colon only.
        var dashes = Enumerable.Range(0x2010, 6).Append(0x2212).Append(0x30FC).Select(code => (char)code).ToList();
        Assert.Equal(8, dashes.Count);
        foreach (var dash in dashes)
            Assert.Equal($"PRJ-E1 > PRJ-E2:{dash}", CommandBarText.Folded($"PRJ{dash}E1 > PRJ{dash}E2:{dash}"));
        // U+2192 RIGHTWARDS ARROW: the sign of a flow, before the colon only.
        Assert.Equal("E1 > E2 > E3:\u2192", CommandBarText.Folded("E1 \u2192 E2 \u2192 E3：\u2192"));
        // The neighbours stay: U+200F, U+2016, U+2191, U+2193, U+2211, U+2213, U+30FB, U+30FD.
        const string Neighbours = "\u200F\u2016\u2191\u2193\u2211\u2213\u30FB\u30FD";
        Assert.Equal(Neighbours, CommandBarText.Folded(Neighbours));
    }

    [Fact]
    public void The_first_colon_ascii_or_full_width_separates_a_label_kept_as_written()
    {
        Assert.Equal("e1>e3:ＯＫ", CommandBarText.Folded("ｅ１＞ｅ３：ＯＫ"));
        Assert.Equal("e1>e3:ＯＫ", CommandBarText.Folded("ｅ１＞ｅ３:ＯＫ"));
        // Only the first colon separates: a later one, of either width, belongs to the label.
        Assert.Equal("E1>E2:Ａ：Ｂ:Ｃ", CommandBarText.Folded("Ｅ１＞Ｅ２：Ａ：Ｂ:Ｃ"));
        Assert.Equal("E1>E2:Ａ：Ｂ", CommandBarText.Folded("Ｅ１＞Ｅ２:Ａ：Ｂ"));
        // The label of the person, in any script, keeps its spaces, dashes, arrows and full width signs.
        Assert.Equal("E1>E2:\u3000承認\u2192差し戻し\uFF0D再提出\u30FC", CommandBarText.Folded("Ｅ１＞Ｅ２：\u3000承認\u2192差し戻し\uFF0D再提出\u30FC"));
        Assert.Equal("E1>E2:是的，通过", CommandBarText.Folded("Ｅ１＞Ｅ２：是的，通过"));
        Assert.Equal("E1>E2:예", CommandBarText.Folded("Ｅ１＞Ｅ２：예"));
    }

    [Fact]
    public void A_line_without_colon_is_folded_whole_and_each_line_on_its_own()
    {
        Assert.Equal("E1 > E2 > E3", CommandBarText.Folded("Ｅ１\u3000＞\u3000Ｅ２\u3000＞\u3000Ｅ３"));
        // The colon of a line does not reach the next one; one character for one, the endings and the blank lines stay
        // those of the text, and the number of a refused line stays its own.
        Assert.Equal(
            "E1>E2:ＯＫ\nE2>E3\r\nE3>E4:ＮＧ\n\n E4>E5\r\n",
            CommandBarText.Folded("Ｅ１＞Ｅ２：ＯＫ\nＥ２＞Ｅ３\r\nＥ３＞Ｅ４：ＮＧ\n\n\u3000Ｅ４＞Ｅ５\r\n"));
    }

    [Fact]
    public void Kana_and_ideographs_are_never_folded()
    {
        // Letters typed without Shift under the conversion arrive as kana (measure M5): never transliterated, the line is
        // left to the refusal of the core.
        Assert.Equal("え3>え4:はい", CommandBarText.Folded("え３＞え４：はい"));
        Assert.Equal("エ3>エ4", CommandBarText.Folded("エ３＞エ４"));
        // The half width katakana, U+FF61 to U+FF9F, are outside the full width forms of ASCII: kept before the colon too.
        Assert.Equal("ｴ3>ｴ4:ﾊｲ", CommandBarText.Folded("ｴ３＞ｴ４：ﾊｲ"));
        Assert.Equal("ｶｲｾﾞﾝ", CommandBarText.Folded("ｶｲｾﾞﾝ"));
        // Ideographs and hangul alike, typed through a Chinese or a Korean input method.
        Assert.Equal("步骤1>步骤2", CommandBarText.Folded("步骤１＞步骤２"));
        Assert.Equal("단계1>단계2", CommandBarText.Folded("단계１＞단계２"));
        // The forms at the edges of the range stay: U+FF00, U+FF5F, U+FF60, U+FFE0 to U+FFE6, a circled letter.
        const string Edges = "\uFF00\uFF5F\uFF60\uFFE0\uFFE1\uFFE2\uFFE3\uFFE4\uFFE5\uFFE6Ⓐ";
        Assert.Equal(Edges, CommandBarText.Folded(Edges));
    }

    [Fact]
    public void A_text_in_ascii_is_returned_unchanged()
    {
        const string Typed = "e1 > E002 > PRJ-E003 : fin\nE001 > E099\r\n\n  E1>E2:a:b  ";
        Assert.Same(Typed, CommandBarText.Folded(Typed));
        Assert.Same(string.Empty, CommandBarText.Folded(string.Empty));
        // French and English labels keep their accents and their typographic signs, a dash included.
        const string Labels = "E1 > E2 : l’été validé\nE2 > E3 : approved \u2013 yes";
        Assert.Same(Labels, CommandBarText.Folded(Labels));
    }

    [Fact]
    public void A_null_text_stays_null() => Assert.Null(CommandBarText.Folded(null));
}
