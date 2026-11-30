// StateComparisonTests.cs
// The comparison of two states and the map of one state (3.5, ADR 127, points 5 to 7): every member compares by his role alone, no draft reaches who does not read it, a milestone is thawed for one request and never kept, the comments of the map shown, and an unreadable content.

using System.Reflection;
using System.Text.Json;
using Topogenia.Application.Maps;
using Topogenia.Application.Milestones;
using Topogenia.Application.Ports;
using Topogenia.Application.Presentation;
using Topogenia.Application.Sheets;
using Topogenia.Application.Tests.Support;
using Topogenia.Domain.Differences;
using Topogenia.Domain.Errors;
using Topogenia.Domain.Milestones;
using Topogenia.Domain.Model;
using Topogenia.Domain.Sheets;
using Topogenia.Domain.Values;
using Topogenia.Domain.ValueStreams;
using Topogenia.Domain.Workspace;

namespace Topogenia.Application.Tests.Milestones;

public sealed class StateComparisonTests
{
    private static CancellationToken Token => TestContext.Current.CancellationToken;

    /// <summary>A project, the doubles of the formats and of the store, and the ports of the milestones on them.</summary>
    private sealed class Fixture
    {
        /// <summary>The ports read through the double of the formats, or through what <paramref name="wrap"/> makes of it.</summary>
        public Fixture(Func<FrozenContentsDouble, IFrozenContents>? wrap = null)
        {
            Contents = new InMemoryMilestoneContentStore(Project.Database);
            Ports = new MilestonePorts(wrap?.Invoke(Format) ?? Format, Contents, Project.Voices, Project.Clock, AppSettings.Default);
        }

        public TestProject Project { get; } = new();

        public FrozenContentsDouble Format { get; } = new();

        public InMemoryMilestoneContentStore Contents { get; }

        public MilestonePorts Ports { get; }

        /// <summary>Freezes the project as it is now, with its comments, and keeps it as a milestone of <paramref name="projectId"/> (this one by default).</summary>
        public async Task<Guid> FreezeAsync(Guid? projectId = null)
        {
            var workspace = (await new InMemoryWorkspaceStore(Project.Database).LoadAsync(Project.ProjectId, WorkspaceContent.All, Token))!;
            var content = Format.Freeze(new FreezeRequest(workspace, [.. Project.Database.Comments.Values], [.. Project.Database.FlowComments.Values],
                [.. Project.Database.Voices.Values]));
            var mark = Format.Mark(content);
            var id = Project.NextId();
            Project.Database.Add(new Milestone(id, projectId ?? Project.ProjectId, "Avant l’atelier", null, MilestoneKind.Milestone, mark.Sha256, mark.Bytes,
                TestProject.Now, Project.Facilitator.Id, null, null, 1));
            foreach (var row in MilestoneDocument.RowsOf(id, content))
                Project.Database.AddMilestoneDocument(row);
            return id;
        }

        public Task<StateComparisonView> CompareAsync(string? before, string? after, string? indicators = null) =>
            Project.Queries.RunAsync(new CompareStatesQuery(Ports, Project.ProjectId, before, after, indicators), Token);

        public Task<StateMapView> MapAsync(string? state, string? parentStep = null) =>
            Project.Queries.RunAsync(new StateMapQuery(Ports, Project.ProjectId, state, parentStep), Token);

        public Fixture As(CurrentUser user)
        {
            Project.ActingAs(user);
            return this;
        }

        public void Rename(Guid stepId, string label) => Project.Database.Add(Project.Database.Get<Step>(Step.KeyOf(stepId)) with { Label = label });

        /// <summary>A sheet of a step validated with a duration of ten minutes, then a draft of thirty never validated, by its assignee.</summary>
        public async Task ValidatedThenDraftAsync(Guid stepId, CurrentUser filler)
        {
            Project.ActingAs(Project.Facilitator);
            await Project.Runner.RunAsync(new SaveSheetCommand(stepId, Sheet("Payer", 10)), Token);
            await Project.Runner.RunAsync(new ValidateSheetCommand(stepId), Token);
            FrozenBeforeDraft = await FreezeAsync();
            Project.ActingAs(filler);
            await Project.Runner.RunAsync(new SaveSheetCommand(stepId, Sheet("Payer en ligne", 30)), Token);
        }

