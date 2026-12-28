// MarkedCuts.cs
// A step inserted on a flow marked « to check »: the half of the flow that keeps its label keeps its mark.

using Topogenia.Domain.Steps;
using Topogenia.Domain.Workspace;

namespace Topogenia.Application.Steps;

/// <summary>
/// The insertions of a step (<see cref="StepInsertion"/>) with the mark « to check » of the flow they cut. The half from
/// the origin to the new step takes the label of the flow cut, its share, its translations and its notes; the mark, which
/// asks to check that label, goes with them, as it does for a flow cut by a block set down again on the same map (ADR 161,
/// point 5). The other half is born without a label: it has nothing to check. The flow cut keeps its own mark in the batch
/// of the operation, which one undo gives back.
/// </summary>
internal static class MarkedCuts
{
    /// <summary>A step inserted next to another one (<see cref="StepInsertion.Insert"/>).</summary>
    public static StepResult Insert(ProjectWorkspace workspace, OperationContext context, InsertStepRequest request) =>
        KeepingMark(workspace, workspace.LiveStep(request.StepId).MapId, () => StepInsertion.Insert(workspace, context, request));

    /// <summary>A step inserted on a flow (<see cref="StepInsertion.InsertOnFlow"/>).</summary>
    public static StepResult InsertOnFlow(ProjectWorkspace workspace, OperationContext context, InsertOnFlowRequest request) =>
        KeepingMark(workspace, request.MapId, () => StepInsertion.InsertOnFlow(workspace, context, request));

    private static StepResult KeepingMark(ProjectWorkspace workspace, Guid mapId, Func<StepResult> insert)
    {
        var marked = workspace.FlowsOf(mapId).Where(flow => flow.NeedsReview).ToList();
        var created = insert();
        // At most one flow is cut: its first half goes from the same origin to the new step.
        if (marked.FirstOrDefault(flow => workspace.Flow(flow.Id) is not { DeletedAt: null }) is { } cut
            && workspace.FlowsOf(mapId).FirstOrDefault(flow => flow.SourceStepId == cut.SourceStepId && flow.TargetStepId == created.Id) is { } half)
            workspace.Put(half with { NeedsReview = true });
        return created;
    }
}
