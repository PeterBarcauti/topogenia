// FlowCommandsTests.cs
// Create, relabel, reverse, move an end of and delete a flow and the command bar through the template, logged with the 1.x kinds and the kinds of the reversal and of the move of an end (A 2.6, B 2.6-32, AR-155, ADR 119); the command bar typed in full width (decision 153).

using Topogenia.Application.Flows;
using Topogenia.Application.OperationLog;
using Topogenia.Application.Ports;
using Topogenia.Application.Tests.Steps;
using Topogenia.Application.Tests.Support;
using Topogenia.Domain.Errors;
using Topogenia.Domain.Flows;
using Topogenia.Domain.Values;

namespace Topogenia.Application.Tests.Flows;

public sealed class FlowCommandsTests
{
    private static CancellationToken Token => TestContext.Current.CancellationToken;

    [Fact]
    public async Task A_created_flow_is_logged_with_the_kind_of_a_new_flow_and_can_be_undone_and_redone()
    {
        var project = new TestProject();
        var (a, b) = (project.Step(0), project.Step(1));
        var outcome = await project.Runner.RunAsync(new CreateFlowCommand(new CreateFlowRequest(project.RootMapId, a, b, "oui")), Token);
        Assert.Equal(OperationKinds.CreateFlow, Assert.Single(project.Database.Entries).Kind);
        Assert.Equal((a, b, "oui"), outcome.View!.Flows.Where(flow => flow.Id == outcome.Result.Id).Select(flow => (flow.SourceStepId, flow.TargetStepId, flow.Label)).Single());
        await project.UndoAsync();
        Assert.False(project.IsLiveFlow(outcome.Result.Id));
        await project.RedoAsync();
        Assert.True(project.IsLiveFlow(outcome.Result.Id));
    }

    [Fact]
    public async Task A_duplicate_or_reflexive_flow_is_refused_and_nothing_is_logged()
    {
        var project = new TestProject();
        var (a, b) = (project.Step(0), project.Step(1));
        project.Flow(a, b);
        var duplicate = await Assert.ThrowsAsync<DomainException>(() =>
            project.Runner.RunAsync(new CreateFlowCommand(new CreateFlowRequest(project.RootMapId, a, b, null)), Token));
        Assert.Equal((ErrorCodes.DuplicateFlow, RefusalKind.Conflict), (duplicate.Code, duplicate.Kind));
        var reflexive = await Assert.ThrowsAsync<DomainException>(() =>
            project.Runner.RunAsync(new CreateFlowCommand(new CreateFlowRequest(project.RootMapId, a, a, null)), Token));
        Assert.Equal(ErrorCodes.ReflexiveFlow, reflexive.Code);
        Assert.Single(project.LiveFlows());
        Assert.Empty(project.Database.Entries);
    }

    [Fact]
    public async Task A_flow_towards_an_unknown_step_is_not_found()
    {
        var project = new TestProject();
        var a = project.Step(0);
        var refusal = await Assert.ThrowsAsync<DomainException>(() =>
            project.Runner.RunAsync(new CreateFlowCommand(new CreateFlowRequest(project.RootMapId, a, project.NextId(), null)), Token));
        Assert.Equal((ErrorCodes.NotFound, RefusalKind.NotFound), (refusal.Code, refusal.Kind));
        Assert.Empty(project.LiveFlows());
        Assert.Empty(project.Database.Entries);
    }

