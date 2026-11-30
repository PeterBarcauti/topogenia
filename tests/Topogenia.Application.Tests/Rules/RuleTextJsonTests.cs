// RuleTextJsonTests.cs
// The JSON form of a text of a business rule: its entries in their order, the empty list or null for an empty text, read back equal whatever the order stored (plan 3.5, ADR 118).

using System.Text.Json;
using Topogenia.Application.Rules;
using Topogenia.Domain.Values;

namespace Topogenia.Application.Tests.Rules;

public sealed class RuleTextJsonTests
{
    /// <summary>A character outside the basic plane (U+20BB7), two UTF-16 units.</summary>
    private const string Astral = "\U00020BB7";

    private static RuleText Text(params (string Language, string Text)[] entries) =>
        new(entries.Select(entry => new RuleTextEntry(entry.Language, entry.Text)));

    [Fact]
    public void A_text_is_written_as_its_entries_in_their_order()
    {
        var text = Text(("fr", "Prêt d'une œuvre"), ("en", "Loan of a work"));

        var json = RuleTextJson.Write(text);

        Assert.Equal("""[{"language":"en","text":"Loan of a work"},{"language":"fr","text":"Prêt d'une œuvre"}]""", json);
        Assert.Equal(json, RuleTextJson.WriteList(text));
    }

    [Fact]
    public void An_empty_text_is_null_or_the_empty_list_and_reads_back_empty()
    {
        Assert.Null(RuleTextJson.Write(default));
        Assert.Null(RuleTextJson.Write(Text()));
        Assert.Equal("[]", RuleTextJson.WriteList(default));
        Assert.True(RuleTextJson.Read(null).IsEmpty);
        Assert.True(RuleTextJson.Read("[]").IsEmpty);
        Assert.Equal(default, RuleTextJson.Read(null));
    }

    [Fact]
    public void A_text_read_back_equals_the_text_written_whatever_the_order_stored()
    {
        var text = Text(("fr", "Retour d'une œuvre"), ("en", "Return of a work"), ("de", "Rückgabe eines Werkes"));

        var stored = """[{"language":"fr","text":"Retour d'une œuvre"},{"text":"Return of a work","language":"en"},{"language":"de","text":"Rückgabe eines Werkes"}]""";

        Assert.Equal(text, RuleTextJson.Read(stored));
        Assert.Equal(text, RuleTextJson.Read(RuleTextJson.Write(text)));
        Assert.Equal(["de", "en", "fr"], RuleTextJson.Read(stored).Entries.Select(entry => entry.Language));
    }

    [Fact]
    public void Characters_outside_the_basic_plane_and_signs_are_kept_as_written()
    {
        var written = string.Concat(Enumerable.Repeat(Astral, 200));
        var signs = "<b>Prêt</b> & \"retour\" 'œuvre' \\ / +\n\tsecond line\u200D";
        var text = Text(("ja", written), ("fr", signs), ("en-GB", " blanks at either end "));

        var json = RuleTextJson.Write(text)!;
        var read = RuleTextJson.Read(json);

        Assert.Equal(text, read);
        Assert.Equal(written, read.Entries.Single(entry => entry.Language == "ja").Text);
        Assert.Equal(signs, read.Entries.Single(entry => entry.Language == "fr").Text);
        Assert.Equal(" blanks at either end ", read.Entries.Single(entry => entry.Language == "en-GB").Text);
        Assert.Contains("<b>Prêt</b> & ", json, StringComparison.Ordinal);
        Assert.Contains("'œuvre'", json, StringComparison.Ordinal);
    }

    [Fact]
    public void Two_codes_that_differ_by_case_only_are_both_kept()
    {
        var text = Text(("pt-br", "segundo"), ("pt-BR", "primeiro"));

        var read = RuleTextJson.Read(RuleTextJson.Write(text));

        Assert.Equal(text, read);
        Assert.Equal(["pt-BR", "pt-br"], read.Entries.Select(entry => entry.Language));
    }

    [Theory]
    [InlineData("")]
    [InlineData("{}")]
    [InlineData("""[{"language":"en"}]""")]
    [InlineData("""[{"language":"en","text":null}]""")]
    [InlineData("""[{"language":"en","text":"Loan","other":"x"}]""")]
    [InlineData("""[{"language":"en","text":"Loan","text":"Return"}]""")]
    [InlineData("""["Loan"]""")]
    [InlineData("""[{"language":"en","text":"Loan"}] [] """)]
    public void A_stored_text_that_is_not_a_list_of_entries_is_refused_as_corrupted(string stored) =>
        Assert.Throws<InvalidOperationException>(() => RuleTextJson.Read(stored));

    [Fact]
    public void The_form_written_is_strict_json() =>
        Assert.Equal(JsonValueKind.Array, JsonDocument.Parse(RuleTextJson.WriteList(Text(("en", "Loan")))).RootElement.ValueKind);
}
