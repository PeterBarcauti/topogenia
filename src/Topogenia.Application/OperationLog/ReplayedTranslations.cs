// ReplayedTranslations.cs
// The translations written since an operation, at its undo and at its redo: a translation leaves no entry in the operation log, so the text that changes back drops or marks them by the rule of the core, and they never refuse the replay.

using Topogenia.Domain.Model;
using Topogenia.Domain.Structure;
using Topogenia.Domain.Translations;
using Topogenia.Domain.Values;
using Topogenia.Domain.Workspace;

namespace Topogenia.Application.OperationLog;

/// <summary>A text of a record that takes translations: what they are keyed by, and the text itself.</summary>
public sealed record ReplayedText(TranslationObject Type, Guid Id, TranslationField Field, string? Text);

/// <summary>
/// The undo and the redo of an operation (<see cref="UndoReplay"/>) beside the translations written since. A translation is
/// not undoable and has no entry of its own (annex B 2.6-43): one written after a rename used to refuse the undo of that
/// rename (OPERATION_DEPASSEE, the stacks of the user cleared) when the operation had dropped or marked one in its
/// language, and to stay beside the text brought back, as if it were its own, when it had not. Here a text that the
/// replay changes back follows the rule of a text typed (<see cref="TranslationRules.DropAutomaticOnChange(ProjectWorkspace, OperationContext, TranslationObject, Guid, TranslationField, string?, string?)"/>):
/// an automatic translation is dropped, one typed by hand stays and is « to review ». Every other record is checked by the
/// core as before, and so are the translations of a flow that the operation gave another source: its label may be one of
/// them, exchanged for the language of that source, which is no new text. The names of tools, and their translations with
/// them, follow the sheets that cite them (<see cref="ReplayedTools"/>); an actor that is the name of its lane once the
/// operation is replayed follows the translations of that lane, as after any gesture (cadrage 2.5).
/// </summary>
public static class ReplayedTranslations
{
    /// <summary>
    /// Undoes an operation. A translation still as the operation left it is given back by the core. Of those changed since,
    /// one that the return of its text drops, or that says again by hand what a person had typed before, gives its place
    /// back to the translation the operation had found; any other typed by hand stays, « to review » when its text changes
    /// back, as it is when only a translation is undone.
    /// </summary>
    public static void Undo(ProjectWorkspace workspace, OperationContext context, ChangeSet forward)
    {
        ArgumentNullException.ThrowIfNull(workspace);
        ArgumentNullException.ThrowIfNull(forward);
        var replayed = ReplayedTools.ForUndo(workspace, forward);
        var translations = TranslationsOf(replayed).ToList();
        var left = translations.ToDictionary(change => change.Key, change => change.After as Translation);
        var present = left.Keys.ToDictionary(key => key, workspace.Find<Translation>);
        ChangeTexts(workspace, context, replayed, change => change.Before);
        foreach (var change in translations)
        {
            var now = present[change.Key];
            var dropped = now is not null && workspace.Find<Translation>(change.Key) is null;
            var saidAgain = now is { Source: TranslationSource.Manual } && change.Before is Translation { Source: TranslationSource.Manual } before
                && string.Equals(now.Text, before.Text, StringComparison.Ordinal);
            if (dropped || saidAgain || Same(now, left[change.Key]))
                Set(workspace, change.Key, left[change.Key]);
        }
        var moved = MovedFlows(replayed);
        UndoReplay.Undo(workspace, context,
            Without(replayed, translation => !moved.Contains(translation.ObjectId) && !Same(workspace.Find<Translation>(translation.Key), left[translation.Key])));
        ReplayedTools.FollowSheets(workspace, context, forward);
        FollowLanes(workspace, context, forward);
    }

    /// <summary>
    /// Redoes an undone operation. Each translation the undo changed comes back as it was before the undo, those written
    /// between the operation and its undo included, unless it changed again since the undo: it then follows its text. Those
    /// of a tool whose name a sheet wrote again since go to the tool that bears it now, never over one it has.
    /// </summary>
    public static void Redo(ProjectWorkspace workspace, OperationContext context, ChangeSet forward, ChangeSet undo)
    {
        ArgumentNullException.ThrowIfNull(workspace);
        ArgumentNullException.ThrowIfNull(forward);
        ArgumentNullException.ThrowIfNull(undo);
        var held = TranslationsOf(undo).Where(change => Same(workspace.Find<Translation>(change.Key), change.After as Translation)).ToList();
        var bearers = ReplayedTools.BringBack(workspace, undo);
        var replayed = ReplayedTools.ForRedo(workspace, forward);
        ChangeTexts(workspace, context, replayed, change => change.After);
        var moved = MovedFlows(replayed);
        UndoReplay.Redo(workspace, context, Without(replayed, translation => !moved.Contains(translation.ObjectId)),
            Without(ReplayedTools.WithoutTools(undo), translation => !moved.Contains(translation.ObjectId)));
        foreach (var change in held)
        {
            if (change.Before is Translation { ObjectType: TranslationObject.Tool } said)
                ReplayedTools.GiveBack(workspace, bearers, said);
            else
                Set(workspace, change.Key, change.Before as Translation);
        }
        ReplayedTools.FollowSheets(workspace, context, forward);
        FollowLanes(workspace, context, forward);
    }