    [Fact]
    public async Task A_relabelled_flow_checks_the_version_read_and_is_logged_with_the_kind_of_a_flow_update()
    {
        var project = new TestProject();
        var flow = project.Flow(project.Step(0), project.Step(1), "oui");
        var refusal = await Assert.ThrowsAsync<DomainException>(() =>
            project.Runner.RunAsync(RelabelFlowCommand.WithVersion(new RelabelFlowRequest(flow, "non"), 2), Token));
        Assert.Equal((ErrorCodes.VersionConflict, (object?)"flow"), (refusal.Code, refusal.Details["object"]));
        Assert.Equal("oui", project.FlowOf(flow).Label);
        await project.Runner.RunAsync(RelabelFlowCommand.WithVersion(new RelabelFlowRequest(flow, "non"), 1), Token);
        Assert.Equal(OperationKinds.UpdateFlow, Assert.Single(project.Database.Entries).Kind);
        await project.UndoAsync();
        Assert.Equal("oui", project.FlowOf(flow).Label);
        await project.RedoAsync();
        Assert.Equal("non", project.FlowOf(flow).Label);
    }

    [Fact]
    public async Task A_flow_relabelled_without_if_match_is_not_checked_and_an_unchanged_label_logs_nothing()
    {
        var project = new TestProject();
        var flow = project.Flow(project.Step(0), project.Step(1), "oui");
        var command = RelabelFlowCommand.WithVersion(new RelabelFlowRequest(flow, " oui "), null);
        Assert.Empty(command.Versions);
        var outcome = await project.Runner.RunAsync(command, Token);
        Assert.False(outcome.Result.Changed);
        Assert.Empty(project.Database.Entries);
    }

    [Fact]
    public async Task A_reversed_flow_checks_its_version_is_logged_with_its_own_kind_and_is_undone_and_redone()
    {
        var project = new TestProject();
        var (a, b) = (project.Step(0), project.Step(1));
        var flow = project.Flow(a, b, "oui");
        var refusal = await Assert.ThrowsAsync<DomainException>(() => project.Runner.RunAsync(ReverseFlowCommand.WithVersion(flow, 2), Token));
        Assert.Equal((ErrorCodes.VersionConflict, (object?)"flow"), (refusal.Code, refusal.Details["object"]));
        var outcome = await project.Runner.RunAsync(ReverseFlowCommand.WithVersion(flow, 1), Token);
        Assert.Equal(OperationKinds.ReverseFlow, Assert.Single(project.Database.Entries).Kind);
        Assert.Equal((b, a, "oui"), outcome.View!.Flows.Where(item => item.Id == flow).Select(item => (item.SourceStepId, item.TargetStepId, item.Label)).Single());
        await project.UndoAsync();
        Assert.Equal((a, b), (project.FlowOf(flow).SourceStepId, project.FlowOf(flow).TargetStepId));
        await project.RedoAsync();
        Assert.Equal((b, a), (project.FlowOf(flow).SourceStepId, project.FlowOf(flow).TargetStepId));
    }

    [Fact]
    public async Task A_deleted_flow_is_logged_as_a_deletion_and_comes_back_on_undo()
    {
        var project = new TestProject();
        var flow = project.Flow(project.Step(0), project.Step(1));
        var outcome = await project.Runner.RunAsync(new DeleteFlowCommand(flow), Token);
        Assert.Equal(project.FlowOf(flow).DeletionBatchId, outcome.Result);
        Assert.Equal(OperationKinds.Delete, Assert.Single(project.Database.Entries).Kind);
        Assert.Empty(outcome.View!.Flows);
        await project.UndoAsync();
        Assert.True(project.IsLiveFlow(flow));
        await project.RedoAsync();
        Assert.False(project.IsLiveFlow(flow));
    }

    [Fact]
    public async Task A_command_bar_draws_its_flows_in_one_commande_operation_undone_and_redone_whole()
    {
        var project = new TestProject();
        var (a, b, c) = (project.Step(0), project.Step(1), project.Step(2));
        var outcome = await project.Runner.RunAsync(new ApplyCommandBarCommand(project.RootMapId, "e1 > E002 > PRJ-E003 : fin"), Token);
        Assert.Equal(2, outcome.Result.FlowIds.Count);
        Assert.Equal(OperationKinds.Command, Assert.Single(project.Database.Entries).Kind);
        Assert.Equal([(a, b, null), (b, c, "fin")], project.LiveFlows().OrderBy(flow => flow.Source == a ? 0 : 1));
        await project.UndoAsync();
        Assert.Empty(project.LiveFlows());
        await project.RedoAsync();
        Assert.Equal(2, project.LiveFlows().Count);
    }

