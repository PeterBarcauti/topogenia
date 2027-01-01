// ProposalTrial.cs
// What the application of a proposal will do to the map open, for its preview: the application itself played on the workspace the preview has read alone and never saves, so that a refusal is given before « Appliquer »; the roles it changes, what goes with a step or a flow removed, the sheets it leaves aside.

using Topogenia.Application.Presentation;
using Topogenia.Domain.Model;
using Topogenia.Domain.Proposals;
using Topogenia.Domain.Raci;
using Topogenia.Domain.Sheets;
using Topogenia.Domain.Values;
using Topogenia.Domain.Workspace;

namespace Topogenia.Application.Assistant;

/// <summary>
/// The plan of the core completed by a trial of the application. The core compares the state wanted with the map without its
/// guards (an open frame, a detail that holds only a note, the last column): the trial meets them all, by their own code, and
/// its refusal is the one of the preview.
/// </summary>
public static class ProposalTrial
{
    /// <summary>The field of a step whose roles change, or go with it.</summary>
    public const string RolesField = "raci";

    /// <summary>The field of a step whose sheet goes with it or, on a line of a step kept, stays in the place of the one proposed.</summary>
    public const string SheetField = "sheet";

    /// <summary>The field of a step or a flow removed whose notes go with it.</summary>
    public const string NotesField = "note";

    /// <summary>The field of a step removed whose images go with it (3.7, lot A, cadrage R7): those linked to it, to the trash in its batch.</summary>
    public const string AttachmentsField = "attachment";

    private const string StepKind = "step";
    private const string FlowKind = "flow";

    /// <summary>
    /// The plan of a proposal that is no translation, <paramref name="comments"/> being the comments of presentation of the
    /// project. The workspace is changed by the trial: it must be the one of a read, dropped with it. A proposal for a new
    /// project is told as the core plans it: nothing of it is applied here.
    /// </summary>
    public static ProposalPlanResult Plan(ProjectWorkspace workspace, Guid mapId, DesiredMap desired, ProposedRoles roles, ProposedCommentLines comments,
        LanguageSettings languages, Guid userId)
    {
        ArgumentNullException.ThrowIfNull(workspace);
        ArgumentNullException.ThrowIfNull(roles);
        ArgumentNullException.ThrowIfNull(comments);
        var plan = ProposalPlan.Of(workspace, mapId, desired, languages);
        if (plan.Mode != ProposalMode.InPlace)
            return plan;
        // Everything read on the map as it is comes before the trial.
        var commented = comments.Steps.Select(line => line.StepId).Concat(comments.Flows.Select(line => line.FlowId)).ToHashSet();
        var changes = plan.Changes.Select(change => change is { Action: PlanAction.Removed, Id: { } id } ? change with { Fields = GoneWith(workspace, change.Kind, id, commented) } : change).ToList();
        var leftAside = SheetsLeftAside(workspace, desired).ToHashSet();
        var before = RolesShown(workspace);
        var notes = workspace.All<MapNote>().Where(note => note.DeletedAt is null).ToLookup(note => note.StepId ?? note.FlowId);
        var context = new OperationContext(userId, DateTime.UnixEpoch, workspace.Project.SourceLanguage, AppSettings.Default);
        ProposalPlan.Apply(workspace, context, mapId, desired, languages);
        roles.Set(workspace, context, mapId, desired);
        var after = RolesShown(workspace);
        return plan with { Changes = [.. changes.Select(change => WithNotesGone(workspace, change, notes[change.Id])).SelectMany(change => Told(change, leftAside, before, after))] };
    }

    /// <summary>
    /// A removal without the field of the notes when the trial left on the map all those it had (<paramref name="notes"/>): the
    /// core passes the notes of a flow it cuts to the one it draws in its place.
    /// </summary>
    private static PlannedChange WithNotesGone(ProjectWorkspace workspace, PlannedChange change, IEnumerable<MapNote> notes) =>
        change.Action == PlanAction.Removed && notes.All(note => workspace.Find<MapNote>(note.Key) is { DeletedAt: null })
            ? change with { Fields = [.. change.Fields.Where(field => field != NotesField)] } : change;

