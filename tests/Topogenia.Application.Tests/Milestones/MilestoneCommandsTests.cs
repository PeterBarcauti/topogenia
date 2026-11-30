// MilestoneCommandsTests.cs
// Set, rename and list the milestones of a project through the templates (3.5, ADR 127, point 3): the texts and the bound before anything is frozen, the content after the header all or nothing, outside the journal, audited without a text; "before and after" on the origin alone; a milestone opened as a new project takes the stricter of the classifications of its content and of its project (audit 3.5, CONF-01).

using System.Text.Json;
using Topogenia.Application.Audit;
using Topogenia.Application.Commands;
using Topogenia.Application.Milestones;
using Topogenia.Application.Ports;
using Topogenia.Application.Presentation;
using Topogenia.Application.Tests.Support;
using Topogenia.Application.Tests.Users;
using Topogenia.Domain.Errors;
using Topogenia.Domain.Milestones;
using Topogenia.Domain.Model;
using Topogenia.Domain.Values;

namespace Topogenia.Application.Tests.Milestones;

public sealed class MilestoneCommandsTests
{
    private const string Name = "Avant l’atelier";
    private const string Note = "Revue des achats avec le service qualité";

    private static CancellationToken Token => TestContext.Current.CancellationToken;

    /// <summary>A project with the doubles of the milestones.</summary>
    private sealed class Fixture
    {
        public Fixture()
        {
            Contents = new InMemoryMilestoneContentStore(Project.Database);
            Ports = new MilestonePorts(Format, Contents, Project.Voices, Project.Clock, AppSettings.Default);
        }

        public TestProject Project { get; } = new();

        public FrozenContentsDouble Format { get; } = new();

        public InMemoryMilestoneContentStore Contents { get; }

        public MilestonePorts Ports { get; }

        public Task<CommandOutcome<Guid>> SetAsync(string? name = Name, string? note = Note) =>
            Project.Runner.RunAsync(new SetMilestoneCommand(Ports, Project.ProjectId, name, note), Token);

        public Task<CommandOutcome<Guid>> RenameAsync(Guid milestoneId, string? name, string? note, int? version) =>
            Project.Runner.RunAsync(RenameMilestoneCommand.WithVersion(Project.ProjectId, milestoneId, name, note, version), Token);

        public Task<MilestonesView> ListAsync() => Project.Queries.RunAsync(new MilestonesQuery(Project.ProjectId), Token);

        /// <summary>A milestone already kept, written outside any unit, with a size given.</summary>
        public Milestone Kept(MilestoneKind kind = MilestoneKind.Milestone, long bytes = 42, int minutes = 0)
        {
            var milestone = new Milestone(Project.NextId(), Project.ProjectId, "Jalon", null, kind, new string('b', 64), bytes,
                TestProject.Now.AddMinutes(minutes), Project.Facilitator.Id, null, null, 1);
            Project.Database.Add(milestone);
            return milestone;
        }

        public Milestone Header(Guid id) => Project.Database.Get<Milestone>(Milestone.KeyOf(id));

        /// <summary>Asserts that nothing was frozen nor written: no header but those given, no row, no audit, no commit.</summary>
        public void AssertNothingWritten(int headers = 0)
        {
            Assert.Equal(headers, Project.Database.All<Milestone>().Count());
            Assert.Empty(Project.Database.MilestoneDocuments);
            Assert.Empty(Project.Database.All<AuditEvent>());
            Assert.Equal(0, Project.Database.Commits);
        }
    }

