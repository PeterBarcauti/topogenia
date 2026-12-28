// NormalizerTests.cs
// The text of a sentence written out for the engine of its language, in French, English and Japanese: numbers, dates, units, amounts, codes, what cannot be said, and the cutting of a long text.

namespace Topogenia.LocalVoice.Tests;

public sealed class NormalizerTests
{
    [Theory]
    [InlineData("Le delai est de 2 jours.", "Le delai est de deux jours.")]
    [InlineData("Temperature : -5 degres.", "Temperature : moins cinq degres.")]
    [InlineData("Total : 1 250 euros.", "Total : mille deux cent cinquante euros.")]
    [InlineData("Budget : 1 250 000 €.", "Budget : un million deux cent cinquante mille euros.")]
    [InlineData("Duree : 3,5 h et 45 min, ou 1 h et 30 s.", "Duree : trois virgule cinq heures et quarante-cinq minutes, ou un heure et trente secondes.")]
    [InlineData("Seuil de 0,05 et 85 % de reussite.", "Seuil de zéro virgule zéro cinq et quatre-vingt-cinq pour cent de reussite.")]
    [InlineData("Avant le 15/03/2026 et le 01/11/2026.", "Avant le quinze mars deux mille vingt-six et le premier novembre deux mille vingt-six.")]
    [InlineData("Date ISO 2026-03-15.", "Date ISO quinze mars deux mille vingt-six.")]
    [InlineData("Le 1er choix et la 1re etape.", "Le premier choix et la première etape.")]
    [InlineData("Etape CONGES-E004 vers PDF et CSV.", "Etape congés, E zéro zéro quatre vers PDF et CSV.")]
    public void French_numbers_dates_units_amounts_and_codes_are_written_in_words(string input, string expected)
    {
        var spoken = TextNormalizer.Normalize(input, "fr");

        Assert.Equal(expected, spoken);
        // The French model does not read digits: none is left.
        Assert.DoesNotMatch(@"\d", spoken);
    }

    [Theory]
    [InlineData("")]
    [InlineData("   \t\r\n  ")]
    [InlineData("<b></b>")]
    public void A_french_text_with_nothing_to_say_is_empty(string input) => Assert.Equal(string.Empty, TextNormalizer.Normalize(input, "fr"));

    [Fact]
    public void A_french_text_loses_its_control_characters_its_tags_and_its_pictographs()
    {
        var spoken = TextNormalizer.Normalize("Alerte \u0007<b>Workflow</b> \U0001F680 : 3,5 h sur la version 3.6\t!", "fr");

        Assert.DoesNotContain("\u0007", spoken, StringComparison.Ordinal);
        Assert.DoesNotContain("<b>", spoken, StringComparison.Ordinal);
        Assert.DoesNotContain("\U0001F680", spoken, StringComparison.Ordinal);
        Assert.Contains("Workflow", spoken, StringComparison.Ordinal);
        Assert.Contains("trois virgule cinq heures", spoken, StringComparison.Ordinal);
        Assert.Contains("trois virgule six", spoken, StringComparison.Ordinal);
    }

