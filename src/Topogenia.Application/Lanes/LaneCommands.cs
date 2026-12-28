// LaneCommands.cs
// The commands of the lanes: add, update, reorder, delete (annex A 1 couloirs, A 2.3), rows inserted or taken out (3.1, ADR 096), each a call of the domain.

using Topogenia.Application.Authorization;
using Topogenia.Application.Commands;
using Topogenia.Application.OperationLog;
using Topogenia.Application.Ports;
using Topogenia.Domain.Lanes;
using Topogenia.Domain.Model;
using Topogenia.Domain.Values;
using Topogenia.Domain.Workspace;

namespace Topogenia.Application.Lanes;

/// <summary>`POST /api/maps/{id}/lanes` (1.x `POST /api/cartes/{id}/couloirs`, Animateur).</summary>
[RequiresRole(MemberRole.Facilitator)]
public sealed class AddLaneCommand(AddLaneRequest request) : ProjectCommand<LaneResult>(AccessTarget.Map(request.MapId))
{
    /// <summary>The actor of a lane must be a member of the project (A-2.3).</summary>
    public override WorkspaceContent Content => WorkspaceContent.Members;

    public override string? LogKind => OperationKinds.CreateLane;

    public override Guid? MapOf(ProjectWorkspace workspace) => Target.Id;

    public override LaneResult Execute(ProjectWorkspace workspace, OperationContext context) => LaneOperations.Add(workspace, context, request);
}

/// <summary>`PATCH /api/lanes/{id}` with If-Match (1.x `PATCH /api/couloirs/{id}`, Animateur).</summary>
[RequiresRole(MemberRole.Facilitator)]
public sealed class UpdateLaneCommand(UpdateLaneRequest request) : ProjectCommand<LaneResult>(AccessTarget.Lane(request.LaneId))
{
    /// <summary>The actor must be a member; the actor of a sheet that is the name of the lane follows its translations (lot 13, cadrage 2.5).</summary>
    public override WorkspaceContent Content => WorkspaceContent.Members | WorkspaceContent.Sheets | WorkspaceContent.Translations;

    public override string? LogKind => OperationKinds.UpdateLane;

    public override Guid? MapOf(ProjectWorkspace workspace) => workspace.LiveLane(Target.Id).MapId;

    public override LaneResult Execute(ProjectWorkspace workspace, OperationContext context) => LaneOperations.Update(workspace, context, request);

    /// <summary>The If-Match of the request on the lane.</summary>
    public static UpdateLaneCommand WithVersion(UpdateLaneRequest request, int? version) =>
        new(request) { Versions = version is { } read ? [VersionCheck.Of<Lane>(Lane.KeyOf(request.LaneId), read)] : [] };
}

/// <summary>`PUT /api/maps/{id}/lane-order`: the complete list of the lanes of the map (1.x `ordre-couloirs`, Animateur).</summary>
[RequiresRole(MemberRole.Facilitator)]
public sealed class ReorderLanesCommand(Guid mapId, IReadOnlyList<Guid>? order) : ProjectCommand<IReadOnlyList<Guid>>(AccessTarget.Map(mapId))
{
    public override string? LogKind => OperationKinds.LaneOrder;

    public override Guid? MapOf(ProjectWorkspace workspace) => Target.Id;

    public override IReadOnlyList<Guid> Execute(ProjectWorkspace workspace, OperationContext context)
    {
        LaneOperations.Reorder(workspace, Target.Id, order);
        return workspace.LanesOf(Target.Id).Select(lane => lane.Id).ToList();
    }
}

/// <summary>
/// `POST /api/lanes/{id}/rows` (3.1, lot G, ADR 096, Animateur): empty rows inserted at a row of the lane, its steps and
/// the passages along its rows from there gone down, one operation `inserer_rangees`, undone by one undo.
/// </summary>
[RequiresRole(MemberRole.Facilitator)]
public sealed class InsertRowsCommand(InsertRowsRequest request) : ProjectCommand<IReadOnlyList<Guid>>(AccessTarget.Lane(request.LaneId))
{
    public override string? LogKind => OperationKinds.InsertRows;

    public override Guid? MapOf(ProjectWorkspace workspace) => workspace.LiveLane(Target.Id).MapId;

    public override IReadOnlyList<Guid> Execute(ProjectWorkspace workspace, OperationContext context) => LaneRows.Insert(workspace, request);
}

/// <summary>
/// `DELETE /api/lanes/{id}/rows/{row}` (3.1, lot G, ADR 096, Animateur): an empty row of the lane taken out, what is under
/// it gone up, one operation `retirer_rangee`; RANGEE_NON_VIDE when a step or a passage is on it.
/// </summary>
[RequiresRole(MemberRole.Facilitator)]
public sealed class RemoveRowCommand(RemoveRowRequest request) : ProjectCommand<IReadOnlyList<Guid>>(AccessTarget.Lane(request.LaneId))
{
    public override string? LogKind => OperationKinds.RemoveRow;

    public override Guid? MapOf(ProjectWorkspace workspace) => workspace.LiveLane(Target.Id).MapId;

    public override IReadOnlyList<Guid> Execute(ProjectWorkspace workspace, OperationContext context) => LaneRows.Remove(workspace, request);
}

/// <summary>`DELETE /api/lanes/{id}?steps=move|delete&amp;to=` with If-Match (1.x `DELETE /api/couloirs/{id}`, Animateur).</summary>
[RequiresRole(MemberRole.Facilitator)]
public sealed class DeleteLaneCommand(DeleteLaneRequest request) : ProjectCommand<Guid>(AccessTarget.Lane(request.LaneId))
{
    /// <summary>The steps deleted with the lane take their sheets, documents and sub-maps with them.</summary>
    public override WorkspaceContent Content => WorkspaceContent.All;

    public override string? LogKind => OperationKinds.Delete;

    public override Guid? MapOf(ProjectWorkspace workspace) => workspace.LiveLane(Target.Id).MapId;

    public override Guid Execute(ProjectWorkspace workspace, OperationContext context)
    {
        LaneOperations.Delete(workspace, context, request);
        return request.LaneId;
    }

    /// <summary>The If-Match of the request on the deleted lane (spec 5.3, ADR 045 revised).</summary>
    public static DeleteLaneCommand WithVersion(DeleteLaneRequest request, int? version) =>
        new(request) { Versions = version is { } read ? [VersionCheck.Of<Lane>(Lane.KeyOf(request.LaneId), read)] : [] };
}
