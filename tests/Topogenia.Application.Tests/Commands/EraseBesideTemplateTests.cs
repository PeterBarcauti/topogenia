// EraseBesideTemplateTests.cs
// The hook of the command template that erases beside the closed core (ADR 127, point 4): run after the domain and the commit of the workspace, before the change set is written, in the same unit; never run on a refusal of the domain; a failure writes nothing.

using Topogenia.Application.Authorization;
using Topogenia.Application.Commands;
using Topogenia.Application.Ports;
using Topogenia.Application.Tests.Support;
using Topogenia.Domain.Errors;
using Topogenia.Domain.Lanes;
using Topogenia.Domain.Model;
using Topogenia.Domain.Values;
using Topogenia.Domain.Workspace;

namespace Topogenia.Application.Tests.Commands;

public sealed class EraseBesideTemplateTests
{
    private static CancellationToken Token => TestContext.Current.CancellationToken;

    /// <summary>A command that adds a lane, or is refused by the domain, and notes among the calls of the database when its hook runs.</summary>
    [RequiresRole(MemberRole.Facilitator)]
    private sealed class EraseProbe(TestProject project, bool refused = false, bool fails = false)
        : ProjectCommand<LaneResult>(AccessTarget.Map(project.RootMapId))
    {
        public ChangeSet? Given { get; private set; }

        public int Erasures { get; private set; }

        public override string? LogKind => "lane.add";

        public override Guid? MapOf(ProjectWorkspace workspace) => Target.Id;

        public override LaneResult Execute(ProjectWorkspace workspace, OperationContext context)
        {
            project.Database.Calls.Add("domain");
            return refused
                ? throw DomainException.NotFound()
                : LaneOperations.Add(workspace, context, new AddLaneRequest(Target.Id, "Achats"));
        }

        public override Task EraseBesideAsync(ChangeSet changes, CancellationToken cancellationToken)
        {
            Erasures++;
            Given = changes;
            project.Database.Calls.Add("erase-beside");
            return fails ? throw new InvalidOperationException("refused") : Task.CompletedTask;
        }
    }

    [Fact]
    public async Task The_hook_runs_after_the_domain_and_before_the_writing()
    {
        var project = new TestProject();
        var command = new EraseProbe(project);

        await project.Runner.RunAsync(command, Token);

        Assert.Equal(["access", "lock", "load", "domain", "erase-beside", "save", "log"], project.Database.Calls);
        // The hook receives the change set the template writes next: the lane the domain added.
        var added = Assert.Single(command.Given!.Created<Lane>());
        Assert.Equal(added, project.Database.Get<Lane>(added.Key));
        Assert.Equal(1, project.Database.Commits);
    }

    [Fact]
    public async Task A_refusal_of_the_domain_erases_nothing()
    {
        var project = new TestProject();
        var command = new EraseProbe(project, refused: true);

        var refusal = await Assert.ThrowsAsync<DomainException>(() => project.Runner.RunAsync(command, Token));

        Assert.Equal(ErrorCodes.NotFound, refusal.Code);
        Assert.Equal(0, command.Erasures);
        Assert.DoesNotContain("erase-beside", project.Database.Calls);
        Assert.Equal(0, project.Database.Commits);
    }

    [Fact]
    public async Task A_failure_of_the_hook_writes_nothing()
    {
        var project = new TestProject();

        await Assert.ThrowsAsync<InvalidOperationException>(() => project.Runner.RunAsync(new EraseProbe(project, fails: true), Token));

        Assert.DoesNotContain("save", project.Database.Calls);
        Assert.Single(project.Database.All<Lane>());
        Assert.Empty(project.Database.Entries);
        Assert.Equal((0, 0), (project.Database.Commits, project.Project.StructureVersion));
    }

    [Fact]
    public async Task A_command_without_the_hook_erases_nothing_and_runs_as_before()
    {
        var project = new TestProject();

        await project.Runner.RunAsync(new AddLaneProbe(project.RootMapId, "Achats"), Token);

        Assert.Equal(["access", "lock", "load", "save", "log"], project.Database.Calls);
    }
}
