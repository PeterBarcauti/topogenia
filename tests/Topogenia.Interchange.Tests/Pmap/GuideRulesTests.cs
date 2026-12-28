// GuideRulesTests.cs
// The rules the guides give the model for a language and a label, held wherever they are written (3.6, lot 4, III.D): any configured language, no button nor menu named in one interface, no word of a request quoted in one language, the order of a language whose verb comes last, and the Japanese examples in the forms of the guide.

using System.Text.RegularExpressions;
using Topogenia.Interchange.Tests.Support;

namespace Topogenia.Interchange.Tests.Pmap;

public sealed partial class GuideRulesTests
{
    /// <summary>The folders of the guides: the instructions and the formats sent with each request, the public guide for an AI and the prompt for a sketch.</summary>
    private static readonly string[] GuideFolders = ["src/Topogenia.Assistant/Instructions", "src/Topogenia.Assistant/Formats", "docs/pmap"];

    /// <summary>The other document that says what a language offers: the gallery of a collection.</summary>
    private static readonly string[] GuideFiles = ["docs/format-collection.md"];

    /// <summary>The instructions, in English, sent to the model with each request.</summary>
    private const string Instructions = "src/Topogenia.Assistant/Instructions";

    /// <summary>The two guides for an AI, which carry the forms of a language whose verb comes last.</summary>
    private static readonly string[] GuidesForAnAi = ["docs/pmap/PMAP_GUIDE_IA.md", "src/Topogenia.Assistant/Formats/PMAP_GUIDE_IA-1.5.md"];

    /// <summary>The forms each guide for an AI gives as examples (plan III.D): a task, a wait, a criterion, the exits of a presence and of an agreement.</summary>
    private static readonly string[] JapaneseForms = ["注文書を確認する", "回答待ち", "在庫の有無", "あり／なし", "可／否"];

    /// <summary>The line of heading of the notions of the glossary (decision 138, point 3).</summary>
    private const string NotionsHeader = "| n° | notion en français | terme retenu | formes refusées | sens | source |";

    [GeneratedRegex(@"^\s*(?:[-*]\s|\d+\.\s|\|)")]
    private static partial Regex ItemStart();

    [GeneratedRegex(@"(?:«[^»]*»|「[^」]*」|[^.;«「])+")]
    private static partial Regex Clause();

    [GeneratedRegex(@"«\s*(?<text>[^»]*?)\s*»|「(?<text>[^」]*)」")]
    private static partial Regex Quote();

    [GeneratedRegex(@"[\p{IsHiragana}\p{IsKatakana}\p{IsCJKUnifiedIdeographs}]")]
    private static partial Regex Japanese();

    [GeneratedRegex(@"(?<!`,\s)`[a-z]{2}(?:-[A-Za-z0-9]{2,8})*`\s+(?:ou|or)\s+`[a-z]{2}(?:-[A-Za-z0-9]{2,8})*`(?!,)")]
    private static partial Regex TwoLanguagesAlone();

    [GeneratedRegex(@"l['’]autre langue|the other language|les deux langues|both languages", RegexOptions.IgnoreCase)]
    private static partial Regex TheOtherLanguage();

    [GeneratedRegex(@"\b(?:button|panel|pane|tile|menu|dialog|tab)\s+«|«[^»\n]*»\s+(?:button|panel|pane|tile|menu|dialog|tab)\b|\b(?:the|its|in|from)\s+[A-Z][\w-]*\s+(?:button|panel|pane|tile|menu|dialog|tab)\b")]
    private static partial Regex InterfaceName();

    [GeneratedRegex(@"\b(?:request|requests|requested|ask|asks|asked)\b", RegexOptions.IgnoreCase)]
    private static partial Regex RequestWord();

    [GeneratedRegex(@"verb first|infinitive|verbe en tête|infinitif", RegexOptions.IgnoreCase)]
    private static partial Regex VerbFirst();

    [GeneratedRegex(@"comes? last|verb last|vien(?:t|nent) en dernier|verbe en dernier", RegexOptions.IgnoreCase)]
    private static partial Regex VerbLast();

