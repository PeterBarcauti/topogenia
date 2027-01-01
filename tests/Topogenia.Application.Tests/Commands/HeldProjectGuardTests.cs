// HeldProjectGuardTests.cs
// The guard of the command template on a command that leaves the structure version: no changed record, no audit event, no journal forgotten, no refusal logged under the lock of the project (3.7, lot A).

using Topogenia.Application.Audit;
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

public sealed class HeldProjectGuardTests
{
    private static CancellationToken Token => TestContext.Current.CancellationToken;

    /// <summary>
    /// A command that leaves the structure version writes a cache beside the core and nothing else: whoever reads the
    /// version to know whether the project changed must never miss an effect. Each channel of the template that is
    /// neither a cache nor a read is a mistake of the code of such a command, refused whole, the unit rolled back.
    /// </summary>
    [Theory]
    [InlineData(HeldEffect.Record)]
    [InlineData(HeldEffect.Audit)]
    [InlineData(HeldEffect.ForgottenJournal)]
    public async Task A_command_that_leaves_the_structure_version_and_has_an_effect_of_a_structure_operation_is_refused_and_writes_nothing(HeldEffect effect)
    {
        var project = new TestProject();
        await project.Runner.RunAsync(new AddLaneProbe(project.RootMapId, "Achats"), Token);
        var (version, commits) = (project.Project.StructureVersion, project.Database.Commits);
        var journal = project.Database.Entries.ToList();
        Assert.Single(journal);

        var failure = await Assert.ThrowsAsync<InvalidOperationException>(() => project.Runner.RunAsync(new HeldProbe(project.ProjectId, project.RootMapId, effect), Token));

        Assert.Contains(nameof(HeldProbe), failure.Message, StringComparison.Ordinal);
        Assert.Equal((version, commits), (project.Project.StructureVersion, project.Database.Commits));
        Assert.Equal(journal, project.Database.Entries);
        Assert.Empty(project.Database.All<AuditEvent>());
        Assert.Equal(["Achats", "Acteur 1"], project.Database.All<Lane>().Select(lane => lane.Name).Order(StringComparer.Ordinal));
    }

    /// <summary>The same command without any of these effects runs: the guard refuses the effects, not the held project.</summary>
    [Fact]
    public async Task A_command_that_leaves_the_structure_version_and_only_reads_runs_and_holds_the_project()
    {
        var project = new TestProject();
        var before = project.Project.StructureVersion;
        var outcome = await project.Runner.RunAsync(new HeldProbe(project.ProjectId, project.RootMapId, HeldEffect.None), Token);
        Assert.True(outcome.Result);
        Assert.Equal((before, before), (outcome.StructureVersion, project.Project.StructureVersion));
        Assert.Equal(["access", "hold", "load"], project.Database.Calls);
    }

    /// <summary>
    /// A refusal such a command says it logs is not logged: the unit that logs a refusal locks the project, which moves
    /// its version, and writes the journal. The refusal comes back as it is, nothing held nor written after it.
    /// </summary>
    [Fact]
    public async Task A_command_that_leaves_the_structure_version_never_logs_a_refusal_under_the_lock_of_the_project()
    {
        var project = new TestProject();
        await project.Runner.RunAsync(new AddLaneProbe(project.RootMapId, "Achats"), Token);
        var (version, commits) = (project.Project.StructureVersion, project.Database.Commits);
        var journal = project.Database.Entries.ToList();
        Assert.Single(journal);
        project.Database.Calls.Clear();

        var refusal = await Assert.ThrowsAsync<DomainException>(() => project.Runner.RunAsync(new RefusedProbe(project.ProjectId, project.RootMapId), Token));

        Assert.Equal(ErrorCodes.NotFound, refusal.Code);
        Assert.Equal(["access", "hold", "load"], project.Database.Calls);
        Assert.Equal((version, commits), (project.Project.StructureVersion, project.Database.Commits));
        Assert.Equal(journal, project.Database.Entries);
    }

    public enum HeldEffect
    {
        None,
        Record,
        Audit,
        ForgottenJournal,
    }

    /// <summary>A command that holds the project without moving its version, with one effect of a structure operation at most.</summary>
    [RequiresRole(MemberRole.Facilitator)]
    private sealed class HeldProbe(Guid projectId, Guid mapId, HeldEffect effect) : ProjectCommand<bool>(AccessTarget.Project(projectId))
    {
        public override bool ReadsMapView => false;

        public override bool MovesStructureVersion => false;

        public override string? AuditKind => effect == HeldEffect.Audit ? AuditKinds.MembersChanged : null;

        public override bool ForgetsOperations => effect == HeldEffect.ForgottenJournal;

        public override Guid? MapOf(ProjectWorkspace workspace) => null;

        public override bool Execute(ProjectWorkspace workspace, OperationContext context)
        {
            if (effect == HeldEffect.Record)
                LaneOperations.Add(workspace, context, new AddLaneRequest(mapId, "Visites"));
            return true;
        }
    }

    /// <summary>A command that holds the project without moving its version, refused by the domain, and that says it logs its refusals.</summary>
    [RequiresRole(MemberRole.Facilitator)]
    private sealed class RefusedProbe(Guid projectId, Guid mapId) : ProjectCommand<bool>(AccessTarget.Project(projectId))
    {
        public override bool ReadsMapView => false;

        public override bool MovesStructureVersion => false;

        public override Guid? MapOf(ProjectWorkspace workspace) => null;

        public override bool Execute(ProjectWorkspace workspace, OperationContext context) => throw DomainException.NotFound();

        public override bool LogsRefusal(DomainException refusal) => true;

        public override async Task LogRefusalAsync(IOperationLog log, Guid userId, CancellationToken cancellationToken)
        {
            var entries = await log.EntriesAsync(mapId, userId, cancellationToken);
            await log.RemoveAsync([.. entries.Select(entry => entry.Id)], cancellationToken);
        }
    }
}
