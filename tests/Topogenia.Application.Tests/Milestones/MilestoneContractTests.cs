// MilestoneContractTests.cs
// The contract of the milestones in the application (3.5, ADR 127 and 128): the flag of the headers and its consumers, the contents that travel only when given, the view of a milestone, the rows of a frozen content and the doubles the other tasks code against.

using System.Collections.ObjectModel;
using Topogenia.Application.Exchange;
using Topogenia.Application.Maintenance;
using Topogenia.Application.Milestones;
using Topogenia.Application.Ports;
using Topogenia.Application.Tests.Maintenance;
using Topogenia.Application.Tests.Support;
using Topogenia.Application.Tests.Users;
using Topogenia.Application.Trash;
using Topogenia.Domain.Differences;
using Topogenia.Domain.Errors;
using Topogenia.Domain.Milestones;
using Topogenia.Domain.Model;
using Topogenia.Domain.Values;
using Topogenia.Domain.Workspace;

namespace Topogenia.Application.Tests.Milestones;

public sealed class MilestoneContractTests
{
    private static CancellationToken Token => TestContext.Current.CancellationToken;

    private static readonly string Hash = new('a', 64);

    private static Milestone Header(TestProject project, Guid? id = null, MilestoneKind kind = MilestoneKind.Milestone) =>
        new(id ?? project.NextId(), project.ProjectId, "Avant la revue", "Note du jalon", kind, Hash, 12, TestProject.Now, project.Facilitator.Id,
            null, null, 1);

    private static ProjectWorkspace WorkspaceOf(TestProject project) =>
        new(project.ProjectId, project.Database.All<IRecord>().Where(record => record is not AppUser));

    private static FrozenContent Content(string version = "2.5") =>
        new(version, [new PackageText("project.json", "{\"code\":\"PRJ\"}\n"), new PackageText("maps.json", "{\"maps\":[]}\n")]);

    [Fact]
    public void All_holds_the_milestones()
    {
        Assert.True(WorkspaceContent.All.HasFlag(WorkspaceContent.Milestones));
        Assert.Equal(32, (int)WorkspaceContent.Milestones);
    }

    [Fact]
    public void A_package_request_carries_no_milestone_unless_given()
    {
        var project = new TestProject();
        var header = Header(project);
        project.Database.Add(header);
        var request = new PackageRequest(WorkspaceOf(project), new Dictionary<Guid, string>(), true, TestProject.Now, "camille", null);
        Assert.Null(request.MilestoneContents);
        var given = request with { MilestoneContents = new Dictionary<Guid, FrozenContent> { [header.Id] = Content() } };
        Assert.Equal([header.Id], given.MilestoneContents!.Keys);
    }

    [Fact]
    public void A_rebuilt_package_carries_no_milestone_unless_given()
    {
        var rebuilt = new RebuiltPackage([], []);
        Assert.Empty(rebuilt.MilestoneContents);
        var id = Guid.NewGuid();
        var given = rebuilt with { MilestoneContents = new ReadOnlyDictionary<Guid, FrozenContent>(new Dictionary<Guid, FrozenContent> { [id] = Content() }) };
        Assert.Equal([id], given.MilestoneContents.Keys);
    }

    [Fact]
    public void The_view_of_a_milestone_names_no_text_beyond_its_name_and_note()
    {
        var project = new TestProject();
        var header = Header(project, kind: MilestoneKind.Origin) with { UpdatedAt = TestProject.Now.AddHours(1), UpdatedBy = project.Contributor.Id, Version = 3 };
        var view = MilestoneView.Of(header);
        Assert.Equal(new MilestoneView(header.Id, "Avant la revue", "Note du jalon", MilestoneKind.Origin, TestProject.Now, project.Facilitator.Id,
            TestProject.Now.AddHours(1), project.Contributor.Id, 3, 12), view);
        var texts = typeof(MilestoneView).GetProperties().Where(property => property.PropertyType == typeof(string)).Select(property => property.Name);
        Assert.Equal(["Name", "Note"], texts.Order(StringComparer.Ordinal));
    }

