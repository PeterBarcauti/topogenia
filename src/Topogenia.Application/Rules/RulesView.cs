// RulesView.cs
// The replies of the routes of the rule set (contract of the API, lot 2 part A): the rule set as a person may see it, the preview of a load, and the reply of a write (plan 3.5, ADR 118, ADR 125).

using Topogenia.Domain.Rules;
using Topogenia.Domain.Values;

namespace Topogenia.Application.Rules;

/// <summary>A live step that cites a rule, as the person may read its sheet: its map, its readable code and its label.</summary>
public sealed record RuleStepView(Guid StepId, Guid MapId, string Code, string Label);

/// <summary>
/// A rule of the rule set: each text as it is shown in the language asked, chosen by the server alone
/// (<see cref="RuleLanguages.Shown"/>), with the code its source wrote; the example null when the rule has none; the other
/// values as the source wrote them; the steps that cite it for this person, in the order of the maps then of reading.
/// </summary>
public sealed record RuleView(
    string Id,
    RuleStatus Status,
    RuleTextEntry Title,
    RuleTextEntry Text,
    RuleTextEntry? Example,
    int? SourceVersion,
    string? ApprovedBy,
    DateOnly? ApprovedOn,
    DateOnly? UpdatedOn,
    string? Url,
    IReadOnlyList<RuleStepView> Steps);

/// <summary>A number cited by the sheets the person may read and absent from the rule set, with the steps that cite it.</summary>
public sealed record UnknownRuleView(string Id, IReadOnlyList<RuleStepView> Steps);

/// <summary>The header of the rule set: when it was loaded, the name of its file, what its source says of itself, and its number of rules.</summary>
public sealed record RuleSetView(DateTime LoadedAt, string? SourceName, string? GeneratedAt, string? DefaultLanguage, int Count);

/// <summary>
/// `GET /api/projects/{id}/rules`: the version of the project to send back in If-Match, the language asked, the header
/// (null without a rule set), every rule in ordinal order of the numbers, the numbers cited and unknown, and the retired
/// rules still cited, every citation read as the person may read the sheets.
/// </summary>
public sealed record RulesView(
    int ProjectVersion,
    string Language,
    RuleSetView? RuleSet,
    IReadOnlyList<RuleView> Rules,
    IReadOnlyList<UnknownRuleView> Unknown,
    IReadOnlyList<string> RetiredStillCited);

/// <summary>
/// `POST /api/projects/{id}/rules/preview`: what a load of the file would write, written nowhere. The rules of the file
/// and of the rule set today; each list in ordinal order (<see cref="RuleSetPreview"/>), the numbers cited read with the
/// sight of the facilitator, drafts included; the default language of the rule set today and after the load (null when
/// the load takes the rule set away), so that the screen says why every text given without a language is modified; the
/// date the file gives of itself.
/// </summary>
public sealed record RulesPreview(
    int Count,
    int CurrentCount,
    IReadOnlyList<string> Added,
    IReadOnlyList<string> Modified,
    IReadOnlyList<string> Removed,
    IReadOnlyList<string> RemovedStillCited,
    IReadOnlyList<string> RetiredStillCited,
    string? DefaultLanguageBefore,
    string? DefaultLanguageAfter,
    string? GeneratedAt);

/// <summary>The reply of a load and of a removal: what was written, and the rule set read again after the command (D14).</summary>
public sealed record RulesReply(RuleSetChange Change, RulesView Rules);
