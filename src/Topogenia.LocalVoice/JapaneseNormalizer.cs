// JapaneseNormalizer.cs
// The Japanese text of a sentence written out for the engine that reads it: every Latin word or code spelled in katakana, the spaces between a number and its counter closed, ISO dates, amounts and percentages in Japanese.

using System.Globalization;
using System.Text;
using System.Text.RegularExpressions;

namespace Topogenia.LocalVoice;

/// <summary>
/// A deterministic rewriting before the Japanese phonemizer of the engine (OpenJTalk), which fails on an ASCII letter it
/// does not know and reads a number by its counter only when nothing separates them:
/// <list type="number">
/// <item>the full-width digits become ASCII digits, the codes of the steps are spelled in katakana;</item>
/// <item>the dates (`2026-03-15`, `2026/3/15`) and the amounts written with the sign of a currency, before or after the
/// number, take their Japanese form;</item>
/// <item>the spaces between a digit and its counter, and the separators of thousands, are removed (`2 日`, `12 万 5,000 円`),
/// so that the native readings apply (futsuka, juniman gosen en);</item>
/// <item>a sign of comparison before a number becomes the word said after it (`&lt; 500 円` as 500円未満);</item>
/// <item>the known Latin words and acronyms take their katakana, every other Latin word is spelled letter by letter;</item>
/// <item>the ASCII spaces around Japanese text are removed and the ASCII punctuation takes its Japanese form.</item>
/// </list>
/// </summary>
public static partial class JapaneseNormalizer
{
    private static readonly Dictionary<char, string> LetterKana = new()
    {
        ['A'] = "エー", ['B'] = "ビー", ['C'] = "シー", ['D'] = "ディー", ['E'] = "イー", ['F'] = "エフ", ['G'] = "ジー", ['H'] = "エイチ", ['I'] = "アイ",
        ['J'] = "ジェー", ['K'] = "ケー", ['L'] = "エル", ['M'] = "エム", ['N'] = "エヌ", ['O'] = "オー", ['P'] = "ピー", ['Q'] = "キュー", ['R'] = "アール",
        ['S'] = "エス", ['T'] = "ティー", ['U'] = "ユー", ['V'] = "ブイ", ['W'] = "ダブリュー", ['X'] = "エックス", ['Y'] = "ワイ", ['Z'] = "ゼット",
    };

    /// <summary>What a number is followed by when it counts something, or dates it.</summary>
    private const string Counters = "日|月|年|時間|分|秒|件|点|円|%|％|回|人|社|個|枚|名|つ|ページ|ステップ|レーン";

    private static readonly string[] DigitKana = ["ゼロ", "イチ", "ニ", "サン", "ヨン", "ゴ", "ロク", "ナナ", "ハチ", "キュウ"];

    /// <summary>The Latin words and acronyms of the maps whose katakana is known, whatever their case.</summary>
    private static readonly Dictionary<string, string> KnownWords = new(StringComparer.OrdinalIgnoreCase)
    {
        ["Windows"] = "ウィンドウズ", ["Excel"] = "エクセル", ["Word"] = "ワード", ["PowerPoint"] = "パワーポイント", ["Visio"] = "ビジオ",
        ["Microsoft"] = "マイクロソフト", ["Store"] = "ストア", ["Edge"] = "エッジ", ["Chrome"] = "クローム", ["Firefox"] = "ファイアフォックス",
        ["Markdown"] = "マークダウン", ["Mermaid"] = "マーメイド", ["Ollama"] = "オラマ", ["KYUKA"] = "キューカ", ["CONGES"] = "コンジェ",
        ["LEAVE"] = "リーブ", ["PROC"] = "プロック", ["PURCH"] = "パーチ", ["PDF"] = "ピーディーエフ", ["CSV"] = "シーエスブイ", ["PNG"] = "ピング",
        ["SVG"] = "エスブイジー", ["BPMN"] = "ビーピーエムエヌ", ["RACI"] = "ラシー", ["FTE"] = "エフティーイー", ["AI"] = "エーアイ", ["IT"] = "アイティー",
        ["HR"] = "エイチアール", ["QA"] = "キューエー", ["KPI"] = "ケーピーアイ", ["ROI"] = "アールオーアイ", ["SLA"] = "エスエルエー",
        ["URL"] = "ユーアールエル", ["HTTP"] = "エイチティーティーピー", ["HTTPS"] = "エイチティーティーピーエス", ["API"] = "エーピーアイ", ["ZIP"] = "ジップ",
        ["HTML"] = "エイチティーエムエル", ["XML"] = "エックスエムエル", ["JSON"] = "ジェイソン", ["SQL"] = "エスキューエル", ["SQLite"] = "エスキューライト",
        ["IIS"] = "アイアイエス", ["PC"] = "ピーシー", ["OS"] = "オーエス", ["UI"] = "ユーアイ", ["IME"] = "アイエムイー", ["OK"] = "オーケー",
        ["NG"] = "エヌジー", ["FAQ"] = "エフエーキュー", ["SHA"] = "シャー", ["UTF"] = "ユーティーエフ",
    };