    [Fact]
    public void The_double_rebuilds_the_state_it_froze()
    {
        var project = new TestProject();
        project.Step(0);
        project.Database.Add(Header(project));
        var workspace = WorkspaceOf(project);
        var format = new FrozenContentsDouble();
        var content = format.Freeze(new FreezeRequest(workspace, [], [], []));
        var mark = format.Mark(content);
        Assert.True(mark.IsValid);
        var context = new OperationContext(project.Facilitator.Id, TestProject.Now, "fr", AppSettings.Default);

        var first = format.Thaw(content, mark, context);
        var second = format.Thaw(content, mark, context);

        Assert.NotSame(first.Workspace, second.Workspace);
        Assert.Empty(first.Workspace.All<Milestone>());
        foreach (var role in new MemberRole?[] { MemberRole.Reader, MemberRole.Contributor, MemberRole.Facilitator })
            Assert.True(StateDifferences.Of(first.Workspace, workspace, role).IsEmpty);
        Assert.Equal(2, format.Thaws);
        var read = format.Read(content, mark);
        Assert.Equal(("PRJ", false, 1), (read.ProjectCode, read.WithPeople, read.Counts.Steps));
        var wrong = mark with { Bytes = mark.Bytes + 1 };
        Assert.Equal(ErrorCodes.InvalidPackage, Assert.Throws<DomainException>(() => format.Thaw(content, wrong, context)).Code);
        Assert.Equal(ErrorCodes.InvalidPackage, Assert.Throws<DomainException>(() => format.Read(content, wrong)).Code);
    }

    [Fact]
    public void The_mark_of_the_double_does_not_depend_on_the_order_of_the_documents_and_its_size_is_set_at_will()
    {
        var format = new FrozenContentsDouble();
        var content = Content();
        var reversed = content with { Documents = [.. content.Documents.Reverse()] };
        Assert.Equal(format.Mark(content), format.Mark(reversed));
        Assert.Equal(content.Documents.Sum(document => (long)System.Text.Encoding.UTF8.GetByteCount(document.Content)), format.Mark(content).Bytes);
        format.MarkBytes = MilestoneRules.ContentBytesMax + 1;
        Assert.Equal(MilestoneRules.ContentBytesMax + 1, format.Mark(content).Bytes);
    }

    [Fact]
    public async Task The_store_gives_back_every_document_in_another_order_and_rolls_back_with_its_unit()
    {
        var project = new TestProject();
        var header = Header(project);
        project.Database.Add(header);
        var store = new InMemoryMilestoneContentStore(project.Database);
        var content = Content() with { Documents = [.. Content().Documents.Reverse()] };

        await Assert.ThrowsAsync<InvalidOperationException>(() => project.Unit.RunAsync<bool>(async token =>
        {
            await store.AddAsync(header.Id, content, token);
            throw new InvalidOperationException("A later step of the unit fails.");
        }, Token));
        Assert.Null(await store.ReadAsync(header.Id, Token));

        await project.Unit.RunAsync(async token => { await store.AddAsync(header.Id, content, token); return true; }, Token);
        var read = await store.ReadAsync(header.Id, Token);
        Assert.Equal("2.5", read!.FormatVersion);
        Assert.Equal(content.Documents.OrderBy(document => document.Path, StringComparer.Ordinal), read.Documents.OrderBy(document => document.Path, StringComparer.Ordinal));
        Assert.NotEqual(content.Documents, read.Documents);
        Assert.Equal([header.Id], (await store.OfMilestonesAsync([header.Id, Guid.NewGuid()], Token)).Keys);
    }

    [Fact]
    public async Task A_row_goes_after_its_header_never_twice_and_the_header_goes_after_its_rows()
    {
        var project = new TestProject();
        var header = Header(project);
        var store = new InMemoryMilestoneContentStore(project.Database);
        Task<bool> Add() => project.Unit.RunAsync(async token => { await store.AddAsync(header.Id, Content(), token); return true; }, Token);

        Assert.Equal(ErrorCodes.IntegrityConflict, (await Assert.ThrowsAsync<DomainException>(Add)).Code);
        project.Database.Add(header);
        await Add();
        Assert.Equal(ErrorCodes.UniqueConflict, (await Assert.ThrowsAsync<DomainException>(Add)).Code);

        Task<bool> Remove(bool eraseFirst) => project.Unit.RunAsync(async token =>
        {
            if (eraseFirst)
                await store.EraseAsync([header.Id], token);
            await new InMemoryWorkspaceStore(project.Database).SaveAsync(new ChangeSet([new RecordChange(ChangeKind.Removed, header, null)]), token);
            return true;
        }, Token);
        Assert.Equal(ErrorCodes.IntegrityConflict, (await Assert.ThrowsAsync<DomainException>(() => Remove(false))).Code);
        Assert.Equal(2, project.Database.MilestoneDocuments.Count);
        await Remove(true);
        Assert.Empty(project.Database.MilestoneDocuments);
        Assert.Empty(project.Database.All<Milestone>());
        Assert.Equal([header.Id], Assert.Single(store.Erasures));
    }

