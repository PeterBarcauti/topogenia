// SheetView.cs
// The sheet of a step as its reader may see it, with its documents, rights, responsible and suggestions (annex A 2.10, 2.11).

using System.Collections.ObjectModel;
using Topogenia.Application.Documents;
using Topogenia.Domain.Documents;
using Topogenia.Domain.Model;
using Topogenia.Domain.Sheets;
using Topogenia.Domain.Values;
using Topogenia.Domain.Workspace;

namespace Topogenia.Application.Sheets;

/// <summary>The latest validated version of a sheet, shown to every member: its number, when and by whom.</summary>
public sealed record SheetVersionView(int Number, DateTime ValidatedAt, Guid ValidatedBy);

/// <summary>
/// The sheet of a step (1.x `FicheVue`, `GET /api/etapes/{id}/fiche`): state and completeness as the reader sees them
/// (`SheetVisibility`), the content (the draft, or the latest validated version), the inputs and outputs of the step
/// (`DocumentFlows`, visible to every member) with the pain points of their uses, the pain points raised on the step that no
/// live use carries (R10: a package may bring some; their status is chosen here), the latest version, the clarification
/// request, the responsible, the rights (`SheetRights`), the suggestions (only for the one who may fill, A-2.10-42) and,
/// for the one who sees the draft, the last change and the version to send back in `If-Match`.
/// </summary>
public sealed record SheetView(
    Guid StepId,
    SheetStatus Status,
    int Completeness,
    SheetContent Content,
    bool IsDraft,
    SheetVersionView? Validated,
    string? ClarificationRequest,
    SheetResponsible? Responsible,
    SheetPermissions Permissions,
    SheetSuggestionList Suggestions,
    IReadOnlyList<ProposedInput> Inputs,
    IReadOnlyList<StepOutput> Outputs,
    IReadOnlyList<PainPoint> PainPoints,
    IReadOnlyList<PainPoint> StepPainPoints,
    DateTime? UpdatedAt,
    Guid? UpdatedBy,
    int? Version)
{
    /// <summary>
    /// The language of the sheet read (decision 148, B8): the language of the sheet when the viewer reads its draft or one
    /// of its versions, else the language of the step (a step without a sheet, a draft he may not read). Always given.
    /// </summary>
    public string? Language { get; init; }

    /// <summary>The identifier of the sheet, which names it to translate its texts (3.6); null for a step without a sheet and for whoever does not see its draft.</summary>
    public Guid? SheetId { get; init; }

    /// <summary>The sheet read, by language it has a translation in (3.6, lot 13): of the draft for whoever sees it, else of the validated version, never a word of a draft.</summary>
    public IReadOnlyDictionary<string, SheetTranslationView> Translations { get; init; } = ReadOnlyDictionary<string, SheetTranslationView>.Empty;

    /// <summary>The names of tools of the project the sheet read cites, with their translations (3.6, lot 13).</summary>
    public IReadOnlyList<SheetToolView> CitedTools { get; init; } = [];

    /// <summary>The translations of the names of the documents shown, by identifier (3.6, lot 13); a document without translation is not named.</summary>
    public IReadOnlyDictionary<Guid, IReadOnlyDictionary<string, TextTranslationView>> DocumentTranslations { get; init; } =
        ReadOnlyDictionary<Guid, IReadOnlyDictionary<string, TextTranslationView>>.Empty;

    /// <summary>The translations of the pain points shown, by identifier (3.6, lot 13); one without translation is not named.</summary>
    public IReadOnlyDictionary<Guid, PainPointTranslationView> PainPointTranslations { get; init; } = ReadOnlyDictionary<Guid, PainPointTranslationView>.Empty;

    /// <summary>Whether the viewer may correct the translations of the sheet, of its documents and of its pain points (Q6).</summary>
    public bool CanTranslate { get; init; }

    /// <summary>Whether the viewer may correct the translation of a name of tool, which holds for the whole project (Q6).</summary>
    public bool CanTranslateTools { get; init; }
}

