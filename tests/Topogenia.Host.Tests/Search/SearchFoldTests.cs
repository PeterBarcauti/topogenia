// SearchFoldTests.cs
// The fold of the word searched on the host against the table of cases it shares with the interface (ADR 110 points 3 and 8): each case found or not, at its place in the text of origin; each query of several words found or not, with its marks; each single character kept beside a longer word or not, read by code point; the cases of 3.5.0 never change.

using System.Globalization;
using System.Security.Cryptography;
using System.Text;
using System.Text.Json;
using Topogenia.Application.Search;
using Topogenia.Host.Tests.Infrastructure;

namespace Topogenia.Host.Tests.Search;

/// <summary>
/// `web/src/test/oracle/search-fold.json` is read by this class and by `fold.test.ts` of the interface: a rule of the fold
/// changed on one side alone makes one of them fail. Each case gives a text, a word, whether it is found and its place in
/// the text of origin (UTF-16 units, those of JavaScript), null when it is not found.
/// </summary>
public sealed class SearchFoldTests
{
    private static readonly Lazy<IReadOnlyDictionary<string, JsonElement>> Table = new(() =>
    {
        using var document = JsonDocument.Parse(RepositoryPaths.Text("web", "src", "test", "oracle", "search-fold.json"));
        return document.RootElement.GetProperty("cases").EnumerateArray().ToDictionary(item => item.GetProperty("name").GetString()!, item => item.Clone(),
            StringComparer.Ordinal);
    });

    private static readonly Lazy<IReadOnlyDictionary<string, JsonElement>> Queries = new(() =>
    {
        using var document = JsonDocument.Parse(RepositoryPaths.Text("web", "src", "test", "oracle", "search-fold.json"));
        return document.RootElement.GetProperty("queries").EnumerateArray().ToDictionary(item => item.GetProperty("name").GetString()!, item => item.Clone(),
            StringComparer.Ordinal);
    });

    private static readonly Lazy<IReadOnlyDictionary<string, JsonElement>> SingleCharacters = new(() =>
    {
        using var document = JsonDocument.Parse(RepositoryPaths.Text("web", "src", "test", "oracle", "search-fold.json"));
        return document.RootElement.GetProperty("single_characters").EnumerateArray().ToDictionary(item => item.GetProperty("name").GetString()!,
            item => item.Clone(), StringComparer.Ordinal);
    });

    /// <summary>The invisible signs of the cases of the plan, written by their code points.</summary>
    private static readonly string IdeographicSpace = char.ConvertFromUtf32(0x3000);

    private static readonly string VariationSelector = char.ConvertFromUtf32(0xE0100);

    /// <summary>
    /// The signs and words of the plan (III.L), each the text or the word of a case of the table, and its queries; the same
    /// lists in `fold.test.ts`.
    /// </summary>
    private static readonly string[] PlanWords = ["ｶﾞ", "が", "ヴ", "ゔ", "ヵ", "ヶ", "ヽ", "ゝ", "ヾ", "ゞ", "ー", "・", "ばらつき", "バラツキ"];

    private static readonly string[] PlanQueries =
    [
        $"承認{IdeographicSpace}印", $"承認{IdeographicSpace}か", $"承認{IdeographicSpace}ｶ", "承認 𠀀", $"承認 葛{VariationSelector}", "承認 〆",
        "承認 a", "承認 1", "承認 ・", "承認 ゛", "印 a",
    ];

    /// <summary>
    /// The cases and queries of 3.5.0, first in the table, and the fingerprint of their canonical form: the fields joined by
    /// U+001F, the entries by U+001E, the cases and the queries by U+001D, SHA-256 of the UTF-8 bytes; the same in
    /// `fold.test.ts`.
    /// </summary>
    private const int Cases350 = 57;

    private const int Queries350 = 17;

    private const string Fingerprint350 = "ecd064c7c9117167f0eb3e7acb3ece8d92216d562c756c5e9dbe1300dfea9472";

    private static readonly string[] CaseFields = ["name", "text", "word", "found", "start", "length"];

    private static readonly string[] QueryFields = ["name", "text", "query", "found"];

    public static TheoryData<string> Cases => [.. Table.Value.Keys];

    public static TheoryData<string> QueryCases => [.. Queries.Value.Keys];

    public static TheoryData<string> SingleCharacterCases => [.. SingleCharacters.Value.Keys];