    /// <summary>
    /// The texts of a record that take translations, one for each live field of its type, null for a field left empty; none
    /// for a record without such a text.
    /// </summary>
    public static IReadOnlyList<ReplayedText> TextsOf(IRecord? record) => record switch
    {
        Project project =>
        [
            new(TranslationObject.Project, project.Id, TranslationField.Name, project.Name),
            new(TranslationObject.Project, project.Id, TranslationField.Description, project.Description),
        ],
        ProcessMap map => [new(TranslationObject.Map, map.Id, TranslationField.Name, map.Name)],
        Lane lane => [new(TranslationObject.Lane, lane.Id, TranslationField.Name, lane.Name)],
        Step step => [new(TranslationObject.Step, step.Id, TranslationField.Label, step.Label)],
        Flow flow => [new(TranslationObject.Flow, flow.Id, TranslationField.Label, flow.Label)],
        MapSummary summary => [new(TranslationObject.Summary, summary.MapId, TranslationField.Label, summary.Text)],
        StepSheet sheet =>
        [
            new(TranslationObject.Sheet, sheet.Id, TranslationField.Actor, sheet.Actor),
            new(TranslationObject.Sheet, sheet.Id, TranslationField.Purpose, sheet.Purpose),
            new(TranslationObject.Sheet, sheet.Id, TranslationField.FreeText, sheet.FreeText),
        ],
        SheetOperation operation => [new(TranslationObject.Operation, operation.Id, TranslationField.Text, operation.Text)],
        Document document => [new(TranslationObject.Document, document.Id, TranslationField.Name, document.Name)],
        PainPoint point =>
        [
            new(TranslationObject.PainPoint, point.Id, TranslationField.Description, point.Description),
            new(TranslationObject.PainPoint, point.Id, TranslationField.Action, point.Action),
        ],
        MapNote note => [new(TranslationObject.Note, note.Id, TranslationField.Text, note.Text)],
        ProjectTool tool => [new(TranslationObject.Tool, tool.Id, TranslationField.Name, tool.Name)],
        _ => [],
    };

    /// <summary>The rule of a text that changes, on each text present that the replay is about to give another value.</summary>
    private static void ChangeTexts(ProjectWorkspace workspace, OperationContext context, ChangeSet changes, Func<RecordChange, IRecord?> next)
    {
        var moved = MovedFlows(changes);
        foreach (var change in changes.Changes.Where(change => change.Kind == ChangeKind.Modified && !(change.After is Flow flow && moved.Contains(flow.Id))))
        {
            var after = TextsOf(next(change));
            if (after.Count == 0)
                continue;
            foreach (var (now, then) in TextsOf(workspace.FindAny(change.Key)).Zip(after))
                TranslationRules.DropAutomaticOnChange(workspace, context, now.Type, now.Id, now.Field, now.Text, then.Text);
        }
    }

    /// <summary>
    /// After the replay of an operation that may have changed which actors are the name of their lane, or what that lane
    /// says: they take its translations as they are now. A lane translated, or a sheet written, since the operation is in
    /// none of its changes, and such an actor is translated nowhere else than on its lane.
    /// </summary>
    private static void FollowLanes(ProjectWorkspace workspace, OperationContext context, ChangeSet forward)
    {
        if (forward.Changes.Any(change => !Equals(FollowedBy(change.Before), FollowedBy(change.After))))
            TranslationRules.FollowEveryLane(workspace, context);
    }

    /// <summary>What a record says of an actor that follows a lane: the name and the translations of the lane, the lane of a step, the actor; null for any other.</summary>
    private static object? FollowedBy(IRecord? record) => record switch
    {
        Lane lane => lane.Name,
        Step step => step.LaneId,
        StepSheet sheet => sheet.Actor,
        Translation { ObjectType: TranslationObject.Lane } name => (name.Text, name.Source, name.Stale),
        _ => null,
    };

    /// <summary>The flows an operation gave another source step.</summary>
    private static HashSet<Guid> MovedFlows(ChangeSet changes) =>
        [.. changes.Changes.Where(change => change.Before is Flow before && change.After is Flow after && before.SourceStepId != after.SourceStepId).Select(change => ((Flow)change.After!).Id)];

    private static IEnumerable<RecordChange> TranslationsOf(ChangeSet changes) => changes.Changes.Where(change => (change.After ?? change.Before) is Translation);

    /// <summary>The same content, the version and the audit aside, as the core compares them (AR-81).</summary>
    private static bool Same(Translation? present, Translation? left) =>
        present is null || left is null ? present is null && left is null
            : present == left with { Version = present.Version, UpdatedAt = present.UpdatedAt, UpdatedBy = present.UpdatedBy };

    private static void Set(ProjectWorkspace workspace, RecordKey key, Translation? state)
    {
        if (state is not null)
            workspace.Put(state);
        else if (workspace.Find<Translation>(key) is { } present)
            workspace.Remove(present);
    }

    /// <summary>A change set without the changes of translations chosen.</summary>
    private static ChangeSet Without(ChangeSet changes, Func<Translation, bool> leftOut) =>
        new([.. changes.Changes.Where(change => (change.After ?? change.Before) is not Translation translation || !leftOut(translation))]);
}