    /// <summary>
    /// What stands between a sign « less than » and a sign « more than » is a part of the sentence: a threshold lost its
    /// approver when it was taken for a tag. The sign is said, in each language, and an arrow is none.
    /// </summary>
    [Theory]
    [InlineData("fr", "Si le montant est < 500 €, visa du chef ; s'il est > 500 €, visa du directeur.",
        "Si le montant est inférieur à cinq cents euros, visa du chef ; s'il est supérieur à cinq cents euros, visa du directeur.")]
    [InlineData("fr", "Délai <2 j et montant ≥ 100 €.", "Délai inférieur à deux jours et montant supérieur ou égal à cent euros.")]
    [InlineData("fr", "Date > 15/03/2026.", "Date supérieur à quinze mars deux mille vingt-six.")]
    [InlineData("fr", "> 1 250 € : comité.", "supérieur à mille deux cent cinquante euros : comité.")]
    [InlineData("en", "If the amount is < $500 the manager approves, if it is > $500 the director does.",
        "If the amount is less than 500 dollars the manager approves, if it is more than 500 dollars the director does.")]
    [InlineData("en", "If the amount is < €500, the manager approves; if it is > €500, the director does.",
        "If the amount is less than 500 euros, the manager approves; if it is more than 500 euros, the director does.")]
    [InlineData("en", "Delay <= 2 d and score>=3.", "Delay at most 2 days and score at least 3.")]
    [InlineData("ja", "金額が < 500 円の場合は課長、> 500 円の場合は部長が承認します。", "金額が500円未満の場合は課長、500円超の場合は部長が承認します。")]
    [InlineData("ja", "所要時間が ≧ 3 時間 30 分、＜ 12 万円のとき。", "所要時間が3時間30分以上、12万円未満のとき。")]
    public void The_words_between_two_signs_of_comparison_stay_and_the_signs_are_said(string language, string input, string expected) =>
        Assert.Equal(expected, TextNormalizer.Normalize(input, language));

    [Theory]
    [InlineData("fr", "Etat A -> 5 et B => 3.", "Etat A -> cinq et B => trois.")]
    [InlineData("en", "State A -> 5 and B => 3.", "State A -> 5 and B => 3.")]
    public void An_arrow_before_a_number_is_no_sign_of_comparison(string language, string input, string expected) =>
        Assert.Equal(expected, TextNormalizer.Normalize(input, language));

    /// <summary>A number stuck to a capital E is a building or a form, never an ordinal; the ordinals in capitals stay ordinals.</summary>
    [Theory]
    [InlineData("Rendez-vous au bâtiment 2E.", "Rendez-vous au bâtiment deux E.")]
    [InlineData("Formulaire 12E, secteur 2RE.", "Formulaire douze E, secteur deux RE.")]
    [InlineData("1ER ETAGE, 1RE CLASSE, 2ÈME SERVICE, 2e relance.", "premier ETAGE, première CLASSE, deuxième SERVICE, deuxième relance.")]
    public void A_french_number_stuck_to_a_capital_is_a_name_and_no_ordinal(string input, string expected) =>
        Assert.Equal(expected, TextNormalizer.Normalize(input, "fr"));

    /// <summary>A letter stuck to a number is a decade, a method or a shift: only a letter set apart is a unit; `h` and `min` are units either way.</summary>
    [Theory]
    [InlineData("Files from the 1990s, a 5s audit, the 2d shift.", "Files from the 1990s, a 5s audit, the 2d shift.")]
    [InlineData("Within 30 s or 2 d, 48h at most, 15min at least.", "Within 30 seconds or 2 days, 48 hours at most, 15 minutes at least.")]
    [InlineData("If it is $500, approve.", "If it is 500 dollars, approve.")]
    public void An_english_letter_stuck_to_a_number_is_no_unit(string input, string expected) =>
        Assert.Equal(expected, TextNormalizer.Normalize(input, "en"));

    /// <summary>A tag of HTML goes away by its name, with its attributes; a note between angle brackets keeps its words.</summary>
    [Theory]
    [InlineData("Un <b>Workflow</b> <a href=\"https://exemple.test/x\" title=\"y\">relu</a>", "Un Workflow relu")]
    [InlineData("<p class=\"note\">Une ligne<br/>puis <SPAN style=\"color: red\">une autre</SPAN></p>", "Une ligne puis une autre")]
    [InlineData("<!-- note -->Valider <à confirmer>", "Valider à confirmer")]
    [InlineData("Transmettre à <nom du responsable>.", "Transmettre à nom du responsable.")]
    [InlineData("Le valideur <RH> contrôle le code <PAIE-01> et le champ <CodeDossier>.", "Le valideur RH contrôle le code PAIE-01 et le champ CodeDossier.")]
    [InlineData("The <HR> team<hr>checks", "The HR team checks")]
    public void Only_a_tag_of_html_is_taken_away(string input, string expected) => Assert.Equal(expected, TextNormalizer.Sanitize(input));

