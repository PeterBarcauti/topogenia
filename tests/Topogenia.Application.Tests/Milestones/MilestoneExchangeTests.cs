// MilestoneExchangeTests.cs
// The milestones travel with a project (3.5, ADR 127, point 10): the export carries the complete pairs unless told not to, a damaged content refuses it; an import and a replacement keep the contents the format gives, each one thawed before anything is written; a milestone opens as a new project for an administrator.

using System.Text.Json;
using Topogenia.Application.Audit;
using Topogenia.Application.Exchange;
using Topogenia.Application.Milestones;
using Topogenia.Application.OperationLog;
using Topogenia.Application.Ports;
using Topogenia.Application.Tests.Support;
using Topogenia.Application.Tests.Users;
using Topogenia.Domain.Errors;
using Topogenia.Domain.Milestones;
using Topogenia.Domain.Model;
using Topogenia.Domain.Values;
using Topogenia.Domain.Workspace;

namespace Topogenia.Application.Tests.Milestones;

public sealed class MilestoneExchangeTests
{
    private static readonly DateTime At = new(2026, 9, 1, 0, 0, 0, DateTimeKind.Utc);

    private static CancellationToken Token => TestContext.Current.CancellationToken;

    private sealed record FakeRead(string ProjectCode) : IReadPackage
    {
        public bool WithPeople => false;

        public IReadOnlyList<string> Logins => [];

        public IReadOnlyList<PackageMember> Members => [];

        public PackageCounts Counts => new(1, 1, 0, 0, 0, 0, 0, 0);

        public string? BaselineProjectCode => null;
    }

    /// <summary>A writer that keeps the request it was given.</summary>
    private sealed class RecordingExporter : IPackageExporter
    {
        public PackageRequest? Request { get; private set; }

        public IReadOnlySet<Guid> UsersNamedBy(ProjectWorkspace workspace) => new HashSet<Guid>();

        public byte[] Write(PackageRequest request)
        {
            Request = request;
            return [1];
        }

        public string FileName(Project project, DateTime exportedAt) => $"{project.Code}.package";

        public IReadOnlyList<PackageText> Describe(ProjectWorkspace workspace) => [];
    }

    /// <summary>
    /// An importer that rebuilds a small project under the code of its plan, with the milestones it is given: each a name
    /// and a content, its header marked as the format marks the content; <see cref="Stray"/> is a content keyed by no
    /// header of the package. It keeps the packages it rebuilt (the opening of a milestone hands it what the format read).
    /// </summary>
    private sealed class MilestoneImporter(FrozenContentsDouble format) : IPackageImporter
    {
        public List<(string Name, FrozenContent Content)> Milestones { get; } = [];

        public FrozenContent? Stray { get; set; }

        public string Language { get; init; } = "fr";

        public List<IReadPackage> Rebuilt { get; } = [];

        public IReadPackage Read(byte[] content) => new FakeRead("VIS");

        public IReadOnlyList<IRecord> Build(IReadPackage package, ImportPlan plan) => Rebuild(package, plan).Records;

        public RebuiltPackage Rebuild(IReadPackage package, ImportPlan plan)
        {
            Rebuilt.Add(package);
            var context = plan.Context;
            var project = new Project(context.NewId(), plan.ProjectCode, "Visites", Language, null, null, Classification.Internal, null, null, 0, At,
                context.ActorId, null, null, null, null, 1);
            var map = new ProcessMap(context.NewId(), project.Id, null, "Visites", "fr", At, context.ActorId, null, null, null, null, 1);
            var lane = new Lane(context.NewId(), map.Id, plan.ProjectCode + "-C01", "Vendeur", "fr", LaneType.Person, null, "#E3F2FD", 0, null, At,
                context.ActorId, null, null, null, null, 1);
            List<IRecord> records = [project, new ProjectCounter(project.Id, CounterKind.Step, 0), new ProjectCounter(project.Id, CounterKind.Lane, 1),
                new ProjectCounter(project.Id, CounterKind.PainPoint, 0), map, lane];
            var contents = new Dictionary<Guid, FrozenContent>();
            foreach (var (name, content) in Milestones)
            {
                var mark = format.Mark(content);
                var header = new Milestone(context.NewId(), project.Id, name, null, MilestoneKind.Milestone, mark.Sha256, mark.Bytes,
                    At.AddMinutes(records.Count), context.ActorId, null, null, 1);
                records.Add(header);
                contents[header.Id] = content;
            }
            if (Stray is { } stray)
                contents[context.NewId()] = stray;
            return new RebuiltPackage(records, []) { MilestoneContents = contents };
        }
    }