    [Fact]
    public async Task A_broken_store_writes_nothing()
    {
        var project = new TestProject();
        var header = Header(project);
        project.Database.Add(header);
        project.Database.AddMilestoneDocument(new MilestoneDocument(header.Id, "project.json", "2.5", "{}\n"));
        var store = new InMemoryMilestoneContentStore(project.Database) { Fails = true };
        await Assert.ThrowsAsync<InvalidOperationException>(() => project.Unit.RunAsync(async token =>
        {
            await store.EraseAsync([header.Id], token);
            return true;
        }, Token));
        Assert.Single(project.Database.MilestoneDocuments);
        await Assert.ThrowsAsync<InvalidOperationException>(() => project.Unit.RunAsync(async token =>
        {
            await store.AddAsync(project.NextId(), Content(), token);
            return true;
        }, Token));
        Assert.Empty(store.Additions);
        Assert.Empty(store.Erasures);
    }

    [Fact]
    public void The_rows_of_a_content_keep_its_documents_and_one_version_of_the_format()
    {
        var id = Guid.NewGuid();
        var rows = MilestoneDocument.RowsOf(id, Content());
        Assert.Equal([("project.json", "2.5"), ("maps.json", "2.5")], rows.Select(row => (row.Entry, row.FormatVersion)));
        Assert.Equal(Content().Documents, MilestoneDocument.ContentOf(rows)!.Documents);
        Assert.Null(MilestoneDocument.ContentOf([]));
        Assert.Throws<InvalidOperationException>(() => MilestoneDocument.ContentOf([rows[0], rows[1] with { FormatVersion = "2.4" }]));
        Assert.Throws<InvalidOperationException>(() => MilestoneDocument.ContentOf([rows[0], rows[1] with { MilestoneId = Guid.NewGuid() }]));
        Assert.Throws<ArgumentException>(() => MilestoneDocument.RowsOf(id, new FrozenContent("2.5", [])));
    }

    /// <summary>The immediate purge plans the whole workspace, so its milestones go with it (ADR 120, point 9).</summary>
    [Fact]
    public async Task The_two_purges_load_the_milestones()
    {
        var fixture = new UsersFixture();
        var header = Header(fixture.Project);
        fixture.Database.Add(header);
        fixture.Project.PutInTrash();
        fixture.ActingAs(fixture.Project.Admin);
        await fixture.Runner.RunAsync(new PurgeProjectCommand(fixture.Project.ProjectId), Token);
        Assert.Contains(header, Assert.Single(fixture.Purge.Purged).Plan.Records);
        Assert.True(fixture.Database.LoadedContents[^1].HasFlag(WorkspaceContent.Milestones));

        var daily = new UsersFixture();
        daily.Database.Add(daily.Database.Get<Project>(Project.KeyOf(daily.Project.ProjectId)) with { DeletedAt = TestProject.Now.AddDays(-31) });
        var report = await new ExpiredPurge(daily.Project.Clock, daily.Purge, new ProjectStore(daily.Database), AppSettings.Default,
            new InMemoryAuditStore(daily.Database)).RunAsync(Token);
        Assert.Equal([daily.Project.ProjectId], report.Purged.Select(done => done.ProjectId));
        Assert.NotEmpty(daily.Database.LoadedContents);
        Assert.All(daily.Database.LoadedContents, content => Assert.True(content.HasFlag(WorkspaceContent.Milestones)));
    }

    private sealed class HeaderReadingExporter : IPackageExporter
    {
        public PackageRequest? Request { get; private set; }

        public IReadOnlySet<Guid> UsersNamedBy(ProjectWorkspace workspace) => new HashSet<Guid>();

        public byte[] Write(PackageRequest request)
        {
            Request = request;
            return [1];
        }

        public IReadOnlyList<PackageText> Describe(ProjectWorkspace workspace) => [];

        public string FileName(Project project, DateTime exportedAt) => "PRJ.package";
    }

    [Fact]
    public async Task The_export_loads_the_milestones()
    {
        var fixture = new UsersFixture();
        var header = Header(fixture.Project);
        fixture.Database.Add(header);
        var exporter = new HeaderReadingExporter();
        var export = new PackageExport(fixture.Queries, exporter, fixture.Users, fixture.Projects, new InMemoryAuditStore(fixture.Database),
            fixture.Project.Clock, fixture.Project.CurrentUser, fixture.Comments, fixture.FlowComments, fixture.Voices, fixture.Milestones, new FrozenContentsDouble(), new InMemoryReadSnapshot());
        fixture.ActingAs(fixture.Project.Facilitator);

        await export.RunAsync(fixture.Project.ProjectId, true, Token);

        Assert.True(fixture.Database.LoadedContents[^1].HasFlag(WorkspaceContent.Milestones));
        Assert.Equal([header], exporter.Request!.Workspace.All<Milestone>());
    }
}
