// ComparisonSignTests.cs
// The signs of comparison as the local voice says them before a number, in French, English and Japanese, and what looks like one and is none: an arrow, a note between angle brackets, a heart, a sign without a number.

namespace Topogenia.LocalVoice.Tests;

public sealed class ComparisonSignTests
{
    [Theory]
    [InlineData("Score <5, score >5, score <=5, score >=5, score \u22645, score \u22655.",
        "Score inférieur à cinq, score supérieur à cinq, score inférieur ou égal à cinq, score supérieur ou égal à cinq, score inférieur ou égal à cinq, score supérieur ou égal à cinq.")]
    [InlineData("Taux <= 85 %, marge >= 12,5 %, perte < -5 %.",
        "Taux inférieur ou égal à quatre-vingt-cinq pour cent, marge supérieur ou égal à douze virgule cinq pour cent, perte inférieur à moins cinq pour cent.")]
    [InlineData("Stock<500 ou stock>1 250.", "Stock inférieur à cinq cents ou stock supérieur à mille deux cent cinquante.")]
    [InlineData("Taxe (> 500 €).", "Taxe (supérieur à cinq cents euros).")]
    [InlineData("Écart >-5 %, >=-5 %, ≤-5 %, ≥-5 %, <=-5 %.",
        "Écart supérieur à moins cinq pour cent, supérieur ou égal à moins cinq pour cent, inférieur ou égal à moins cinq pour cent, supérieur ou égal à moins cinq pour cent, inférieur ou égal à moins cinq pour cent.")]
    [InlineData("Montant > à 500 €, sinon < à 3 j.", "Montant supérieur à cinq cents euros, sinon inférieur à trois jours.")]
    [InlineData("Prix < $500 ou > €20.", "Prix inférieur à $cinq cents ou supérieur à €vingt.")]
    [InlineData("Score \u2266 3 ou \uFF1E 5.", "Score inférieur ou égal à trois ou supérieur à cinq.")]
    public void French_says_a_sign_before_a_number(string input, string expected) => Assert.Equal(expected, TextNormalizer.Normalize(input, "fr"));

    [Theory]
    [InlineData("Score <5, score >5, score <=5, score >=5, score \u22645, score \u22655.",
        "Score less than 5, score more than 5, score at most 5, score at least 5, score at most 5, score at least 5.")]
    [InlineData("Rate <= 85%, loss < -5%, tax (>= 10%).", "Rate at most 85%, loss less than -5%, tax (at least 10%).")]
    [InlineData("Price <$500 or >€20 or \u2265 1,250 €.", "Price less than 500 dollars or more than 20 euros or at least 1,250 euros.")]
    [InlineData("Gap >-5%, >=-5%, ≤-5%, ≥-5%.", "Gap more than -5%, at least -5%, at most -5%, at least -5%.")]
    [InlineData("Price > USD 500, > US$20 or < .5.", "Price more than USD 500, more than US20 dollars or less than .5.")]
    public void English_says_a_sign_before_a_number(string input, string expected) => Assert.Equal(expected, TextNormalizer.Normalize(input, "en"));