    /// <summary>The fixture of the users, the doubles of the milestones, the export and the import on them.</summary>
    private sealed class Fixture
    {
        public Fixture()
        {
            Contents = Users.Milestones;
            Ports = new MilestonePorts(Format, Contents, Users.Voices, Users.Project.Clock, AppSettings.Default);
            Importer = new MilestoneImporter(Format);
            Import = new PackageImport(Users.Runner, Importer, Format);
            Export = new PackageExport(Users.Queries, Exporter, Users.Users, Users.Projects, new InMemoryAuditStore(Users.Database), Users.Project.Clock,
                Users.Project.CurrentUser, Users.Comments, Users.FlowComments, Users.Voices, Contents, Format, new InMemoryReadSnapshot());
        }

        public UsersFixture Users { get; } = new();

        public InMemoryDatabase Database => Users.Database;

        public FrozenContentsDouble Format { get; } = new();

        public InMemoryMilestoneContentStore Contents { get; }

        public MilestonePorts Ports { get; }

        public MilestoneImporter Importer { get; }

        public PackageImport Import { get; }

        public RecordingExporter Exporter { get; } = new();

        public PackageExport Export { get; }

        /// <summary>A content the double froze, on the records of the project of the fixture: it thaws.</summary>
        public FrozenContent Frozen() =>
            Format.Freeze(new FreezeRequest(new ProjectWorkspace(Users.Project.ProjectId, [Users.Project.Project]), [], [], []));

        /// <summary>A milestone of a project kept with its content, written outside any unit; its header carries the mark of the content.</summary>
        public Milestone Kept(Guid projectId, FrozenContent content, int minutes = 0, MilestoneKind kind = MilestoneKind.Milestone)
        {
            var mark = Format.Mark(content);
            var header = new Milestone(Users.Project.NextId(), projectId, "Jalon", null, kind, mark.Sha256, mark.Bytes, TestProject.Now.AddMinutes(minutes),
                Users.Project.Facilitator.Id, null, null, 1);
            Database.Add(header);
            foreach (var row in MilestoneDocument.RowsOf(header.Id, content))
                Database.AddMilestoneDocument(row);
            return header;
        }

        public Project Coded(string code) => Database.All<Project>().Single(project => project.Code == code);

        public IReadOnlyList<Milestone> HeadersOf(Guid projectId) => [.. Database.All<Milestone>().Where(header => header.ProjectId == projectId)];

        public Task<ImportedProject> OpenAsync(Guid milestoneId, string? code = "ACHAV", string? name = null) =>
            Users.Runner.RunAsync(new OpenMilestoneCommand(Ports, Importer, Users.Project.ProjectId, milestoneId, code, name), Token);
    }

    [Fact]
    public async Task The_export_carries_the_milestones_unless_told_not_to()
    {
        var fixture = new Fixture();
        var first = fixture.Kept(fixture.Users.Project.ProjectId, fixture.Frozen());
        var second = fixture.Kept(fixture.Users.Project.ProjectId, fixture.Frozen(), minutes: 5);
        fixture.Users.ActingAs(fixture.Users.Project.Facilitator);

        await fixture.Export.RunAsync(fixture.Users.Project.ProjectId, true, Token);
        var carried = fixture.Exporter.Request!.MilestoneContents!;
        Assert.Equal([first.Id, second.Id], carried.Keys.Order());
        Assert.Equal(fixture.Format.Mark(carried[first.Id]), new ContentMark(first.ContentSha256, first.ContentBytes));

        await fixture.Export.RunAsync(fixture.Users.Project.ProjectId, true, withMilestones: false, Token);
        Assert.Null(fixture.Exporter.Request!.MilestoneContents);
        // Without the milestones, no content is even read.
        Assert.Equal(1, fixture.Contents.Reads);
    }

