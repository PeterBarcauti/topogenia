// SparedLaneBatchPurgeTests.cs
// The batch of the lane of a lifted step, spared in the database while the frame of the lift is open and purged once it is finished; a frame reopened between the plan and the write refuses the pass (consigne 2.28, P0-C5, FT14).

using Topogenia.Domain.Dissolutions;
using Topogenia.Domain.Documents;
using Topogenia.Domain.Errors;
using Topogenia.Domain.Lanes;
using Topogenia.Domain.Model;
using Topogenia.Domain.Selection;
using Topogenia.Domain.Steps;
using Topogenia.Domain.SubMaps;
using Topogenia.Domain.Trash;
using Topogenia.Domain.Workspace;
using Topogenia.Persistence.Tests.Infrastructure;

namespace Topogenia.Persistence.Tests.Purge;

/// <summary>
/// A live project built by the operations of the domain: the step Traiter, alone on the lane Logistique, produces the
/// document Bordereau and is detailed by Preparer on a lane of its own; its detail is dissolved (open frame: Bordereau
/// is its remainder, Preparer lands on a lane the lift creates), then the lane Logistique, left empty, is deleted in a
/// batch of its own. The cascade of that lane reaches the lifted step, hence the open frame: the daily purge spares it.
/// </summary>
public sealed class SparedLaneBatchPurgeTests(MigratedDatabases databases) : IClassFixture<MigratedDatabases>
{
    private const string DocumentKind = "document";

    private sealed record Lift(Guid Lifted, Guid Member, Guid Lane, Guid Document, Guid Dissolution, Guid FrameBatch, Guid LaneBatch);

    private static async Task<Lift> BuildAsync(StoreScenario scenario)
    {
        var (lifted, lane, document) = (Guid.Empty, Guid.Empty, Guid.Empty);
        await scenario.RunAsync((workspace, context) =>
        {
            var map = workspace.RootMap.Id;
            lane = LaneOperations.Add(workspace, context, new AddLaneRequest(map, "Logistique")).Id;
            lifted = StepOperations.Create(workspace, context, new CreateStepRequest(map, lane, 0, "Traiter")).Id;
            document = DocumentEdits.Add(workspace, context, lifted, new DocumentInput("output", "Bordereau", null, null, null));
        });
        var member = Guid.Empty;
        await scenario.RunAsync((workspace, context) =>
        {
            var detail = SubMapRules.Detail(workspace, context, lifted);
            var counter = LaneOperations.Add(workspace, context, new AddLaneRequest(detail.MapId, "Guichet")).Id;
            member = StepOperations.Create(workspace, context, new CreateStepRequest(detail.MapId, counter, 0, "Preparer")).Id;
        });
        var dissolution = await scenario.RunAsync((workspace, context) => Dissolve.Run(workspace, context, lifted));
        var deletion = await scenario.RunAsync((workspace, context) => LaneOperations.Delete(workspace, context, new DeleteLaneRequest(lane)));
        var frame = (await scenario.LoadAsync()).All<Dissolution>().Single();
        return new Lift(lifted, member, lane, document, frame.Id, dissolution.Changes.Created<DeletionBatch>().Single().Id,
            deletion.Changes.Created<DeletionBatch>().Single().Id);
    }

    /// <summary>The entry of the log of an operation of the map, as its command writes it (the undo of that operation).</summary>
    private static OperationLogEntry Entry(StoreScenario scenario, Guid mapId, Guid id, int sequence) =>
        new(id, scenario.ProjectId, mapId, scenario.Actor.Id, "step.delete", sequence, """{"forward":[]}""", """{"inverse":[]}""", """{"touched":[]}""",
            FixedClock.Time.AddSeconds(sequence), null, null);

    private static async Task<PurgePlan> PlanAsync(StoreScenario scenario) =>
        PurgePlanner.Expired(await scenario.LoadAsync(), PurgeBench.AfterRetention(FixedClock.Time.AddDays(1)), AppSettings.Default);