    /// <summary>Japanese says the word after the number and its counter, never between the two.</summary>
    [Theory]
    [InlineData("件数 <5 件、>5 件、<=5 件、>=5 件、\u22645 件、\u22655 件。", "件数5件未満、5件超、5件以下、5件以上、5件以下、5件以上。")]
    [InlineData("件数＜５件、＞５件、＜＝５件、＞＝５件。", "件数5件未満、5件超、5件以下、5件以上。")]
    [InlineData("割合が <= 85%、または ≥ 12.5 ％ のとき。", "割合が85パーセント以下、または12.5パーセント以上のとき。")]
    [InlineData("金額が < 500 € の場合、> ￥1,200 の場合。", "金額が500ユーロ未満の場合、1200円超の場合。")]
    [InlineData("締切が <=2026/05/01、または > 2026-05-15 のとき。", "締切が2026年5月1日以下、または2026年5月15日超のとき。")]
    [InlineData("期間が < 3 か月、上限が < 100 万 ユーロのとき。", "期間が3か月未満、上限が100万ユーロ未満のとき。")]
    [InlineData("期限は < 5 営業日、または >= 2 週間です。", "期限は5営業日未満、または2週間以上です。")]
    [InlineData("工数が > 3 人日、または < 3 日間のとき。", "工数が3ニンニチ超、または3日間未満のとき。")]
    [InlineData("開始が > 17 時 30 分のとき。", "開始が17時30分超のとき。")]
    [InlineData("点数が >= 80 合格です。", "点数が80以上合格です。")]
    [InlineData("金額が > 500 円 3 日以内に承認。", "金額が500円超3日以内に承認。")]
    [InlineData("温度が < -5 度のとき。", "温度が-5度未満のとき。")]
    [InlineData("金額＞１２万５，０００円のとき。", "金額12万5000円超のとき。")]
    [InlineData("金額が > ￥１，２３４，５００、件数は２，３件。", "金額が1234500円超、件数は2，3件。")]
    [InlineData("温度>-5 度、>=-5 度、≤-5 度、≥-5 度。", "温度-5度超、-5度以上、-5度以下、-5度以上。")]
    public void Japanese_says_a_sign_after_its_number(string input, string expected) => Assert.Equal(expected, TextNormalizer.Normalize(input, "ja"));

    /// <summary>A Latin letter or a digit before the sign never runs into the number, which would be spelled digit by digit.</summary>
    [Theory]
    [InlineData("A<500 のとき。", "エー500未満のとき。")]
    [InlineData("SLA>3 日のとき。", "エスエルエー3日超のとき。")]
    [InlineData("比率 5>3 です。", "比率5、3超です。")]
    [InlineData("上限 1 万 > 5,000 のとき。", "上限1万、5000超のとき。")]
    public void A_japanese_number_stays_apart_from_what_comes_before_its_sign(string input, string expected) =>
        Assert.Equal(expected, TextNormalizer.Normalize(input, "ja"));

    /// <summary>An arrow, whatever its length and its side, a pair of signs, and a sign with no number after it.</summary>
    [Theory]
    [InlineData("A -> 5")]
    [InlineData("A ->5")]
    [InlineData("A => 5")]
    [InlineData("A --> 5")]
    [InlineData("A \u2013> 5")]
    [InlineData("A \u2014> 5")]
    [InlineData("A <- 5")]
    [InlineData("A <-5")]
    [InlineData("A <-- 5")]
    [InlineData("A <-> 5")]
    [InlineData("A <=> 5")]
    [InlineData("A >> 5")]
    [InlineData("A >>5")]
    [InlineData("A << 5")]
    [InlineData("A <>5")]
    [InlineData("A<> 5")]
    [InlineData("A ＜-5")]
    [InlineData("A \uFF1D\uFF1E 5")]
    [InlineData("A \uFF1E\uFF1E 5")]
    [InlineData("A < B")]
    [InlineData("A > B")]
    [InlineData("5 > A")]
    [InlineData("5 >")]
    public void What_is_no_comparison_with_a_number_is_said_as_none(string input)
    {
        Assert.DoesNotContain("rieur", TextNormalizer.Normalize(input, "fr"), StringComparison.Ordinal);
        Assert.DoesNotMatch("less|more|most|least", TextNormalizer.Normalize(input, "en"));
        Assert.DoesNotMatch("未満|超|以下|以上", TextNormalizer.Normalize(input, "ja"));
    }