    [Fact]
    public async Task Only_complete_pairs_leave()
    {
        var fixture = new Fixture();
        var project = fixture.Users.Project.ProjectId;
        var complete = fixture.Kept(project, fixture.Frozen());
        var mark = fixture.Format.Mark(fixture.Frozen());
        // A header whose rows went between the two reads: it is left out.
        fixture.Database.Add(new Milestone(fixture.Users.Project.NextId(), project, "Sans contenu", null, MilestoneKind.Milestone, mark.Sha256, mark.Bytes,
            TestProject.Now, fixture.Users.Project.Facilitator.Id, null, null, 1));
        fixture.Users.ActingAs(fixture.Users.Project.Facilitator);

        await fixture.Export.RunAsync(project, true, Token);

        Assert.Equal([complete.Id], fixture.Exporter.Request!.MilestoneContents!.Keys);
    }

    [Fact]
    public async Task A_damaged_content_refuses_the_export_and_writes_nothing()
    {
        var fixture = new Fixture();
        var project = fixture.Users.Project.ProjectId;
        var damaged = fixture.Kept(project, fixture.Frozen());
        fixture.Kept(project, fixture.Frozen(), minutes: 5);
        // The kept rows no longer match the mark of their header.
        var row = fixture.Database.MilestoneDocuments.Values.First(document => document.MilestoneId == damaged.Id);
        fixture.Database.AddMilestoneDocument(row with { Content = row.Content.Replace("snapshot", "snapshoT", StringComparison.Ordinal) });
        fixture.Users.ActingAs(fixture.Users.Project.Facilitator);

        var refusal = await Assert.ThrowsAsync<DomainException>(() => fixture.Export.RunAsync(project, true, Token));

        Assert.Equal((MilestoneErrors.Unreadable, (object?)damaged.Id), (refusal.Code, refusal.Details["milestone"]));
        Assert.Null(fixture.Exporter.Request);
        Assert.Empty(fixture.Database.All<AuditEvent>());
    }

    [Fact]
    public async Task The_export_says_in_its_audit_whether_it_carries_the_milestones()
    {
        var fixture = new Fixture();
        fixture.Users.ActingAs(fixture.Users.Project.Facilitator);

        await fixture.Export.RunAsync(fixture.Users.Project.ProjectId, true, Token);
        await fixture.Export.RunAsync(fixture.Users.Project.ProjectId, false, withMilestones: false, Token);

        Assert.Equal(["""{"without_people":false,"with_milestones":false}""", """{"without_people":true,"with_milestones":true}"""],
            fixture.Database.All<AuditEvent>().Select(audit => audit.Details).Order(StringComparer.Ordinal));
    }

    [Fact]
    public async Task An_import_writes_the_contents_after_the_headers()
    {
        var fixture = new Fixture();
        var kept = fixture.Frozen();
        fixture.Importer.Milestones.Add(("Avant", kept));
        fixture.Importer.Milestones.Add(("Après", fixture.Frozen()));
        fixture.Importer.Stray = fixture.Frozen();
        fixture.Users.ActingAs(fixture.Users.Project.Admin);

        var imported = await fixture.Import.ImportAsync([1], null, withMembers: false, Token);

        var headers = fixture.HeadersOf(imported.Id);
        Assert.Equal(["Après", "Avant"], headers.Select(header => header.Name).Order(StringComparer.Ordinal));
        // One content per header of the import, kept as the format gave it; the content keyed by no header is never written.
        foreach (var header in headers)
        {
            var stored = (await fixture.Contents.ReadAsync(header.Id, TestContext.Current.CancellationToken))!;
            Assert.Equal(fixture.Format.Mark(stored), new ContentMark(header.ContentSha256, header.ContentBytes));
        }
        var avant = headers.Single(header => header.Name == "Avant");
        Assert.Equal(kept.Documents, (await fixture.Contents.ReadAsync(avant.Id, Token))!.Documents);
        Assert.Equal(headers.Select(header => header.Id).Order(), fixture.Database.MilestoneDocuments.Keys.Select(key => key.MilestoneId).Distinct().Order());
        // Each content was thawed once to be checked, before the writing.
        Assert.Equal(2, fixture.Format.Thaws);
    }