        /// <summary>The milestone frozen between the validation and the draft.</summary>
        public Guid? FrozenBeforeDraft { get; private set; }

        private static SheetInput Sheet(string purpose, decimal minutes) => new(new Dictionary<string, SheetFieldValue?>
        {
            [SheetContentReader.PurposeKey] = new(purpose, null),
            [SheetContentReader.DurationKey] = new(null, minutes),
        }, null, null);
    }

    private static async Task<DomainException> RefusedAsync<T>(Func<Task<T>> read) => await Assert.ThrowsAsync<DomainException>(async () => await read());

    private static StateChange Change(StateComparisonView view, StateObject kind, ChangeNature nature, int number) =>
        Assert.Single(view.Difference.Changes, change => change.Object == kind && change.Nature == nature && change.Key.Number == number);

    [Fact]
    public async Task Every_member_compares_a_milestone_with_the_current_state()
    {
        var fixture = new Fixture();
        var step = fixture.Project.Step(0);
        var milestone = await fixture.FreezeAsync();
        fixture.Rename(step, "Payer les factures");
        fixture.Project.Step(1);
        var project = fixture.Project;
        foreach (var (user, role) in new[] { (project.Reader, MemberRole.Reader), (project.Contributor, MemberRole.Contributor),
            (project.Facilitator, MemberRole.Facilitator), (project.Admin, MemberRole.Facilitator) })
        {
            var view = await fixture.As(user).CompareAsync(milestone.ToString(), "current");
            Assert.Equal(new StateSideView(StateKind.Milestone, MilestoneView.Of(project.Database.Get<Milestone>(Milestone.KeyOf(milestone)), role), "PRJ", "fr"),
                view.Before);
            Assert.Equal(new StateSideView(StateKind.Current, null, "PRJ", "fr"), view.After);
            Assert.Equal(role, view.Role);
            Assert.Equal(["label"], Change(view, StateObject.Step, ChangeNature.Changed, 1).Fields);
            Change(view, StateObject.Step, ChangeNature.Added, 2);
            Assert.Equal(12, view.Indicators!.Count);
        }
        Assert.Equal(ErrorCodes.NotFound, (await RefusedAsync(() => fixture.As(project.Stranger).CompareAsync(milestone.ToString(), "current"))).Code);
        Assert.Equal(ErrorCodes.NotFound, (await RefusedAsync(() => fixture.As(project.Stranger).MapAsync("current"))).Code);
    }

    [Fact]
    public async Task Two_milestones_compare_with_each_other()
    {
        var fixture = new Fixture();
        fixture.Project.Step(0);
        var first = await fixture.FreezeAsync();
        fixture.Project.Step(1);
        var second = await fixture.FreezeAsync();
        fixture.Project.Step(2);

        var forward = await fixture.As(fixture.Project.Reader).CompareAsync(first.ToString(), second.ToString());
        Assert.Equal(2, fixture.Format.Thaws);
        var backward = await fixture.CompareAsync(second.ToString(), first.ToString());

        Assert.Equal((StateKind.Milestone, StateKind.Milestone), (forward.Before.State, forward.After.State));
        Assert.Equal(second, forward.After.Milestone!.Id);
        Assert.Equal(new ChangeCount(StateObject.Step, ChangeNature.Added, 1), Assert.Single(forward.Difference.Counts));
        Change(forward, StateObject.Step, ChangeNature.Added, 2);
        Change(backward, StateObject.Step, ChangeNature.Removed, 2);
        Assert.True((await fixture.CompareAsync(first.ToString(), first.ToString())).Difference.IsEmpty);
    }