    /// <summary>A key, a name, an address or a value between angle brackets loses its brackets, even with a number after it.</summary>
    [Theory]
    [InlineData("fr", "Appuyer sur <Entrée> 3 fois.", "Appuyer sur Entrée trois fois.")]
    [InlineData("fr", "Étape <3> : contrôler.", "Étape trois : contrôler.")]
    [InlineData("fr", "Rappel <24 h> au chef.", "Rappel vingt-quatre heures au chef.")]
    [InlineData("fr", "Réunion <15/03/2026>.", "Réunion quinze mars deux mille vingt-six.")]
    [InlineData("fr", "Écrire à <contact@exemple.test> 2 jours avant.", "Écrire à contact@exemple.test deux jours avant.")]
    [InlineData("fr", "Balise <montant>500</montant>.", "Balise montant cinq cents montant.")]
    [InlineData("en", "Press <Enter> 3 times, then <F5>.", "Press Enter 3 times, then F5.")]
    [InlineData("en", "Write to <https://example.test/a> 2 d before.", "Write to https://example.test/a 2 days before.")]
    [InlineData("en", "Enter <price>$500.", "Enter price 500 dollars.")]
    [InlineData("en", "The host <192.168.1.1> answers.", "The host 192.168.1.1 answers.")]
    [InlineData("ja", "キー<Enter>を 3 回押します。", "キーイーエヌティーイーアールを3回押します。")]
    [InlineData("ja", "＜手順＞1. 申請、＜注意＞ 3 日以内。", "手順1.申請、注意3日以内。")]
    [InlineData("ja", "＜ 注意 ＞ 3 日以内に申請。", "注意3日以内に申請。")]
    [InlineData("ja", "＜1＞申請、＜2次承認＞を行う。", "1申請、2次承認を行う。")]
    [InlineData("ja", "手順＜注意、補足＞1. 申請。", "手順注意、補足1.申請。")]
    [InlineData("ja", "次の＜申請書、添付書類＞2 枚を提出。", "次の申請書、添付書類2枚を提出。")]
    [InlineData("ja", "＜30日以内の場合＞申請。", "30日以内の場合申請。")]
    [InlineData("fr", "Saisir <nom, prénom> 2 fois.", "Saisir nom, prénom deux fois.")]
    [InlineData("fr", "Étapes <1, 2, 3> puis <1,5 h>.", "Étapes un, deux, trois puis un virgule cinq heures.")]
    public void What_stands_between_angle_brackets_is_no_comparison(string language, string input, string expected) =>
        Assert.Equal(expected, TextNormalizer.Normalize(input, language));

    /// <summary>Two comparisons that look like a pair of brackets: the side of the second threshold is not lost.</summary>
    [Theory]
    [InlineData("fr", "Si a<b et c> 500 €, visa.", "Si a<b et c supérieur à cinq cents euros, visa.")]
    [InlineData("fr", "Si délai <max et montant>500 €, visa.", "Si délai <max et montant supérieur à cinq cents euros, visa.")]
    [InlineData("fr", "Si délai <5 j et montant>500 €, visa.", "Si délai inférieur à cinq jours et montant supérieur à cinq cents euros, visa.")]
    [InlineData("fr", "Si délai <5 et montant> 500 €, visa.", "Si délai inférieur à cinq et montant supérieur à cinq cents euros, visa.")]
    [InlineData("fr", "Si montant <500 et délai>=3 j, visa.", "Si montant inférieur à cinq cents et délai supérieur ou égal à trois jours, visa.")]
    [InlineData("en", "If a<b and c>500, approve.", "If a<b and c more than 500, approve.")]
    [InlineData("ja", "金額＜上限かつ件数＞3件のとき。", "金額＜上限かつ件数3件超のとき。")]
    [InlineData("ja", "金額＜500円かつ件数＞3件のとき。", "金額500円未満かつ件数3件超のとき。")]
    [InlineData("fr", "Si a<b, c>500 €.", "Si a<b, c supérieur à cinq cents euros.")]
    [InlineData("fr", "Si stock<seuil ; commande> 500 € : comité.", "Si stock<seuil ; commande supérieur à cinq cents euros : comité.")]
    [InlineData("fr", "Si délai <max, montant>500 €, visa.", "Si délai <max, montant supérieur à cinq cents euros, visa.")]
    [InlineData("fr", "Stock<seuil. Commande>500 €.", "Stock<seuil. Commande supérieur à cinq cents euros.")]
    [InlineData("fr", "Si a<b sinon c>500 €.", "Si a<b sinon c supérieur à cinq cents euros.")]
    [InlineData("fr", "Si délai <5 j, montant > 500 €.", "Si délai inférieur à cinq jours, montant supérieur à cinq cents euros.")]
    [InlineData("en", "If stock<limit, order>$500: escalate.", "If stock<limit, order more than 500 dollars: escalate.")]
    [InlineData("ja", "在庫＜上限、発注＞500円のとき承認。", "在庫＜上限、発注500円超のとき承認。")]
    [InlineData("ja", "在庫＜上限のとき発注＞500円。", "在庫＜上限のとき発注500円超。")]
    [InlineData("ja", "期間＜3か月のとき金額＞ 500円。", "期間3か月未満のとき金額500円超。")]
    public void Two_signs_around_words_stay_two_comparisons(string language, string input, string expected) =>
        Assert.Equal(expected, TextNormalizer.Normalize(input, language));

