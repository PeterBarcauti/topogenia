// PmapOutline.Rules.cs
// What each copy of a project carries of its business rules (1.6, ADR 118, ADR 128): the numbers its sheets cite as the viewer sees them, and the rule set whole, the rules cited only, or nothing.

using System.Globalization;
using Topogenia.Domain.Model;
using Topogenia.Domain.Rules;
using Topogenia.Domain.Values;
using Topogenia.Domain.Workspace;

namespace Topogenia.Interchange.Pmap;

/// <summary>
/// What a copy writes of the business rules of its project (1.6): <see cref="None"/>, neither the numbers of the sheets nor
/// the rule set (the copies given to the assistant); <see cref="SheetsOnly"/>, the numbers alone (the view in BPMN 2.0);
/// <see cref="Cited"/>, the numbers and the rules they cite, no rule set when they cite none (the copy of a map, the
/// project as PDF); <see cref="Whole"/>, the numbers and the whole rule set (a whole copy, a duplication, a proposal opened
/// as a project).
/// </summary>
public enum PmapRuleMode
{
    None,
    SheetsOnly,
    Cited,
    Whole,
}

public static partial class PmapOutline
{
    /// <summary>
    /// The document with the rule set its mode asks: the rule set of the project whole, or the rules the sheets written cite
    /// (the numbers as the viewer sees them, never the numbers of a sheet read directly), a number unknown to the rule set
    /// adding nothing; null without a rule set, or without a rule left.
    /// </summary>
    private static PmapDocument WithRules(ProjectWorkspace workspace, PmapDocument document, PmapRuleMode mode)
    {
        if (mode is not (PmapRuleMode.Cited or PmapRuleMode.Whole) || RuleSetRules.Of(workspace) is not { } header)
            return document;
        var rules = RuleSetRules.RulesOf(workspace);
        if (mode == PmapRuleMode.Cited)
        {
            var cited = CitedBy(document.Map).ToHashSet(StringComparer.Ordinal);
            rules = [.. rules.Where(rule => cited.Contains(rule.Id))];
        }
        if (rules.Count == 0)
            return document;
        var set = new RuleSetDocument(header.DefaultLanguage, header.GeneratedAt, [.. rules.Select(InputOf)]);
        return document with { Rules = new PmapRules(set, header.SourceName, header.LoadedAt) };
    }

    /// <summary>The numbers the sheets of a map and of its sub-maps cite, as written in the document.</summary>
    private static IEnumerable<string> CitedBy(PmapMap map) =>
        map.Steps.SelectMany(step => (step.Sheet?.Rules ?? []).Concat(step.SubMap is { } sub ? CitedBy(sub) : []));

    /// <summary>A rule of the project as a document of rules gives it, each text by language, for the reading of the core.</summary>
    private static RuleInput InputOf(Rule rule) => new(
        rule.Id, TextOf(rule.Title), TextOf(rule.Text), TextOf(rule.Example), Codes.Of(rule.Status), rule.SourceVersion,
        rule.ApprovedBy, DayOf(rule.ApprovedOn), DayOf(rule.UpdatedOn), rule.Url);

    /// <summary>A text by language, in the single order of the language codes; absent for the empty text (an example a rule does not give).</summary>
    private static RuleTextInput? TextOf(RuleText text) =>
        text.IsEmpty ? null : new RuleTextInput(null, [.. text.Entries.Select(entry => new RuleLanguageInput(entry.Language, entry.Text))]);

    private static string? DayOf(DateOnly? day) => day?.ToString("yyyy'-'MM'-'dd", CultureInfo.InvariantCulture);
}