    [Fact]
    public async Task The_role_of_the_reader_decides_and_no_role_is_asked()
    {
        foreach (var type in new[] { typeof(CompareStatesQuery), typeof(StateMapQuery) })
            Assert.All(type.GetConstructors().SelectMany(constructor => constructor.GetParameters()),
                parameter => Assert.NotEqual(typeof(MemberRole), Nullable.GetUnderlyingType(parameter.ParameterType) ?? parameter.ParameterType));
        var fixture = new Fixture();
        fixture.Project.Step(0);
        var milestone = (await fixture.FreezeAsync()).ToString();
        var project = fixture.Project;
        foreach (var (user, role, sheets) in new[] { (project.Reader, MemberRole.Reader, SheetsCompared.Validated),
            (project.Contributor, MemberRole.Contributor, SheetsCompared.Validated), (project.Facilitator, MemberRole.Facilitator, SheetsCompared.Drafts),
            (project.Admin, MemberRole.Facilitator, SheetsCompared.Drafts) })
        {
            var view = await fixture.As(user).CompareAsync(milestone, "current");
            Assert.Equal((role, sheets), (view.Role, view.Sheets));
            Assert.Equal(new MapRightsView(false, role), (await fixture.MapAsync(milestone)).View.Rights);
        }
    }

    /// <summary>Witness: the role of the comparison replaced by facilitator makes the lines of the reader and the contributor fall.</summary>
    [Fact]
    public async Task A_reader_never_receives_a_draft_in_the_list_the_indicators_nor_the_view()
    {
        var fixture = new Fixture();
        var project = fixture.Project;
        var step = project.Step(0, assignee: project.Contributor.Id);
        await fixture.ValidatedThenDraftAsync(step, project.Contributor);
        var milestone = fixture.FrozenBeforeDraft!.Value.ToString();

        var drafts = await fixture.As(project.Facilitator).CompareAsync(milestone, "current");
        Assert.Contains("duration_minutes", Change(drafts, StateObject.Sheet, ChangeNature.Changed, 1).Fields);
        Assert.Contains(drafts.Indicators!, gap => gap.Gain is not null and not 0d);
        foreach (var user in new[] { project.Reader, project.Contributor })
        {
            var validated = await fixture.As(user).CompareAsync(milestone, "current");
            Assert.True(validated.Difference.IsEmpty);
            Assert.All(validated.Indicators!, gap => Assert.True(gap.Gain is null or 0d, gap.Indicator));
            Assert.NotEqual(drafts.Indicators, validated.Indicators);
            Assert.Equal(10m, Assert.Single((await fixture.MapAsync("current")).View.Steps).Sheet.DurationMinutes);
        }
    }

    /// <summary>
    /// For a reader and for a contributor who does not fill the step, a change of the draft alone moves nothing: the
    /// comparison is empty (no change, no count, the counts being made after the reading by role) and every indicator is the
    /// one of the milestone compared with itself.
    /// </summary>
    [Fact]
    public async Task Only_a_draft_changed_moves_neither_the_emptiness_nor_a_count_nor_an_indicator_for_who_does_not_read_it()
    {
        var fixture = new Fixture();
        var project = fixture.Project;
        var step = project.Step(0);
        await fixture.ValidatedThenDraftAsync(step, project.Facilitator);
        var milestone = fixture.FrozenBeforeDraft!.Value.ToString();
        Assert.False((await fixture.As(project.Facilitator).CompareAsync(milestone, "current")).Difference.IsEmpty);
        foreach (var user in new[] { project.Reader, project.Contributor })
        {
            var compared = await fixture.As(user).CompareAsync(milestone, "current");
            var itself = await fixture.CompareAsync(milestone, milestone);
            Assert.True(compared.Difference.IsEmpty);
            Assert.Empty(compared.Difference.Counts);
            Assert.Empty(compared.Difference.Changes);
            Assert.False(compared.Difference.Truncated);
            Assert.Equal(itself.Indicators, compared.Indicators);
        }
    }