    [Fact]
    public async Task A_command_bar_with_a_wrong_line_draws_nothing_and_returns_the_errors_by_line()
    {
        var project = new TestProject();
        project.Step(0);
        project.Step(1);
        var refusal = await Assert.ThrowsAsync<DomainException>(() =>
            project.Runner.RunAsync(new ApplyCommandBarCommand(project.RootMapId, "E001 > E002\nE001 > E099"), Token));
        Assert.Equal(ErrorCodes.CommandErrors, refusal.Code);
        var error = Assert.Single((IReadOnlyList<CommandLineError>)refusal.Details[CommandBar.ErrorsDetail]!);
        Assert.Equal((2, ErrorCodes.UnknownStep), (error.Line, error.Code));
        Assert.Empty(project.LiveFlows());
        Assert.Empty(project.Database.Entries);
    }

    [Fact]
    public async Task A_command_bar_typed_in_full_width_links_its_steps_and_keeps_its_label()
    {
        // Decision 153: a line of the real input method (F9, the colon in full width) and a line typed in full width with a
        // dash, ideographic spaces and an arrow pasted; the codes folded before the core, the labels kept as written.
        var project = new TestProject();
        var (a, b, c) = (project.Step(0), project.Step(1), project.Step(2));
        var text = "ｅ１＞ｅ３：はい\nＰＲＪ\u2010Ｅ００２\u3000\u2192\u3000ｅ３：是的：ＯＫ";
        var outcome = await project.Runner.RunAsync(new ApplyCommandBarCommand(project.RootMapId, text), Token);
        Assert.Equal(2, outcome.Result.FlowIds.Count);
        Assert.Equal(OperationKinds.Command, Assert.Single(project.Database.Entries).Kind);
        Assert.Equal([(a, c, "はい"), (b, c, "是的：ＯＫ")], project.LiveFlows().OrderBy(flow => flow.Source == a ? 0 : 1));
        await project.UndoAsync();
        Assert.Empty(project.LiveFlows());
    }

    /// <summary>The code of the move of an end in the operation log, data read by the interface (ADR 119).</summary>
    private const string ReconnectKind = "changer_extremite_lien";

    private static ReconnectFlowCommand Reconnect(Guid flow, FlowEnd end, Guid step, int? version = null) =>
        ReconnectFlowCommand.WithVersion(new ReconnectFlowRequest(flow, end, step), version);

    [Fact]
    public void A_reversed_or_moved_flow_declares_the_translations_its_label_follows()
    {
        // The label of a flow follows the language of its new source (F-228): the command loads the translations itself,
        // whatever the view of the map reads. A flag test, never an equality: other parts add their own flags.
        var flow = Guid.NewGuid();
        Assert.True(new ReverseFlowCommand(flow).Content.HasFlag(WorkspaceContent.Translations));
        Assert.True(Reconnect(flow, FlowEnd.Source, Guid.NewGuid()).Content.HasFlag(WorkspaceContent.Translations));
    }