    /// <summary>A text without a word: the host skips its line instead of asking an engine.</summary>
    [Theory]
    [InlineData("\u2705", false)]
    [InlineData("\u26A0\uFE0F", false)]
    [InlineData("---", false)]
    [InlineData("\u2026", false)]
    [InlineData("<b></b> \U0001F680", false)]
    [InlineData("<a confirmer>", true)]
    [InlineData("\u2705 OK", true)]
    [InlineData("\u2460", true)]
    [InlineData("5", true)]
    [InlineData("承認", true)]
    public void A_text_has_words_when_a_letter_or_a_number_is_left_of_it(string text, bool expected) => Assert.Equal(expected, TextNormalizer.HasWords(text));

    /// <summary>A number too long to be one, and digits of another script, are spelled or left: never a failure.</summary>
    [Theory]
    [InlineData("Compte 123456789012345678901234567890.")]
    [InlineData("Compte 123456789012345678901234567890,5 €.")]
    [InlineData("Le 123456789012345678901234567890e rang.")]
    [InlineData("Etape ABC-E١٢٣ et ١٢ jours.")]
    public void A_french_number_beyond_every_bound_never_fails(string input) => Assert.NotEmpty(TextNormalizer.Normalize(input, "fr"));

    [Fact]
    public void A_long_french_text_is_cut_within_its_bound()
    {
        const string sentence = "Le responsable verifie 12 dossiers en 45 min et valide 85 % des demandes. ";
        var spoken = TextNormalizer.Normalize(string.Concat(Enumerable.Repeat(sentence, 25)), "fr");

        var segments = TextNormalizer.SplitForSynthesis(spoken, maxChars: 350);

        Assert.True(spoken.Length > 1500);
        Assert.DoesNotMatch(@"\d", spoken);
        Assert.True(segments.Count >= 5);
        Assert.All(segments, segment => Assert.True(!string.IsNullOrWhiteSpace(segment) && segment.Length <= 350));
    }

    [Theory]
    [InlineData("Step LEAVE-E004 checks 3.5 h and 45 min.", "Step LEAVE, E zero zero four checks 3.5 hours and 45 minutes.")]
    [InlineData("Only 1 h and 1 min and 30 s left.", "Only 1 hour and 1 minute and 30 seconds left.")]
    [InlineData("Approve invoices over €1,250 or $500 or £20 or ¥5,000.", "Approve invoices over 1,250 euros or 500 dollars or 20 pounds or 5,000 yen.")]
    [InlineData("Deadline: 2026-03-15 for HR PDF and CSV.", "Deadline: March 15, 2026 for HR PDF and CSV.")]
    [InlineData("85% pass automatically; 15% need review.", "85% pass automatically; 15% need review.")]
    public void English_units_currencies_dates_and_codes_are_written_in_words(string input, string expected) =>
        Assert.Equal(expected, TextNormalizer.Normalize(input, "en-US"));

    [Fact]
    public void An_english_text_loses_what_cannot_be_said()
    {
        var spoken = TextNormalizer.Normalize("Note:\u0000 <i>Bonjour</i> \u2705 2 d on LEAVE-E009.", "en");

        Assert.Equal(string.Empty, TextNormalizer.Normalize("   \n ", "en"));
        Assert.DoesNotContain("\u0000", spoken, StringComparison.Ordinal);
        Assert.DoesNotContain("<i>", spoken, StringComparison.Ordinal);
        Assert.DoesNotContain("\u2705", spoken, StringComparison.Ordinal);
        Assert.Contains("2 days", spoken, StringComparison.Ordinal);
        Assert.Contains("LEAVE, E zero zero nine", spoken, StringComparison.Ordinal);
    }

    [Fact]
    public void A_long_english_text_is_cut_within_its_bound()
    {
        const string sentence = "The team reviews 15 cases in 45 min before exporting the summary as PDF. ";

        var segments = TextNormalizer.SplitForSynthesis(TextNormalizer.Normalize(string.Concat(Enumerable.Repeat(sentence, 25)), "en"), maxChars: 300);

        Assert.True(segments.Count >= 6);
        Assert.All(segments, segment => Assert.True(segment.Length <= 300));
    }