    [Fact]
    public async Task A_replacement_takes_the_milestones_of_the_package_and_leaves_its_own_with_the_old_project()
    {
        var fixture = new Fixture();
        var old = fixture.Users.Project.ProjectId;
        var own = fixture.Kept(old, fixture.Frozen());
        fixture.Importer.Milestones.Add(("Du paquet", fixture.Frozen()));
        fixture.Users.ActingAs(fixture.Users.Project.Facilitator);

        var replaced = await fixture.Import.ReplaceAsync(old, [1], withMembers: false, 1, Token);

        Assert.True(fixture.Database.Get<Project>(Project.KeyOf(old)).IsInTrash);
        Assert.Equal([own.Id], fixture.HeadersOf(old).Select(header => header.Id));
        Assert.NotNull(await fixture.Contents.ReadAsync(own.Id, Token));
        var taken = Assert.Single(fixture.HeadersOf(replaced.Id));
        Assert.Equal("Du paquet", taken.Name);
        Assert.NotNull(await fixture.Contents.ReadAsync(taken.Id, Token));
    }

    [Fact]
    public async Task An_unreadable_content_is_refused_before_anything_is_written()
    {
        var fixture = new Fixture();
        fixture.Importer.Milestones.Add(("Lisible", fixture.Frozen()));
        // A content whose mark is right but that the format refuses when it thaws it.
        fixture.Importer.Milestones.Add(("Forgé", new FrozenContent(FrozenContentsDouble.Version,
            [new PackageText(FrozenContentsDouble.ProjectEntry, "{\"snapshot\":\"aucun\"}\n")])));
        var before = fixture.Database.All<IRecord>().Count();

        fixture.Users.ActingAs(fixture.Users.Project.Admin);
        var import = await Assert.ThrowsAsync<DomainException>(() => fixture.Import.ImportAsync([1], "VIS", withMembers: false, Token));
        fixture.Users.ActingAs(fixture.Users.Project.Facilitator);
        var replacement = await Assert.ThrowsAsync<DomainException>(() =>
            fixture.Import.ReplaceAsync(fixture.Users.Project.ProjectId, [1], withMembers: false, 1, Token));

        foreach (var refusal in new[] { import, replacement })
            Assert.Equal((ErrorCodes.InvalidPackage, (object?)"Forgé", (object?)"schema"), (refusal.Code, refusal.Details["milestone"], refusal.Details["reason"]));
        Assert.Equal(before, fixture.Database.All<IRecord>().Count());
        Assert.Empty(fixture.Database.MilestoneDocuments);
        Assert.False(fixture.Database.Get<Project>(Project.KeyOf(fixture.Users.Project.ProjectId)).IsInTrash);
    }

    [Fact]
    public async Task The_previews_refuse_what_the_import_refuses_and_write_nothing()
    {
        var fixture = new Fixture();
        fixture.Importer.Milestones.Add(("Lisible", fixture.Frozen()));
        // A content whose mark is right but that the format refuses when it thaws it.
        fixture.Importer.Milestones.Add(("Forgé", new FrozenContent(FrozenContentsDouble.Version,
            [new PackageText(FrozenContentsDouble.ProjectEntry, "{\"snapshot\":\"aucun\"}\n")])));
        var before = fixture.Database.All<IRecord>().Count();

        fixture.Users.ActingAs(fixture.Users.Project.Admin);
        var preview = await Assert.ThrowsAsync<DomainException>(() => fixture.Import.PreviewAsync([1], "VIS", withMembers: false, Token));
        var import = await Assert.ThrowsAsync<DomainException>(() => fixture.Import.ImportAsync([1], "VIS", withMembers: false, Token));
        fixture.Users.ActingAs(fixture.Users.Project.Facilitator);
        var replacement = await Assert.ThrowsAsync<DomainException>(() =>
            fixture.Import.PreviewReplacementAsync(fixture.Users.Project.ProjectId, [1], withMembers: false, Token));

        // Each preview says what the import says, to its details: the reason of the format and the milestone named.
        Assert.Equal((ErrorCodes.InvalidPackage, (object?)"Forgé", (object?)"schema"), (import.Code, import.Details["milestone"], import.Details["reason"]));
        foreach (var refusal in new[] { preview, replacement })
        {
            Assert.Equal((import.Code, import.Kind), (refusal.Code, refusal.Kind));
            Assert.Equal(import.Details.OrderBy(pair => pair.Key, StringComparer.Ordinal), refusal.Details.OrderBy(pair => pair.Key, StringComparer.Ordinal));
        }
        Assert.Equal(before, fixture.Database.All<IRecord>().Count());
        Assert.Empty(fixture.Database.MilestoneDocuments);
        Assert.False(fixture.Database.Get<Project>(Project.KeyOf(fixture.Users.Project.ProjectId)).IsInTrash);
    }

