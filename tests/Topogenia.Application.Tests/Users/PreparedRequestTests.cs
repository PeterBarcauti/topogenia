// PreparedRequestTests.cs
// The requests whose reads are of one state (ADR 164): those that read a project they do not lock before they write (one consistent read, ended before the unit of work, the right checked twice, the writing run again from what was read once), those that only read, through several ports; and no other request changed.

using System.Reflection;
using Topogenia.Application.Authorization;
using Topogenia.Application.Commands;
using Topogenia.Application.Exchange;
using Topogenia.Application.Milestones;
using Topogenia.Application.Ports;
using Topogenia.Application.Presentation;
using Topogenia.Application.Projects;
using Topogenia.Application.Snapshots;
using Topogenia.Domain.Errors;
using Topogenia.Domain.Model;
using Topogenia.Domain.Projects;
using Topogenia.Domain.Values;

namespace Topogenia.Application.Tests.Users;

/// <summary>A request that notes when it prepares and when it runs among the calls of the template, and answers what it prepared last.</summary>
[RequiresRole(MemberRole.Reader)]
public sealed class PreparedRequest(UsersFixture fixture, bool locks = false, bool unit = true, Action? meanwhile = null) : UserRequest<int>
{
    private int prepared;

    public override AccessTarget? Target => AccessTarget.Project(fixture.Project.ProjectId);

    public override bool InUnitOfWork => unit;

    public override bool LocksTarget => locks;

    public override bool PreparesInSnapshot => true;

    public override Task PrepareAsync(UserScope scope, CancellationToken cancellationToken)
    {
        fixture.Database.Calls.Add("prepare");
        Assert.Equal((true, false), (fixture.Snapshot.IsOpen, fixture.Database.InTransaction));
        prepared++;
        meanwhile?.Invoke();
        return Task.CompletedTask;
    }

    public override Task<int> RunAsync(UserScope scope, CancellationToken cancellationToken)
    {
        fixture.Database.Calls.Add("run");
        Assert.Equal((false, true), (fixture.Snapshot.IsOpen, fixture.Database.InTransaction));
        return Task.FromResult(prepared);
    }
}

/// <summary>A request that only reads, through several ports: it notes whether its reads are in a snapshot.</summary>
[RequiresRole(MemberRole.Reader)]
public sealed class OneStateRequest(UsersFixture fixture, bool reads = true, bool unit = false) : UserRequest<bool>
{
    public override AccessTarget? Target => AccessTarget.Project(fixture.Project.ProjectId);

    public override bool InUnitOfWork => unit;

    public override bool ReadsInSnapshot => reads;

    public override Task<bool> RunAsync(UserScope scope, CancellationToken cancellationToken)
    {
        fixture.Database.Calls.Add("run");
        return Task.FromResult(fixture.Snapshot.IsOpen);
    }
}

public sealed class PreparedRequestTests
{
    private static CancellationToken Token => TestContext.Current.CancellationToken;

    [Theory]
    [InlineData(false, new[] { "access", "prepare", "access", "run" })]
    [InlineData(true, new[] { "access", "prepare", "access", "lock", "run" })]
    public async Task What_is_written_is_read_in_one_snapshot_closed_before_the_unit_and_the_target_is_locked_in_the_unit_alone(bool locks, string[] calls)
    {
        var fixture = new UsersFixture();
        Assert.Equal(1, await fixture.Runner.RunAsync(new PreparedRequest(fixture, locks), Token));
        Assert.Equal(calls, fixture.Database.Calls);
        Assert.Equal((1, 1, 1), (fixture.Snapshot.Runs, fixture.Project.Unit.Attempts, fixture.Database.Commits));
    }

    [Fact]
    public async Task A_unit_run_again_after_a_transient_failure_writes_from_what_was_read_once()
    {
        var fixture = new UsersFixture();
        fixture.Database.CommitFailures.Enqueue(new TimeoutException());
        Assert.Equal(1, await fixture.Runner.RunAsync(new PreparedRequest(fixture), Token));
        Assert.Equal(["access", "prepare", "access", "run", "access", "run"], fixture.Database.Calls);
        Assert.Equal((1, 2, 1), (fixture.Snapshot.Runs, fixture.Project.Unit.Attempts, fixture.Database.Commits));
    }

    [Fact]
    public async Task A_reading_run_again_whole_leaves_what_it_read_last()
    {
        var fixture = new UsersFixture();
        fixture.Snapshot.Again = 1;
        Assert.Equal(2, await fixture.Runner.RunAsync(new PreparedRequest(fixture), Token));
        Assert.Equal(["access", "prepare", "access", "prepare", "access", "run"], fixture.Database.Calls);
    }