    [Theory]
    [InlineData("上長は 2 日以内に申請を承認します。", "上長は2日以内に申請を承認します。")]
    [InlineData("全体の処理には実作業で 3.5 時間かかりますが、初回入力だけなら 45 分で終わります。", "全体の処理には実作業で3.5時間かかりますが、初回入力だけなら45分で終わります。")]
    [InlineData("全体の 85% は自動チェックだけで完了し、15％ にとどまります。", "全体の85パーセントは自動チェックだけで完了し、15パーセントにとどまります。")]
    [InlineData("人事担当は集計表を PDF で出力し、CSV 形式で保管します。", "人事担当は集計表をピーディーエフで出力し、シーエスブイ形式で保管します。")]
    [InlineData("ステップ KYUKA-E004 では休暇を照合します。", "ステップキューカ、イーゼロゼロヨンでは休暇を照合します。")]
    [InlineData("3 月 15 日までに 12 万 5,000 円を超える請求書を承認します。", "3月15日までに12万5000円を超える請求書を承認します。")]
    [InlineData("2026-03-15 の削減額は ￥178,200 です。", "2026年3月15日の削減額は178200円です。")]
    [InlineData("上長は ２ 日以内に承認します。", "上長は2日以内に承認します。")]
    [InlineData("締切は 2026/05/01、予備日は2026-05-15です。", "締切は2026年5月1日、予備日は2026年5月15日です。")]
    [InlineData("締切は2026/5/1まで。", "締切は2026年5月1日まで。")]
    [InlineData("上限は 500 €、または 1,200$ です。", "上限は500ユーロ、または1200ドルです。")]
    [InlineData("予算が \uFFE5100万 のとき。", "予算が100万円のとき。")]
    [InlineData("金額が $50万 のとき。", "金額が50万ドルのとき。")]
    [InlineData("金額が \u00A5125.5 のとき。", "金額が125.5円のとき。")]
    [InlineData("€1.5億 と \u00A512,500.50 です。", "1.5億ユーロと12500.50円です。")]
    [InlineData("予算は \uFFE5100万円、\uFFE512 万 5,000、\uFFE5100万 3 件です。", "予算は100万円、12万5000円、100万円3件です。")]
    [InlineData("上限は 100万€ です。", "上限は100万ユーロです。")]
    [InlineData("\uFFE5100 百貨店、$50 千葉支店、\uFFE5500 万が一の場合。", "100円百貨店、50ドル千葉支店、500円万が一の場合。")]
    [InlineData("費用は 3 件で €500 です。", "費用は3件で500ユーロです。")]
    [InlineData("ケース 1 € 500 と案 2 $ 300 を比較します。", "ケース1 500ユーロと案2 300ドルを比較します。")]
    [InlineData("返金は 500€ 3 件、1,200$ 2 件です。", "返金は500ユーロ3件、1200ドル2件です。")]
    [InlineData("上限は 500 € 3 件、または 1,200 $ 10 回です。", "上限は500ユーロ3件、または1200ドル10回です。")]
    [InlineData("期間は2026/05/01-2026/05/15です。", "期間は2026年5月1日-2026年5月15日です。")]
    [InlineData("計算は 1200/12/4 です。", "計算は1200、12、4です。")]
    public void Japanese_counters_dates_amounts_acronyms_and_codes_are_written_for_the_phonemizer(string input, string expected)
    {
        var spoken = TextNormalizer.Normalize(input, "ja-JP");

        Assert.Equal(expected, spoken);
        // The Japanese phonemizer of the engine fails on a Latin letter: none is left.
        Assert.DoesNotMatch("[A-Za-z]", spoken);
    }