    [Fact]
    public async Task A_milestone_is_set_with_the_mark_and_the_documents_of_the_format()
    {
        var fixture = new Fixture();

        var outcome = await fixture.SetAsync();

        var header = fixture.Header(outcome.Result);
        var frozen = Assert.Single(fixture.Format.Freezes);
        var kept = await fixture.Contents.ReadAsync(header.Id, Token);
        var mark = fixture.Format.Mark(kept!);
        Assert.Equal((mark.Sha256, mark.Bytes), (header.ContentSha256, header.ContentBytes));
        Assert.Equal((Name, Note, MilestoneKind.Milestone, fixture.Project.Facilitator.Id, TestProject.Now, 1),
            (header.Name, header.Note, header.Kind, header.CreatedBy, header.CreatedAt, header.Version));
        Assert.Equal(FrozenContentsDouble.Version, kept!.FormatVersion);
        // What is kept is what the format froze from this very workspace, row for row.
        Assert.Equal(fixture.Project.ProjectId, frozen.Workspace.ProjectId);
        var document = Assert.Single(kept.Documents);
        Assert.Equal(FrozenContentsDouble.ProjectEntry, document.Path);
        Assert.Equal(fixture.Project.ProjectId, fixture.Format.SnapshotOf(kept, mark).ProjectId);
    }

    [Fact]
    public async Task The_texts_are_refused_before_the_bound_and_before_anything_is_frozen()
    {
        var fixture = new Fixture();
        for (var index = 0; index < MilestoneRules.MaxPerProject; index++)
            fixture.Kept(minutes: index);

        var noName = await Assert.ThrowsAsync<DomainException>(() => fixture.SetAsync(name: "  "));
        var longNote = await Assert.ThrowsAsync<DomainException>(() => fixture.SetAsync(note: new string('n', MilestoneRules.NoteMax + 1)));

        Assert.Equal((ErrorCodes.RequiredField, (object?)"name"), (noName.Code, noName.Details["field"]));
        Assert.Equal((ErrorCodes.TextTooLong, (object?)"note"), (longNote.Code, longNote.Details["field"]));
        Assert.Empty(fixture.Format.Freezes);
        Assert.Equal(0, fixture.Format.Marks);
        fixture.AssertNothingWritten(MilestoneRules.MaxPerProject);
    }

    [Fact]
    public async Task The_thirty_first_is_refused_before_anything_is_frozen()
    {
        var fixture = new Fixture();
        for (var index = 0; index < MilestoneRules.MaxPerProject; index++)
            fixture.Kept(minutes: index);

        var refusal = await Assert.ThrowsAsync<DomainException>(() => fixture.SetAsync());

        Assert.Equal((ErrorCodes.MilestoneLimit, (object?)MilestoneRules.MaxPerProject), (refusal.Code, refusal.Details["max"]));
        Assert.Empty(fixture.Format.Freezes);
        fixture.AssertNothingWritten(MilestoneRules.MaxPerProject);
    }

    [Fact]
    public async Task A_content_beyond_the_volume_is_refused_and_nothing_is_written()
    {
        var fixture = new Fixture();
        fixture.Kept(bytes: MilestoneRules.ContentBytesMax - 10);
        fixture.Format.MarkBytes = 11;

        var refusal = await Assert.ThrowsAsync<DomainException>(() => fixture.SetAsync());

        Assert.Equal((ErrorCodes.MilestoneVolume, (object?)MilestoneRules.ContentBytesMax), (refusal.Code, refusal.Details["max"]));
        fixture.AssertNothingWritten(1);

        // At the bound exactly, the milestone is set.
        fixture.Format.MarkBytes = 10;
        var outcome = await fixture.SetAsync();
        Assert.Equal(10, fixture.Header(outcome.Result).ContentBytes);
    }

