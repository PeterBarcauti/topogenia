// AssistantNotesInstructionTests.Forms.cs
// The instruction of the notes after the double check (3.6, lot 6 bis, task 6b.9): the codes it names are codes of the guide, the words refused by the glossary and the words of the trial notes are absent, and each form settled by the arbitration stands in its place.

using System.Text.RegularExpressions;
using Topogenia.Assistant;

namespace Topogenia.Host.Tests.Assistant;

public sealed partial class AssistantNotesInstructionTests
{
    /// <summary>A word between grave accents made only of lower case letters and underscores: a field or a code.</summary>
    [GeneratedRegex(@"`([a-z_]+)`")]
    private static partial Regex CodeWord();

    /// <summary>A nature given as such in a rule: <c>nature `send`</c>.</summary>
    [GeneratedRegex(@"nature `([a-z_]+)`")]
    private static partial Regex NatureNamed();

    /// <summary>The parenthesis that names the sections of the sheet and refuses the words of the person for them.</summary>
    [GeneratedRegex(@"\(in Japanese:[^)]*\)")]
    private static partial Regex SectionNames();

    [GeneratedRegex(@"\s+")]
    private static partial Regex Spaces();

    private static readonly string[] FieldsOfTheSheet = ["procedure", "text", "tool", "nature", "frequency", "uncertainties", "null"];

    /// <summary>The words the glossary refuses for the sections of a sheet (form K).</summary>
    private static readonly string[] RefusedSectionWords = ["担当者", "道具", "所要時間", "所要日数", "書類", "困りごと"];

    /// <summary>The words of the trial notes of lot 0, and a name of a person: none may stand in the instruction.</summary>
    private static readonly string[] WordsOfTheTrialNotes = ["名簿", "エクセル", "来るたび", "毎朝", "山田"];

    /// <summary>The instruction on one line, its wrapped lines joined by one space.</summary>
    private static string Flat => Spaces().Replace(Instruction, " ");

    private static string Bullet(string field) => Assert.Single(Units(Instruction), unit => unit.StartsWith($"- `{field}`:", StringComparison.Ordinal));

    private static IEnumerable<string> CodesOf(string text) =>
        CodeWord().Matches(text).Select(match => match.Groups[1].Value).Where(word => !FieldsOfTheSheet.Contains(word)).Distinct(StringComparer.Ordinal);

    [Fact]
    public void Each_code_of_frequency_named_in_the_instruction_is_one_of_the_eight_codes_of_the_guide()
    {
        var guide = AssistantInstructions.System;
        Assert.Equal(8, ReplySchema.Frequencies.Count);
        Assert.All(ReplySchema.Frequencies, code => Assert.Contains($"`{code}`", guide, StringComparison.Ordinal));

        var named = CodesOf(Bullet("frequency")).ToList();

        Assert.All(named, code => Assert.Contains(code, ReplySchema.Frequencies));
        Assert.All(ReplySchema.Frequencies, code => Assert.Contains(code, named));
    }

    [Fact]
    public void Each_code_of_nature_named_in_the_instruction_is_a_code_of_the_guide()
    {
        var guide = AssistantInstructions.System;
        Assert.All(ReplySchema.Natures, code => Assert.Contains($"`{code}`", guide, StringComparison.Ordinal));

        var named = CodesOf(Bullet("procedure")).Concat(NatureNamed().Matches(Instruction).Select(match => match.Groups[1].Value)).Distinct(StringComparer.Ordinal).ToList();

        Assert.All(named, code => Assert.Contains(code, ReplySchema.Natures));
        Assert.All(new[] { "check", "chase", "file", "re_enter", "copy_paste" }, code => Assert.Contains(code, named));
    }

    [Fact]
    public void The_instruction_holds_no_word_refused_for_a_section_outside_the_parenthesis_that_refuses_it()
    {
        var outside = SectionNames().Replace(Flat, " ");
        Assert.Matches(@"\(in Japanese: [^)]*never [^)]*\)", Flat);

        // `困りごと` is also a mark a person writes in the notes (the rule of the marks of a workshop): it stays there, and nowhere else.
        foreach (var word in RefusedSectionWords.Where(word => word != "困りごと"))
            Assert.DoesNotContain(word, outside, StringComparison.Ordinal);
        var places = Units(Instruction).Select(unit => SectionNames().Replace(unit, " ")).Where(unit => unit.Contains("困りごと", StringComparison.Ordinal)).ToList();
        Assert.All(places, unit => Assert.StartsWith("- **Marks of a workshop.**", unit, StringComparison.Ordinal));
    }

    [Fact]
    public void The_instruction_holds_no_word_of_the_trial_notes_nor_a_name_of_a_person()
    {
        Assert.All(WordsOfTheTrialNotes, word => Assert.DoesNotContain(word, Instruction, StringComparison.Ordinal));
    }

