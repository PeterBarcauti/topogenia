// AttachmentContentsOfCopiesTests.cs
// The contents of the attachments follow the two whole copies of a project (3.6, lot 13, task 13.21): a milestone opened as a new project and a new target state take the bytes of their source, and no link of a milestone to a content goes with them; a milestone one content of which its project lost, or keeps damaged, does not open.

using Topogenia.Application.Milestones;
using Topogenia.Application.Ports;
using Topogenia.Application.Snapshots;
using Topogenia.Application.Tests.Support;
using Topogenia.Application.Tests.Users;
using Topogenia.Domain.Errors;
using Topogenia.Domain.Model;
using Topogenia.Domain.Values;
using Topogenia.Domain.Workspace;

namespace Topogenia.Application.Tests.Milestones;

public sealed class AttachmentContentsOfCopiesTests
{
    // The marks are those of the bytes the project keeps (WithAttachments): a copy checks them.
    private static readonly string Photo = InMemoryMilestoneContentStore.MarkOf([1, 2, 3]);

    private static readonly string Diagram = InMemoryMilestoneContentStore.MarkOf([4, 5, 6]);

    private static readonly string Kept = InMemoryMilestoneContentStore.MarkOf([7, 8, 9]);

    private static CancellationToken Token => TestContext.Current.CancellationToken;

    private static MapAttachment Header(TestProject project, string mark, string name) =>
        new(project.NextId(), project.ProjectId, project.RootMapId, AttachmentKind.Photo, name, AttachmentMediaType.Png, mark, 3, 640, 480,
            TestProject.Now, project.Facilitator.Id, null, null, null, null, 1);

    private sealed record FakeRead(string ProjectCode) : IReadPackage
    {
        public bool WithPeople => true;

        public IReadOnlyList<string> Logins => [];

        public IReadOnlyList<PackageMember> Members => [];

        public PackageCounts Counts => new(1, 1, 0, 0, 0, 0, 0, 0);

        public string? BaselineProjectCode => null;
    }

    /// <summary>
    /// A format that carries the headers of the attachments of what it reads, under new identifiers, and what a hostile
    /// content could add: a milestone and the link of a milestone to a content.
    /// </summary>
    private sealed class Carrying : IPackageExporter, IPackageImporter
    {
        private ProjectWorkspace? written;

        public PackageRequest? Request { get; private set; }

        public IReadOnlySet<Guid> UsersNamedBy(ProjectWorkspace workspace) => new HashSet<Guid>();

        public byte[] Write(PackageRequest request)
        {
            Request = request;
            written = request.Workspace;
            return [1];
        }

        public IReadOnlyList<PackageText> Describe(ProjectWorkspace workspace) => [];

        public string FileName(Project project, DateTime exportedAt) => "paquet";

        public IReadPackage Read(byte[] content) => new FakeRead(written!.Project.Code);

        public IReadOnlyList<IRecord> Build(IReadPackage package, ImportPlan plan) => Rebuild(package, plan).Records;

        public RebuiltPackage Rebuild(IReadPackage package, ImportPlan plan)
        {
            var source = package is FrozenReadPackage frozen ? new ProjectWorkspace(frozen.Snapshot.ProjectId, frozen.Snapshot.Records) : written!;
            var context = plan.Context;
            var project = source.Project with { Id = context.NewId(), Code = plan.ProjectCode, BaselineProjectId = null };
            var map = source.RootMap with { Id = context.NewId(), ProjectId = project.Id };
            var lane = source.All<Lane>().First(lane => lane.MapId == source.RootMap.Id) with { Id = context.NewId(), MapId = map.Id, Code = plan.ProjectCode + "-C01" };
            var milestone = new Milestone(context.NewId(), project.Id, "Glissé", null, MilestoneKind.Milestone, new string('f', 64), 9, context.Now, context.ActorId, null, null, 1);
            List<IRecord> records = [project, new ProjectCounter(project.Id, CounterKind.Step, 0), new ProjectCounter(project.Id, CounterKind.Lane, 1),
                new ProjectCounter(project.Id, CounterKind.PainPoint, 0), map, lane, milestone, new MilestoneAttachment(milestone.Id, Kept, 3)];
            records.AddRange(source.All<MapAttachment>().Where(header => header.ProjectId == source.ProjectId && header.DeletedAt is null)
                .Select(header => header with { Id = context.NewId(), ProjectId = project.Id, MapId = map.Id }));
            return new RebuiltPackage(records, []);
        }
    }

    private static UsersFixture WithAttachments()
    {
        var users = new UsersFixture();
        var project = users.Project;
        project.Database.Add(Header(project, Photo, "tableau.png"));
        project.Database.Add(Header(project, Photo, "tableau-copie.png"));
        project.Database.Add(Header(project, Diagram, "schema.png"));
        project.Database.Add(Header(project, Kept, "retiree.png") with { DeletedAt = TestProject.Now, DeletionBatchId = project.NextId() });
        foreach (var (mark, bytes) in new[] { (Photo, new byte[] { 1, 2, 3 }), (Diagram, new byte[] { 4, 5, 6 }), (Kept, new byte[] { 7, 8, 9 }) })
            users.Milestones.AttachmentBytes[(project.ProjectId, mark)] = bytes;
        return users;
    }