    [Fact]
    public async Task The_previews_of_a_sound_package_of_ten_milestones_thaw_each_once_and_write_nothing()
    {
        var fixture = new Fixture();
        for (var n = 0; n < 10; n++)
            fixture.Importer.Milestones.Add(($"Jalon {n}", fixture.Frozen()));
        var before = fixture.Database.All<IRecord>().Count();

        fixture.Users.ActingAs(fixture.Users.Project.Admin);
        var preview = await fixture.Import.PreviewAsync([1], "VIS", withMembers: false, Token);
        var afterPreview = fixture.Format.Thaws;
        fixture.Users.ActingAs(fixture.Users.Project.Facilitator);
        var replacement = await fixture.Import.PreviewReplacementAsync(fixture.Users.Project.ProjectId, [1], withMembers: false, Token);

        Assert.Equal(("VIS", fixture.Users.Project.Project.Code), (preview.ProjectCode, replacement.ProjectCode));
        Assert.Equal((10, 20), (afterPreview, fixture.Format.Thaws));
        Assert.Equal(before, fixture.Database.All<IRecord>().Count());
        Assert.Empty(fixture.Database.MilestoneDocuments);
    }

    [Fact]
    public async Task An_import_with_milestones_leaves_nothing_to_undo()
    {
        var fixture = new Fixture();
        fixture.Importer.Milestones.Add(("Avant", fixture.Frozen()));
        fixture.Users.ActingAs(fixture.Users.Project.Admin);
        var imported = await fixture.Import.ImportAsync([1], null, withMembers: false, Token);

        // An import is no operation of a map: it writes no entry, and Ctrl+Z on its map has nothing to undo.
        Assert.Empty(fixture.Database.Entries);
        var refusal = await Assert.ThrowsAsync<DomainException>(() => fixture.Users.Commands.RunAsync(new UndoCommand(imported.RootMapId), Token));
        Assert.Equal(ErrorCodes.NotFound, refusal.Code);
        var header = Assert.Single(fixture.HeadersOf(imported.Id));
        Assert.NotNull(await fixture.Contents.ReadAsync(header.Id, Token));
    }

    [Fact]
    public async Task Opening_a_milestone_makes_a_new_project_for_an_administrator_only()
    {
        var fixture = new Fixture();
        var users = fixture.Users;
        var milestone = fixture.Kept(users.Project.ProjectId, fixture.Frozen());

        foreach (var user in new[] { users.Project.Facilitator, users.Project.Reader })
        {
            users.ActingAs(user);
            Assert.Equal(ErrorCodes.AccessDenied, (await Assert.ThrowsAsync<DomainException>(() => fixture.OpenAsync(milestone.Id))).Code);
        }
        Assert.Empty(fixture.Importer.Rebuilt);

        users.ActingAs(users.Project.Admin);
        var opened = await fixture.OpenAsync(milestone.Id, name: "Achats, avant l’atelier");

        var project = fixture.Coded("ACHAV");
        Assert.Equal((project.Id, "Achats, avant l’atelier"), (opened.Id, project.Name));
        // The package rebuilt is the one the format read from the kept content, against the mark of its header.
        var read = Assert.IsType<FrozenReadPackage>(Assert.Single(fixture.Importer.Rebuilt));
        Assert.Equal(users.Project.ProjectId, read.Snapshot.ProjectId);
        var audit = fixture.Database.All<AuditEvent>().Single(audit => audit.Kind == AuditKinds.ProjectImported);
        Assert.Equal(JsonSerializer.Serialize(new { mode = "milestone", source = users.Project.ProjectId, milestone = milestone.Id }), audit.Details);
        Assert.Equal(opened.Id, audit.ProjectId);
    }