    /// <summary>A verb followed by its complement: する or します anywhere but at the end or before a question, or a verbal noun followed by a colon.</summary>
    [GeneratedRegex(@"(?:する|します)(?![か？?]|$)|^\p{IsCJKUnifiedIdeographs}+\s*[：:]")]
    private static partial Regex VerbBeforeItsComplement();

    /// <summary>A wait that keeps a verb: 待つ, its forms, 待機, 待ち after an object, or 待ち first, as « Attendre » would be.</summary>
    [GeneratedRegex(@"待つ|待って|待機|待ちます|を[^»」]*待ち|^待ち(?!$)")]
    private static partial Regex WaitWithAVerb();

    /// <summary>A question mark after a noun (an ideograph or a katakana), or a half width one beside a kana or an ideograph.</summary>
    [GeneratedRegex(@"[\p{IsCJKUnifiedIdeographs}\p{IsKatakana}][？?]|[\p{IsHiragana}\p{IsKatakana}\p{IsCJKUnifiedIdeographs}]\?")]
    private static partial Regex MarkAfterANoun();

    [GeneratedRegex(@"(?:sorties?|exits?|outgoing flows?|flèches? sortantes?|réponses?)\s*[:：]?\s*$", RegexOptions.IgnoreCase)]
    private static partial Regex ExitRole();

    [GeneratedRegex(@"(?:OK|ＯＫ)\s*[／/]\s*(?:NG|ＮＧ)")]
    private static partial Regex OkNg();

    [GeneratedRegex(@"seulement si|uniquement si|only if|only when", RegexOptions.IgnoreCase)]
    private static partial Regex OnlyIf();

    private static IEnumerable<string> Files(params string[] folders) =>
        folders.SelectMany(folder => Directory.GetFiles(Path.Combine(RepositoryRoot.Path, folder), "*.md")).Order(StringComparer.Ordinal);

    private static List<string> Guides() => [.. Files(GuideFolders).Concat(GuideFiles.Select(file => Path.Combine(RepositoryRoot.Path, file)))];

    private static string Name(string path) => Path.GetRelativePath(RepositoryRoot.Path, path).Replace('\\', '/');

    /// <summary>The text a model or a person reads: the file without its lines of heading, as the assistant embeds it.</summary>
    private static string Body(string path) =>
        string.Join('\n', File.ReadAllText(path).ReplaceLineEndings("\n").Split('\n').SkipWhile(line => line.StartsWith("<!--", StringComparison.Ordinal)));

    /// <summary>The units a rule is read in: a paragraph, an item of a list or a row of a table, its wrapped lines joined.</summary>
    private static IEnumerable<string> Units(string text)
    {
        var unit = new List<string>();
        foreach (var line in text.Split('\n'))
        {
            var blank = line.Trim().Length == 0;
            if ((blank || ItemStart().IsMatch(line)) && unit.Count > 0)
            {
                yield return string.Join(' ', unit);
                unit.Clear();
            }
            if (!blank)
                unit.Add(line.Trim());
        }
        if (unit.Count > 0)
            yield return string.Join(' ', unit);
    }

    /// <summary>The clauses of a text (between two periods or semicolons), a quotation kept whole.</summary>
    private static IEnumerable<string> Clauses(string text) =>
        Units(text).SelectMany(unit => Clause().Matches(unit).Select(match => match.Value));

    private static IEnumerable<string> Faults(IEnumerable<string> guides, Func<string, IEnumerable<string>> faults) =>
        guides.SelectMany(guide => faults(Body(guide)).Select(fault => $"{Name(guide)}: {fault}"));

    private static IEnumerable<string> LanguageFaults(string text) =>
        Units(text).Where(unit => TwoLanguagesAlone().IsMatch(unit) || TheOtherLanguage().IsMatch(unit));

    private static IEnumerable<string> InterfaceNames(string text) => Units(text).Where(unit => InterfaceName().IsMatch(unit));

    private static IEnumerable<string> RequestQuotes(string text) =>
        Clauses(text).Where(clause => Quote().IsMatch(clause) && RequestWord().IsMatch(clause));

    private static IEnumerable<string> VerbFirstFaults(string text) =>
        Units(text).Where(unit => VerbFirst().IsMatch(unit) && !VerbLast().IsMatch(unit));