    /// <summary>Witness: the viewer of the person instead of the role alone makes the line of the contributor who fills the step fall.</summary>
    [Fact]
    public async Task The_view_of_a_side_is_read_only_and_seen_by_the_role_alone()
    {
        var fixture = new Fixture();
        var project = fixture.Project;
        var step = project.Step(0, assignee: project.Contributor.Id);
        await fixture.ValidatedThenDraftAsync(step, project.Contributor);
        var milestone = fixture.FrozenBeforeDraft!.Value.ToString();

        var seen = Assert.Single((await fixture.As(project.Contributor).MapAsync("current")).View.Steps).Sheet;
        Assert.Equal((10m, false), (seen.DurationMinutes, seen.CanFill));
        var facilitator = await fixture.As(project.Facilitator).MapAsync("current");
        Assert.Equal(30m, Assert.Single(facilitator.View.Steps).Sheet.DurationMinutes);
        Assert.Equal(new MapRightsView(false, MemberRole.Facilitator), facilitator.View.Rights);
        var frozen = await fixture.As(project.Contributor).MapAsync(milestone);
        Assert.Equal(new StateSideView(StateKind.Milestone, frozen.State.Milestone, "PRJ", "fr"), frozen.State);
        Assert.Equal((10m, false), (Assert.Single(frozen.View.Steps).Sheet.DurationMinutes, Assert.Single(frozen.View.Steps).Sheet.CanFill));
        Assert.Equal(new MapRef(null), frozen.Map);
        Assert.Equal(new MapRightsView(false, MemberRole.Contributor), frozen.View.Rights);
    }

    [Fact]
    public async Task A_milestone_of_another_project_is_not_found()
    {
        var fixture = new Fixture();
        fixture.Project.Step(0);
        var foreign = (await fixture.FreezeAsync(Guid.NewGuid())).ToString();
        var unknown = Guid.NewGuid().ToString();
        foreach (var named in new[] { foreign, unknown })
        {
            Assert.Equal(ErrorCodes.NotFound, (await RefusedAsync(() => fixture.CompareAsync(named, "current"))).Code);
            Assert.Equal(ErrorCodes.NotFound, (await RefusedAsync(() => fixture.CompareAsync("current", named))).Code);
            Assert.Equal(ErrorCodes.NotFound, (await RefusedAsync(() => fixture.MapAsync(named))).Code);
        }
        Assert.Equal((0, 0), (fixture.Contents.Reads, fixture.Format.Thaws));
    }

    /// <summary>A format whose thawing fails as a reading of a broken content would, with what <paramref name="failure"/> throws.</summary>
    private sealed class FailingFormat(FrozenContentsDouble inner, Func<Exception> failure) : IFrozenContents
    {
        public FrozenContent Freeze(FreezeRequest request) => inner.Freeze(request);

        public ContentMark Mark(FrozenContent content) => inner.Mark(content);

        public IReadPackage Read(FrozenContent content, ContentMark mark) => inner.Read(content, mark);

        public ThawedContent Thaw(FrozenContent content, ContentMark mark, OperationContext context) => throw failure();
    }

    /// <summary>The three reads of a kept content: the comparison in both directions and the map of its side.</summary>
    private static Func<Task<object>>[] ReadsOf(Fixture fixture, string milestone) =>
    [
        async () => await fixture.CompareAsync(milestone, "current"),
        async () => await fixture.CompareAsync("current", milestone),
        async () => await fixture.MapAsync(milestone),
    ];

    private static async Task AssertUnreadableAsync(Fixture fixture, Guid id)
    {
        foreach (var read in ReadsOf(fixture, id.ToString()))
        {
            var unreadable = await RefusedAsync(read);
            Assert.Equal((MilestoneErrors.Unreadable, RefusalKind.Conflict), (unreadable.Code, unreadable.Kind));
            Assert.Equal(id, unreadable.Details["milestone"]);
        }
    }

    [Fact]
    public async Task A_content_that_the_format_refuses_is_unreadable()
    {
        var fixture = new Fixture();
        fixture.Project.Step(0);
        var id = await fixture.FreezeAsync();
        var refusals = new[]
        {
            new DomainException(ErrorCodes.InvalidPackage, RefusalKind.Invalid, new Dictionary<string, object?> { ["reason"] = "values" }),
            new DomainException(ErrorCodes.PackageTooRecent, RefusalKind.Invalid),
            DomainException.InvalidValue("sheet_version.content"),
        };
        foreach (var refusal in refusals)
        {
            fixture.Format.Refusal = refusal;
            await AssertUnreadableAsync(fixture, id);
        }
        fixture.Format.Refusal = null;
        Assert.Equal("PRJ", (await fixture.MapAsync(id.ToString())).State.ProjectCode);

        await fixture.Project.Unit.RunAsync(async token =>
        {
            await fixture.Contents.EraseAsync([id], token);
            return true;
        }, Token);
        Assert.Equal(MilestoneErrors.Unreadable, (await RefusedAsync(() => fixture.CompareAsync(id.ToString(), "current"))).Code);
    }