    /// <summary>Full-width digits between full-width brackets are a note like the ASCII ones.</summary>
    [Theory]
    [InlineData("＜１＞申請、＜２次承認＞を行う。", "1申請、2次承認を行う。")]
    [InlineData("手順＜１＞ ３日以内に申請。", "手順1 3日以内に申請。")]
    [InlineData("手順＜１＞３日以内に申請。", "手順1 3日以内に申請。")]
    [InlineData("手順＜1＞3日以内に申請。", "手順1 3日以内に申請。")]
    [InlineData("＜３０日以内の場合＞申請。", "30日以内の場合申請。")]
    [InlineData("＜ １ ＞ 申請、手順 ＜ ２ ＞ ３日以内。", "1申請、手順2 3日以内。")]
    [InlineData("対象は＜１，０００円＞、開始は＜９：００＞。", "対象は1000円、開始は9：00。")]
    [InlineData("対象は＜10 件、２０件＞、期間は＜３～５日＞です。", "対象は10件、20件、期間は3～5日です。")]
    [InlineData("金額＜５００円かつ件数＞３件のとき。", "金額500円未満かつ件数3件超のとき。")]
    public void Full_width_digits_between_brackets_are_a_note(string input, string expected) => Assert.Equal(expected, TextNormalizer.Normalize(input, "ja"));

    /// <summary>The word goes after the threshold, never after a second amount of time which is not a part of it.</summary>
    [Theory]
    [InlineData("遅延が > 24 時間 3 日以内に報告。", "遅延が24時間超3日以内に報告。")]
    [InlineData("納期が > 5 営業日 2 日前に連絡。", "納期が5営業日超2日前に連絡。")]
    [InlineData("期間が > 3 日 5 時間のとき。", "期間が3日5時間超のとき。")]
    [InlineData("所要時間 > 3 時間 30 分、再審査。", "所要時間3時間30分超、再審査。")]
    [InlineData("期間 <= 1 年 6 か月の場合。", "期間1年6か月以下の場合。")]
    [InlineData("件数 >= 3 件あれば承認。", "件数3件以上あれば承認。")]
    [InlineData("処理に > 3 日かかる場合。", "処理に3日超かかる場合。")]
    [InlineData("スコア < 50 なら不合格。", "スコア50未満なら不合格。")]
    [InlineData("割合 > １２．５％ のとき。", "割合12.5パーセント超のとき。")]
    [InlineData("金額 > 500 円 部長が承認。", "金額500円超部長が承認。")]
    [InlineData("金額 > 500円，3 日以内。", "金額500円超，3日以内。")]
    public void Japanese_says_the_word_right_after_the_threshold(string input, string expected) => Assert.Equal(expected, TextNormalizer.Normalize(input, "ja"));

    /// <summary>
    /// Where the end of the threshold is not certain, the sign stays as written, which the engine does not say: an hour or a
    /// fraction, a counter that begins a longer word, a range, a rate, two amounts of time that may be one.
    /// </summary>
    [Theory]
    [InlineData("受付が < 9:00 のとき。", "受付が< 9、00のとき。")]
    [InlineData("スコアが < 50/100 のとき再審査。", "スコアが< 50、100のとき再審査。")]
    [InlineData("賛成が >= 2/3 のとき可決。", "賛成が>= 2、3のとき可決。")]
    [InlineData("スコア < 50 人事へ連絡。", "スコア< 50人事へ連絡。")]
    [InlineData("レベル >= 3 社長が承認。", "レベル>= 3社長が承認。")]
    [InlineData("スコア > 80 点検へ。", "スコア> 80点検へ。")]
    [InlineData("スコア > 80 行う。", "スコア> 80行う。")]
    [InlineData("スコア > 50 分からない。", "スコア> 50分からない。")]
    [InlineData("スコア < 50 つまり不合格。", "スコア< 50つまり不合格。")]
    [InlineData("件数 > 3 月曜日に連絡。", "件数> 3月曜日に連絡。")]
    [InlineData("件数 > 5 ステップアップ。", "件数> 5ステップアップ。")]
    [InlineData("納期が > 3 日以内のとき。", "納期が> 3日以内のとき。")]
    [InlineData("期間 > 3 日 2 時間ごとに確認。", "期間> 3日2時間ごとに確認。")]
    [InlineData("時間 > 3 時間 30 分経過。", "時間> 3時間30分経過。")]
    [InlineData("期間 < 3～5 日のとき。", "期間< 3～5日のとき。")]
    [InlineData("費用 > 500 円/日のとき。", "費用> 500円、日のとき。")]
    [InlineData("段数 < 5段のとき。", "段数< 5段のとき。")]
    public void Japanese_leaves_a_sign_whose_threshold_has_no_certain_end(string input, string expected) =>
        Assert.Equal(expected, TextNormalizer.Normalize(input, "ja"));