    /// <summary>A quotation of a guide, with the words of its clause before it and the whole clause.</summary>
    private sealed record Example(string Text, string Before, string Clause);

    private static IEnumerable<Example> Examples(string text) =>
        from clause in Clauses(text)
        from Match quote in Quote().Matches(clause)
        select new Example(quote.Groups["text"].Value, clause[..quote.Index], clause);

    /// <summary>What breaks a form of the guide in an example; empty when it follows them (plan III.D).</summary>
    private static IEnumerable<string> FormFaults(Example example, IReadOnlyList<string> refused)
    {
        var text = example.Text;
        if (OkNg().IsMatch(text) && !OnlyIf().IsMatch(example.Clause))
            yield return "gives OK／NG as exits by default";
        if (!Japanese().IsMatch(text))
            yield break;
        if (VerbBeforeItsComplement().IsMatch(text))
            yield return "puts the verb of a task before its complement";
        if (WaitWithAVerb().IsMatch(text))
            yield return "writes a wait with a verb, or 待ち first";
        if (MarkAfterANoun().IsMatch(text))
            yield return "puts a question mark after a nominal criterion";
        if (text.Contains("判定", StringComparison.Ordinal) && (ExitRole().IsMatch(example.Before) || text.Contains('／', StringComparison.Ordinal)))
            yield return "writes 〜判定 on an exit";
        foreach (var form in refused.Where(form => text.Contains(form, StringComparison.Ordinal)))
            yield return $"uses {form}, a form the glossary refuses";
    }

    private static List<string> ExampleFaults(string text, IReadOnlyList<string> refused) =>
        [.. Examples(text).SelectMany(example => FormFaults(example, refused).Select(fault => $"« {example.Text} » {fault}"))];

    /// <summary>The forms the Japanese glossary refuses, read in its table of the notions (decision 138, point 3).</summary>
    private static List<string> RefusedForms()
    {
        var lines = File.ReadAllText(Path.Combine(RepositoryRoot.Path, "docs", "glossaire-japonais.md")).ReplaceLineEndings("\n").Split('\n');
        var section = Array.IndexOf(lines, "## Les notions");
        Assert.True(section >= 0, "The glossary has no section of the notions.");
        var header = Array.FindIndex(lines, section, line => line.StartsWith("| n° |", StringComparison.Ordinal));
        Assert.Equal(NotionsHeader, lines[header]);
        return [.. lines.Skip(header + 2).TakeWhile(line => line.StartsWith('|'))
            .Select(row => row.Split('|')[4].Trim()).Where(cell => cell != "aucune")
            .SelectMany(cell => cell.Split(" ; ")).Select(form => form.Trim())];
    }

    [Fact]
    public void No_guide_names_two_languages_alone_nor_the_other_language()
    {
        Assert.NotEmpty(LanguageFaults("| `language` | non | `fr` ou `en` : langue des textes du fichier |"));
        Assert.NotEmpty(LanguageFaults("| `translations` | non | Libellé dans l'autre langue |"));
        Assert.NotEmpty(LanguageFaults("(`PMAP_LANGUE`) ; la galerie offre alors la collection de l'autre langue."));
        Assert.Empty(LanguageFaults("Une langue par clé : `fr`, `en` ou `pt-BR` (jamais `FR`) ; `top` ou `bottom`."));

        var faults = Faults(Guides(), LanguageFaults).ToList();

        Assert.True(faults.Count == 0, "Guides that name two languages alone or the other language:\n" + string.Join('\n', faults));
    }

    [Fact]
    public void No_instruction_names_a_button_a_panel_or_a_menu_of_one_interface()
    {
        Assert.NotEmpty(InterfaceNames("**Translating** is the practice `translate` alone (the button « Traductions » of the application)."));
        Assert.NotEmpty(InterfaceNames("- **The indicators** are those of the panel « Analyse », computed by the application."));
        Assert.NotEmpty(InterfaceNames("answer that the tile in the panel, or its entry in the File menu, writes them for review."));
        Assert.Empty(InterfaceNames("answer that a tile of this panel writes them for review, as does the menu of the window that holds the exports."));

        var faults = Faults(Files(Instructions), InterfaceNames).ToList();

        Assert.True(faults.Count == 0, "Instructions that name a button, a panel or a menu of one interface:\n" + string.Join('\n', faults));
    }