    /// <summary>
    /// Words of the trade the dictionary of the phonemizer (NAIST-JDIC) reads wrong, each written as it is said (3.6, lot
    /// 12: found by having the six Japanese templates, the sentences of the interface and a list of business terms read
    /// by the engine). A longer word the dictionary reads right is its own entry, so that no part of it is rewritten.
    /// </summary>
    private static readonly Dictionary<string, string> Readings = new(StringComparer.Ordinal)
    {
        ["歩留まり"] = "歩留まり",
        ["仮払金"] = "仮払金",
        ["表計算"] = "ヒョウケイサン",
        ["注文書"] = "チュウモンショ",
        ["根本原因"] = "こんぽん原因",
        ["消込"] = "消し込み",
        ["抜取検査"] = "抜き取り検査",
        ["歩留率"] = "ぶどまり率",
        ["歩留"] = "ぶどまり",
        ["人日"] = "ニンニチ",
        ["仮払い"] = "かりばらい",
        ["仮払"] = "かりばらい",
        ["未払い"] = "みばらい",
        ["未払"] = "みばらい",
    };

    /// <summary><paramref name="words"/> adds readings in katakana to the known ones, and comes first (the name of a product).</summary>
    public static string Normalize(string text, IReadOnlyDictionary<string, string>? words = null)
    {
        if (string.IsNullOrWhiteSpace(text))
            return string.Empty;
        string Reading(string token) => Lookup(words, token) ?? (KnownWords.TryGetValue(token, out var known) ? known : SpellLetters(token));
        var spoken = FullWidthDigit().Replace(text, match => ((char)(match.Value[0] - '\uFF10' + '0')).ToString());
        spoken = FullWidthThousands().Replace(spoken, ",");
        spoken = StepCode().Replace(spoken, match =>
            $"{Reading(match.Groups[1].Value)}、{SpellLetters(match.Groups[2].Value)}{string.Concat(match.Groups[3].Value.Select(digit => DigitKana[digit - '0']))}");
        spoken = SlashDate().Replace(IsoDate().Replace(spoken, SpokenDate), SpokenDate);
        spoken = SuffixCurrency().Replace(spoken, match => match.Groups[1].Value + (match.Groups[2].Value == "$" ? "ドル" : "ユーロ"));
        spoken = PrefixYen().Replace(spoken, match => $"{Plain(match)}円");
        spoken = PrefixEuro().Replace(spoken, match => $"{Plain(match)}ユーロ");
        spoken = PrefixDollar().Replace(spoken, match => $"{Plain(match)}ドル");
        spoken = CloseCounters(spoken);
        spoken = spoken.Replace("%", "パーセント", StringComparison.Ordinal).Replace("％", "パーセント", StringComparison.Ordinal);
        var priced = spoken;
        spoken = Comparison().Replace(priced, match => Compared(match, priced));
        spoken = LatinToken().Replace(spoken, match => Reading(match.Value));
        spoken = SpaceBeforeJapanese().Replace(SpaceAfterJapanese().Replace(spoken, string.Empty), string.Empty);
        spoken = MisreadWord().Replace(spoken, match => Readings[match.Value]);
        return JapanesePunctuation(spoken).Trim();
    }

    private static string? Lookup(IReadOnlyDictionary<string, string>? words, string token) =>
        words?.FirstOrDefault(word => string.Equals(word.Key, token, StringComparison.OrdinalIgnoreCase)).Value;

    /// <summary>The number of an amount without its separators of thousands nor its spaces.</summary>
    private static string Plain(Match match) => AmountSeparator().Replace(match.Groups["amount"].Value, string.Empty).Replace('．', '.');

