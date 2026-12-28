// FreedRecordWritingTests.cs
// A record that takes the place of an object created by its operation, then is deleted by it: the first save frees its slot and names nothing the second one creates (ADR 030), on a flow that goes down a level and on a note carried to a new flow.

using Topogenia.Domain.Errors;
using Topogenia.Domain.Flows;
using Topogenia.Domain.Model;
using Topogenia.Domain.Notes;
using Topogenia.Domain.Selection;
using Topogenia.Domain.Structure;
using Topogenia.Domain.Values;
using Topogenia.Domain.Workspace;
using Topogenia.Persistence.Tests.Infrastructure;
using Topogenia.Persistence.Writing;

namespace Topogenia.Persistence.Tests.Writing;

public sealed class FreedRecordWritingTests(MigratedDatabases databases) : IClassFixture<MigratedDatabases>
{
    private async Task<(StoreScenario Scenario, Guid[] Steps)> LinkedAsync(EngineKind kind)
    {
        var scenario = await StoreScenario.CreateAsync(await databases.OfAsync(kind));
        return (scenario, await scenario.LinkedStepsAsync(3));
    }

    private static Flow Between(ProjectWorkspace workspace, Guid source, Guid target) =>
        workspace.All<Flow>().Single(flow => flow.DeletedAt is null && flow.SourceStepId == source && flow.TargetStepId == target);

    /// <summary>What an operation left is stored; undone, the project is as before; done again, it is as the operation left it.</summary>
    private static async Task<ProjectWorkspace> AssertStoredUndoneAndRedoneAsync(StoreScenario scenario, Outcome done)
    {
        var stored = await scenario.AssertStoredAsync(done);
        var undone = await scenario.RunAsync((workspace, context) => UndoReplay.Undo(workspace, context, done.Changes));
        await scenario.AssertStoredAsync(undone);
        var redone = await scenario.RunAsync((workspace, context) => UndoReplay.Redo(workspace, context, done.Changes, undone.Changes));
        await scenario.AssertStoredAsync(redone);
        return stored;
    }

    [Theory]
    [MemberData(nameof(Engines.All), MemberType = typeof(Engines))]
    public async Task A_flow_that_goes_down_with_its_steps_and_is_deleted_by_the_same_operation_is_written(EngineKind kind)
    {
        var (scenario, steps) = await LinkedAsync(kind);
        var before = Between(await scenario.LoadAsync(), steps[0], steps[1]);

        var done = await scenario.RunAsync((workspace, context) =>
        {
            GroupIntoSubMap.Group(workspace, context, workspace.RootMap.Id, new GroupRequest([steps[0], steps[1]], "Prepare"));
            FlowRules.Delete(workspace, context, before.Id);
        });

        var flow = (await AssertStoredUndoneAndRedoneAsync(scenario, done)).Flow(before.Id)!;
        Assert.NotNull(flow.DeletedAt);
        Assert.NotEqual(before.MapId, flow.MapId);
        // Freed on the map it leaves, then put on its own: one version more, as any record changed once.
        var freed = Assert.IsType<Flow>(WritePlan.Of(done.Changes).First.Single(write => write.Record is Flow item && item.Id == before.Id).To);
        Assert.Equal((before.MapId, flow.DeletedAt, before.Version + 1), (freed.MapId, freed.DeletedAt, freed.Version));
        Assert.Equal(before.Version + 1, flow.Version);
    }

    [Theory]
    [MemberData(nameof(Engines.All), MemberType = typeof(Engines))]
    public async Task A_flow_cut_by_the_second_of_two_levels_made_by_the_same_operation_is_written(EngineKind kind)
    {
        var (scenario, steps) = await LinkedAsync(kind);

        var done = await scenario.RunAsync((workspace, context) =>
        {
            var first = GroupIntoSubMap.Group(workspace, context, workspace.RootMap.Id, new GroupRequest([steps[0], steps[1]], "Prepare"));
            GroupIntoSubMap.Group(workspace, context, first.Ids[0], new GroupRequest([steps[1]], "Sort"));
        });

        var stored = await AssertStoredUndoneAndRedoneAsync(scenario, done);
        Assert.Equal(2, stored.ParentSteps(stored.LiveStep(steps[1]).MapId).Count);
    }

    [Theory]
    [MemberData(nameof(Engines.All), MemberType = typeof(Engines))]
    public async Task A_note_carried_to_a_flow_created_and_deleted_by_the_same_operation_is_written(EngineKind kind)
    {
        var (scenario, steps) = await LinkedAsync(kind);
        var note = Guid.Empty;
        await scenario.RunAsync((workspace, context) =>
            note = NoteOperations.Create(workspace, context, MemberRole.Facilitator, new CreateNoteRequest(null, null, Between(workspace, steps[1], steps[2]).Id, "Late")).Id);

        var done = await scenario.RunAsync((workspace, context) =>
        {
            var macro = GroupIntoSubMap.Group(workspace, context, workspace.RootMap.Id, new GroupRequest([steps[0], steps[1]], "Prepare")).StepId!.Value;
            FlowRules.Delete(workspace, context, Between(workspace, macro, steps[2]).Id);
        });

        var stored = await AssertStoredUndoneAndRedoneAsync(scenario, done);
        var carried = stored.All<MapNote>().Single(item => item.Id == note);
        Assert.NotNull(carried.DeletedAt);
        Assert.NotNull(stored.Flow(carried.FlowId!.Value)!.DeletedAt);
    }

    [Theory]
    [MemberData(nameof(Engines.All), MemberType = typeof(Engines))]
    public async Task A_flow_changed_since_the_reading_still_refuses_the_operation_that_takes_it_down_and_deletes_it(EngineKind kind)
    {
        var (scenario, steps) = await LinkedAsync(kind);
        var flow = Between(await scenario.LoadAsync(), steps[0], steps[1]).Id;
        var stale = await scenario.PrepareAsync((workspace, context) =>
        {
            GroupIntoSubMap.Group(workspace, context, workspace.RootMap.Id, new GroupRequest([steps[0], steps[1]], "Prepare"));
            FlowRules.Delete(workspace, context, flow);
        });
        var changed = await scenario.RunAsync((workspace, context) => FlowRules.Relabel(workspace, context, new RelabelFlowRequest(flow, "ok")), scenario.Other);

        var refusal = await Assert.ThrowsAsync<DomainException>(() => scenario.WriteAsync(stale.Changes, locked: true));

        Assert.Equal(ErrorCodes.VersionConflict, refusal.Code);
        await scenario.AssertStoredAsync(changed);
    }
}
