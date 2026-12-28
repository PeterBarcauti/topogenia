// FileNameCasesTests.cs
// The name of an exported file on the host against the table of cases it shares with the interface (ADR 148, point 5): each case gives the same short name, each name of a French or English project the name of 3.5, each name of Windows the same answer of its rules.

using System.Text;
using System.Text.Json;
using Topogenia.Host.Tests.Infrastructure;
using Topogenia.Interchange.Files;

namespace Topogenia.Host.Tests.Exchange;

/// <summary>
/// `web/src/test/oracle/file-names.json` is read by this class and by `download.test.ts` of the interface: a rule of the
/// name changed on one side alone, or a rule of Windows changed in its copy alone, makes one of them fail.
/// </summary>
public sealed class FileNameCasesTests
{
    private static readonly Lazy<JsonElement> Root = new(() =>
    {
        using var document = JsonDocument.Parse(RepositoryPaths.Text("web", "src", "test", "oracle", "file-names.json"));
        return document.RootElement.Clone();
    });

    private static IEnumerable<JsonElement> Section(string name) => Root.Value.GetProperty(name).EnumerateArray();

    private static JsonElement Case(string name) => Section("cases").Single(item => item.GetProperty("name").GetString() == name);

    private static string Text(JsonElement item, string property) => item.GetProperty(property).GetString()!;

    public static TheoryData<string> Cases => [.. Section("cases").Select(item => Text(item, "name"))];

    public static TheoryData<string> Unchanged => [.. Section("unchanged").Select(item => Text(item, "label"))];

    public static TheoryData<string> Windows => [.. Section("windows").Select(item => Text(item, "name"))];

    [Theory]
    [MemberData(nameof(Cases))]
    public void The_interface_and_the_host_give_the_same_name_to_each_case_of_the_shared_table(string name)
    {
        var item = Case(name);

        Assert.Equal(Text(item, "short"), ExportFileName.ShortName(Text(item, "code"), Text(item, "label")));
    }

    [Theory]
    [MemberData(nameof(Unchanged))]
    public void The_name_of_a_french_or_english_project_of_before_does_not_change(string label)
    {
        var item = Section("unchanged").First(entry => Text(entry, "label") == label);

        Assert.Equal(Text(item, "short"), ExportFileName.ShortName("ESSAI", label));
    }

    [Fact]
    public void A_name_typed_decomposed_gives_the_name_of_its_composed_form()
    {
        var decomposed = Section("cases").Where(item => Text(item, "name").EndsWith("typed decomposed", StringComparison.Ordinal)).ToList();

        Assert.Equal(4, decomposed.Count);
        foreach (var item in decomposed)
        {
            var (code, label) = (Text(item, "code"), Text(item, "label"));
            Assert.NotEqual(label, label.Normalize(NormalizationForm.FormC));
            Assert.Equal(ExportFileName.ShortName(code, label.Normalize(NormalizationForm.FormC)), ExportFileName.ShortName(code, label));
        }
    }

    [Fact]
    public void The_cut_at_thirty_counts_whole_characters_and_never_falls_before_a_mark_on_a_dash_or_before_a_half_width_voicing_mark()
    {
        var beyond = Case("the cut counts whole characters");
        var whole = ExportFileName.ShortName(Text(beyond, "code"), Text(beyond, "label"))[(Text(beyond, "code").Length + 1)..];
        Assert.Equal(ExportFileName.ShortNameMax, whole.EnumerateRunes().Count());
        foreach (var name in new[] { "the cut never falls before a combining mark", "the cut never falls before a half-width voicing mark", "the cut never falls on a dash" })
        {
            var item = Case(name);
            var cut = ExportFileName.ShortName(Text(item, "code"), Text(item, "label"))[(Text(item, "code").Length + 1)..];
            Assert.Equal(29, cut.EnumerateRunes().Count());
            Assert.StartsWith(cut, Text(item, "label"), StringComparison.Ordinal);
        }
    }

    [Fact]
    public void A_reserved_code_is_never_proposed_alone()
    {
        foreach (var code in new[] { "CON", "PRN", "AUX", "NUL" })
        {
            foreach (var label in new[] { "!!!", "", "²" })
            {
                var name = ExportFileName.ShortName(code, label);
                Assert.NotEqual(code, name);
                Assert.False(WindowsNames.Refused(name + ".topogenia"), name);
            }
        }
        Assert.Equal("_CON", ExportFileName.ShortName("CON", "!!!"));
        Assert.Equal("CON_2026-10-25.pmap", ExportFileName.Of("CON", "!!!", new DateTime(2026, 10, 25, 10, 0, 0, DateTimeKind.Utc), ".pmap"));
    }

    [Theory]
    [MemberData(nameof(Windows))]
    public void The_rules_of_windows_answer_as_their_copy_in_the_interface_for_each_name_of_the_table(string name)
    {
        var item = Section("windows").Single(entry => Text(entry, "name") == name);
        var text = Text(item, "text");

        Assert.Equal(item.GetProperty("refused").GetBoolean(), WindowsNames.Refused(text));
        Assert.Equal(item.GetProperty("hidden").GetBoolean(), text.EnumerateRunes().Any(WindowsNames.Hidden));
    }

    [Fact]
    public void The_table_holds_the_cases_the_decision_names()
    {
        var labels = Section("cases").Select(item => Text(item, "label")).ToHashSet(StringComparer.Ordinal);

        Assert.Superset(new HashSet<string>(StringComparer.Ordinal) { "が", "プロセス", "Işık", "Øre", "m²", "受注・出荷", "ﾌﾟﾛｾｽ", "Заявка на отпуск", "휴가 신청" }, labels);
        Assert.Contains(Section("cases"), item => Text(item, "code") == "CON" && !Text(item, "label").Any(char.IsLetter));
        Assert.Contains(labels, label => label.EnumerateRunes().Any(rune => rune.Utf16SequenceLength == 2));
        Assert.True(Section("unchanged").Count() >= 50);
    }
}