    /// <summary>Witness: the guard of the reading narrowed to the refusals of the domain makes the three exceptions fall.</summary>
    [Fact]
    public async Task Any_failure_of_the_reading_of_a_kept_content_is_unreadable_but_a_cancellation()
    {
        foreach (var failure in new Func<Exception>[] { () => new JsonException("not a sheet"), () => new FormatException("not a number"),
            () => new InvalidOperationException("not an object") })
        {
            var fixture = new Fixture(inner => new FailingFormat(inner, failure));
            fixture.Project.Step(0);
            await AssertUnreadableAsync(fixture, await fixture.FreezeAsync());
        }
        var cancelled = new Fixture(inner => new FailingFormat(inner, () => new OperationCanceledException()));
        cancelled.Project.Step(0);
        var milestone = (await cancelled.FreezeAsync()).ToString();
        foreach (var read in ReadsOf(cancelled, milestone))
            await Assert.ThrowsAsync<OperationCanceledException>(read);
    }

    /// <summary>
    /// A content whose mark is right but whose validated version of a sheet is not the JSON of a sheet, as a format that let
    /// it in would give it: unreadable, never an internal error of the comparison or of the view. Witness: the reading of the
    /// versions inside the guard removed makes the comparison throw.
    /// </summary>
    [Fact]
    public async Task A_kept_version_of_a_sheet_that_is_not_the_json_of_a_sheet_is_unreadable()
    {
        var fixture = new Fixture();
        var step = fixture.Project.Step(0);
        await fixture.ValidatedThenDraftAsync(step, fixture.Project.Facilitator);
        var version = Assert.Single(fixture.Project.Database.All<StepSheetVersion>());
        fixture.Project.Database.Add(version with { ContentJson = "pas une fiche" });
        var broken = await fixture.FreezeAsync();
        fixture.Project.Database.Add(version);
        foreach (var user in new[] { fixture.Project.Reader, fixture.Project.Facilitator })
        {
            fixture.As(user);
            await AssertUnreadableAsync(fixture, broken);
        }
        Assert.True((await fixture.As(fixture.Project.Reader).CompareAsync(fixture.FrozenBeforeDraft!.Value.ToString(), "current")).Difference.IsEmpty);
    }

    [Fact]
    public async Task The_parameters_are_refused_before_anything_is_loaded()
    {
        var fixture = new Fixture();
        var loads = fixture.Project.Database.LoadedContents.Count;
        var cases = new (Func<Task<object>> Read, string Code, string Field)[]
        {
            (async () => await fixture.CompareAsync(null, "current"), ErrorCodes.RequiredField, "before"),
            (async () => await fixture.CompareAsync("current", ""), ErrorCodes.RequiredField, "after"),
            (async () => await fixture.CompareAsync("Current", "current"), ErrorCodes.InvalidValue, "before"),
            (async () => await fixture.CompareAsync("current", "{" + Guid.NewGuid() + "}"), ErrorCodes.InvalidValue, "after"),
            (async () => await fixture.CompareAsync("current", "current", "oui"), ErrorCodes.InvalidValue, "indicators"),
            (async () => await fixture.MapAsync(null), ErrorCodes.RequiredField, "state"),
            (async () => await fixture.MapAsync("avant"), ErrorCodes.InvalidValue, "state"),
            (async () => await fixture.MapAsync("current", "-1"), ErrorCodes.InvalidValue, "parent_step"),
            (async () => await fixture.MapAsync("current", "1.5"), ErrorCodes.InvalidValue, "parent_step"),
            (async () => await fixture.MapAsync("current", "99999999999"), ErrorCodes.InvalidValue, "parent_step"),
        };
        foreach (var (read, code, field) in cases)
        {
            var refusal = await RefusedAsync(read);
            Assert.Equal((code, field), (refusal.Code, refusal.Details["field"]));
        }
        Assert.Equal(loads, fixture.Project.Database.LoadedContents.Count);
    }