    [Fact]
    public async Task A_moved_flow_checks_its_version_is_logged_with_its_own_kind_and_is_undone_and_redone()
    {
        var project = new TestProject();
        var (a, b, c) = (project.Step(0), project.Step(1), project.Step(2));
        var flow = project.Flow(a, b, "oui");
        var refusal = await Assert.ThrowsAsync<DomainException>(() => project.Runner.RunAsync(Reconnect(flow, FlowEnd.Target, c, 2), Token));
        Assert.Equal((ErrorCodes.VersionConflict, (object?)"flow"), (refusal.Code, refusal.Details["object"]));
        Assert.Equal(b, project.FlowOf(flow).TargetStepId);
        var outcome = await project.Runner.RunAsync(Reconnect(flow, FlowEnd.Target, c, 1), Token);
        Assert.Equal(ReconnectKind, Assert.Single(project.Database.Entries).Kind);
        Assert.NotNull(outcome.OperationId);
        Assert.Equal(flow, outcome.Result.Id);
        Assert.Equal((a, c, "oui"), outcome.View!.Flows.Where(item => item.Id == flow).Select(item => (item.SourceStepId, item.TargetStepId, item.Label)).Single());
        await project.UndoAsync();
        Assert.Equal((a, b), (project.FlowOf(flow).SourceStepId, project.FlowOf(flow).TargetStepId));
        await project.RedoAsync();
        Assert.Equal((a, c), (project.FlowOf(flow).SourceStepId, project.FlowOf(flow).TargetStepId));
    }

    [Fact]
    public async Task A_flow_moved_to_the_step_it_already_has_writes_nothing_and_logs_nothing()
    {
        var project = new TestProject();
        var (a, b) = (project.Step(0), project.Step(1));
        var flow = project.Flow(a, b, "oui");
        project.Database.Add(project.FlowOf(flow) with { TargetSide = FlowSide.Left });
        var outcome = await project.Runner.RunAsync(Reconnect(flow, FlowEnd.Target, b, 1), Token);
        Assert.Null(outcome.OperationId);
        Assert.Empty(project.Database.Entries);
        var kept = project.FlowOf(flow);
        Assert.Equal((a, b, 1, (FlowSide?)FlowSide.Left), (kept.SourceStepId, kept.TargetStepId, kept.Version, kept.TargetSide));
    }

    [Fact]
    public async Task A_flow_moved_onto_its_other_end_or_onto_a_drawn_pair_is_refused_and_nothing_is_logged()
    {
        var project = new TestProject();
        var (a, b, c) = (project.Step(0), project.Step(1), project.Step(2));
        var flow = project.Flow(a, b, "oui");
        project.Flow(a, c);
        var loop = await Assert.ThrowsAsync<DomainException>(() => project.Runner.RunAsync(Reconnect(flow, FlowEnd.Source, b), Token));
        Assert.Equal(ErrorCodes.ReflexiveFlow, loop.Code);
        var duplicate = await Assert.ThrowsAsync<DomainException>(() => project.Runner.RunAsync(Reconnect(flow, FlowEnd.Target, c), Token));
        Assert.Equal((ErrorCodes.DuplicateFlow, RefusalKind.Conflict), (duplicate.Code, duplicate.Kind));
        Assert.Equal((a, b), (project.FlowOf(flow).SourceStepId, project.FlowOf(flow).TargetStepId));
        Assert.Empty(project.Database.Entries);
    }

    [Fact]
    public async Task A_moved_flow_is_shown_with_its_route_left_to_the_drawing()
    {
        var project = new TestProject();
        var (a, b, c) = (project.Step(0), project.Step(1), project.Step(2));
        var flow = project.Flow(a, b, "oui");
        project.Database.Add(project.FlowOf(flow) with { SourceSide = FlowSide.Right, TargetSide = FlowSide.Left, ViaAisle = 0 });
        var outcome = await project.Runner.RunAsync(Reconnect(flow, FlowEnd.Source, c), Token);
        var shown = outcome.View!.Flows.Single(item => item.Id == flow);
        Assert.Equal((c, b, "oui"), (shown.SourceStepId, shown.TargetStepId, shown.Label));
        Assert.Null(shown.Route);
        Assert.True(shown.Version > 1);
        await project.UndoAsync();
        var back = project.FlowOf(flow);
        Assert.Equal((a, (FlowSide?)FlowSide.Right, (FlowSide?)FlowSide.Left, (int?)0), (back.SourceStepId, back.SourceSide, back.TargetSide, back.ViaAisle));
    }
}
