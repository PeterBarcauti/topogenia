// RenamedImportTranslationsTests.cs
// A project imported under a name of its own, a target state or a milestone opened under another name, keeps no translation of the former name, as a document opened under another name (A-2.17-39, review of the socle M4); the other translations stay.

using Topogenia.Application.Exchange;
using Topogenia.Application.Milestones;
using Topogenia.Application.Ports;
using Topogenia.Application.Snapshots;
using Topogenia.Application.Tests.Support;
using Topogenia.Application.Tests.Users;
using Topogenia.Domain.Model;
using Topogenia.Domain.Values;
using Topogenia.Domain.Workspace;

namespace Topogenia.Application.Tests.Exchange;

public sealed class RenamedImportTranslationsTests
{
    private static readonly DateTime At = new(2026, 9, 1, 0, 0, 0, DateTimeKind.Utc);

    private static CancellationToken Token => TestContext.Current.CancellationToken;

    /// <summary>French by default, English and Japanese: a manual and an automatic translation of one name.</summary>
    private static readonly LanguageSettings Languages =
        new(["fr", "en", "ja"], "fr", new Dictionary<string, string> { ["fr"] = "Acteur 1", ["en"] = "Actor 1", ["ja"] = "アクター 1" });

    private sealed record FakeRead(string ProjectCode) : IReadPackage
    {
        public bool WithPeople => false;

        public IReadOnlyList<string> Logins => [];

        public IReadOnlyList<PackageMember> Members => [];

        public PackageCounts Counts => new(1, 1, 0, 0, 0, 0, 0, 3);

        public string? BaselineProjectCode => null;
    }

    /// <summary>
    /// A package written and read again in memory: whatever it is given, it rebuilds a small project « Achats » under the
    /// code of the plan, its name translated by hand into English and automatically into Japanese, its root map and its
    /// lane each with an English translation.
    /// </summary>
    private sealed class TranslatedPackage : IPackageExporter, IPackageImporter
    {
        public IReadOnlySet<Guid> UsersNamedBy(ProjectWorkspace workspace) => new HashSet<Guid>();

        public byte[] Write(PackageRequest request) => [1];

        public string FileName(Project project, DateTime exportedAt) => $"{project.Code}.package";

        public IReadOnlyList<PackageText> Describe(ProjectWorkspace workspace) => [];

        public IReadPackage Read(byte[] content) => new FakeRead("ACH");

        public IReadOnlyList<IRecord> Build(IReadPackage package, ImportPlan plan) => Rebuild(package, plan).Records;

        public RebuiltPackage Rebuild(IReadPackage package, ImportPlan plan)
        {
            var context = plan.Context;
            var project = new Project(context.NewId(), plan.ProjectCode, "Achats", "fr", null, null, Classification.Internal, null, null, 0, At,
                context.ActorId, null, null, null, null, 1);
            var map = new ProcessMap(context.NewId(), project.Id, null, "Achats", "fr", At, context.ActorId, null, null, null, null, 1);
            var lane = new Lane(context.NewId(), map.Id, plan.ProjectCode + "-C01", "Acheteur", "fr", LaneType.Person, null, "#E3F2FD", 0, null, At,
                context.ActorId, null, null, null, null, 1);
            List<IRecord> records = [project, new ProjectCounter(project.Id, CounterKind.Step, 0), new ProjectCounter(project.Id, CounterKind.Lane, 1),
                new ProjectCounter(project.Id, CounterKind.PainPoint, 0), map, lane,
                new Translation(TranslationObject.Project, project.Id, TranslationField.Name, "en", "Purchasing", TranslationSource.Manual, At, null),
                new Translation(TranslationObject.Project, project.Id, TranslationField.Name, "ja", "購買", TranslationSource.Auto, At, null),
                new Translation(TranslationObject.Map, map.Id, TranslationField.Name, "en", "Purchasing", TranslationSource.Auto, At, null),
                new Translation(TranslationObject.Lane, lane.Id, TranslationField.Name, "en", "Buyer", TranslationSource.Manual, At, null)];
            return new RebuiltPackage(records, []);
        }
    }