    [Theory]
    [InlineData("表計算シート（予算表）を作成します。", "ヒョウケイサンシート（予算表）を作成します。")]
    [InlineData("注文書を確認します。", "チュウモンショを確認します。")]
    [InlineData("注文請書を確認します。", "注文請書を確認します。")]
    [InlineData("根本原因を特定します。", "こんぽん原因を特定します。")]
    [InlineData("根本的な対策を検討します。", "根本的な対策を検討します。")]
    [InlineData("入金消込を行います。", "入金消し込みを行います。")]
    [InlineData("抜取検査を実施します。", "抜き取り検査を実施します。")]
    [InlineData("歩留率と歩留を改善します。", "ぶどまり率とぶどまりを改善します。")]
    [InlineData("歩留まりと歩留まり率を維持します。", "歩留まりと歩留まり率を維持します。")]
    [InlineData("工数は 3 人日と 2 人月です。", "工数は3ニンニチと2人月です。")]
    [InlineData("仮払と仮払いを精算し、仮払金を確認します。", "かりばらいとかりばらいを精算し、仮払金を確認します。")]
    [InlineData("未払と未払いと未払金を確認します。", "みばらいとみばらいとみばらい金を確認します。")]
    public void Japanese_words_of_the_trade_the_dictionary_reads_wrong_are_written_as_they_are_said(string input, string expected) =>
        Assert.Equal(expected, TextNormalizer.Normalize(input, "ja-JP"));

    [Fact]
    public void A_japanese_text_keeps_no_latin_letter_and_reads_the_words_it_is_given()
    {
        var words = new Dictionary<string, string>(StringComparer.Ordinal) { ["Topogenia"] = "トポジェニア" };

        var spoken = TextNormalizer.Normalize("Topogenia 3.6 で <b>Workflow</b> \U0001F680 と BPMN / RACI を確認します? \u0001", "ja", words);

        Assert.DoesNotMatch("[A-Za-z]", spoken);
        Assert.DoesNotContain("<b>", spoken, StringComparison.Ordinal);
        Assert.DoesNotContain("\U0001F680", spoken, StringComparison.Ordinal);
        Assert.DoesNotContain("\u0001", spoken, StringComparison.Ordinal);
        Assert.Contains("トポジェニア", spoken, StringComparison.Ordinal);
        Assert.Contains("ビーピーエムエヌ", spoken, StringComparison.Ordinal);
        Assert.Contains("ラシー", spoken, StringComparison.Ordinal);
        Assert.Contains("？", spoken, StringComparison.Ordinal);
        Assert.DoesNotContain("トポジェニア", TextNormalizer.Normalize("Topogenia", "ja"), StringComparison.Ordinal);
    }

    [Fact]
    public void A_long_japanese_text_is_cut_within_its_bound()
    {
        const string sentence = "同じ週に 2 件の休暇申請が重なったときは、チームで短く打ち合わせを行い、金曜日の夕方までに共有表を更新します。";
        var spoken = TextNormalizer.Normalize(string.Concat(Enumerable.Repeat(sentence, 25)), "ja");

        var segments = TextNormalizer.SplitForSynthesis(spoken, maxChars: 240);

        Assert.Equal(string.Empty, TextNormalizer.Normalize("  \t\n ", "ja"));
        Assert.True(spoken.Length > 1200);
        Assert.True(segments.Count >= 6);
        Assert.All(segments, segment => Assert.True(segment.Length <= 240 && !System.Text.RegularExpressions.Regex.IsMatch(segment, "[A-Za-z]")));
    }

    [Theory]
    [InlineData("fr-FR", "fr")]
    [InlineData("EN_us", "en")]
    [InlineData(" ja ", "ja")]
    public void A_language_tag_names_its_two_letters(string tag, string language) => Assert.Equal(language, VoiceLanguages.Normalize(tag));

    [Theory]
    [InlineData("de-DE")]
    [InlineData("french")]
    [InlineData("jam")]
    public void A_language_the_local_voice_does_not_read_is_refused(string tag) => Assert.Throws<NotSupportedException>(() => VoiceLanguages.Normalize(tag));
}