    [Theory]
    [MemberData(nameof(Cases))]
    public void Every_case_of_the_shared_table_is_found_or_not_at_its_place(string name)
    {
        var item = Table.Value[name];
        var match = SearchWord.Of(item.GetProperty("word").GetString())?.In(item.GetProperty("text").GetString());

        Assert.Equal(item.GetProperty("found").GetBoolean(), match is not null);
        static int? Place(JsonElement value) => value.ValueKind == JsonValueKind.Number ? value.GetInt32() : null;
        Assert.Equal((Place(item.GetProperty("start")), Place(item.GetProperty("length"))), (match?.Start, match?.Length));
    }

    /// <summary>A query of one word (no space inside) finds what the word alone finds, at the same place (retouch R9).</summary>
    [Theory]
    [MemberData(nameof(Cases))]
    public void A_query_of_one_word_finds_each_case_as_the_word_alone(string name)
    {
        var item = Table.Value[name];
        var (word, text) = (item.GetProperty("word").GetString()!, item.GetProperty("text").GetString());
        if (word.Trim().EnumerateRunes().Any(Rune.IsWhiteSpace))
            return;
        Assert.Equal(SearchWord.Of(word)?.In(text), SearchTerms.Of(word)?.In(text));
    }

    /// <summary>
    /// A query of several words (retouch R9) is found when each word is in the text, the marks by place, merged when they
    /// overlap or touch (R9b): the interface holds the same cut of the words for the filter of the home page.
    /// </summary>
    [Theory]
    [MemberData(nameof(QueryCases))]
    public void Every_query_of_the_shared_table_is_found_or_not_with_its_marks(string name)
    {
        var item = Queries.Value[name];
        var marks = SearchTerms.Of(item.GetProperty("query").GetString())?.Marks(item.GetProperty("text").GetString());

        Assert.Equal(item.GetProperty("found").GetBoolean(), marks is not null);
        IReadOnlyList<TextMatch>? expected = item.GetProperty("marks").ValueKind == JsonValueKind.Array
            ? item.GetProperty("marks").EnumerateArray().Select(mark => new TextMatch(mark[0].GetInt32(), mark[1].GetInt32())).ToList()
            : null;
        Assert.Equal(expected, marks);
    }

    [Fact]
    public void The_table_holds_the_cases_the_decision_names_each_once()
    {
        Assert.True(Table.Value.Count >= 17, $"The shared table holds {Table.Value.Count} cases.");
        var texts = Table.Value.Values.Select(item => item.GetProperty("text").GetString()).ToHashSet(StringComparer.Ordinal);
        Assert.Superset(new HashSet<string?>(StringComparer.Ordinal) { "Équipe", "cœur", "Straße", "İstanbul", "kapı", "Łódź", "が", "発注", "Ёлка" }, texts);
        Assert.True(Queries.Value.Count >= 10, $"The shared table holds {Queries.Value.Count} queries.");
    }

    /// <summary>
    /// Each case, query and single character of the table answered on the host as the table says, the cases of the plan
    /// (III.L) among them: `fold.test.ts` reads the same table, so the two sides give the same answers (ADR 110 point 8).
    /// </summary>
    [Fact]
    public void The_same_table_gives_the_same_answers_on_both_sides()
    {
        var words = Table.Value.Values.SelectMany(item => new[] { item.GetProperty("text").GetString(), item.GetProperty("word").GetString() })
            .ToHashSet(StringComparer.Ordinal);
        var queries = Queries.Value.Values.Select(item => item.GetProperty("query").GetString()).ToHashSet(StringComparer.Ordinal);
        Assert.Superset(new HashSet<string?>(PlanWords, StringComparer.Ordinal), words);
        Assert.Superset(new HashSet<string?>(PlanQueries, StringComparer.Ordinal), queries);
        Assert.True(SingleCharacters.Value.Count > 40, $"The shared table holds {SingleCharacters.Value.Count} single characters.");
        var disagreements = Table.Value.Where(pair => !AnswersCase(pair.Value)).Select(pair => $"case {pair.Key}")
            .Concat(Queries.Value.Where(pair => !AnswersQuery(pair.Value)).Select(pair => $"query {pair.Key}"))
            .Concat(SingleCharacters.Value.Where(pair => KeptBeside(CharacterOf(pair.Value)) != pair.Value.GetProperty("kept").GetBoolean())
                .Select(pair => $"single {pair.Key}"));
        Assert.Empty(disagreements);
    }