    [Fact]
    public async Task The_content_is_frozen_without_people_with_the_comments_and_the_voices()
    {
        var fixture = new Fixture();
        var project = fixture.Project;
        var first = project.Step(0);
        var second = project.Step(1);
        var flow = project.Flow(first, second);
        var said = new PresentationComment(first, "Le bon de commande part ici.", "fr", CommentSource.Manual, 1, TestProject.Now, project.Facilitator.Id);
        var saidOnFlow = new FlowPresentationComment(flow, "Transmis le jour même.", "fr", CommentSource.Manual, 1, TestProject.Now, project.Facilitator.Id);
        var voice = new PresentationVoice(project.ProjectId, "fr", "Voix 1", true, 1, TestProject.Now, project.Facilitator.Id);
        project.Database.AddComment(said);
        project.Database.AddFlowComment(saidOnFlow);
        project.Database.AddVoice(voice);

        // Whoever sets it, the content is the same: the administrator freezes what the facilitator would.
        await fixture.SetAsync();
        project.ActingAs(project.Admin);
        await fixture.SetAsync("Après l’atelier");

        Assert.Equal(2, fixture.Format.Freezes.Count);
        foreach (var request in fixture.Format.Freezes)
        {
            Assert.Equal([said], request.Comments);
            Assert.Equal([saidOnFlow], request.FlowComments);
            Assert.Equal([voice], request.Voices);
            Assert.Equal(2, request.Workspace.All<Step>().Count());
        }
        // No login is handed to the format: a freeze request has no people to carry, whoever sets the milestone.
        Assert.DoesNotContain(typeof(FreezeRequest).GetProperties(), property => property.Name.Contains("Login", StringComparison.Ordinal));
    }

    [Fact]
    public async Task The_documents_are_written_after_the_header()
    {
        var fixture = new Fixture();

        var outcome = await fixture.SetAsync();

        // The in-memory store refuses a row whose header is not written yet, as the foreign key does.
        Assert.Equal([outcome.Result], fixture.Contents.Additions);
        Assert.True(fixture.Project.Database.MilestoneDocuments.Keys.All(key => key.MilestoneId == outcome.Result));
        Assert.Equal(1, fixture.Project.Database.Commits);
    }

    [Fact]
    public async Task A_failure_of_the_documents_writes_no_header()
    {
        var fixture = new Fixture();
        fixture.Contents.Fails = true;

        await Assert.ThrowsAsync<InvalidOperationException>(() => fixture.SetAsync());

        fixture.AssertNothingWritten();
        Assert.Equal(1, fixture.Project.Project.Version);
    }

    [Fact]
    public async Task Setting_is_out_of_the_journal_and_audited_without_text()
    {
        var fixture = new Fixture();

        var outcome = await fixture.SetAsync();

        Assert.Null(outcome.OperationId);
        Assert.Null(outcome.View);
        Assert.Empty(fixture.Project.Database.Entries);
        Assert.Null(new SetMilestoneCommand(fixture.Ports, fixture.Project.ProjectId, Name, Note).LogKind);
        var header = fixture.Header(outcome.Result);
        var audit = Assert.Single(fixture.Project.Database.All<AuditEvent>());
        Assert.Equal((AuditKinds.MilestoneSet, (Guid?)fixture.Project.ProjectId), (audit.Kind, audit.ProjectId));
        Assert.Equal(JsonSerializer.Serialize(new { milestone = header.Id, kind = "milestone", content_bytes = header.ContentBytes }), audit.Details);
        Assert.DoesNotContain("atelier", audit.Details!, StringComparison.Ordinal);
        Assert.DoesNotContain("qualité", audit.Details!, StringComparison.Ordinal);
    }

    [Fact]
    public async Task Renaming_keeps_the_mark_and_writes_nothing_with_the_same_values()
    {
        var fixture = new Fixture();
        var set = (await fixture.SetAsync()).Result;
        var before = fixture.Header(set);

        await fixture.RenameAsync(set, "Avant l’atelier de mars", null, 1);

        var after = fixture.Header(set);
        Assert.Equal(("Avant l’atelier de mars", (string?)null, 2), (after.Name, after.Note, after.Version));
        Assert.Equal((before.Kind, before.ContentSha256, before.ContentBytes, before.CreatedAt, before.CreatedBy),
            (after.Kind, after.ContentSha256, after.ContentBytes, after.CreatedAt, after.CreatedBy));
        Assert.Equal((TestProject.Now, (Guid?)fixture.Project.Facilitator.Id), (after.UpdatedAt!.Value, after.UpdatedBy));
        var renamed = fixture.Project.Database.All<AuditEvent>().Single(audit => audit.Kind == AuditKinds.MilestoneRenamed);
        Assert.Equal(JsonSerializer.Serialize(new { milestone = set }), renamed.Details);

        var again = await fixture.RenameAsync(set, "Avant l’atelier de mars", null, 2);

        Assert.Null(again.OperationId);
        Assert.Equal(2, fixture.Header(set).Version);
        Assert.Single(fixture.Project.Database.All<AuditEvent>(), audit => audit.Kind == AuditKinds.MilestoneRenamed);
        Assert.Empty(fixture.Project.Database.Entries);
    }

