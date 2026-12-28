// ProposalRoles.cs
// The roles of the RACI of a proposal of the assistant on the map open, read beside the state wanted that the core compares and applies: those of the steps taken down a level follow, those given are set, by the rules of the domain once the core has applied the rest, in the same operation.

using System.Collections.ObjectModel;
using Topogenia.Domain.Model;
using Topogenia.Domain.Proposals;
using Topogenia.Domain.Raci;
using Topogenia.Domain.Structure;
using Topogenia.Domain.Values;
using Topogenia.Domain.Workspace;

namespace Topogenia.Application.Assistant;

/// <summary>A proposal read: the state wanted of the map, and the roles of its steps, which that state does not carry.</summary>
public sealed record ProposedMap(DesiredMap Map, ProposedRoles Roles);

/// <summary>
/// The roles of the steps of a proposal, by the identifier of the step then the one of the lane: the letters the file gives,
/// each identifier once in the file, and its reader checked them (a lane of the same map, not the one of the step, a step
/// with content, one approver). A role the proposal leaves out stays, as its other entries: a proposal never clears one.
/// </summary>
public sealed record ProposedRoles(IReadOnlyDictionary<string, IReadOnlyDictionary<string, string>> ByStep)
{
    public static ProposedRoles None { get; } = new(ReadOnlyDictionary<string, IReadOnlyDictionary<string, string>>.Empty);

    /// <summary>
    /// Sets the roles on the map the core has just applied the proposal to, in the same operation: first those of the steps
    /// taken down a level follow to the lanes of the detail, by the rule of the domain (<see cref="RaciRules.FollowToMap"/>),
    /// which the core runs before it makes the lanes that hold no step; then those the proposal gives, which win, by the rule of
    /// the matrix (<see cref="RaciRules.SetRole"/>). Every letter of the RACI is taken, whatever the setting offers, as at the
    /// opening of a file (decision of the owner of the product, 16/11/2026). A role already held writes nothing.
    /// </summary>
    public void Set(ProjectWorkspace workspace, OperationContext context, Guid mapId, DesiredMap desired)
    {
        ArgumentNullException.ThrowIfNull(workspace);
        ArgumentNullException.ThrowIfNull(context);
        ArgumentNullException.ThrowIfNull(desired);
        var stayed = workspace.All<Step>().Where(step => step.DeletedAt is null && step.OriginOperationId != context.OperationId).ToList();
        // The detail of a step the operation created is new: a step that was there before came down to it.
        RaciRules.FollowToMap(workspace, stayed.Where(step => workspace.Map(step.MapId)?.ParentStepId is { } parent
            && workspace.Step(parent)?.OriginOperationId == context.OperationId).Select(step => step.Id));
        if (ByStep.Count == 0)
            return;
        var kept = stayed.ToDictionary(step => step.Code, step => step.Id, StringComparer.Ordinal);
        var everyLetter = new OperationContext(context.ActorId, context.Now, context.Language, context.Settings with { RaciLetters = RaciRules.KnownLetters });
        SetOn(new Applied(workspace, everyLetter, context.OperationId, kept), mapId, desired);
    }

    /// <summary>The project after the core applied the proposal: the operation, and the steps it did not create by code.</summary>
    private sealed record Applied(ProjectWorkspace Workspace, OperationContext Context, Guid OperationId, Dictionary<string, Guid> Kept);

    private IReadOnlyDictionary<string, string> Of(DesiredStep step) => ByStep.GetValueOrDefault(step.Id, ReadOnlyDictionary<string, string>.Empty);

    /// <summary>The roles of one map, then those of its details. The core puts the lanes of a proposal first, in their order.</summary>
    private void SetOn(Applied applied, Guid mapId, DesiredMap map)
    {
        var workspace = applied.Workspace;
        var lanes = map.Lanes.Zip(workspace.LanesOf(mapId)).ToDictionary(pair => pair.First.Id, pair => pair.Second.Id, StringComparer.Ordinal);
        var created = Created(applied, mapId, map, lanes);
        foreach (var wanted in map.Steps)
        {
            var stepId = applied.Kept.TryGetValue(wanted.Id, out var kept) ? kept : created[wanted.Id];
            // The approver last: a role that takes the place of the approval is set before the approval moves.
            foreach (var (lane, letter) in Of(wanted).OrderBy(role => role.Value == Codes.Of(RaciRole.A)))
            {
                var held = workspace.Find<StepRaci>(StepRaci.KeyOf(stepId, lanes[lane]));
                if (held is null || Codes.Of(held.Role) != letter)
                    RaciRules.SetRole(workspace, applied.Context, new SetRaciRequest(stepId, lanes[lane], letter));
            }
            if (wanted.SubMap is { } sub)
                SetOn(applied, workspace.SubMapOf(stepId)!.Id, sub);
        }
    }

    /// <summary>
    /// The steps the operation created on a map, by their identifier in the proposal. The core creates them in the order of
    /// the proposal, first those that take steps down a level, and their codes follow that order; their cell alone would not
    /// tell them, since a detailed step kept may have pushed them. A pair that differs by its label, lane, row or type is never
    /// taken: the whole proposal is refused rather than a role set on another step.
    /// </summary>
    private static Dictionary<string, Guid> Created(Applied applied, Guid mapId, DesiredMap map, Dictionary<string, Guid> lanes)
    {
        var wanted = map.Steps.Where(step => !applied.Kept.ContainsKey(step.Id)).OrderBy(step => !TakesDown(applied, step)).ToList();
        var created = applied.Workspace.StepsOf(mapId).Where(step => step.OriginOperationId == applied.OperationId)
            .OrderBy(step => step.Code.Length).ThenBy(step => step.Code, StringComparer.Ordinal).ToList();
        if (wanted.Count != created.Count || !wanted.Zip(created).All(pair => IsMadeFrom(pair.Second, pair.First, lanes)))
            throw new InvalidOperationException("The steps created by the proposal are not those it describes.");
        return wanted.Zip(created).ToDictionary(pair => pair.First.Id, pair => pair.Second.Id, StringComparer.Ordinal);
    }

    private static bool IsMadeFrom(Step created, DesiredStep wanted, Dictionary<string, Guid> lanes) =>
        created.Label == TextRules.Required(wanted.Label, "label", StructureEdits.StepLabelMax) && created.LaneId == lanes[wanted.LaneId]
        && created.Row == wanted.Row && created.StepType == wanted.Type;

    /// <summary>A step of the scope goes down under this new step, at any depth.</summary>
    private static bool TakesDown(Applied applied, DesiredStep step) =>
        step.SubMap is { } sub && sub.Steps.Any(inside => applied.Kept.ContainsKey(inside.Id) || TakesDown(applied, inside));
}
