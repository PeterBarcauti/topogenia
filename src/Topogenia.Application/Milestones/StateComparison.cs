// StateComparison.cs
// The comparison of two states of a project and the map of one state (3.5, ADR 121 and 127, points 5 to 7): a state named `current` or by a milestone, each milestone thawed for the request and never kept, the role of the person alone, the pain points of each side (3.6, ADR 155), and the comments of presentation of the map shown.

using System.Globalization;
using Topogenia.Application.Authorization;
using Topogenia.Application.Commands;
using Topogenia.Application.Maps;
using Topogenia.Application.Ports;
using Topogenia.Application.Presentation;
using Topogenia.Application.Queries;
using Topogenia.Domain.Differences;
using Topogenia.Domain.Errors;
using Topogenia.Domain.Milestones;
using Topogenia.Domain.Model;
using Topogenia.Domain.Sheets;
using Topogenia.Domain.Values;
using Topogenia.Domain.ValueStreams;
using Topogenia.Domain.Workspace;

namespace Topogenia.Application.Milestones;

/// <summary>What a side of a comparison is: the current state of the project, or a milestone; codes `current`, `milestone`.</summary>
public enum StateKind { Current, Milestone }

/// <summary>
/// The sheets a comparison reads on both sides: the drafts (a facilitator), or the latest validated versions (any other
/// role); codes `drafts`, `validated`.
/// </summary>
public enum SheetsCompared { Drafts, Validated }

/// <summary>A state named by a request: the current state (no milestone), or a milestone of the project by its identifier.</summary>
public sealed record StateRef(Guid? MilestoneId)
{
    /// <summary>The word of a request that names the current state.</summary>
    public const string CurrentCode = "current";

    public static StateRef Current { get; } = new((Guid?)null);

    public bool IsCurrent => MilestoneId is null;

    /// <summary>
    /// The state a parameter names: CHAMP_OBLIGATOIRE when absent, VALEUR_INVALIDE when it is neither `current` nor an
    /// identifier written in its usual form, both on <paramref name="field"/>. Whether the milestone exists is read later.
    /// </summary>
    public static StateRef Parse(string? value, string field)
    {
        if (string.IsNullOrEmpty(value))
            throw DomainException.Invalid(ErrorCodes.RequiredField, field);
        if (string.Equals(value, CurrentCode, StringComparison.Ordinal))
            return Current;
        return Guid.TryParseExact(value, "D", out var id) ? new StateRef(id) : throw DomainException.InvalidValue(field);
    }
}

/// <summary>A side of a comparison as the API gives it (contract D, 1.3): its kind, its milestone, the code and the language of origin it writes.</summary>
public sealed record StateSideView(StateKind State, MilestoneView? Milestone, string ProjectCode, string SourceLanguage);

/// <summary>
/// The reply of a comparison (contract D, 1.8): both sides, the role applied, the sheets read, the differences, and the
/// gap of the twelve indicators, or null when the request did not ask for them.
/// </summary>
public sealed record StateComparisonView(
    StateSideView Before,
    StateSideView After,
    MemberRole Role,
    SheetsCompared Sheets,
    StateDifference Difference,
    IReadOnlyList<IndicatorChange>? Indicators)
{
    /// <summary>The pain points of the side before (3.6, ADR 155), always given, with or without the indicators: the same lines for every role.</summary>
    public IReadOnlyList<StatePainPointLine> BeforePainPoints { get; init; } = [];

    /// <summary>The pain points of the side after (3.6, ADR 155), always given, with or without the indicators: the same lines for every role.</summary>
    public IReadOnlyList<StatePainPointLine> AfterPainPoints { get; init; } = [];
}

/// <summary>
/// The map of one side (contract D, 1.9): the side, the reference of the map, its view read-only and seen by the role
/// alone, and the comments of presentation of its steps and its flows on that side.
/// </summary>
public sealed record StateMapView(
    StateSideView State,
    MapRef Map,
    MapView View,
    IReadOnlyList<PresentationCommentView> PresentationComments,
    IReadOnlyList<FlowPresentationCommentView> FlowPresentationComments);

/// <summary>The readings of the parameters of the two queries that the template does not make, before anything is loaded.</summary>
internal static class StateRequest
{
    /// <summary>`true` or `false`, the default when absent, VALEUR_INVALIDE on <paramref name="field"/> otherwise.</summary>
    public static bool Flag(string? value, string field, bool absent) => value switch
    {
        null or "" => absent,
        "true" => true,
        "false" => false,
        _ => throw DomainException.InvalidValue(field),
    };

    /// <summary>The number of a step, null when absent (the root map), VALEUR_INVALIDE on <paramref name="field"/> when it is not a whole number.</summary>
    public static int? Number(string? value, string field) =>
        string.IsNullOrEmpty(value) ? null
        : int.TryParse(value, NumberStyles.None, CultureInfo.InvariantCulture, out var number) ? number
        : throw DomainException.InvalidValue(field);

    /// <summary>The sheets a role reads on both sides, by the single rule of the reading by role (<see cref="SheetRights.ByRole"/>).</summary>
    public static SheetsCompared SheetsOf(MemberRole role) => SheetRights.ByRole(role).SeesDraft ? SheetsCompared.Drafts : SheetsCompared.Validated;