    [Fact]
    public async Task A_stale_version_refuses_the_renaming()
    {
        var fixture = new Fixture();
        var kept = fixture.Kept();

        var refusal = await Assert.ThrowsAsync<DomainException>(() => fixture.RenameAsync(kept.Id, "Autre", null, 4));
        var unknown = await Assert.ThrowsAsync<DomainException>(() => fixture.RenameAsync(Guid.NewGuid(), "Autre", null, null));

        Assert.Equal(ErrorCodes.VersionConflict, refusal.Code);
        Assert.Equal(ErrorCodes.NotFound, unknown.Code);
        Assert.Equal("Jalon", fixture.Header(kept.Id).Name);
    }

    [Fact]
    public async Task The_origin_is_renamed_as_any_milestone()
    {
        var fixture = new Fixture();
        var origin = fixture.Kept(MilestoneKind.Origin);

        await fixture.RenameAsync(origin.Id, "État d’origine", "Avant les changements", 1);

        var after = fixture.Header(origin.Id);
        Assert.Equal(("État d’origine", "Avant les changements", MilestoneKind.Origin, 2), (after.Name, after.Note, after.Kind, after.Version));
    }

    [Fact]
    public async Task The_list_says_before_and_after_for_a_target_with_an_origin()
    {
        var fixture = new Fixture();
        var origin = fixture.Kept(MilestoneKind.Origin, bytes: 300);
        var later = fixture.Kept(bytes: 200, minutes: 5);
        fixture.Project.Database.Add(fixture.Project.Project with { BaselineProjectId = Guid.NewGuid() });
        fixture.Project.ActingAs(fixture.Project.Reader);

        var list = await fixture.ListAsync();

        Assert.Equal([origin.Id, later.Id], list.Milestones.Select(milestone => milestone.Id));
        Assert.Equal((2, MilestoneRules.MaxPerProject, (long?)null, MilestoneRules.ContentBytesMax), (list.Count, list.Max, list.ContentBytes, list.ContentBytesMax));
        Assert.Equal(new BeforeAfterView(true, origin.Id, null), list.BeforeAfter);
        Assert.Equal(MilestoneView.Of(origin) with { ContentBytes = null }, list.Milestones[0]);
    }

    /// <summary>The frozen contents hold the drafts: their sizes, each and in all, go to the facilitator alone, null to the others.</summary>
    [Fact]
    public async Task The_sizes_of_the_list_are_given_to_who_reads_the_drafts_alone()
    {
        var fixture = new Fixture();
        var origin = fixture.Kept(MilestoneKind.Origin, bytes: 300);
        fixture.Kept(bytes: 200, minutes: 5);
        var project = fixture.Project;
        long?[] hidden = [null, null, null];
        long?[] weighed = [300L, 200L, 500L];
        foreach (var (user, sizes) in new[] { (project.Reader, hidden), (project.Contributor, hidden), (project.Facilitator, weighed), (project.Admin, weighed) })
        {
            project.ActingAs(user);
            var list = await fixture.ListAsync();
            Assert.Equal(sizes, list.Milestones.Select(milestone => milestone.ContentBytes).Append(list.ContentBytes).ToArray());
            Assert.Equal((2, MilestoneRules.ContentBytesMax), (list.Count, list.ContentBytesMax));
        }
        Assert.Equal(300L, MilestoneView.Of(origin).ContentBytes);
    }