    /// <summary>Each form settled by the arbitration of the double check (A to M), word for word, in its place.</summary>
    [Fact]
    public void Each_form_settled_by_the_double_check_stands_in_its_place()
    {
        var flat = Flat;
        var forms = new[]
        {
            "say the conversion in `uncertainties`. A half-day wait (`半日待ち`) follows the rule of a wait, never the work time.",
            "`1時間30分` is 90). `1時間半` is 90, the same figure, and it is not `半日`.",
            "An action the actor gets someone else to do (`〜てもらう`, `〜してもらう`, `〜ていただく`, `〜て頂く`, `〜いただく`, `ご〜いただく`, `have it checked by`) is not the actor's: bringing the polite style back to the plain style never makes it the actor's action; the actor's line is the request, and the other's action is no line of the procedure.",
            "- `frequency`: one code of the guide (`都度`, `その都度`, `案件ごと`, `毎回` give `per_case`, never a line of the procedure; `毎日` gives `daily`; `月末締め` or `月次締め` gives `month_end_close`; `不定期`, `たまに` give `occasional`); A count of cases over a period (`月30件`, `6,000件/月`) is a volume, never `monthly` or `yearly`: a sheet holds no volume, the count goes to `uncertainties`, and `frequency` stays `null` unless the notes also say a cadence. A cadence that matches none of the codes of the guide (`daily`, `weekly`, `monthly`, `month_end_close`, `quarterly`, `yearly`, `occasional`, `per_case`), such as `月2回` or `2か月に1回`, leaves `frequency` `null`, said in `uncertainties`.",
            "A first name, a family name alone, a name followed by an honorific (`さん`, `くん`, `様`, `氏`, `M.`, `Ms`), or a name joined to a title (`〜部長`, `〜課長`), is the name of a person. A title alone (`部長`, `課長`) is a role, not a name.",
            "A range (`5-10 min`, `5〜10分`, `5～10分`, `30分〜1時間` giving 30 and 60) gives the two bounds in minutes and, alone, leaves `duration_minutes` `null`: never take its middle.",
            """Working days given as such (`3営業日`, `three working days`) give `{ "value": 3, "unit": "day" }`. Because `lead_time` has one audited value in `minute`, `hour` or working `day` only, a range of lead time (`2〜3日`, `2〜3営業日`) or a span in weeks or months (`1週間`, `1か月`) whose working days are not given leaves `lead_time` `null` (never take a middle, never turn `1週間` into `7` working days) and is said in `uncertainties`.""",
            "- `procedure`: the sub-actions of the actor, in the order of the work, 50 lines at most, each line its `text`, with its `tool` and its `nature` when the notes say them (codes of the guide, section 7: `確認`, `照合` or `突合` is `check`; `督促` or `催促` is `chase`; `保管` is `file`; `転記` is `re_enter` when the same data is typed again, and `copy_paste` when the notes say it is pasted);",
            "A chain of arrows (`→`, `⇒`, `->`) or of bullets at the head of lines (`・`, `-`, `•`) is cut into lines, one per link or per bullet for the actions of the actor (a link done by another role, such as `課長決裁`, or a wait, follows the rules of third parties and waits);",
            "- `purpose`: what the step is for (`目的：`, `〜ため`, `〜ように`, or the aim the notes state);",
            "style of a sheet. In `message` and `uncertainties`, name the sections of the sheet with the terms of the product (in Japanese: `担当`, `目的`, `ツール`, `頻度`, `作業時間`, `リードタイム`, `手順`, `文書`, `問題点`; never `担当者`, `道具`, `所要時間`, `所要日数`, `書類` or `困りごと`), while keeping the person's own words inside the sections themselves.",
            "- `tools`: the tools and systems used, separated by commas (a paper form, slip or register goes to `documents`; the software that holds it goes to `tools`);",
            "Keep the words of the person: a tool, a system, a document or a problem stays as it is written (`ワード` is not rewritten `Word`).",
            "Write `actor` only when the notes give the role of who does the step (never copy the lane from `<map>`); else leave it `null` and say it in `uncertainties`. An action written without a subject (as Japanese notes normally omit it) names no `actor` unless the notes give the role elsewhere.",
        };

        Assert.All(forms, form => Assert.Contains(form, flat, StringComparison.Ordinal));

        var replaced = new[]
        {
            "- `tools`: the tools, systems and printed forms used", "- `purpose`: what the step is for;", "- `frequency`: one code of the guide;",
            "(`〜してもらう`, `have it checked by`)", "`5～10分`) gives the two bounds", "joined to a title (`部長`, `課長`) is the name",
            "Write `actor` only when the notes or the map give", "A sentence without a subject names no actor.", "a printed form or a problem stays",
        };
        Assert.All(replaced, old => Assert.DoesNotContain(old, flat, StringComparison.Ordinal));
    }
}