    /// <summary>
    /// A word of one character is kept beside a longer word when the first code point of its fold is in the closed list of
    /// ranges (ADR 110 point 8), read by code point: each bound of each range and the signs around it, characters kept or
    /// dropped by their fold, ideograms outside the basic plane.
    /// </summary>
    [Theory]
    [MemberData(nameof(SingleCharacterCases))]
    public void A_single_character_word_is_kept_by_the_first_code_point_of_its_fold_tested_by_code_point(string name)
    {
        var item = SingleCharacters.Value[name];
        Assert.Equal(item.GetProperty("kept").GetBoolean(), KeptBeside(CharacterOf(item)));
    }

    /// <summary>The 57 cases and the 17 queries of 3.5.0 are the first of the table, unchanged: a search of today keeps its answer.</summary>
    [Fact]
    public void No_existing_case_of_the_table_changes()
    {
        using var document = JsonDocument.Parse(RepositoryPaths.Text("web", "src", "test", "oracle", "search-fold.json"));
        var cases = document.RootElement.GetProperty("cases").EnumerateArray().ToList();
        var queries = document.RootElement.GetProperty("queries").EnumerateArray().ToList();
        Assert.True(cases.Count > Cases350 && queries.Count > Queries350, $"The shared table holds {cases.Count} cases and {queries.Count} queries.");
        var (field, entry, group) = ((char)0x1F, (char)0x1E, (char)0x1D);
        var canonical = string.Join(entry, cases.Take(Cases350).Select(item => string.Join(field, CaseFields.Select(key => ValueOf(item.GetProperty(key))))))
            + group
            + string.Join(entry, queries.Take(Queries350).Select(item =>
                string.Join(field, QueryFields.Select(key => ValueOf(item.GetProperty(key))).Append(MarksOf(item.GetProperty("marks"))))));
        Assert.Equal(Fingerprint350, Convert.ToHexStringLower(SHA256.HashData(Encoding.UTF8.GetBytes(canonical))));
    }

    private static int? PlaceOf(JsonElement value) => value.ValueKind == JsonValueKind.Number ? value.GetInt32() : null;

    private static bool AnswersCase(JsonElement item)
    {
        var match = SearchWord.Of(item.GetProperty("word").GetString())?.In(item.GetProperty("text").GetString());
        return item.GetProperty("found").GetBoolean() == (match is not null)
            && (PlaceOf(item.GetProperty("start")), PlaceOf(item.GetProperty("length"))) == (match?.Start, match?.Length);
    }

    private static bool AnswersQuery(JsonElement item)
    {
        var marks = SearchTerms.Of(item.GetProperty("query").GetString())?.Marks(item.GetProperty("text").GetString());
        var expected = item.GetProperty("marks");
        if (expected.ValueKind != JsonValueKind.Array)
            return marks is null && !item.GetProperty("found").GetBoolean();
        return marks is not null && item.GetProperty("found").GetBoolean()
            && expected.EnumerateArray().Select(mark => new TextMatch(mark[0].GetInt32(), mark[1].GetInt32())).SequenceEqual(marks);
    }

    /// <summary>The character of a code point written U+ and its hexadecimal.</summary>
    private static string CharacterOf(JsonElement item) =>
        char.ConvertFromUtf32(int.Parse(item.GetProperty("character").GetString()![2..], NumberStyles.HexNumber, CultureInfo.InvariantCulture));

    /// <summary>Whether a word of one character is kept beside a longer word: the query of 承認 and this character keeps its two words.</summary>
    private static bool KeptBeside(string character) => SearchTerms.Of("承認 " + character)?.Words.Count == 2;

    /// <summary>A value of the table in the canonical form of the fingerprint, as `String` writes it in JavaScript.</summary>
    private static string ValueOf(JsonElement value) => value.ValueKind switch
    {
        JsonValueKind.String => value.GetString()!,
        JsonValueKind.Number => value.GetInt32().ToString(CultureInfo.InvariantCulture),
        JsonValueKind.True => "true",
        JsonValueKind.False => "false",
        _ => "null",
    };

    private static string MarksOf(JsonElement marks) => marks.ValueKind == JsonValueKind.Array
        ? string.Join(';', marks.EnumerateArray().Select(mark => string.Join(',', mark.EnumerateArray().Select(ValueOf))))
        : "null";
}