    /// <summary>The viewer of a side: the role of the person, never the person (ADR 127, point 6), so that no draft he fills shows.</summary>
    public static MapViewer ViewerOf(MemberRole role) => new(Guid.Empty, role);
}

/// <summary>
/// One side of one request: the current state, or a milestone whose header is in the workspace loaded and whose content
/// is read beside it, then thawed once in memory for this request alone. Nothing of it outlives the request, and it is
/// never read by two threads: the queries read their sides one after the other.
/// </summary>
internal sealed class StateSide(StateRef state)
{
    private Milestone? header;
    private FrozenContent? content;

    public StateRef State => state;

    /// <summary>The content thawed for this request, null for the current state or before <see cref="WorkspaceOf"/>.</summary>
    public ThawedContent? Thawed { get; private set; }

    /// <summary>
    /// For a milestone: its header among the milestones of the project loaded (INTROUVABLE otherwise, a milestone of another
    /// project included), then its kept content (JALON_ILLISIBLE when its rows are gone). Nothing for the current state.
    /// </summary>
    public async Task ReadAsync(ProjectWorkspace current, MilestonePorts ports, CancellationToken cancellationToken)
    {
        if (state.MilestoneId is not { } milestoneId)
            return;
        header = MilestoneRules.Of(current).FirstOrDefault(milestone => milestone.Id == milestoneId && milestone.ProjectId == current.ProjectId)
            ?? throw DomainException.NotFound();
        content = await ports.Contents.ReadAsync(header.Id, cancellationToken) ?? throw MilestoneErrors.UnreadableOf(header.Id);
    }

    /// <summary>
    /// The workspace of this side: the current one, or the content of the milestone thawed against the mark of its header,
    /// by the person and at the time of the request, in the language of origin of the project; any refusal of the formats
    /// is JALON_ILLISIBLE.
    /// </summary>
    public ProjectWorkspace WorkspaceOf(ProjectWorkspace current, MilestonePorts ports, Guid userId)
    {
        if (header is null)
            return current;
        var mark = new ContentMark(header.ContentSha256, header.ContentBytes);
        var context = new OperationContext(userId, ports.Clock.UtcNow, current.Project.SourceLanguage, ports.Settings);
        var kept = content!;
        Thawed = MilestoneErrors.Readable(header.Id, () => ReadWhole(ports.Format.Thaw(kept, mark, context)));
        return Thawed.Workspace;
    }

    /// <summary>
    /// The content thawed, once every frozen text the comparison and the view read later is read here (the validated
    /// versions of the sheets, by the single reader of the core): a version that is not the JSON of a sheet fails inside
    /// the guard of the reading, never in the comparison.
    /// </summary>
    private static ThawedContent ReadWhole(ThawedContent thawed)
    {
        foreach (var version in thawed.Workspace.All<StepSheetVersion>())
            SheetJson.Thaw(version.ContentJson);
        return thawed;
    }

    public StateSideView ViewOf(ProjectWorkspace workspace, MemberRole role) =>
        new(header is null ? StateKind.Current : StateKind.Milestone, header is null ? null : MilestoneView.Of(header, role), workspace.Project.Code,
            workspace.Project.SourceLanguage);
}

/// <summary>
/// `GET /api/projects/{id}/comparison` (3.5, ADR 127 point 5, reader): the differences from one state to another, and the
/// gap of the indicators unless the request says `indicators=false`, both by the role of the person (the administrator as
/// facilitator), never a role the request chooses; each side `current` or a milestone of this project. The differences
/// are computed once, the indicators once on the same pair; the workspaces thawed are dropped with the request.
/// </summary>
[RequiresRole(MemberRole.Reader)]
public sealed class CompareStatesQuery(MilestonePorts ports, Guid projectId, string? before, string? after, string? indicators)
    : ProjectQuery<StateComparisonView>(AccessTarget.Project(projectId))
{
    public const string BeforeField = "before";
    public const string AfterField = "after";
    public const string IndicatorsField = "indicators";

    private StateSide? first;
    private StateSide? second;
    private bool withIndicators = true;

    /// <summary>Every group: the current side is compared whole, and the headers of the milestones are among them.</summary>
    public override WorkspaceContent Content => WorkspaceContent.All;

    /// <summary>The two states and the flag, in the order of the parameters (contract D, section 5), before anything is loaded.</summary>
    public override void CheckRequest()
    {
        first = new StateSide(StateRef.Parse(before, BeforeField));
        second = new StateSide(StateRef.Parse(after, AfterField));
        withIndicators = StateRequest.Flag(indicators, IndicatorsField, true);
    }

    /// <summary>The headers and contents of the milestones named, one side after the other.</summary>
    public override async Task ReadBesideAsync(ProjectWorkspace workspace, BesidePorts beside, CancellationToken cancellationToken)
    {
        ArgumentNullException.ThrowIfNull(workspace);
        await Sides.First.ReadAsync(workspace, ports, cancellationToken);
        await Sides.Second.ReadAsync(workspace, ports, cancellationToken);
    }

    public override StateComparisonView Read(ProjectWorkspace workspace, QueryContext context)
    {
        ArgumentNullException.ThrowIfNull(workspace);
        ArgumentNullException.ThrowIfNull(context);
        var (beforeSide, afterSide) = Sides;
        var beforeState = beforeSide.WorkspaceOf(workspace, ports, context.UserId);
        var afterState = afterSide.WorkspaceOf(workspace, ports, context.UserId);
        var role = context.Role;
        var difference = StateDifferences.Of(beforeState, afterState, role);
        var gaps = withIndicators ? StateDifferences.Indicators(beforeState, afterState, role) : null;
        // The pain points of both sides, always, from the two states already in memory (ADR 155, point 6).
        return new StateComparisonView(beforeSide.ViewOf(beforeState, role), afterSide.ViewOf(afterState, role), role, StateRequest.SheetsOf(role), difference, gaps)
        {
            BeforePainPoints = StatePainPoints.Of(beforeState),
            AfterPainPoints = StatePainPoints.Of(afterState),
        };
    }

    private (StateSide First, StateSide Second) Sides =>
        first is not null && second is not null ? (first, second) : throw new InvalidOperationException("The request is checked before it is read.");
}