    /// <summary>`2026-03-15`, or `2026/3/15`, as « 2026年3月15日 »; a date that is none is left as written.</summary>
    private static string SpokenDate(Match match)
    {
        var year = int.Parse(match.Groups[1].Value, CultureInfo.InvariantCulture);
        var month = int.Parse(match.Groups[2].Value, CultureInfo.InvariantCulture);
        var day = int.Parse(match.Groups[3].Value, CultureInfo.InvariantCulture);
        return month is < 1 or > 12 || day is < 1 or > 31 ? match.Value : string.Create(CultureInfo.InvariantCulture, $"{year}年{month}月{day}日");
    }

    /// <summary>No space nor separator between the digits, the myriads and the counters of one number.</summary>
    private static string CloseCounters(string text)
    {
        var closed = MyriadAfterSpace().Replace(MyriadBeforeSpace().Replace(text, "$1$2"), "$1$2");
        while (CommaThousands().IsMatch(closed))
            closed = CommaThousands().Replace(closed, "$1$2");
        return DatePartSpace().Replace(NumberCounterSpace().Replace(closed, "$1$2"), "$1$2");
    }

    /// <summary>
    /// A sign of comparison as it is said after a number and its counter: a threshold is never read without its side. The
    /// number stays apart from a Latin letter before the sign (`SLA&lt;500`), and a pause parts it from another number. Where
    /// the end of the threshold is not certain, the sign stays as written: the engine says nothing of it, rather than a rule
    /// that would be another one.
    /// </summary>
    private static string Compared(Match match, string text)
    {
        if (!EndsSurely(match, text))
            return match.Value;
        var before = text.AsSpan(0, match.Index).TrimEnd();
        var apart = before.Length == 0 ? string.Empty
            : char.IsAsciiDigit(before[^1]) || before[^1] is '万' or '億' or '兆' or '千' or '百' ? "、"
            : char.IsAsciiLetter(before[^1]) ? " "
            : string.Empty;
        return apart + match.Groups["threshold"].Value.Replace('．', '.') + ComparisonSigns.Choose(match.Groups[1].Value, "未満", "超", "以下", "以上");
    }

    /// <summary>
    /// Whether what follows a threshold is no part of it. A counter may begin a longer word (`50 人事`), a number an hour, a
    /// fraction or a range (`9:00`, `2/3`, `3～5`), and two amounts of time may be one or two (`3 日 2 時間`).
    /// </summary>
    private static bool EndsSurely(Match match, string text)
    {
        var end = match.Index + match.Length;
        if (GoesOn().IsMatch(text, end))
            return false;
        if (match.Groups["smaller"].Length > 0)
            return RuleEnd().IsMatch(text, end);
        return ThresholdEnd().IsMatch(text, end) || (match.Groups["counter"].Success && AfterCounter().IsMatch(text, end));
    }

    private static string JapanesePunctuation(string text) =>
        text.Replace("?", "？", StringComparison.Ordinal).Replace("!", "！", StringComparison.Ordinal).Replace(":", "、", StringComparison.Ordinal)
            .Replace(";", "、", StringComparison.Ordinal).Replace("/", "、", StringComparison.Ordinal).Replace("&", "アンド", StringComparison.Ordinal)
            .Replace("＆", "アンド", StringComparison.Ordinal);

    /// <summary>The letters of a Latin word one by one in katakana, its digits too; anything else is left out.</summary>
    private static string SpellLetters(string token)
    {
        var spelled = new StringBuilder(token.Length * 3);
        foreach (var character in token)
        {
            if (LetterKana.TryGetValue(char.ToUpperInvariant(character), out var kana))
                spelled.Append(kana);
            else if (character is >= '0' and <= '9')
                spelled.Append(DigitKana[character - '0']);
        }
        return spelled.ToString();
    }

    [GeneratedRegex(@"[\uFF10-\uFF19]")]
    private static partial Regex FullWidthDigit();

    /// <summary>A full-width comma which separates thousands: three digits after it, no more, for it is a pause anywhere else.</summary>
    [GeneratedRegex(@"(?<=[0-9])，(?=[0-9]{3}(?![0-9]))")]
    private static partial Regex FullWidthThousands();

    /// <summary>The words of <see cref="Readings"/>, the longest first.</summary>
    [GeneratedRegex("歩留まり|抜取検査|根本原因|仮払金|表計算|注文書|歩留率|仮払い|未払い|消込|歩留|仮払|未払|人日")]
    private static partial Regex MisreadWord();

    [GeneratedRegex(@"\b([A-Za-z]{2,8})-([A-Za-z])([0-9]{2,4})\b")]
    private static partial Regex StepCode();