    [Fact]
    public async Task Opening_takes_no_member_and_no_milestone()
    {
        var fixture = new Fixture();
        var users = fixture.Users;
        var milestone = fixture.Kept(users.Project.ProjectId, fixture.Frozen());
        // A package that would carry a milestone: the opening writes none.
        fixture.Importer.Milestones.Add(("Interne", fixture.Frozen()));
        users.ActingAs(users.Project.Admin);

        var opened = await fixture.OpenAsync(milestone.Id);

        Assert.Equal("Visites", fixture.Coded("ACHAV").Name);
        var member = Assert.Single(fixture.Database.All<ProjectMember>(), member => member.ProjectId == opened.Id);
        Assert.Equal((users.Project.Admin.Id, MemberRole.Facilitator), (member.UserId, member.Role));
        Assert.Empty(fixture.HeadersOf(opened.Id));
        Assert.Equal([milestone.Id], fixture.HeadersOf(users.Project.ProjectId).Select(header => header.Id));
    }

    [Fact]
    public async Task Opening_under_a_taken_code_is_refused()
    {
        var fixture = new Fixture();
        var milestone = fixture.Kept(fixture.Users.Project.ProjectId, fixture.Frozen());
        fixture.Users.ActingAs(fixture.Users.Project.Admin);
        var before = fixture.Database.All<IRecord>().Count();

        var refusal = await Assert.ThrowsAsync<DomainException>(() => fixture.OpenAsync(milestone.Id, code: "PRJ"));

        Assert.Equal(ErrorCodes.ProjectCodeTaken, refusal.Code);
        Assert.Equal(before, fixture.Database.All<IRecord>().Count());
    }

    [Fact]
    public async Task An_unreadable_milestone_does_not_open()
    {
        var fixture = new Fixture();
        var users = fixture.Users;
        var damaged = fixture.Kept(users.Project.ProjectId, new FrozenContent(FrozenContentsDouble.Version,
            [new PackageText(FrozenContentsDouble.ProjectEntry, "{\"snapshot\":\"aucun\"}\n")]));
        var foreign = fixture.Kept(users.OtherProject("AUT", users.Project.Facilitator, MemberRole.Facilitator), fixture.Frozen());
        users.ActingAs(users.Project.Admin);
        var before = fixture.Database.All<IRecord>().Count();

        var unreadable = await Assert.ThrowsAsync<DomainException>(() => fixture.OpenAsync(damaged.Id));
        var elsewhere = await Assert.ThrowsAsync<DomainException>(() => fixture.OpenAsync(foreign.Id));

        Assert.Equal((MilestoneErrors.Unreadable, (object?)damaged.Id), (unreadable.Code, unreadable.Details["milestone"]));
        Assert.Equal(ErrorCodes.NotFound, elsewhere.Code);
        Assert.Equal(before, fixture.Database.All<IRecord>().Count());
    }

    [Fact]
    public async Task A_language_this_installation_no_longer_offers_refuses_the_opening_only()
    {
        var fixture = new Fixture();
        var milestone = fixture.Kept(fixture.Users.Project.ProjectId, fixture.Frozen());
        var importer = new MilestoneImporter(fixture.Format) { Language = "de" };
        fixture.Users.ActingAs(fixture.Users.Project.Admin);

        var refusal = await Assert.ThrowsAsync<DomainException>(() => fixture.Users.Runner.RunAsync(
            new OpenMilestoneCommand(fixture.Ports, importer, fixture.Users.Project.ProjectId, milestone.Id, "ACHAV", null), Token));

        Assert.Equal(ErrorCodes.InvalidLanguage, refusal.Code);
    }
}