    [Fact]
    public async Task The_list_says_why_a_target_without_origin_offers_no_before_and_after()
    {
        var fixture = new Fixture();
        var project = fixture.Project;
        fixture.Kept();

        Assert.Equal(new BeforeAfterView(false, null, BeforeAfterView.NotATargetState), (await fixture.ListAsync()).BeforeAfter);

        // A target state keeps its reference photo after an import elsewhere, where its source is unknown.
        project.Database.Add(new StreamSnapshot(project.NextId(), project.ProjectId, "Référence", SnapshotOrigin.Baseline, TestProject.Now,
            project.Facilitator.Id, null, null, 1));
        Assert.Equal(new BeforeAfterView(false, null, BeforeAfterView.TargetWithoutOrigin), (await fixture.ListAsync()).BeforeAfter);

        var named = new Fixture();
        named.Project.Database.Add(named.Project.Project with { BaselineProjectId = Guid.NewGuid() });
        Assert.Equal(new BeforeAfterView(false, null, BeforeAfterView.TargetWithoutOrigin), (await named.ListAsync()).BeforeAfter);
    }

    [Fact]
    public async Task Each_command_and_query_loads_the_milestones()
    {
        var fixture = new Fixture();
        var set = (await fixture.SetAsync()).Result;
        await fixture.RenameAsync(set, "Autre nom", null, 1);
        await fixture.ListAsync();

        Assert.Equal(3, fixture.Project.Database.LoadedContents.Count);
        Assert.All(fixture.Project.Database.LoadedContents, loaded => Assert.True(loaded.HasFlag(WorkspaceContent.Milestones)));
        Assert.Equal(WorkspaceContent.All, fixture.Project.Database.LoadedContents[0] & WorkspaceContent.All);
    }

    [Fact]
    public async Task Only_a_facilitator_sets_and_renames()
    {
        var fixture = new Fixture();
        var project = fixture.Project;
        var kept = fixture.Kept();

        foreach (var (user, code) in new[]
        {
            (project.Reader, ErrorCodes.AccessDenied),
            (project.Contributor, ErrorCodes.AccessDenied),
            (project.Stranger, ErrorCodes.NotFound),
        })
        {
            project.ActingAs(user);
            Assert.Equal(code, (await Assert.ThrowsAsync<DomainException>(() => fixture.SetAsync())).Code);
            Assert.Equal(code, (await Assert.ThrowsAsync<DomainException>(() => fixture.RenameAsync(kept.Id, "Autre", null, 1))).Code);
        }
        Assert.Empty(fixture.Format.Freezes);
        fixture.AssertNothingWritten(1);

        // Every member reads the list; the administrator sets and renames as a facilitator.
        project.ActingAs(project.Contributor);
        Assert.Single((await fixture.ListAsync()).Milestones);
        project.ActingAs(project.Admin);
        await fixture.SetAsync();
        await fixture.RenameAsync(kept.Id, "Autre", null, 1);
        Assert.Equal(2, project.Database.All<Milestone>().Count());
    }

    /// <summary>
    /// An importer that rebuilds, under the code of its plan, the project a frozen content kept, under the classification it
    /// had when it was frozen: what the importer of the packages reads from the content of a milestone.
    /// </summary>
    private sealed class FrozenProjectImporter : IPackageImporter
    {
        public IReadPackage Read(byte[] content) => throw new NotSupportedException();

        public IReadOnlyList<IRecord> Build(IReadPackage package, ImportPlan plan) => Rebuild(package, plan).Records;