    /// <summary>
    /// The number after a sign may be the first of two (a range, a fraction, an hour and its minutes, an amount and its
    /// cents): the sign is left, for the word would part them.
    /// </summary>
    [Theory]
    [InlineData("期間が < 2\u301C3 日のとき。", "期間が< 2\u301C3日のとき。")]
    [InlineData("期間が < 2\uFF5E3 日のとき。", "期間が< 2\uFF5E3日のとき。")]
    [InlineData("件数が > 5-10 件のとき。", "件数が> 5-10件のとき。")]
    [InlineData("件数が > 5\u201310 件のとき。", "件数が> 5\u201310件のとき。")]
    [InlineData("件数が > 5\u30FC10 件のとき。", "件数が> 5\u30FC10件のとき。")]
    [InlineData("件数が > 5 \u30FC 10 件のとき。", "件数が> 5\u30FC10件のとき。")]
    [InlineData("件数が > 5 から 10 件のとき。", "件数が> 5から10件のとき。")]
    [InlineData("時間が < 0,5 時間のとき。", "時間が< 0,5時間のとき。")]
    [InlineData("対象が < 10,20 のとき。", "対象が< 10,20のとき。")]
    [InlineData("割合が < 3 分の 1 のとき。", "割合が< 3分の1のとき。")]
    [InlineData("単価が > 5 円 50 銭のとき。", "単価が> 5円50銭のとき。")]
    [InlineData("割引が > 3 割 5 分のとき。", "割引が> 3割5分のとき。")]
    [InlineData("期間が > 1 か月 2 週間ごと。", "期間が> 1か月2週間ごと。")]
    public void Japanese_leaves_a_sign_before_the_first_of_two_numbers(string input, string expected) =>
        Assert.Equal(expected, TextNormalizer.Normalize(input, "ja"));

    /// <summary>The same with spaces around the bar or the colon, and with units in Latin letters.</summary>
    [Theory]
    [InlineData("賛成が < 2 / 3 のとき。")]
    [InlineData("受付が < 9 : 00 のとき。")]
    [InlineData("費用が > 500 円 / 日のとき。")]
    [InlineData("所要時間が > 5 h 30 min のとき。")]
    [InlineData("所要時間が > 5h30 のとき。")]
    [InlineData("所要時間が > 3 時間 30 のとき。")]
    public void Japanese_never_parts_two_numbers_which_are_one_threshold(string input) =>
        Assert.DoesNotMatch("未満|超|以下|以上", TextNormalizer.Normalize(input, "ja"));