    /// <summary>A change with the field of the roles when they are no longer the same, then the line of the sheet its step keeps.</summary>
    private static IEnumerable<PlannedChange> Told(PlannedChange change, HashSet<Guid> leftAside, ILookup<Guid, ShownRole> before, ILookup<Guid, ShownRole> after)
    {
        if (change is not { Kind: StepKind, Id: { } id } || change.Action == PlanAction.Removed)
            return [change];
        var told = AreSame([.. before[id]], [.. after[id]]) ? change : change with { Action = PlanAction.Changed, Fields = [.. change.Fields, RolesField] };
        return leftAside.Contains(id) ? [told, change with { Action = PlanAction.Kept, Fields = [SheetField] }] : [told];
    }

    /// <summary>What leaves the map with a step or a flow removed; an undo brings it all back.</summary>
    private static List<string> GoneWith(ProjectWorkspace workspace, string kind, Guid id, HashSet<Guid> commented)
    {
        var fields = new List<string>();
        if (kind == StepKind && workspace.Step(id) is { } step && RaciRules.RolesOf(workspace, id).Any(raci => RaciRules.IsVisible(workspace, step, raci)))
            fields.Add(RolesField);
        if (kind == StepKind && SheetQueries.HasSheet(workspace, id))
            fields.Add(SheetField);
        if ((kind == StepKind && workspace.NotesOfStep(id).Count > 0) || (kind == FlowKind && workspace.NotesOfFlow(id).Count > 0))
            fields.Add(NotesField);
        if (kind == StepKind && workspace.AttachmentsOfStep(id).Count > 0)
            fields.Add(AttachmentsField);
        if (commented.Contains(id))
            fields.Add(kind == StepKind ? PresentationCommentRules.ObjectType : FlowPresentationCommentRules.ObjectType);
        return fields;
    }

    /// <summary>A role as the matrix of the map of its step shows it.</summary>
    private sealed record ShownRole(Guid MapId, Lane Lane, RaciRole Role);

    private static ILookup<Guid, ShownRole> RolesShown(ProjectWorkspace workspace) =>
        workspace.All<StepRaci>().Where(raci => workspace.Step(raci.StepId) is { } step && RaciRules.IsVisible(workspace, step, raci))
            .ToLookup(raci => raci.StepId, raci => new ShownRole(workspace.Step(raci.StepId)!.MapId, workspace.Lane(raci.LaneId)!, raci.Role));

    /// <summary>The same letters on the same lanes: by their name for a step taken down a level, whose lanes are copied under it.</summary>
    private static bool AreSame(List<ShownRole> before, List<ShownRole> after) =>
        before.Count == after.Count && before.All(role => after.Any(other => other.Role == role.Role
            && (other.MapId == role.MapId ? other.Lane.Id == role.Lane.Id : RaciRules.SameLaneName(other.Lane.Name, role.Lane.Name))));

    /// <summary>The steps of the map and of its details that have a sheet (ADR 082: it stays) and to which the proposal gives something else.</summary>
    private static IEnumerable<Guid> SheetsLeftAside(ProjectWorkspace workspace, DesiredMap desired)
    {
        var steps = workspace.All<Step>().Where(step => step.DeletedAt is null).ToDictionary(step => step.Code, step => step.Id, StringComparer.Ordinal);
        return StepsOf(desired).Where(wanted => wanted.Sheet is { } sheet && steps.TryGetValue(wanted.Id, out var id) && SheetQueries.HasSheet(workspace, id) && Differs(workspace, id, sheet))
            .Select(wanted => steps[wanted.Id]);
    }

    private static IEnumerable<DesiredStep> StepsOf(DesiredMap map) =>
        map.Steps.SelectMany(step => step.SubMap is { } sub ? StepsOf(sub).Prepend(step) : [step]);

    /// <summary>
    /// The sheet proposed gives a rubric, a document or a use the step does not have. What it leaves out is no difference: a
    /// proposal never clears an entry.
    /// </summary>
    private static bool Differs(ProjectWorkspace workspace, Guid stepId, DesiredSheet wanted)
    {
        var saved = SheetQueries.SheetOf(workspace, stepId) is { } sheet ? SheetQueries.DraftOf(workspace, sheet) : SheetContent.Empty;
        var given = SheetContentReader.Read(wanted.Input);
        if (given.Differences(saved).Intersect(given.Differences(SheetContent.Empty)).Any())
            return true;
        var documents = workspace.All<Document>().Where(document => document.StepId == stepId).Select(document => (Codes.Of(document.Direction), document.Name)).ToHashSet();
        return wanted.Outputs.Concat(wanted.Inputs).Any(document => !documents.Contains((document.Input.Direction!, TextRules.Clean(document.Input.Name)!)))
            || wanted.Uses.Count > workspace.All<DocumentUse>().Count(use => use.StepId == stepId);
    }
}
