// SampleProjectLanguages.cs
// The languages the fictional project of the samples is written in, a data of the tests: for each, the code of its project, its second language and its dictionary (ADR 145).

namespace Topogenia.Interchange.Tests.Support;

/// <summary>
/// A language of the samples: <paramref name="Code"/> is the code of its project, latin and chosen with the sample (never
/// computed); <paramref name="Second"/> is the language of its translations and of its glossary; <paramref name="Of"/>
/// gives its text of a French text of the sample, French being the key of every dictionary; <paramref name="Groups"/> are
/// the French keys of its dictionary, group by group in their order (none for French, which is its own key).
/// </summary>
public sealed record SampleLanguage(string Language, string Code, string Second, Func<string, string> Of, IReadOnlyList<IReadOnlyCollection<string>> Groups)
{
    /// <summary>The name of its package in samples/: its code in lower case.</summary>
    public string Package => Code.ToLowerInvariant();

    /// <summary>Every French key of its dictionary, in their order.</summary>
    public IReadOnlyList<string> French => [.. Groups.SelectMany(group => group)];
}

/// <summary>
/// The table of the languages of the samples: one row per package of samples/. A language gets its sample from its row,
/// never from a test on its code; a language without a row has no sample of its own.
/// </summary>
public static class SampleProjectLanguages
{
    public static IReadOnlyList<SampleLanguage> All { get; } =
    [
        new("fr", "CONGES", "en", french => french, []),
        new("en", "LEAVE", "fr", SampleProjectEnglish.Of, [SampleProjectEnglish.Texts.Keys, SampleProjectEnglish.Makigami.Keys]),
        new("ja", "KYUKA", "en", SampleProjectJapanese.Of, [SampleProjectJapanese.Texts.Keys, SampleProjectJapanese.Makigami.Keys]),
    ];

    /// <summary>The row of a language of the samples.</summary>
    public static SampleLanguage Of(string language) => All.Single(row => row.Language == language);
}