    /// <summary>The amounts and the counters whose end is certain are said, whatever the writing of the number.</summary>
    [Theory]
    [InlineData("予算が > \uFFE5100万 のとき。", "予算が100万円超のとき。")]
    [InlineData("金額が < $50万 のとき。", "金額が50万ドル未満のとき。")]
    [InlineData("金額が > \u00A5125.5 のとき。", "金額が125.5円超のとき。")]
    [InlineData("予算が > 1 兆円のとき。", "予算が1兆円超のとき。")]
    [InlineData("スコア < 50 万が一の場合。", "スコア50未満万が一の場合。")]
    [InlineData("期間が > 3 日 1.5 時間のとき。", "期間が3日1.5時間超のとき。")]
    [InlineData("期間が > 1 か月 2 週間のとき。", "期間が1か月2週間超のとき。")]
    [InlineData("金額が > 500 円：3 日以内。", "金額が500円超：3日以内。")]
    [InlineData("割合が >= １２．５％ のとき。", "割合が12.5パーセント以上のとき。")]
    [InlineData("在庫＜上限、発注＞５００円のとき承認。", "在庫＜上限、発注500円超のとき承認。")]
    [InlineData("割合が < 50 % のとき、< 50％ のとき。", "割合が50パーセント未満のとき、50パーセント未満のとき。")]
    [InlineData("金額が > \u00A5500 のとき、> \uFFE51,200 のとき。", "金額が500円超のとき、1200円超のとき。")]
    [InlineData("金額が > 500ドルのとき、< 500 € のとき。", "金額が500ドル超のとき、500ユーロ未満のとき。")]
    [InlineData("件数が < 五件のとき、>= 三日のとき。", "件数が<五件のとき、>=三日のとき。")]
    public void Japanese_says_an_amount_or_a_share_with_its_side(string input, string expected) =>
        Assert.Equal(expected, TextNormalizer.Normalize(input, "ja"));

    /// <summary>French and English say the word before the number: what follows it cannot turn the rule round.</summary>
    [Theory]
    [InlineData("fr", "Retard > 24 heures 3 jours.", "Retard supérieur à vingt-quatre heures trois jours.")]
    [InlineData("fr", "Heure < 9:00 ou < 9h00.", "Heure inférieur à neuf:zéro ou inférieur à 9h00.")]
    [InlineData("fr", "Score < 50/100, vote >= 2/3.", "Score inférieur à cinquante/cent, vote supérieur ou égal à deux/trois.")]
    [InlineData("en", "Delay > 24 h 3 d.", "Delay more than 24 hours 3 days.")]
    [InlineData("en", "Time < 9:00 or < 9h00.", "Time less than 9:00 or less than 9h00.")]
    [InlineData("fr", "Délai < 2-3 jours, > 5\u201310 fichiers.", "Délai inférieur à deux-trois jours, supérieur à cinq\u2013dix fichiers.")]
    [InlineData("fr", "Durée < 0,5 heure, taux > 1,5 %.", "Durée inférieur à zéro virgule cinq heure, taux supérieur à un virgule cinq pour cent.")]
    [InlineData("en", "Delay < 2-3 days, > 5\u201310 files.", "Delay less than 2-3 days, more than 5\u201310 files.")]
    [InlineData("en", "Time < 0.5 hours, rate > 1.5%.", "Time less than 0.5 hours, rate more than 1.5%.")]
    [InlineData("en", "Score < 50/100, vote >= 2/3.", "Score less than 50/100, vote at least 2/3.")]
    public void The_word_said_before_a_number_holds_whatever_follows(string language, string input, string expected) =>
        Assert.Equal(expected, TextNormalizer.Normalize(input, language));

    /// <summary>A heart is known by the word of thanks or the exclamation mark before it; anywhere else `&lt;3` is a threshold.</summary>
    [Theory]
    [InlineData("fr", "Merci <3", "Merci")]
    [InlineData("fr", "Merci à tous ! <3", "Merci à tous !")]
    [InlineData("fr", "Bravo à toute l'équipe <3 !", "Bravo à toute l'équipe !")]
    [InlineData("en", "Thanks <3", "Thanks")]
    [InlineData("en", "Thank you so much <3.", "Thank you so much.")]
    [InlineData("ja", "ありがとうございます <3", "ありがとうございます")]
    [InlineData("fr", "Note <3", "Note inférieur à trois")]
    [InlineData("fr", "Merci de refaire si la note est <3.", "Merci de refaire si la note est inférieur à trois.")]
    [InlineData("fr", "Vite ! <3 jours.", "Vite ! inférieur à trois jours.")]
    [InlineData("fr", "Merci ! <30", "Merci ! inférieur à trente")]
    [InlineData("en", "Thanks for the cases with a score <3.", "Thanks for the cases with a score less than 3.")]
    public void A_heart_is_not_said_and_a_threshold_of_three_is(string language, string input, string expected) =>
        Assert.Equal(expected, TextNormalizer.Normalize(input, language));
}
