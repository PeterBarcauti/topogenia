// StatePainPoints.cs
// The pain points of one side of a comparison (3.6, ADR 155): the action plan of its root map by the rule of the core and its detached pain points, one line each with its code and number, its texts and their own language, its status and whether it is open, its hours, its plan and its step as entered, no identifier, in the order of the number.

using Topogenia.Domain.Documents;
using Topogenia.Domain.Maps;
using Topogenia.Domain.Model;
using Topogenia.Domain.Values;
using Topogenia.Domain.Workspace;

namespace Topogenia.Application.Milestones;

/// <summary>
/// The step a line names (ADR 155, points 3 to 5): its readable code, the number of that code (null for a code without
/// one), its label as entered and the language of that label, the one of the step itself; never a translation, never an
/// identifier.
/// </summary>
public sealed record StatePainPointStep(string Code, int? Number, string Label, string Language);

/// <summary>
/// A pain point of one side of a comparison (ADR 155, points 2 to 5): its readable code and the number of that code, the
/// key that pairs two sides (null for a code without one); its description, its action and its owner, in its own language
/// (`Language`); its status, and whether it is open as the map shows it; its hours lost per month; its due day;
/// the live step it is raised on, null for a pain point detached from its step. Each value is a field of the core or the
/// result of one of its public rules; no identifier.
/// </summary>
public sealed record StatePainPointLine(
    string Code,
    int? Number,
    string Description,
    string Language,
    PainPointStatus Status,
    bool Open,
    decimal? LostHoursPerMonth,
    string? Action,
    string? Owner,
    DateOnly? DueDate,
    StatePainPointStep? Step);

/// <summary>
/// The lines of one side, read on the workspace of that side alone (ADR 155, points 1 and 6): the same for every role, a
/// pain point having neither draft nor validated version.
/// </summary>
internal static class StatePainPoints
{
    /// <summary>
    /// The action plan of the root map (<see cref="ActionPlan.Of"/>: the live steps of the root map and of the maps below it),
    /// then the pain points detached from their step, which that plan leaves out and the indicators count; by the number
    /// of the code, a code without one last, then by code and description in the ordinal order of the comparison.
    /// </summary>
    public static IReadOnlyList<StatePainPointLine> Of(ProjectWorkspace workspace)
    {
        ArgumentNullException.ThrowIfNull(workspace);
        var raised = ActionPlan.Of(workspace, workspace.RootMap.Id).Select(entry => LineOf(entry.PainPoint, StepOf(entry.Step)));
        var detached = workspace.All<PainPoint>().Where(point => point.StepId is null).Select(point => LineOf(point, null));
        return [.. raised.Concat(detached)
            .OrderBy(line => line.Number is null)
            .ThenBy(line => line.Number)
            .ThenBy(line => line.Code, StringComparer.Ordinal)
            .ThenBy(line => line.Description, StringComparer.Ordinal)];
    }

    /// <summary>The number of a readable code, whatever its prefix, by the public rule of the core; null for a text that is not a code.</summary>
    private static int? NumberOf(string code) => ReadableCode.TryParse(code, out var parsed) ? parsed.Number : null;

    private static StatePainPointStep StepOf(Step step) => new(step.Code, NumberOf(step.Code), step.Label, step.SourceLanguage);

    private static StatePainPointLine LineOf(PainPoint point, StatePainPointStep? step) =>
        new(point.Code, NumberOf(point.Code), point.Description, point.SourceLanguage, point.Status, MapMarkers.IsOpen(point), point.LostHoursPerMonth,
            point.Action, point.Owner, point.DueDate, step);
}