/// <summary>
/// `GET /api/projects/{id}/comparison/map` (3.5, ADR 127 point 6, reader): the view of one map of one state, named by the
/// number of the step it details (the root map without one), read-only and seen by the role of the person alone, with the
/// comments of presentation of its steps and its flows on that side; INTROUVABLE when no map of that side is detailed by
/// that step. It computes no difference: changing the map shown costs one thawing, never a comparison.
/// </summary>
[RequiresRole(MemberRole.Reader)]
public sealed class StateMapQuery(MilestonePorts ports, Guid projectId, string? state, string? parentStep)
    : ProjectQuery<StateMapView>(AccessTarget.Project(projectId))
{
    public const string StateField = "state";
    public const string ParentStepField = "parent_step";

    private StateSide? side;
    private MapRef? reference;
    private Guid? currentMap;
    private IReadOnlyList<PresentationComment> stepLines = [];
    private IReadOnlyList<FlowPresentationComment> flowLines = [];

    public override WorkspaceContent Content => WorkspaceContent.All;

    public override bool ReadsMapView => true;

    public override void CheckRequest()
    {
        side = new StateSide(StateRef.Parse(state, StateField));
        reference = new MapRef(StateRequest.Number(parentStep, ParentStepField));
    }

    /// <summary>
    /// A milestone: its header and its content. The current state: its map resolved once, then the comments of its live
    /// steps and flows read beside them, as the comments of a map are read.
    /// </summary>
    public override async Task ReadBesideAsync(ProjectWorkspace workspace, BesidePorts beside, CancellationToken cancellationToken)
    {
        ArgumentNullException.ThrowIfNull(workspace);
        ArgumentNullException.ThrowIfNull(beside);
        var (shown, map) = Request;
        await shown.ReadAsync(workspace, ports, cancellationToken);
        if (!shown.State.IsCurrent)
            return;
        var mapId = MapOf(workspace, map);
        currentMap = mapId;
        var steps = workspace.StepsOf(mapId).Select(step => step.Id).ToList();
        var flows = workspace.FlowsOf(mapId).Select(flow => flow.Id).ToList();
        stepLines = steps.Count == 0 ? [] : await beside.Comments.OfStepsAsync(steps, cancellationToken);
        flowLines = flows.Count == 0 ? [] : await beside.FlowComments.OfFlowsAsync(flows, cancellationToken);
    }

    public override StateMapView Read(ProjectWorkspace workspace, QueryContext context)
    {
        ArgumentNullException.ThrowIfNull(workspace);
        ArgumentNullException.ThrowIfNull(context);
        var (shown, map) = Request;
        var state = shown.WorkspaceOf(workspace, ports, context.UserId);
        var mapId = currentMap ?? MapOf(state, map);
        var view = context.Views.Build(state, mapId, StateRequest.ViewerOf(context.Role)) with { Rights = new MapRightsView(false, context.Role) };
        if (shown.Thawed is { } thawed)
        {
            var steps = view.Steps.Select(step => step.Id).ToHashSet();
            var flows = view.Flows.Select(flow => flow.Id).ToHashSet();
            stepLines = [.. thawed.Comments.Where(line => steps.Contains(line.StepId))];
            flowLines = [.. thawed.FlowComments.Where(line => flows.Contains(line.FlowId))];
        }
        return new StateMapView(shown.ViewOf(state, context.Role), map, view, PresentationCommentView.Of(stepLines), FlowPresentationCommentView.Of(flowLines));
    }

    /// <summary>The map of a state that the reference names, by the index of the maps of that state built once; INTROUVABLE outside its scope.</summary>
    private static Guid MapOf(ProjectWorkspace state, MapRef map) => StateMaps.Of(state).MapOf(map)?.Id ?? throw DomainException.NotFound();

    private (StateSide Side, MapRef Map) Request =>
        side is not null && reference is not null ? (side, reference) : throw new InvalidOperationException("The request is checked before it is read.");
}
