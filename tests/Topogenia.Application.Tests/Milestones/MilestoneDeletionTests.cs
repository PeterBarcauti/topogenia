// MilestoneDeletionTests.cs
// The deletion of a milestone through the command template (3.5, ADR 127, point 4): its content erased then its header, never the origin, checked on the version of the milestone, facilitator only, audited without a text, outside the operation log.

using System.Text.Json;
using Topogenia.Application.Audit;
using Topogenia.Application.Milestones;
using Topogenia.Application.Ports;
using Topogenia.Application.Tests.Support;
using Topogenia.Domain.Errors;
using Topogenia.Domain.Model;
using Topogenia.Domain.Values;

namespace Topogenia.Application.Tests.Milestones;

public sealed class MilestoneDeletionTests
{
    private const string Name = "Avant l’atelier";
    private const string Note = "Revue des achats avec le service qualité";

    private static CancellationToken Token => TestContext.Current.CancellationToken;

    /// <summary>A project with the doubles of the milestones, and a milestone kept with its two documents, written outside any unit.</summary>
    private sealed class Fixture
    {
        public Fixture()
        {
            Contents = new InMemoryMilestoneContentStore(Project.Database);
            Ports = new MilestonePorts(new FrozenContentsDouble(), Contents, Project.Voices, Project.Clock, AppSettings.Default);
        }

        public TestProject Project { get; } = new();

        public InMemoryMilestoneContentStore Contents { get; }

        public MilestonePorts Ports { get; }

        /// <summary>A milestone of the project at version 1, with a `project.json` and a `maps.json` kept beside it.</summary>
        public Milestone Kept(MilestoneKind kind = MilestoneKind.Milestone)
        {
            var milestone = new Milestone(Project.NextId(), Project.ProjectId, Name, Note, kind, new string('a', 64), 42, TestProject.Now,
                Project.Facilitator.Id, null, null, 1);
            Project.Database.Add(milestone);
            Project.Database.AddMilestoneDocument(new MilestoneDocument(milestone.Id, "project.json", "2.5", "{\"code\":\"PRJ\"}\n"));
            Project.Database.AddMilestoneDocument(new MilestoneDocument(milestone.Id, "maps.json", "2.5", "{\"maps\":[]}\n"));
            return milestone;
        }

        public Task<Topogenia.Application.Commands.CommandOutcome<Guid>> DeleteAsync(Guid milestoneId, int? version = 1) =>
            Project.Runner.RunAsync(DeleteMilestoneCommand.WithVersion(Ports, Project.ProjectId, milestoneId, version), Token);

        public IReadOnlyList<Guid> Headers() => [.. Project.Database.All<Milestone>().Select(milestone => milestone.Id).Order()];

        public IReadOnlyList<Guid> DocumentsOf() => [.. Project.Database.MilestoneDocuments.Keys.Select(key => key.MilestoneId).Distinct().Order()];

        /// <summary>Asserts that the milestones and their rows are those given, and that nothing was erased nor written.</summary>
        public void AssertUnchanged(params Guid[] milestones)
        {
            Assert.Equal(milestones.Order(), Headers());
            Assert.Equal(milestones.Order(), DocumentsOf());
            Assert.Equal(2 * milestones.Length, Project.Database.MilestoneDocuments.Count);
            Assert.Empty(Contents.Erasures);
            Assert.Empty(Project.Database.All<AuditEvent>());
            Assert.Equal(0, Project.Database.Commits);
        }
    }

    [Fact]
    public async Task Deleting_a_milestone_erases_its_content_then_its_header()
    {
        var fixture = new Fixture();
        var deleted = fixture.Kept();
        var other = fixture.Kept();

        var outcome = await fixture.DeleteAsync(deleted.Id);

        Assert.Equal(deleted.Id, outcome.Result);
        Assert.Equal([other.Id], fixture.Headers());
        Assert.Equal([other.Id], fixture.DocumentsOf());
        Assert.Equal(2, fixture.Project.Database.MilestoneDocuments.Count);
        // One erasure, of the milestone deleted only; the in-memory foreign key refuses a header removed before its rows.
        Assert.Equal([deleted.Id], Assert.Single(fixture.Contents.Erasures));
        Assert.Equal(1, fixture.Project.Database.Commits);
    }