    [Fact]
    public async Task The_indicators_are_computed_once_and_only_when_asked()
    {
        var fixture = new Fixture();
        fixture.Project.Step(0);
        var milestone = (await fixture.FreezeAsync()).ToString();
        Assert.Null((await fixture.CompareAsync(milestone, "current", "false")).Indicators);
        Assert.Equal(IndicatorComparison.Indicators.Select(indicator => indicator.Code), (await fixture.CompareAsync(milestone, "current", "true")).Indicators!.Select(gap => gap.Indicator));
        Assert.Equal(12, (await fixture.CompareAsync(milestone, "current")).Indicators!.Count);
        Assert.Equal(3, fixture.Format.Thaws);
        Assert.Equal([WorkspaceContent.All, WorkspaceContent.All, WorkspaceContent.All], fixture.Project.Database.LoadedContents[^3..]);
    }

    [Fact]
    public async Task Changing_the_map_shown_computes_no_difference()
    {
        Assert.DoesNotContain(typeof(StateMapView).GetProperties(), property =>
            property.PropertyType == typeof(StateDifference) || property.PropertyType == typeof(IReadOnlyList<IndicatorChange>));
        var fixture = new Fixture();
        var parent = fixture.Project.Step(0);
        var (detail, lane) = fixture.Project.SubMap(parent);
        fixture.Project.Step(5, laneId: lane, mapId: detail);
        var milestone = (await fixture.FreezeAsync()).ToString();

        var root = await fixture.MapAsync(milestone);
        var below = await fixture.MapAsync(milestone, "1");

        Assert.Equal((new MapRef(null), new MapRef(1)), (root.Map, below.Map));
        Assert.Equal(["PRJ-E001"], root.View.Steps.Select(step => step.Code));
        Assert.Equal(["PRJ-E006"], below.View.Steps.Select(step => step.Code));
        Assert.Equal(2, fixture.Format.Thaws);
        Assert.Equal(["PRJ-E006"], (await fixture.MapAsync("current", "1")).View.Steps.Select(step => step.Code));
    }

    [Fact]
    public async Task A_map_reference_absent_from_a_side_is_not_found()
    {
        var fixture = new Fixture();
        var parent = fixture.Project.Step(0);
        var milestone = (await fixture.FreezeAsync()).ToString();
        var (detail, lane) = fixture.Project.SubMap(parent);
        fixture.Project.Step(5, laneId: lane, mapId: detail);

        Assert.Equal(detail, (await fixture.MapAsync("current", "1")).View.Id);
        Assert.Equal(ErrorCodes.NotFound, (await RefusedAsync(() => fixture.MapAsync(milestone, "1"))).Code);
        Assert.Equal(ErrorCodes.NotFound, (await RefusedAsync(() => fixture.MapAsync("current", "9"))).Code);
        Assert.Equal(ErrorCodes.NotFound, (await RefusedAsync(() => fixture.MapAsync("current", "0"))).Code);
    }

    [Fact]
    public async Task Nothing_is_kept_after_the_request()
    {
        var assembly = typeof(StateMapQuery).Assembly;
        var types = new[] { typeof(CompareStatesQuery), typeof(StateMapQuery), typeof(StateRef),
            assembly.GetType("Topogenia.Application.Milestones.StateSide")!, assembly.GetType("Topogenia.Application.Milestones.StateRequest")! };
        var statics = types.SelectMany(type => type.GetFields(BindingFlags.Static | BindingFlags.Public | BindingFlags.NonPublic)).Where(field => !field.IsLiteral);
        Assert.Equal([typeof(StateRef)], statics.Select(field => field.FieldType));
        var fixture = new Fixture();
        var step = fixture.Project.Step(0);
        var milestone = (await fixture.FreezeAsync()).ToString();

        Assert.True((await fixture.CompareAsync(milestone, "current")).Difference.IsEmpty);
        fixture.Rename(step, "Payer");
        Assert.Equal(["label"], Change(await fixture.CompareAsync(milestone, "current"), StateObject.Step, ChangeNature.Changed, 1).Fields);
        await fixture.MapAsync(milestone);
        await fixture.MapAsync(milestone);

        Assert.Equal((4, 4), (fixture.Format.Thaws, fixture.Contents.Reads));
    }

