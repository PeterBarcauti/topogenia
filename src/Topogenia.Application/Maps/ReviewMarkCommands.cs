// ReviewMarkCommands.cs
// The gestures that take off the mark « to check » (3.6, lot 13, cadrage 2.9): of a lane, of a step, of a flow, of a whole map at once; the one of a note is with the notes, under their rights.

using Topogenia.Application.Authorization;
using Topogenia.Application.Commands;
using Topogenia.Application.OperationLog;
using Topogenia.Application.Ports;
using Topogenia.Domain.Maps;
using Topogenia.Domain.Model;
using Topogenia.Domain.Values;
using Topogenia.Domain.Workspace;

namespace Topogenia.Application.Maps;

/// <summary>`DELETE /api/lanes/{id}/review-mark` with If-Match (new in 3.6, Facilitator): a mark already off changes nothing.</summary>
[RequiresRole(MemberRole.Facilitator)]
public sealed class ClearLaneReviewCommand(Guid laneId) : ProjectCommand<bool>(AccessTarget.Lane(laneId))
{
    public override string? LogKind => OperationKinds.ClearReview;

    public override Guid? MapOf(ProjectWorkspace workspace)
    {
        ArgumentNullException.ThrowIfNull(workspace);
        return workspace.LiveLane(Target.Id).MapId;
    }

    public override bool Execute(ProjectWorkspace workspace, OperationContext context) => ReviewMarks.ClearLane(workspace, Target.Id);

    /// <summary>The If-Match of the request on the lane.</summary>
    public static ClearLaneReviewCommand WithVersion(Guid laneId, int? version) =>
        new(laneId) { Versions = version is { } read ? [VersionCheck.Of<Lane>(Lane.KeyOf(laneId), read)] : [] };
}

/// <summary>`DELETE /api/steps/{id}/review-mark` with If-Match (new in 3.6, Facilitator): a mark already off changes nothing.</summary>
[RequiresRole(MemberRole.Facilitator)]
public sealed class ClearStepReviewCommand(Guid stepId) : ProjectCommand<bool>(AccessTarget.Step(stepId))
{
    public override string? LogKind => OperationKinds.ClearReview;

    public override Guid? MapOf(ProjectWorkspace workspace)
    {
        ArgumentNullException.ThrowIfNull(workspace);
        return workspace.LiveStep(Target.Id).MapId;
    }

    public override bool Execute(ProjectWorkspace workspace, OperationContext context) => ReviewMarks.ClearStep(workspace, Target.Id);

    /// <summary>The If-Match of the request on the step.</summary>
    public static ClearStepReviewCommand WithVersion(Guid stepId, int? version) =>
        new(stepId) { Versions = version is { } read ? [VersionCheck.Of<Step>(Step.KeyOf(stepId), read)] : [] };
}

/// <summary>`DELETE /api/flows/{id}/review-mark` with If-Match (new in 3.6, Facilitator): a mark already off changes nothing.</summary>
[RequiresRole(MemberRole.Facilitator)]
public sealed class ClearFlowReviewCommand(Guid flowId) : ProjectCommand<bool>(AccessTarget.Flow(flowId))
{
    public override string? LogKind => OperationKinds.ClearReview;

    public override Guid? MapOf(ProjectWorkspace workspace)
    {
        ArgumentNullException.ThrowIfNull(workspace);
        return workspace.LiveFlow(Target.Id).MapId;
    }

    public override bool Execute(ProjectWorkspace workspace, OperationContext context) => ReviewMarks.ClearFlow(workspace, Target.Id);

    /// <summary>The If-Match of the request on the flow.</summary>
    public static ClearFlowReviewCommand WithVersion(Guid flowId, int? version) =>
        new(flowId) { Versions = version is { } read ? [VersionCheck.Of<Flow>(Flow.KeyOf(flowId), read)] : [] };
}

/// <summary>
/// `DELETE /api/maps/{id}/review-marks` (new in 3.6, Facilitator): every mark of the map at once, its lanes, steps, flows
/// and notes, one operation taken back by one undo; the detailed maps below keep theirs. The number of marks taken off.
/// </summary>
[RequiresRole(MemberRole.Facilitator)]
public sealed class ClearMapReviewCommand(Guid mapId) : ProjectCommand<int>(AccessTarget.Map(mapId))
{
    public override string? LogKind => OperationKinds.ClearReview;

    public override Guid? MapOf(ProjectWorkspace workspace) => Target.Id;

    public override int Execute(ProjectWorkspace workspace, OperationContext context) => ReviewMarks.ClearMap(workspace, Role, Target.Id);
}