    [Fact]
    public async Task The_origin_is_never_deleted()
    {
        var fixture = new Fixture();
        var origin = fixture.Kept(MilestoneKind.Origin);

        var refusal = await Assert.ThrowsAsync<DomainException>(() => fixture.DeleteAsync(origin.Id));

        Assert.Equal((ErrorCodes.InvalidValue, (object?)"kind"), (refusal.Code, refusal.Details["field"]));
        fixture.AssertUnchanged(origin.Id);
    }

    [Fact]
    public async Task A_stale_version_is_a_conflict_and_erases_nothing()
    {
        var fixture = new Fixture();
        var milestone = fixture.Kept();

        var refusal = await Assert.ThrowsAsync<DomainException>(() => fixture.DeleteAsync(milestone.Id, version: 7));

        Assert.Equal(ErrorCodes.VersionConflict, refusal.Code);
        fixture.AssertUnchanged(milestone.Id);
    }

    [Fact]
    public async Task A_milestone_already_gone_is_not_found()
    {
        var fixture = new Fixture();
        var milestone = fixture.Kept();
        await fixture.DeleteAsync(milestone.Id);

        foreach (var version in new int?[] { 1, null })
        {
            var refusal = await Assert.ThrowsAsync<DomainException>(() => fixture.DeleteAsync(milestone.Id, version));
            Assert.Equal(ErrorCodes.NotFound, refusal.Code);
        }
        Assert.Single(fixture.Contents.Erasures);
    }

    [Fact]
    public async Task A_failure_of_the_store_keeps_the_header_and_its_content()
    {
        var fixture = new Fixture();
        var milestone = fixture.Kept();
        fixture.Contents.Fails = true;

        await Assert.ThrowsAsync<InvalidOperationException>(() => fixture.DeleteAsync(milestone.Id));

        fixture.AssertUnchanged(milestone.Id);
    }

    [Fact]
    public async Task Only_a_facilitator_deletes()
    {
        var fixture = new Fixture();
        var milestone = fixture.Kept();
        var project = fixture.Project;

        foreach (var (user, code) in new[]
        {
            (project.Reader, ErrorCodes.AccessDenied),
            (project.Contributor, ErrorCodes.AccessDenied),
            (project.Stranger, ErrorCodes.NotFound),
        })
        {
            project.ActingAs(user);
            var refusal = await Assert.ThrowsAsync<DomainException>(() => fixture.DeleteAsync(milestone.Id));
            Assert.Equal(code, refusal.Code);
        }
        fixture.AssertUnchanged(milestone.Id);

        // The administrator acts as a facilitator, member or not.
        project.ActingAs(project.Admin);
        await fixture.DeleteAsync(milestone.Id);
        Assert.Empty(fixture.Headers());
        Assert.Empty(project.Database.MilestoneDocuments);
    }

    [Fact]
    public async Task The_deletion_is_audited_without_name_nor_note()
    {
        var fixture = new Fixture();
        var milestone = fixture.Kept();

        await fixture.DeleteAsync(milestone.Id);

        var audit = Assert.Single(fixture.Project.Database.All<AuditEvent>());
        Assert.Equal((AuditKinds.MilestoneDeleted, (Guid?)fixture.Project.Facilitator.Id, (Guid?)fixture.Project.ProjectId),
            (audit.Kind, audit.UserId, audit.ProjectId));
        Assert.Equal(JsonSerializer.Serialize(new { milestone = milestone.Id }), audit.Details);
        Assert.DoesNotContain("atelier", audit.Details!, StringComparison.Ordinal);
        Assert.DoesNotContain("qualité", audit.Details!, StringComparison.Ordinal);
    }

    [Fact]
    public async Task The_deletion_is_out_of_the_journal()
    {
        var fixture = new Fixture();
        var milestone = fixture.Kept();

        var outcome = await fixture.DeleteAsync(milestone.Id);

        Assert.Null(outcome.OperationId);
        Assert.Null(outcome.View);
        Assert.Null(outcome.History);
        Assert.Empty(fixture.Project.Database.Entries);
        Assert.Null(new DeleteMilestoneCommand(fixture.Ports, fixture.Project.ProjectId, milestone.Id).LogKind);
    }

    [Fact]
    public async Task The_deletion_loads_the_milestones()
    {
        var fixture = new Fixture();
        var milestone = fixture.Kept();

        await fixture.DeleteAsync(milestone.Id);

        Assert.True(Assert.Single(fixture.Project.Database.LoadedContents).HasFlag(WorkspaceContent.Milestones));
    }
}
