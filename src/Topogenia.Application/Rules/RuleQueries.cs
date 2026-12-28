// RuleQueries.cs
// The reading of the rule set of a project as a person may see it, and the preview of a load: the numbers cited read step by step through the visibility of the sheets, never from a draft a person may not read (plan 3.5, ADR 118, ADR 125).

using Topogenia.Application.Authorization;
using Topogenia.Application.Ports;
using Topogenia.Application.Queries;
using Topogenia.Domain.Model;
using Topogenia.Domain.Rules;
using Topogenia.Domain.Sheets;
using Topogenia.Domain.Translations;
using Topogenia.Domain.Values;
using Topogenia.Domain.Workspace;

namespace Topogenia.Application.Rules;

/// <summary>
/// `GET /api/projects/{id}/rules`: the rule set as the member sees it. Every rule, each text in the language asked by
/// the six steps of the contract (<see cref="RuleLanguages.Shown"/>, the default language of the rule set at the fourth),
/// with the steps that cite it; the numbers cited and unknown; the retired rules still cited. The citations are those of
/// the content each step shows this member (<see cref="RuleUsage.Of"/> with his sight of that step): a reader, and a
/// contributor on a step he may not fill, read the latest validated version, never the numbers of a draft. The language
/// is the one the host retained (the one asked, else the language of the user), given back as it came; one that is not a
/// language code starts at the default language. The label of a step is the one a view of its map gives this member in
/// the language asked: its translation into that language when there is one, else the label entered
/// (<see cref="StepLabel"/>), so that a step never bears two labels from one screen to the other.
/// </summary>
[RequiresRole(MemberRole.Reader)]
public sealed class GetRulesQuery(Guid projectId, string language) : ProjectQuery<RulesView>(AccessTarget.Project(projectId))
{
    public override WorkspaceContent Content => WorkspaceContent.Rules | WorkspaceContent.Sheets | WorkspaceContent.Translations;

    public override RulesView Read(ProjectWorkspace workspace, QueryContext context)
    {
        ArgumentNullException.ThrowIfNull(workspace);
        ArgumentNullException.ThrowIfNull(context);
        var header = RuleSetRules.Of(workspace);
        var rules = RuleSetRules.RulesOf(workspace);
        var cited = RuleSight.UsageFor(workspace, context).Cited;
        var stepsOf = cited.ToDictionary(citation => citation.Id, citation => StepsOf(workspace, citation), StringComparer.Ordinal);
        IReadOnlyList<RuleStepView> Steps(string id) => stepsOf.TryGetValue(id, out var steps) ? steps : [];
        var views = rules.Select(rule => View(rule, header?.DefaultLanguage, Steps(rule.Id))).ToList();
        var unknown = cited.Where(citation => !citation.IsKnown).Select(citation => new UnknownRuleView(citation.Id, Steps(citation.Id))).ToList();
        var retired = rules.Where(rule => rule.Status == RuleStatus.Retired && stepsOf.ContainsKey(rule.Id)).Select(rule => rule.Id).ToList();
        var set = header is null ? null : new RuleSetView(header.LoadedAt, header.SourceName, header.GeneratedAt, header.DefaultLanguage, rules.Count);
        return new RulesView(workspace.Project.Version, language, set, views, unknown, retired);
    }

    private RuleView View(Rule rule, string? defaultLanguage, IReadOnlyList<RuleStepView> steps) =>
        new(rule.Id, rule.Status, Shown(rule.Title, defaultLanguage), Shown(rule.Text, defaultLanguage),
            RuleLanguages.Shown(rule.Example, language, defaultLanguage), rule.SourceVersion, rule.ApprovedBy, rule.ApprovedOn,
            rule.UpdatedOn, rule.Url, steps);

    /// <summary>A required text of a rule: a stored rule always has one, which a reading of its source checked.</summary>
    private RuleTextEntry Shown(RuleText text, string? defaultLanguage) =>
        RuleLanguages.Shown(text, language, defaultLanguage) ?? throw new InvalidOperationException("A rule is stored with its title and its text.");

    private List<RuleStepView> StepsOf(ProjectWorkspace workspace, RuleCitations citation) =>
        [.. citation.StepIds.Select(id => workspace.Step(id)!).Select(step => new RuleStepView(step.Id, step.MapId, step.Code, StepLabel(workspace, step)))];

    /// <summary>
    /// The label of a step in the language asked, as a view of its map shows it (`localizedName` of the interface, over
    /// the translations the view carries, <see cref="TranslationRules.Of(ProjectWorkspace, TranslationObject, Guid)"/>): the label entered when the language is its
    /// language of origin, a translation into the language of origin being never shown (<see cref="LocalizedText.TakesTranslationIn"/>);
    /// else its translation into the language asked, the code compared as written; else the label entered.
    /// </summary>
    private string StepLabel(ProjectWorkspace workspace, Step step) =>
        LocalizedText.TakesTranslationIn(step.SourceLanguage, language)
        && TranslationRules.Of(workspace, TranslationObject.Step, step.Id).TryGetValue(language, out var translation)
            ? translation.Text
            : step.Label;
}

/// <summary>
/// `POST /api/projects/{id}/rules/preview`: what a load of the file would write (<see cref="RuleSetRules.Preview"/>),
/// written nowhere and moving no version; a file refused is refused as the load refuses it. The numbers cited are read
/// with the sight of the facilitator who loads, step by step (drafts included), the same rule as the reading.
/// </summary>
[RequiresRole(MemberRole.Facilitator)]
public sealed class PreviewRulesQuery(Guid projectId, RulesUpload upload) : ProjectQuery<RulesPreview>(AccessTarget.Project(projectId))
{
    public override WorkspaceContent Content => WorkspaceContent.Rules | WorkspaceContent.Sheets;

    public override RulesPreview Read(ProjectWorkspace workspace, QueryContext context)
    {
        ArgumentNullException.ThrowIfNull(workspace);
        ArgumentNullException.ThrowIfNull(context);
        ArgumentNullException.ThrowIfNull(upload);
        var content = upload.ContentFor(workspace.ProjectId);
        var cited = RuleSight.UsageFor(workspace, context).Cited.Select(citation => citation.Id).ToList();
        var preview = RuleSetRules.Preview(workspace, content, cited);
        var after = content.Rules.Count == 0 ? null : content.DefaultLanguage;
        return new RulesPreview(content.Rules.Count, RuleSetRules.RulesOf(workspace).Count, preview.Added, preview.Modified, preview.Removed,
            preview.RemovedStillCited, preview.RetiredStillCited, RuleSetRules.Of(workspace)?.DefaultLanguage, after, content.GeneratedAt);
    }
}

/// <summary>
/// The sight a person has of each step for the numbers its sheet cites: the viewer of that step for his role and for
/// himself (<see cref="SheetRights.ViewerOf"/>: the steps he may fill show him their draft), never a viewer by role alone,
/// which would hand a contributor the drafts of every step or hide those of his own. The numbers are read by the
/// visibility of the sheets (<see cref="RuleUsage.Of"/>), never from the sheet records themselves.
/// </summary>
internal static class RuleSight
{
    public static RuleUsage UsageFor(ProjectWorkspace workspace, QueryContext context) =>
        RuleUsage.Of(workspace, step => SheetRights.ViewerOf(workspace, step, context.Role, context.UserId));
}
