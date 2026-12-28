// ProjectCodeProposal.cs
// The code proposed from the name of a new project (3.4, lot 3, ADR 111 point 7; 3.6, decision 137): a pure rule on the folded name, PROC for a name whose letters A to Z give no code and that holds another letter.

using System.Text;
using Topogenia.Application.Search;

namespace Topogenia.Application.Projects;

/// <summary>
/// The code proposed from a name, before the free code is looked for (<see cref="ProposeProjectCodeQuery"/>). The rule of
/// Jira for the key of a project: the name folded by <see cref="SearchText.Fold"/> (accents, ligatures, ß, ł, ı, full width
/// letters), in capitals; its words are the runs of letters A to Z (digits and the other letters are left out, a code holds
/// letters A to Z only); the words of fewer than <see cref="ShortWord"/> letters are left out while a longer one remains,
/// and make the code when none does (« La RH » gives « LARH »); one word gives its first six letters, two words three
/// letters of each, three to six words their initials, more the initials of the first six. A code of fewer than
/// <see cref="CodeMin"/> letters is none: when the folded name in capitals holds a letter outside A to Z (another script,
/// a mixed name, þ), the neutral code <see cref="NeutralCode"/> instead (decision 137); otherwise (« RH », « rh », « 2026 »)
/// no proposal, as the creation would refuse it, and the person types the code (arbitration 8).
/// </summary>
public static class ProjectCodeProposal
{
    /// <summary>
    /// The code proposed for a name its letters A to Z cannot give one (decision 137, point 5): « process », the same in every
    /// language, never translated; made free by the rule of the trash as any proposal (PROC, PROCA… PROCZZ).
    /// </summary>
    public const string NeutralCode = "PROC";

    /// <summary>The words shorter than this are left out (« de », « la », « of », « to ») while a longer one remains.</summary>
    public const int ShortWord = 3;

    /// <summary>The fewest letters of a code (annex A 2.1): a shorter proposal is none.</summary>
    public const int CodeMin = 3;

    /// <summary>The most letters of a code (annex A 2.1), and the most words whose initials make one.</summary>
    public const int CodeMax = 6;

    public static string? FromName(string? name)
    {
        var folded = SearchText.Fold(name ?? string.Empty).ToUpperInvariant();
        var words = Words(folded);
        var kept = words.Where(word => word.Length >= ShortWord).ToList();
        if (kept.Count == 0)
            kept = words;
        var code = kept.Count switch
        {
            0 => string.Empty,
            1 => Start(kept[0], CodeMax),
            2 => Start(kept[0], CodeMax / 2) + Start(kept[1], CodeMax / 2),
            _ => string.Concat(kept.Take(CodeMax).Select(word => word[0])),
        };
        if (code.Length >= CodeMin)
            return code;
        return HasLetterOutsideAToZ(folded) ? NeutralCode : null;
    }

    /// <summary>
    /// Whether a folded text in capitals holds a letter (a Unicode letter, read by rune so that a letter outside the basic
    /// plane counts) other than A to Z: read after the capitals, « rh » holds R and H only (decision 137, point 1).
    /// </summary>
    private static bool HasLetterOutsideAToZ(string folded) =>
        folded.EnumerateRunes().Any(rune => Rune.IsLetter(rune) && rune.Value is not (>= 'A' and <= 'Z'));

    /// <summary>The runs of letters A to Z of a folded text in capitals, in their order.</summary>
    private static List<string> Words(string folded)
    {
        var words = new List<string>();
        var start = -1;
        for (var at = 0; at <= folded.Length; at++)
        {
            var letter = at < folded.Length && folded[at] is >= 'A' and <= 'Z';
            if (letter && start < 0)
                start = at;
            else if (!letter && start >= 0)
            {
                words.Add(folded[start..at]);
                start = -1;
            }
        }
        return words;
    }

    private static string Start(string word, int length) => word[..Math.Min(word.Length, length)];
}