    [Fact]
    public void No_instruction_quotes_the_words_of_a_request_in_one_language()
    {
        Assert.NotEmpty(RequestQuotes("- by default only the entries without a comment; write again an entry only when the request asks for it (« réécris », « améliore », « tous »)."));
        Assert.NotEmpty(RequestQuotes("- every entry listed (« this map » is the map open with its detailed maps, unless the request leaves them out);"));
        Assert.Empty(RequestQuotes("- no judgement (« long », « inefficient ») unless a sheet says it; the request names the steps."));

        var faults = Faults(Files(Instructions), RequestQuotes).ToList();

        Assert.True(faults.Count == 0, "Instructions that quote the words of a request in one language:\n" + string.Join('\n', faults));
    }

    [Fact]
    public void A_translation_toward_a_language_whose_verb_comes_last_does_not_put_the_verb_first()
    {
        Assert.NotEmpty(VerbFirstFaults("Translate as a person of the trade would write it in that language: short labels, the verb first for a task, a question for a decision."));
        Assert.NotEmpty(VerbFirstFaults("| `label` | oui | 150 car. max, verbe à l'infinitif + complément : « Saisir la facture » |"));
        Assert.Empty(VerbFirstFaults("For a task, the verb first in French or English, the complement then the verb in a language whose verb comes last."));

        var faults = Faults(Guides(), VerbFirstFaults).ToList();

        Assert.True(faults.Count == 0, "Guides that put the verb first without the order of a language whose verb comes last:\n" + string.Join('\n', faults));
        Assert.Contains(Units(Body(Path.Combine(RepositoryRoot.Path, Instructions, "practice-translate.md"))), unit => VerbLast().IsMatch(unit));
    }

    [Fact]
    public void The_Japanese_examples_follow_the_forms_of_the_guide()
    {
        var refused = RefusedForms();
        Assert.Contains("待機", refused);
        Assert.Contains("verb", Assert.Single(ExampleFaults("- **Tâche** : en japonais, tâche « 確認する注文書 ».", refused)), StringComparison.Ordinal);
        Assert.Contains("wait", Assert.Single(ExampleFaults("- **Attente** : en japonais, attente « 回答を待つ ».", refused)), StringComparison.Ordinal);
        Assert.Contains("wait", Assert.Single(ExampleFaults("- **Attente** : en japonais, attente « 待ち：回答 ».", refused)), StringComparison.Ordinal);
        Assert.Contains("criterion", Assert.Single(ExampleFaults("- **Décision** : en japonais, critère « 在庫の有無？ ».", refused)), StringComparison.Ordinal);
        Assert.Contains("判定", Assert.Single(ExampleFaults("- **Sorties** : en japonais, sorties « 在庫判定 ».", refused)), StringComparison.Ordinal);
        Assert.Contains("OK／NG", Assert.Single(ExampleFaults("- **Sorties** : en japonais, sorties « OK／NG ».", refused)), StringComparison.Ordinal);
        Assert.Contains("glossary", Assert.Single(ExampleFaults("- **Tâche** : en japonais, tâche « タスクを確認する ».", refused)), StringComparison.Ordinal);
        Assert.Empty(ExampleFaults("- question « 納期に間に合うか？ » ; « OK／NG » seulement si la source l'écrit. « 〜判定 » nomme une tâche, jamais une sortie.", refused));

        var faults = Guides().SelectMany(guide => ExampleFaults(Body(guide), refused).Select(fault => $"{Name(guide)}: {fault}")).ToList();

        Assert.True(faults.Count == 0, "Examples that break the forms of the guide:\n" + string.Join('\n', faults));
        Assert.All(GuidesForAnAi, guide =>
        {
            var examples = Examples(Body(Path.Combine(RepositoryRoot.Path, guide))).Select(example => example.Text).ToHashSet(StringComparer.Ordinal);
            Assert.All(JapaneseForms, form => Assert.Contains(form, examples));
        });
    }
}