/// <summary>Projects a workspace into the <see cref="SheetView"/> of a reader, with the rules of the domain only.</summary>
public static class SheetProjection
{
    /// <summary>The sheet of a live step on a live map as the user of the role sees it; INTROUVABLE otherwise (A-2.10-44).</summary>
    public static SheetView Of(ProjectWorkspace workspace, Guid stepId, MemberRole role, Guid userId)
    {
        ArgumentNullException.ThrowIfNull(workspace);
        var step = SheetQueries.ReadableStep(workspace, stepId);
        var viewer = SheetRights.ViewerOf(workspace, step, role, userId);
        var visible = SheetVisibility.For(workspace, stepId, viewer);
        var summary = SheetVisibility.SummaryFor(workspace, stepId, viewer);
        var suggestions = viewer.CanFill
            ? SheetSuggestions.For(workspace, stepId, other => SheetRights.ViewerOf(workspace, other, role, userId))
            : new SheetSuggestionList(null, []);
        var inputs = DocumentFlows.InputsOf(workspace, stepId);
        var outputs = DocumentFlows.OutputsOf(workspace, stepId);
        var painPoints = PainPointsOf(workspace, inputs, outputs);
        var stepPainPoints = StepPainPointsOf(workspace, stepId);
        var sheet = SheetQueries.SheetOf(workspace, stepId);
        var draft = visible.IsDraft ? sheet : null;
        var validated = visible.Version is { } version ? new SheetVersionView(version.VersionNumber, version.ValidatedAt, version.ValidatedBy) : null;
        return new SheetView(stepId, visible.Status, summary.Completeness, visible.Content, visible.IsDraft, validated,
            visible.ClarificationRequest, SheetRights.ResponsibleOf(workspace, step), SheetRights.PermissionsOf(viewer), suggestions,
            inputs, outputs, painPoints, stepPainPoints,
            draft is null ? validated?.ValidatedAt : draft.UpdatedAt ?? draft.CreatedAt,
            draft is null ? validated?.ValidatedBy : draft.UpdatedBy ?? draft.CreatedBy,
            draft?.Version)
        {
            Language = LanguageOf(visible, step.SourceLanguage),
            SheetId = draft?.Id,
            Translations = SheetTranslationProjection.Of(workspace, stepId, viewer, visible),
            CitedTools = SheetTranslationProjection.ToolsOf(workspace, visible.Content),
            DocumentTranslations = SheetTranslationProjection.DocumentsOf(workspace, DocumentBearers.ShownIn(inputs, outputs)),
            PainPointTranslations = SheetTranslationProjection.PainPointsOf(workspace, painPoints.Concat(stepPainPoints)),
            CanTranslate = SheetRights.CanTranslate(viewer),
            CanTranslateTools = SheetRights.CanTranslateTool(role),
        };
    }

    /// <summary>
    /// The language of the sheet a viewer reads (decision 148, B8), the same rule for the sheet of a step and for the one
    /// of a remainder: the language of the content he reads (<see cref="VisibleSheet.SourceLanguage"/>), the one of the
    /// sheet for its draft, the one of the version for a validated version, which keeps its own when the language of
    /// origin of the project changes (3.6, lot 13 cadrage 2.6); else the language of the step, for a step without a sheet
    /// and for a draft he may not read, whose language he does not learn (PR-09).
    /// </summary>
    internal static string LanguageOf(VisibleSheet visible, string stepLanguage) => visible.SourceLanguage ?? stepLanguage;

    /// <summary>The pain points of the uses shown on the sheet (the inputs ticked by the step, the uses of its outputs).</summary>
    private static List<PainPoint> PainPointsOf(ProjectWorkspace workspace, IReadOnlyList<ProposedInput> inputs, IReadOnlyList<StepOutput> outputs) =>
        inputs.Select(input => input.Use).OfType<DocumentUse>().Concat(outputs.SelectMany(output => output.UsedBy))
            .Select(use => use.PainPointId).OfType<Guid>().Distinct()
            .Select(id => PainPointRules.Find(workspace, id)).OfType<PainPoint>().ToList();

    /// <summary>
    /// The pain points raised on the step that no live use carries, in the order of their codes: the use of a live step on
    /// a live map is the one the plan reads (`ProjectWorkspace.LiveStepOnLiveMap`), the one the rule of the core reads (R10).
    /// </summary>
    private static List<PainPoint> StepPainPointsOf(ProjectWorkspace workspace, Guid stepId)
    {
        var carried = workspace.All<DocumentUse>().Where(use => use.PainPointId is not null && workspace.LiveStepOnLiveMap(use.StepId) is not null)
            .Select(use => use.PainPointId!.Value).ToHashSet();
        return [.. workspace.All<PainPoint>().Where(point => point.StepId == stepId && !carried.Contains(point.Id)).OrderBy(point => point.Code, StringComparer.Ordinal)];
    }
}
