// AssistantNotesInstructionTests.cs
// The instruction of the notes of a step (3.6, lot 6 bis, decision 143, point 7): every word of the writings of Japanese and Chinese in it quoted as a word of the notes or as an example of a section, each field of its form named, half a day read as half of the working day of the project.

using System.Globalization;
using System.Text.Json;
using System.Text.RegularExpressions;
using Topogenia.Application.Assistant;
using Topogenia.Assistant;
using Topogenia.Domain.Values;

namespace Topogenia.Host.Tests.Assistant;

public sealed partial class AssistantNotesInstructionTests
{
    /// <summary>The instruction as the model receives it, without the lines of heading of its file.</summary>
    private static string Instruction =>
        AssistantInstructions.PracticeOf(AssistantIntent.Notes) ?? throw new InvalidOperationException("The practice notes has no instruction.");

    /// <summary>
    /// The characters of the writings of Japanese and Chinese, by their blocks of Unicode: the ideographs (Han), the two
    /// kanas, the punctuation of these writings and the full-width forms their typing gives (a wave dash, a colon, digits).
    /// </summary>
    [GeneratedRegex(@"[\p{IsCJKUnifiedIdeographs}\p{IsCJKUnifiedIdeographsExtensionA}\p{IsCJKCompatibilityIdeographs}\p{IsHiragana}\p{IsKatakana}\p{IsKatakanaPhoneticExtensions}\p{IsCJKSymbolsandPunctuation}\p{IsHalfwidthandFullwidthForms}]+")]
    private static partial Regex Family();

    /// <summary>A word of the notes, between grave accents, or an example of what a section receives, between « ».</summary>
    [GeneratedRegex(@"`[^`\n]+`|«[^»\n]*»")]
    private static partial Regex Quoted();

    [GeneratedRegex(@"[a-z_]+")]
    private static partial Regex Word();

    [GeneratedRegex(@"^\s*(?:[-*]\s|\d+\.\s|\|)")]
    private static partial Regex ItemStart();

    /// <summary>The words of the family written outside a quotation, each with its line in the text sent.</summary>
    private static List<string> Unquoted(string text) =>
        [.. text.Split('\n').SelectMany((line, index) => Family().Matches(Quoted().Replace(line, " ")).Select(match => $"line {index + 1}: {match.Value}"))];

    /// <summary>The units a rule is read in: a paragraph or an item of a list, its wrapped lines joined.</summary>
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

    /// <summary>The names of the fields of a schema at every depth: the properties of its objects, of the items of its lists, of a value or null.</summary>
    private static IEnumerable<string> FieldsOf(JsonElement node) => node.ValueKind switch
    {
        JsonValueKind.Object => node.EnumerateObject().SelectMany(member => member.Name == "properties"
            ? member.Value.EnumerateObject().SelectMany(field => FieldsOf(field.Value).Prepend(field.Name))
            : FieldsOf(member.Value)),
        JsonValueKind.Array => node.EnumerateArray().SelectMany(FieldsOf),
        _ => [],
    };

    /// <summary>
    /// A word of the notes keeps the word of the person and is never read as a form of the guide; an example of a section
    /// is read by the checks of the examples of the guides. A word of these writings outside both would be neither.
    /// </summary>
    [Fact]
    public void Every_word_of_the_family_of_Japanese_and_Chinese_in_the_instruction_is_a_word_of_the_notes_or_an_example_of_a_section()
    {
        Assert.NotEmpty(Unquoted("A name followed by さん is the name of a person."));
        Assert.NotEmpty(Unquoted("A line of the procedure (« Check the file », 核对发票)."));
        Assert.NotEmpty(Unquoted("A range (`5-10 min`, 5～10分) gives the two bounds."));
        Assert.Empty(Unquoted("A trade followed by an honorific (`業者さん` gives « 業者 »; `核对发票` stays as written)."));

        var quoted = Quoted().Matches(Instruction).Select(match => match.Value).Where(quote => Family().IsMatch(quote)).ToList();
        var faults = Unquoted(Instruction);

        Assert.True(faults.Count == 0, "Words of the writings of Japanese and Chinese neither between grave accents nor between « »:\n" + string.Join('\n', faults));
        Assert.Contains(quoted, quote => quote.StartsWith('`'));
        Assert.Contains(quoted, quote => quote.StartsWith('«'));
    }

    [Fact]
    public void The_instruction_names_each_field_of_its_form()
    {
        using var schema = JsonDocument.Parse(ReplySchema.For([AssistantForm.Sheet], false));
        var fields = FieldsOf(schema.RootElement).Where(field => field != "form").Distinct(StringComparer.Ordinal).ToList();
        Assert.Contains("nature", fields);
        Assert.Contains("unit", fields);
        var named = Quoted().Matches(Instruction).Where(match => match.Value.StartsWith('`'))
            .SelectMany(match => Word().Matches(match.Value).Select(word => word.Value)).ToHashSet(StringComparer.Ordinal);
        Assert.All(fields, field => Assert.Contains(field, named));
        Assert.Contains("the form `sheet`", Instruction, StringComparison.Ordinal);
    }

    [Fact]
    public void A_half_day_is_half_of_the_working_hours_of_the_project()
    {
        var unit = Assert.Single(Units(Instruction), text => text.Contains("`半日`", StringComparison.Ordinal));
        Assert.Contains($"is half of `{WorkTime.WorkdayField}` of the project, always given under `<map>`", unit, StringComparison.Ordinal);
        Assert.Contains("say the conversion in `uncertainties`", unit, StringComparison.Ordinal);
        // No number of minutes of its own: the working day of the project gives it, whatever its length.
        Assert.DoesNotMatch(@"\b\d{3}\b", unit);
        // The guide of the format, sent with it, says the same conversion at the working day by default.
        var hours = WorkTime.DefaultWorkdayHours.ToString(CultureInfo.InvariantCulture);
        var half = (WorkTime.DefaultWorkdayHours * 60 / 2).ToString(CultureInfo.InvariantCulture);
        Assert.Contains($"« une demi-journée » : {half} si la journée du projet est de {hours} h", AssistantInstructions.System, StringComparison.Ordinal);
    }
}
