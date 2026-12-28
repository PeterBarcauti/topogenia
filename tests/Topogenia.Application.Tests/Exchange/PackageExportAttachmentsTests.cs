// PackageExportAttachmentsTests.cs
// The export hands the writer the contents of the attachments of the project (3.6, lot 13, task 13.21): those of its live headers and those its carried milestones cite; none for the export the version 3.5 reads.

using Topogenia.Application.Exchange;
using Topogenia.Application.Ports;
using Topogenia.Application.Tests.Coverage;
using Topogenia.Application.Tests.Support;
using Topogenia.Application.Tests.Users;
using Topogenia.Domain.Model;
using Topogenia.Domain.Values;
using Topogenia.Domain.Workspace;

namespace Topogenia.Application.Tests.Exchange;

public sealed class PackageExportAttachmentsTests
{
    private static readonly string Live = new('a', 64);

    private static readonly string Frozen = new('b', 64);

    private static readonly string Deleted = new('c', 64);

    private static CancellationToken Token => TestContext.Current.CancellationToken;

    private sealed class RecordingExporter : IPackageExporter
    {
        public PackageRequest? Request { get; private set; }

        public IReadOnlySet<Guid> UsersNamedBy(ProjectWorkspace workspace) => new HashSet<Guid>();

        public byte[] Write(PackageRequest request)
        {
            Request = request;
            return [1, 2, 3];
        }

        public WrittenPackage WriteWithFingerprint(PackageRequest request) =>
            new(Write(request), ContentSha256: null) { FormatVersion = "2.6", LeftOut = PackageLeftOut.None with { Notes = 2 }, LeftOutTranslations = 0 };

        public string FileName(Project project, DateTime exportedAt) => "paquet";

        public IReadOnlyList<PackageText> Describe(ProjectWorkspace workspace) => [];
    }

    private static (UsersFixture Fixture, RecordingExporter Exporter, PackageExport Export) Arrange()
    {
        var fixture = new UsersFixture();
        var project = fixture.Project;
        var exporter = new RecordingExporter();
        var export = new PackageExport(fixture.Queries, exporter, new CountingUserReader(fixture.Users), fixture.Projects, new InMemoryAuditStore(fixture.Database),
            project.Clock, project.CurrentUser, fixture.Comments, fixture.FlowComments, fixture.Voices, fixture.Milestones, new FrozenContentsDouble(), new InMemoryReadSnapshot());
        MapAttachment Header(string mark, string name) => new(project.NextId(), project.ProjectId, project.RootMapId, AttachmentKind.Photo, name,
            AttachmentMediaType.Png, mark, 3, 640, 480, TestProject.Now, project.Facilitator.Id, null, null, null, null, 1);
        fixture.Database.Add(Header(Live, "tableau.png"));
        fixture.Database.Add(Header(Deleted, "retiree.png") with { DeletedAt = TestProject.Now, DeletionBatchId = project.NextId() });
        // A milestone that still cites a content no live attachment cites any more.
        var milestone = new Milestone(project.NextId(), project.ProjectId, "Avant", null, MilestoneKind.Milestone, new string('f', 64), 9, TestProject.Now,
            project.Facilitator.Id, null, null, 1);
        fixture.Database.Add(milestone);
        fixture.Database.Add(new MilestoneAttachment(milestone.Id, Frozen, 3));
        foreach (var (mark, bytes) in new[] { (Live, new byte[] { 1 }), (Frozen, new byte[] { 2 }), (Deleted, new byte[] { 3 }) })
            fixture.Milestones.AttachmentBytes[(project.ProjectId, mark)] = bytes;
        fixture.ActingAs(project.Facilitator);
        return (fixture, exporter, export);
    }

    [Fact]
    public async Task The_export_without_its_milestones_hands_the_writer_the_contents_of_the_live_attachments_only()
    {
        var (fixture, exporter, export) = Arrange();

        var exported = await export.RunAsync(fixture.Project.ProjectId, new ExportChoices(WithoutPeople: false, WithMilestones: false), Token);

        Assert.Equal([Live], exporter.Request!.AttachmentContents.Keys);
        Assert.Equal(new byte[] { 1 }, exporter.Request.AttachmentContents[Live]);
        Assert.False(exporter.Request.Compatible35);
        // What the writer says of its package goes back to the caller: its version and what it left out.
        Assert.Equal(("2.6", 2), (exported.FormatVersion, exported.LeftOut.Notes));
    }

    [Fact]
    public async Task The_export_the_3_5_reads_asks_the_writer_for_it_and_reads_no_content()
    {
        var (fixture, exporter, export) = Arrange();

        await export.RunAsync(fixture.Project.ProjectId, new ExportChoices(WithoutPeople: true, WithMilestones: false, Compatible35: true), Token);

        Assert.True(exporter.Request!.Compatible35);
        Assert.Empty(exporter.Request.AttachmentContents);
    }
}