        public RebuiltPackage Rebuild(IReadPackage package, ImportPlan plan)
        {
            var frozen = ((FrozenReadPackage)package).Snapshot.Records.OfType<Project>().Single();
            var (context, at) = (plan.Context, plan.Context.Now);
            var project = new Project(context.NewId(), plan.ProjectCode, frozen.Name, frozen.SourceLanguage, null, null, frozen.Classification, null, null, 0,
                at, context.ActorId, null, null, null, null, 1);
            var map = new ProcessMap(context.NewId(), project.Id, null, frozen.Name, frozen.SourceLanguage, at, context.ActorId, null, null, null, null, 1);
            var lane = new Lane(context.NewId(), map.Id, plan.ProjectCode + "-C01", "Acteur 1", frozen.SourceLanguage, LaneType.Person, null, "#E3F2FD", 0, null,
                at, context.ActorId, null, null, null, null, 1);
            return new RebuiltPackage([project, new ProjectCounter(project.Id, CounterKind.Step, 0), new ProjectCounter(project.Id, CounterKind.Lane, 1),
                new ProjectCounter(project.Id, CounterKind.PainPoint, 0), map, lane], []);
        }
    }

    /// <summary>
    /// A milestone opened as a new project (ADR 127, point 10) is born from the content frozen and from the project that
    /// carries it today: the new project takes the stricter of the two classifications (audit 3.5, CONF-01), whichever
    /// holds it, and no more than it, its name given or not; its event of audit stays the one of the opening, and none
    /// says a classification changed.
    /// </summary>
    [Theory]
    // Set when the project was internal, the project raised since.
    [InlineData(Classification.Internal, Classification.StrictlyConfidential, Classification.StrictlyConfidential)]
    [InlineData(Classification.Internal, Classification.Confidential, Classification.Confidential)]
    // The inverse: set on a classified project, the project lowered since.
    [InlineData(Classification.StrictlyConfidential, Classification.Internal, Classification.StrictlyConfidential)]
    [InlineData(Classification.Confidential, Classification.Internal, Classification.Confidential)]
    [InlineData(Classification.StrictlyConfidential, Classification.Confidential, Classification.StrictlyConfidential)]
    // The same on both sides: kept as it is, and a project that stayed internal gives an internal one.
    [InlineData(Classification.StrictlyConfidential, Classification.StrictlyConfidential, Classification.StrictlyConfidential)]
    [InlineData(Classification.Internal, Classification.Internal, Classification.Internal)]
    public async Task A_milestone_opened_as_a_new_project_takes_the_stricter_of_its_frozen_content_and_of_its_project_today(
        Classification frozen, Classification today, Classification expected)
    {
        var users = new UsersFixture();
        var project = users.Project;
        var ports = new MilestonePorts(new FrozenContentsDouble(), users.Milestones, users.Voices, project.Clock, AppSettings.Default);
        project.Database.Add(project.Project with { Classification = frozen });
        var milestone = (await users.Commands.RunAsync(new SetMilestoneCommand(ports, project.ProjectId, Name, Note), Token)).Result;
        project.Database.Add(project.Project with { Classification = today });
        users.ActingAs(project.Admin);

        var opened = await users.Runner.RunAsync(new OpenMilestoneCommand(ports, new FrozenProjectImporter(), project.ProjectId, milestone, "ESSAI", null), Token);
        var named = await users.Runner.RunAsync(new OpenMilestoneCommand(ports, new FrozenProjectImporter(), project.ProjectId, milestone, "LEAVE", "Autre nom"), Token);

        Assert.Equal(today, project.Project.Classification);
        foreach (var born in new[] { opened.Id, named.Id })
        {
            Assert.Equal(expected, project.Database.Get<Project>(Project.KeyOf(born)).Classification);
            var audit = Assert.Single(project.Database.All<AuditEvent>(), audit => audit.ProjectId == born);
            Assert.Equal((AuditKinds.ProjectImported, JsonSerializer.Serialize(new { mode = "milestone", source = project.ProjectId, milestone })),
                (audit.Kind, audit.Details));
        }
        Assert.DoesNotContain(project.Database.All<AuditEvent>(), audit => audit.Kind == AuditKinds.ClassificationChanged);
    }
}