    [Fact]
    public async Task The_right_is_checked_before_anything_is_prepared_and_again_in_the_unit()
    {
        var fixture = new UsersFixture();
        fixture.ActingAs(fixture.Project.Stranger);
        Assert.Equal(ErrorCodes.NotFound, (await Assert.ThrowsAsync<DomainException>(() => fixture.Runner.RunAsync(new PreparedRequest(fixture), Token))).Code);
        Assert.Equal(["access"], fixture.Database.Calls);

        fixture.Database.Calls.Clear();
        fixture.ActingAs(fixture.Project.Reader);
        var removed = new PreparedRequest(fixture, meanwhile: () => fixture.Database.RemoveWhere<ProjectMember>(member => member.UserId == fixture.Project.Reader.Id));
        Assert.Equal(ErrorCodes.NotFound, (await Assert.ThrowsAsync<DomainException>(() => fixture.Runner.RunAsync(removed, Token))).Code);
        Assert.Equal(["access", "prepare", "access"], fixture.Database.Calls);
        Assert.Equal(0, fixture.Database.Commits);
    }

    [Fact]
    public async Task A_request_that_prepares_without_a_unit_of_work_is_never_run()
    {
        var fixture = new UsersFixture();
        await Assert.ThrowsAsync<InvalidOperationException>(() => fixture.Runner.RunAsync(new PreparedRequest(fixture, unit: false), Token));
        Assert.Empty(fixture.Database.Calls);
    }

    [Fact]
    public async Task A_request_that_prepares_nothing_opens_no_snapshot()
    {
        var fixture = new UsersFixture();
        fixture.ActingAs(fixture.Project.Admin);
        await fixture.Runner.RunAsync(new CreateProjectCommand(new CreateProjectRequest("VIS", "Visites")), Token);
        await fixture.Runner.RunAsync(new ListProjectsQuery(), Token);
        Assert.Equal((0, 1), (fixture.Snapshot.Runs, fixture.Project.Unit.Attempts));
    }

    [Fact]
    public async Task A_read_of_several_ports_takes_one_snapshot_its_right_included_and_no_unit()
    {
        var fixture = new UsersFixture();
        Assert.True(await fixture.Runner.RunAsync(new OneStateRequest(fixture), Token));
        Assert.Equal((1, 0), (fixture.Snapshot.Runs, fixture.Project.Unit.Attempts));
        Assert.False(await fixture.Runner.RunAsync(new OneStateRequest(fixture, reads: false), Token));
        Assert.Equal(1, fixture.Snapshot.Runs);

        fixture.Database.Calls.Clear();
        fixture.ActingAs(fixture.Project.Stranger);
        Assert.Equal(ErrorCodes.NotFound, (await Assert.ThrowsAsync<DomainException>(() => fixture.Runner.RunAsync(new OneStateRequest(fixture), Token))).Code);
        Assert.Equal(["access"], fixture.Database.Calls);
    }

    [Fact]
    public async Task A_request_that_reads_in_a_snapshot_and_writes_in_a_unit_is_never_run()
    {
        var fixture = new UsersFixture();
        await Assert.ThrowsAsync<InvalidOperationException>(() => fixture.Runner.RunAsync(new OneStateRequest(fixture, unit: true), Token));
        Assert.Empty(fixture.Database.Calls);
    }

    /// <summary>The requests of the product that declare the property given.</summary>
    private static IEnumerable<string> Declaring(string property) => typeof(UserRunner).Assembly.GetTypes()
        .Where(type => type.GetProperty(property, BindingFlags.Public | BindingFlags.Instance | BindingFlags.DeclaredOnly) is not null && !type.IsAbstract)
        .Select(type => type.Name).Order(StringComparer.Ordinal);

    /// <summary>A request more that prepares enters this list on purpose, once what it decides on is read again in its unit.</summary>
    [Fact]
    public void Five_requests_prepare_what_they_write() => Assert.Equal(
        [nameof(CreateTargetStateCommand), nameof(DuplicateProjectCommand), nameof(OpenMilestoneCommand), nameof(OpenPmapCommand), nameof(RefreshBaselineCommand)],
        Declaring(nameof(PreparedRequest.PreparesInSnapshot)));

    /// <summary>The reads whose answer puts several ports together, but the two previews of a fingerprint, which read the package alone.</summary>
    [Fact]
    public void Five_requests_read_through_several_ports_in_one_state() => Assert.Equal(
        [nameof(BaselineSourceQuery), nameof(PreviewImportQuery), nameof(PreviewReplacementQuery), nameof(ReadFlowPresentationCommentsQuery), nameof(ReadPresentationCommentsQuery)],
        Declaring(nameof(OneStateRequest.ReadsInSnapshot)));
}