    [Fact]
    public async Task A_milestone_opened_as_a_new_project_takes_the_contents_its_attachments_cite_and_no_link_of_a_milestone()
    {
        var users = WithAttachments();
        var project = users.Project;
        var ports = new MilestonePorts(new FrozenContentsDouble(), users.Milestones, users.Voices, project.Clock, AppSettings.Default);
        var milestone = (await users.Commands.RunAsync(new SetMilestoneCommand(ports, project.ProjectId, "Avant", null), Token)).Result;
        users.ActingAs(project.Admin);

        var opened = await users.Runner.RunAsync(new OpenMilestoneCommand(ports, new Carrying(), project.ProjectId, milestone, "ESSAI", null), Token);

        var headers = project.Database.All<MapAttachment>().Where(header => header.ProjectId == opened.Id).ToList();
        Assert.Equal(["schema.png", "tableau-copie.png", "tableau.png"], headers.Select(header => header.Name).Order(StringComparer.Ordinal));
        // Each content once, from the project of the milestone to the new one, where its bytes are read.
        var copy = Assert.Single(users.Milestones.AttachmentCopies);
        Assert.Equal((project.ProjectId, opened.Id), (copy.SourceProjectId, copy.TargetProjectId));
        Assert.Equal([Photo, Diagram], copy.Marks.Order(StringComparer.Ordinal));
        var read = await users.Milestones.ReadAttachmentsAsync(opened.Id, [Photo, Diagram, Kept], Token);
        Assert.Equal([Photo, Diagram], read.Keys.Order(StringComparer.Ordinal));
        Assert.Equal(new byte[] { 1, 2, 3 }, read[Photo]);
        Assert.Equal(new byte[] { 4, 5, 6 }, read[Diagram]);
        // A frozen content brings neither a milestone nor the link of a milestone to a content.
        Assert.DoesNotContain(project.Database.All<Milestone>(), header => header.ProjectId == opened.Id);
        // The only links are those the milestone of the source got when it was set: one per content its live attachments cite.
        var links = project.Database.All<MilestoneAttachment>().ToList();
        Assert.All(links, link => Assert.Equal(milestone, link.MilestoneId));
        Assert.Equal([Photo, Diagram], links.Select(link => link.ContentSha256).Order(StringComparer.Ordinal));
    }

    /// <summary>The bytes of a photo its project no longer keeps, or keeps damaged: the milestone is refused as one that does not read, and the unit writes nothing.</summary>
    [Theory]
    [InlineData(false)]
    [InlineData(true)]
    public async Task A_milestone_one_content_of_which_its_project_lost_or_keeps_damaged_is_unreadable_and_opens_no_project(bool damaged)
    {
        var users = WithAttachments();
        var project = users.Project;
        var ports = new MilestonePorts(new FrozenContentsDouble(), users.Milestones, users.Voices, project.Clock, AppSettings.Default);
        var milestone = (await users.Commands.RunAsync(new SetMilestoneCommand(ports, project.ProjectId, "Avant", null), Token)).Result;
        if (damaged)
            users.Milestones.AttachmentBytes[(project.ProjectId, Diagram)] = [4, 5, 7];
        else
            users.Milestones.AttachmentBytes.Remove((project.ProjectId, Diagram));
        users.ActingAs(project.Admin);

        var refusal = await Assert.ThrowsAsync<DomainException>(() =>
            users.Runner.RunAsync(new OpenMilestoneCommand(ports, new Carrying(), project.ProjectId, milestone, "ESSAI", null), Token));

        Assert.Equal((MilestoneErrors.Unreadable, RefusalKind.Conflict, (object?)milestone), (refusal.Code, refusal.Kind, refusal.Details["milestone"]));
        Assert.Equal(project.ProjectId, Assert.Single(project.Database.All<Project>()).Id);
        Assert.All(project.Database.All<MapAttachment>(), header => Assert.Equal(project.ProjectId, header.ProjectId));
    }

    [Fact]
    public async Task A_milestone_opened_without_attachments_copies_no_content()
    {
        var users = new UsersFixture();
        var project = users.Project;
        var ports = new MilestonePorts(new FrozenContentsDouble(), users.Milestones, users.Voices, project.Clock, AppSettings.Default);
        var milestone = (await users.Commands.RunAsync(new SetMilestoneCommand(ports, project.ProjectId, "Avant", null), Token)).Result;
        users.ActingAs(project.Admin);

        await users.Runner.RunAsync(new OpenMilestoneCommand(ports, new Carrying(), project.ProjectId, milestone, "ESSAI", null), Token);

        Assert.Empty(users.Milestones.AttachmentCopies);
    }

    [Fact]
    public async Task A_new_target_state_gives_the_contents_of_its_source_to_the_format_and_keeps_them_for_itself()
    {
        var users = WithAttachments();
        var project = users.Project;
        var format = new Carrying();

        var target = await users.ActingAs(project.Admin).Runner.RunAsync(
            new CreateTargetStateCommand(new TargetStatePorts(format, format, new FrozenContentsDouble()), project.ProjectId, "CIBLE", "Achats, état cible", "État d’origine"),
            Token);

        // The writer of the package gets the bytes of every live attachment of the source: without them it would refuse to cite them.
        var given = format.Request!.AttachmentContents;
        Assert.Equal([Photo, Diagram], given.Keys.Order(StringComparer.Ordinal));
        Assert.Equal(new byte[] { 1, 2, 3 }, given[Photo]);
        Assert.Equal(new byte[] { 4, 5, 6 }, given[Diagram]);
        // The target reads its own contents, and takes no link of a milestone of what it read.
        var headers = project.Database.All<MapAttachment>().Where(header => header.ProjectId == target.Id).ToList();
        Assert.Equal(3, headers.Count);
        var read = await users.Milestones.ReadAttachmentsAsync(target.Id, [Photo, Diagram, Kept], Token);
        Assert.Equal([Photo, Diagram], read.Keys.Order(StringComparer.Ordinal));
        Assert.DoesNotContain(project.Database.All<MilestoneAttachment>(), link => link.ContentSha256 == Kept);
    }
}