    /// <summary>Witness: the filter of the comments of a frozen side removed makes the lines of another map appear.</summary>
    [Fact]
    public async Task The_view_of_a_side_carries_the_comments_of_its_map_alone()
    {
        var fixture = new Fixture();
        var project = fixture.Project;
        var first = project.Step(0);
        var second = project.Step(1);
        var flow = project.Flow(first, second);
        var (detail, lane) = project.SubMap(first);
        var below = project.Step(5, laneId: lane, mapId: detail);
        foreach (var stepId in new[] { first, below })
            project.Database.AddComment(new PresentationComment(stepId, $"Dit {stepId}", "fr", CommentSource.Manual, 1, TestProject.Now, project.Facilitator.Id));
        project.Database.AddFlowComment(new FlowPresentationComment(flow, "Passe", "fr", CommentSource.Manual, 1, TestProject.Now, project.Facilitator.Id));
        var milestone = (await fixture.FreezeAsync()).ToString();
        project.Database.AddComment(new PresentationComment(second, "Nouveau", "fr", CommentSource.Manual, 1, TestProject.Now, project.Facilitator.Id));

        var current = await fixture.As(project.Reader).MapAsync("current");
        Assert.Equal([first, second], current.PresentationComments.Select(line => line.StepId));
        Assert.Equal([flow], current.FlowPresentationComments.Select(line => line.FlowId));
        Assert.Equal([below], (await fixture.MapAsync("current", "1")).PresentationComments.Select(line => line.StepId));
        var frozen = await fixture.MapAsync(milestone);
        var codeOf = frozen.View.Steps.ToDictionary(step => step.Id, step => step.Code);
        Assert.Equal(["PRJ-E001"], frozen.PresentationComments.Select(line => codeOf[line.StepId]));
        Assert.Equal(frozen.View.Flows.Select(item => item.Id), frozen.FlowPresentationComments.Select(line => line.FlowId));
        var frozenBelow = await fixture.MapAsync(milestone, "1");
        Assert.Equal(frozenBelow.View.Steps.Select(step => step.Id), frozenBelow.PresentationComments.Select(line => line.StepId));
        Assert.Empty(frozenBelow.FlowPresentationComments);
    }

    /// <summary>A forged content whose two detailed maps detail each other, outside the tree of the root map (contre-audit 077, P0-1).</summary>
    [Fact(Timeout = 30000)]
    public async Task A_frozen_content_whose_maps_detail_each_other_compares_without_looping_and_they_are_not_found()
    {
        var fixture = new Fixture();
        var project = fixture.Project;
        project.Step(0);
        var reserved = project.NextId();
        var (upper, upperLane) = project.SubMap(reserved);
        var inUpper = project.Step(49, laneId: upperLane, mapId: upper);
        var (lower, lowerLane) = project.SubMap(inUpper);
        project.Database.Add(new Step(reserved, lower, lowerLane, "PRJ-E051", "Boucle", "fr", StepType.Task, 50, 0, null, AutomationStatus.Manual, null,
            TestProject.Now, project.Facilitator.Id, null, null, null, null, 1));
        var milestone = (await fixture.FreezeAsync()).ToString();
        project.Database.RemoveWhere<ProcessMap>(map => map.Id == upper || map.Id == lower);
        project.Database.RemoveWhere<Lane>(item => item.Id == upperLane || item.Id == lowerLane);
        project.Database.RemoveWhere<Step>(step => step.Id == reserved || step.Id == inUpper);

        var timeout = TestContext.Current.CancellationToken;
        Assert.True((await fixture.CompareAsync(milestone, "current")).Difference.IsEmpty);
        Assert.False(timeout.IsCancellationRequested);
        Assert.Equal(["PRJ-E001"], (await fixture.MapAsync(milestone)).View.Steps.Select(step => step.Code));
        foreach (var number in new[] { "50", "51" })
            Assert.Equal(ErrorCodes.NotFound, (await RefusedAsync(() => fixture.MapAsync(milestone, number))).Code);
    }
}