    /// <summary>An ISO date; a kana or an ideograph may touch it, as Japanese writes no space there.</summary>
    [GeneratedRegex(@"(?<![0-9A-Za-z_-])([0-9]{4})-([0-9]{2})-([0-9]{2})(?![0-9A-Za-z_-])")]
    private static partial Regex IsoDate();

    /// <summary>
    /// The date as Japanese writes it most, the year first, on both sides of a range (`2026/05/01-2026/05/15`); never a part
    /// of a path nor of a longer row of numbers, and of a year of our time only, for `1200/12/4` is a division.
    /// </summary>
    [GeneratedRegex(@"(?<![0-9A-Za-z_/.])((?:19|20|21)[0-9]{2})/([0-9]{1,2})/([0-9]{1,2})(?![0-9A-Za-z_/])")]
    private static partial Regex SlashDate();

    /// <summary>
    /// The number after the sign of a currency, with its myriads (`￥100万`, `$1.5億`, `￥12 万 5,000`). After a space, a
    /// myriad is not taken from the word it begins (`万が一`), nor a number which counts something else (`￥100万 3 件`).
    /// </summary>
    private const string Amount = @"\s*(?<amount>[0-9][0-9,]*(?:[.．][0-9]+)?(?:(?:[万億兆千百]|\s(?:万(?!が?一|全)|億|兆(?!候|し)))" +
        @"(?:[0-9][0-9,]*|\s[0-9]{1,3},[0-9]{3}(?![0-9,.]|\s*(?!円)(?:" + Counters + ")))?)*)";

    /// <summary>An amount in yen, whose counter may be written too (`￥100万円`).</summary>
    [GeneratedRegex("[¥￥]" + Amount + @"(?:\s?円(?!グラフ|形|滑|周))?")]
    private static partial Regex PrefixYen();

    [GeneratedRegex("€" + Amount)]
    private static partial Regex PrefixEuro();

    [GeneratedRegex(@"\$" + Amount)]
    private static partial Regex PrefixDollar();

    [GeneratedRegex(@"[,\s]")]
    private static partial Regex AmountSeparator();

    /// <summary>
    /// An amount whose sign comes after it (`500 €`), as a text not translated keeps it. A sign stuck to the next number is
    /// that number's; set apart on both sides it is that number's too (`案 2 $ 300`), unless the number counts something
    /// (`500 € 3 件`).
    /// </summary>
    [GeneratedRegex(@"([0-9万億兆千百])(?:\s(?![€$]\s*[0-9][0-9,]*(?:\.[0-9]+)?(?![0-9]|[,.][0-9]|\s*(?:" + Counters + "))))?([€$])(?![0-9])")]
    private static partial Regex SuffixCurrency();

    [GeneratedRegex(@"([0-9])\s+(万(?!が?一|全)|兆(?!候|し)|[億千百])")]
    private static partial Regex MyriadBeforeSpace();

    [GeneratedRegex(@"([万億兆千百])\s+([0-9])")]
    private static partial Regex MyriadAfterSpace();

    [GeneratedRegex(@"([0-9]),([0-9]{3})")]
    private static partial Regex CommaThousands();

    [GeneratedRegex(@"([0-9]+(?:\.[0-9]+)?)\s*(" + Counters + ")")]
    private static partial Regex NumberCounterSpace();

    [GeneratedRegex(@"(日|月|年)\s+([0-9])")]
    private static partial Regex DatePartSpace();

    /// <summary>The number of a smaller part of a date or of a duration (`3 時間 30 分`).</summary>
    private const string Part = @"(?:\s?[0-9]+(?:\.[0-9]+)?\s?";

    private const string UnderMinute = Part + "秒間?)?";

    private const string UnderHour = Part + "分間?)?" + UnderMinute;

    private const string UnderDay = Part + "時間?)?" + UnderHour;

    private const string UnderWeek = Part + "(?:営業日|稼働日|日間?))?" + UnderDay;

    private const string UnderMonth = Part + "週間?)?" + UnderWeek;

    private const string UnderYear = Part + "(?:[かヶカヵケ箇]月間?|月))?" + UnderMonth;

