// TargetOriginTests.cs
// The milestone of origin a target state sets at its creation, through the template of the user requests and the doubles of the formats (3.5, ADR 127, point 9): its own state frozen, named by its reference, no milestone of the source, and no target at all when its content is too large.

using System.Text.Json;
using Topogenia.Application.Audit;
using Topogenia.Application.Exchange;
using Topogenia.Application.Milestones;
using Topogenia.Application.Ports;
using Topogenia.Application.Snapshots;
using Topogenia.Application.Tests.Support;
using Topogenia.Application.Tests.Users;
using Topogenia.Domain.Errors;
using Topogenia.Domain.Milestones;
using Topogenia.Domain.Model;
using Topogenia.Domain.Values;
using Topogenia.Domain.Workspace;

namespace Topogenia.Application.Tests.Milestones;

public sealed class TargetOriginTests
{
    private static CancellationToken Token => TestContext.Current.CancellationToken;

    private sealed record FakeRead(string ProjectCode) : IReadPackage
    {
        public bool WithPeople => true;

        public IReadOnlyList<string> Logins => [];

        public IReadOnlyList<PackageMember> Members => [];

        public PackageCounts Counts => new(1, 1, 0, 0, 0, 0, 0, 0);

        public string? BaselineProjectCode => null;
    }

    /// <summary>
    /// The package of a target state written and read again in memory: the writer keeps the request; the reader rebuilds
    /// the records of the source under new identifiers and the code of the plan, the milestones of the source among them
    /// when <see cref="CarryMilestones"/> (a package that would carry them, which the target must still leave out).
    /// </summary>
    private sealed class RoundTrip : IPackageExporter, IPackageImporter
    {
        private ProjectWorkspace? source;

        public PackageRequest? Request { get; private set; }

        public bool CarryMilestones { get; init; }

        public IReadOnlySet<Guid> UsersNamedBy(ProjectWorkspace workspace) => new HashSet<Guid>();

        public byte[] Write(PackageRequest request)
        {
            Request = request;
            source = request.Workspace;
            return [1];
        }

        public string FileName(Project project, DateTime exportedAt) => $"{project.Code}.package";

        public IReadOnlyList<PackageText> Describe(ProjectWorkspace workspace) => [];

        public IReadPackage Read(byte[] content) => new FakeRead(source!.Project.Code);

        public IReadOnlyList<IRecord> Build(IReadPackage package, ImportPlan plan) => Rebuild(package, plan).Records;

        public RebuiltPackage Rebuild(IReadPackage package, ImportPlan plan)
        {
            var context = plan.Context;
            var at = new DateTime(2026, 9, 1, 0, 0, 0, DateTimeKind.Utc);
            var project = source!.Project with { Id = context.NewId(), Code = plan.ProjectCode, BaselineProjectId = null };
            var map = source.RootMap with { Id = context.NewId(), ProjectId = project.Id };
            var lane = source.All<Lane>().First() with { Id = context.NewId(), MapId = map.Id, Code = plan.ProjectCode + "-C01" };
            List<IRecord> records = [project, new ProjectCounter(project.Id, CounterKind.Step, 0), new ProjectCounter(project.Id, CounterKind.Lane, 1),
                new ProjectCounter(project.Id, CounterKind.PainPoint, 0), map, lane];
            if (CarryMilestones)
                records.AddRange(source.All<Milestone>().Select(milestone => milestone with { Id = context.NewId(), ProjectId = project.Id, CreatedAt = at }));
            return new RebuiltPackage(records, []);
        }
    }

    private sealed class Fixture
    {
        public UsersFixture Users { get; } = new();

        public FrozenContentsDouble Format { get; } = new();

        public RoundTrip Package { get; init; } = new();

        public Task<ImportedProject> CreateAsync(string label = "État d’origine") =>
            Users.ActingAs(Users.Project.Admin).Runner.RunAsync(
                new CreateTargetStateCommand(new TargetStatePorts(Package, Package, Format), Users.Project.ProjectId, "CIBLE", "Achats, état cible", label),
                Token);

        public IReadOnlyList<Milestone> HeadersOf(Guid projectId) => [.. Users.Database.All<Milestone>().Where(header => header.ProjectId == projectId)];
    }