    private sealed class Fixture
    {
        public Fixture()
        {
            Ports = new MilestonePorts(Format, Users.Milestones, Users.Voices, Users.Project.Clock, AppSettings.Default);
            Users.ActingAs(Users.Project.Admin);
        }

        public UsersFixture Users { get; } = new(Languages);

        public FrozenContentsDouble Format { get; } = new();

        public TranslatedPackage Package { get; } = new();

        public MilestonePorts Ports { get; }

        public Task<ImportedProject> TargetAsync(string name) =>
            Users.Runner.RunAsync(new CreateTargetStateCommand(new TargetStatePorts(Package, Package, Format), Users.Project.ProjectId, "CIBLE", name, "Origine"),
                Token);

        public Task<ImportedProject> OpenAsync(string code, string? name)
        {
            var content = Format.Freeze(new FreezeRequest(new ProjectWorkspace(Users.Project.ProjectId, [Users.Project.Project]), [], [], []));
            var mark = Format.Mark(content);
            var header = new Milestone(Users.Project.NextId(), Users.Project.ProjectId, "Jalon", null, MilestoneKind.Milestone, mark.Sha256, mark.Bytes,
                TestProject.Now, Users.Project.Facilitator.Id, null, null, 1);
            Users.Database.Add(header);
            foreach (var row in MilestoneDocument.RowsOf(header.Id, content))
                Users.Database.AddMilestoneDocument(row);
            return Users.Runner.RunAsync(new OpenMilestoneCommand(Ports, Package, Users.Project.ProjectId, header.Id, code, name), Token);
        }

        /// <summary>The translations of a new project, as (type, language, text), in order.</summary>
        public IReadOnlyList<(TranslationObject Type, string Language, string Text)> TranslationsOf(ImportedProject imported)
        {
            var maps = Users.Database.All<ProcessMap>().Where(map => map.ProjectId == imported.Id).Select(map => map.Id).ToHashSet();
            var lanes = Users.Database.All<Lane>().Where(lane => maps.Contains(lane.MapId)).Select(lane => lane.Id).ToHashSet();
            return [.. Users.Database.All<Translation>()
                .Where(translation => translation.ObjectId == imported.Id || maps.Contains(translation.ObjectId) || lanes.Contains(translation.ObjectId))
                .Select(translation => (translation.ObjectType, translation.Language, translation.Text))
                .OrderBy(translation => translation.ObjectType).ThenBy(translation => translation.Language, StringComparer.Ordinal)];
        }
    }

    private static readonly (TranslationObject, string, string)[] OthersThanTheName =
        [(TranslationObject.Map, "en", "Purchasing"), (TranslationObject.Lane, "en", "Buyer")];

    [Fact]
    public async Task A_target_state_under_its_own_name_keeps_no_translation_of_the_name_of_its_source()
    {
        var fixture = new Fixture();

        var target = await fixture.TargetAsync("Achats, état cible");

        Assert.Equal("Achats, état cible", fixture.Users.Database.Get<Project>(Project.KeyOf(target.Id)).Name);
        Assert.Equal(OthersThanTheName, fixture.TranslationsOf(target));
    }

    [Fact]
    public async Task A_target_state_under_the_name_of_its_source_keeps_every_translation()
    {
        var fixture = new Fixture();

        var target = await fixture.TargetAsync("Achats");

        Assert.Equal(4, fixture.TranslationsOf(target).Count);
    }

    [Fact]
    public async Task A_milestone_opened_under_another_name_keeps_no_translation_of_the_name_frozen()
    {
        var fixture = new Fixture();

        var renamed = await fixture.OpenAsync("ACHAV", "Achats, avant l’atelier");
        var kept = await fixture.OpenAsync("ACHAW", null);
        var same = await fixture.OpenAsync("ACHAX", "Achats");

        Assert.Equal("Achats, avant l’atelier", fixture.Users.Database.Get<Project>(Project.KeyOf(renamed.Id)).Name);
        Assert.Equal(OthersThanTheName, fixture.TranslationsOf(renamed));
        Assert.Equal(4, fixture.TranslationsOf(kept).Count);
        Assert.Equal(4, fixture.TranslationsOf(same).Count);
    }
}