    [Theory]
    [MemberData(nameof(Engines.All), MemberType = typeof(Engines))]
    public async Task The_batch_of_a_lane_spared_by_an_open_frame_is_purged_once_the_frame_is_finished(EngineKind kind)
    {
        var database = await databases.OfAsync(kind);
        var scenario = await StoreScenario.CreateAsync(database);
        var lift = await BuildAsync(scenario);
        var open = await scenario.LoadAsync();

        var spared = await PlanAsync(scenario);
        await PurgeBench.PurgeAsync(database, scenario.ProjectId, spared, 100);

        Assert.DoesNotContain(lift.LaneBatch, spared.PurgedBatchIds);
        Assert.DoesNotContain(lift.FrameBatch, spared.PurgedBatchIds);
        WorkspaceRecords.AssertSame(open, await scenario.LoadAsync());
        var waiting = await scenario.LoadAsync();
        Assert.NotNull(waiting.Lane(lift.Lane)!.DeletedAt);
        Assert.True(waiting.All<Dissolution>().Single().IsOpen);

        await scenario.RunAsync((workspace, context) => Remainder.Finish(workspace, context, lift.Dissolution));
        var finished = await PlanAsync(scenario);
        await PurgeBench.PurgeAsync(database, scenario.ProjectId, finished, 100);

        Assert.Equal(new[] { lift.FrameBatch, lift.LaneBatch }.Order(), finished.PurgedBatchIds.Order());
        var after = await scenario.LoadAsync();
        Assert.Null(after.Lane(lift.Lane));
        Assert.Null(after.Step(lift.Lifted));
        Assert.Empty(after.All<Dissolution>());
        Assert.Empty(after.All<DeletionBatch>());
        // What the frame arranged stays: its member, on the lane the lift created, holds the document of the lifted step.
        var member = after.LiveStep(lift.Member);
        Assert.Null(after.Lane(member.LaneId)!.DeletedAt);
        Assert.Equal(lift.Member, after.Document(lift.Document)!.StepId);
    }

    [Theory]
    [MemberData(nameof(Engines.All), MemberType = typeof(Engines))]
    public async Task A_frame_reopened_between_the_plan_and_the_write_refuses_the_pass_with_a_version_conflict_and_the_next_pass_purges(EngineKind kind)
    {
        var database = await databases.OfAsync(kind);
        var scenario = await StoreScenario.CreateAsync(database);
        var lift = await BuildAsync(scenario);
        var map = (await scenario.LoadAsync()).RootMap.Id;
        var batches = (await scenario.LoadAsync()).All<DeletionBatch>().ToDictionary(batch => batch.Id);
        OperationLogEntry[] waiting = [Entry(scenario, map, batches[lift.FrameBatch].OperationId!.Value, 1), Entry(scenario, map, batches[lift.LaneBatch].OperationId!.Value, 2)];
        await scenario.WriteAsync(new ChangeSet([.. waiting.Select(entry => StoreScenario.Created(entry))]));
        var other = Guid.Empty;
        await scenario.RunAsync((workspace, context) =>
            other = StepOperations.Create(workspace, context, new CreateStepRequest(workspace.RootMap.Id, workspace.LanesOf(workspace.RootMap.Id)[0].Id, 0, "Archiver")).Id);
        var elsewhere = await scenario.RunAsync((workspace, context) =>
            GroupDeletion.Delete(workspace, context, workspace.RootMap.Id, new GroupDeletionRequest([other], null)));
        await scenario.RunAsync((workspace, context) => Remainder.Finish(workspace, context, lift.Dissolution));
        var stale = await PlanAsync(scenario);
        Assert.Contains(lift.LaneBatch, stale.PurgedBatchIds);
        Assert.Contains(lift.FrameBatch, stale.PurgedBatchIds);

        // The document comes back to the remainder from the member: the closed frame opens again.
        await scenario.RunAsync((workspace, context) =>
            Remainder.Assign(workspace, context, lift.Dissolution, new AssignRequest(DocumentKind, lift.Document, lift.Lifted, lift.Member)));
        var reopened = await scenario.LoadAsync();
        Assert.True(reopened.All<Dissolution>().Single().IsOpen);

        var refusal = await Assert.ThrowsAsync<DomainException>(() => PurgeBench.PurgeAsync(database, scenario.ProjectId, stale, 100));

        // The pass is refused before anything is written: the undo of the lift and of the deletion of the lane, whose
        // batches stay, are still in the log.
        Assert.Equal((ErrorCodes.VersionConflict, (object?)Dissolution.KeyOf(lift.Dissolution).Type), (refusal.Code, refusal.Details["object"]));
        foreach (var entry in waiting)
            Assert.True(await PurgeBench.ExistsAsync(database, entry), "the log entry of a batch that stays is kept");
        WorkspaceRecords.AssertSame(reopened, await scenario.LoadAsync());

        var next = await PlanAsync(scenario);
        await PurgeBench.PurgeAsync(database, scenario.ProjectId, next, 100);

        Assert.Equal([elsewhere.Changes.Created<DeletionBatch>().Single().Id], next.PurgedBatchIds);
        var after = await scenario.LoadAsync();
        Assert.Null(after.Step(other));
        Assert.NotNull(after.Lane(lift.Lane)!.DeletedAt);
        Assert.True(after.All<Dissolution>().Single().IsOpen);
        Assert.Equal(lift.Lifted, after.Document(lift.Document)!.StepId);
        Assert.Equal(new[] { lift.FrameBatch, lift.LaneBatch }.Order(), after.All<DeletionBatch>().Select(batch => batch.Id).Order());
        Assert.Equal(waiting.Length, await PurgeBench.LogEntriesAsync(database, scenario.ProjectId));
    }
}