    [Fact]
    public async Task A_new_target_state_keeps_its_state_of_origin_named_by_its_reference()
    {
        var fixture = new Fixture();

        var target = await fixture.CreateAsync();

        var origin = Assert.Single(fixture.HeadersOf(target.Id));
        Assert.Equal(("État d’origine", (string?)null, MilestoneKind.Origin), (origin.Name, origin.Note, origin.Kind));
        var kept = (await fixture.Users.Milestones.ReadAsync(origin.Id, Token))!;
        Assert.Equal(fixture.Format.Mark(kept), new ContentMark(origin.ContentSha256, origin.ContentBytes));
        // The content freezes the target itself, under its own code, once its copy is written: the reference photo with it.
        var frozen = fixture.Format.SnapshotOf(kept, fixture.Format.Mark(kept));
        Assert.Equal(target.Id, frozen.ProjectId);
        // The in-memory store loads every record of its database: the target is read among them by its identifier.
        Assert.Equal("CIBLE", frozen.Records.OfType<Project>().Single(project => project.Id == target.Id).Code);
        Assert.Single(frozen.Records.OfType<StreamSnapshot>(), snapshot => snapshot.ProjectId == target.Id && snapshot.Origin == SnapshotOrigin.Baseline);
        var audit = fixture.Users.Database.All<AuditEvent>().Single(audit => audit.Kind == AuditKinds.MilestoneSet);
        Assert.Equal(MilestoneAudit.Of(origin), audit.Details);
        Assert.Equal(target.Id, audit.ProjectId);
    }

    [Fact]
    public async Task No_milestone_of_the_source_goes_into_the_target()
    {
        var fixture = new Fixture { Package = new RoundTrip { CarryMilestones = true } };
        var users = fixture.Users;
        users.Database.Add(new Milestone(users.Project.NextId(), users.Project.ProjectId, "De la source", null, MilestoneKind.Milestone, new string('c', 64), 9,
            TestProject.Now, users.Project.Facilitator.Id, null, null, 1));

        var target = await fixture.CreateAsync();

        Assert.Null(fixture.Package.Request!.MilestoneContents);
        Assert.Equal([MilestoneKind.Origin], fixture.HeadersOf(target.Id).Select(header => header.Kind));
    }

    [Fact]
    public async Task A_target_state_too_large_is_not_created_at_all()
    {
        var fixture = new Fixture();
        fixture.Format.MarkBytes = MilestoneRules.ContentBytesMax + 1;
        var before = fixture.Users.Database.All<IRecord>().Count();

        var refusal = await Assert.ThrowsAsync<DomainException>(() => fixture.CreateAsync());

        Assert.Equal((ErrorCodes.MilestoneVolume, (object?)MilestoneRules.ContentBytesMax), (refusal.Code, refusal.Details["max"]));
        Assert.Equal(before, fixture.Users.Database.All<IRecord>().Count());
        Assert.DoesNotContain(fixture.Users.Database.All<Project>(), project => project.Code == "CIBLE");
        Assert.Empty(fixture.Users.Database.MilestoneDocuments);

        // At the bound exactly, the target is created with its origin.
        fixture.Format.MarkBytes = MilestoneRules.ContentBytesMax;
        var target = await fixture.CreateAsync();
        Assert.Equal(MilestoneRules.ContentBytesMax, Assert.Single(fixture.HeadersOf(target.Id)).ContentBytes);
    }

    [Fact]
    public async Task The_origin_cannot_be_deleted()
    {
        var fixture = new Fixture();
        var target = await fixture.CreateAsync();
        var origin = Assert.Single(fixture.HeadersOf(target.Id));
        var users = fixture.Users;
        var ports = new MilestonePorts(fixture.Format, users.Milestones, users.Voices, users.Project.Clock, AppSettings.Default);

        var refusal = await Assert.ThrowsAsync<DomainException>(() =>
            users.Commands.RunAsync(DeleteMilestoneCommand.WithVersion(ports, target.Id, origin.Id, 1), Token));

        Assert.Equal((ErrorCodes.InvalidValue, (object?)"kind"), (refusal.Code, refusal.Details["field"]));
        Assert.Single(fixture.HeadersOf(target.Id));
        Assert.NotNull(await users.Milestones.ReadAsync(origin.Id, Token));
        Assert.Equal(JsonSerializer.Serialize(new { mode = "target", source = users.Project.ProjectId }),
            users.Database.All<AuditEvent>().Single(audit => audit.Kind == AuditKinds.ProjectImported).Details);
    }
}