    /// <summary>The counters of a date or of a duration, each with its smaller parts only: `24 時間 3 日` is two durations.</summary>
    private const string TimeCounter =
        "(?:年度|年間?(?<smaller>" + UnderYear + ")|(?:[かヶカヵケ箇]月間?|月)(?<smaller>" + UnderMonth + ")|週間?(?<smaller>" + UnderWeek + ")|" +
        "(?:営業日|稼働日|日間?)(?<smaller>" + UnderDay + ")|" +
        "時間?(?<smaller>" + UnderHour + ")|分間?(?<smaller>" + UnderMinute + ")|秒間?)";

    /// <summary>The other counters a number keeps when a word of comparison is put after it, the longest first.</summary>
    private const string OtherCounter =
        "(?:人日|人月|人時|文字|(?:件|回|番|行|列|人|日)目|階層|段階|[かヶカヵケ箇]所|箇条|ユーロ|ドル|ポンド|パーセント|ポイント|ページ|ステップ|レーン|トークン|" +
        "件|点|円|回|人|社|個|枚|名|つ|本|台|階|割|倍|度|歳|冊|行|列|℃|°C|€|\\$)";

    /// <summary>A unit in Latin letters: any short one that touches the number, a known one after a space.</summary>
    private const string LatinUnit = @"(?:[A-Za-z]{1,3}|\s(?:kg|g|mg|t|km|m|cm|mm|h|min|s|ms|[kKMGT]B|EUR|USD|JPY|GBP|FTE|pt|px|kW))(?![A-Za-z])";

    /// <summary>A sign of comparison, then its threshold: a whole or decimal number with its myriads, and its counter or its unit.</summary>
    [GeneratedRegex(ComparisonSigns.Sign + @"\s*(?<threshold>[-+]?[0-9]+(?:[.．][0-9]+)?(?:[万億兆千百][0-9]*)*" +
        @"(?<counter>\s?" + OtherCounter + @"|\s?" + TimeCounter + "|" + LatinUnit + ")?)")]
    private static partial Regex Comparison();

    /// <summary>
    /// What a threshold goes on with: a word of limit already there (`3 日以内`), a range, an operation, a rate, a fraction
    /// (`3 分の 1`), another sign, or the smaller part of the same amount (`5 円 50 銭`, `3 割 5 分`, `5 h 30`, `3 時間 30`).
    /// </summary>
    [GeneratedRegex(@"\G(?:\s*(?:以|未満|超|より|から|[<>＜＞]|[-\u2010-\u2015\u2212\uFF0D\u30FC\uFF70~～〜+±×÷*]\s*[0-9]|[/／]\s*[\p{L}0-9]|の\s*[0-9]|" +
        @"(?>[0-9]+(?:\.[0-9]+)?)\s*(?:銭|セント|ペンス|厘|$|[\u3041-\u309F\p{P}]))|(?<=[割度])\s*[0-9]+\s*分|(?<=[A-Za-z])\s*[0-9])")]
    private static partial Regex GoesOn();

    /// <summary>The marks of punctuation after a threshold, without those which write a rate, a range or a code.</summary>
    private const string Mark = @"\||[\u2190-\u21FF]|(?![.,:．，：][0-9])[\p{P}-[\p{Pd}/／%％*＊#＃@＠&＆_＿]]";

    /// <summary>The end of a threshold: a space, a mark, a particle or a verb which no counter begins (`3 件ある`, `3 日かかる`).</summary>
    [GeneratedRegex(@"\G(?:\s(?!\s*[:：]\s*[0-9])|$|" + Mark + "|[のをがはにでともやへだ]|なら|なの|かつ|かか|また|およ|あ[るれりっ]|い[るれ])")]
    private static partial Regex ThresholdEnd();

    /// <summary>After a counter, a number is another one, and a comma or a colon before it no part of a number.</summary>
    [GeneratedRegex(@"\G\s*[0-9,，:：]")]
    private static partial Regex AfterCounter();

    /// <summary>The end of a rule, which two amounts of time in a row need to be one threshold.</summary>
    [GeneratedRegex(@"\G\s*(?:$|" + Mark + "|の(?:とき|時|場合|際)|なら|かつ|または|であれば)")]
    private static partial Regex RuleEnd();

    [GeneratedRegex(@"[A-Za-z][A-Za-z0-9]*")]
    private static partial Regex LatinToken();

    [GeneratedRegex(@"(?<=[\u3040-\u9fff\u3000-\u303f\uff00-\uffef])\s+")]
    private static partial Regex SpaceAfterJapanese();

    [GeneratedRegex(@"\s+(?=[\u3040-\u9fff\u3000-\u303f\uff00-\uffef])")]
    private static partial Regex SpaceBeforeJapanese();
}
