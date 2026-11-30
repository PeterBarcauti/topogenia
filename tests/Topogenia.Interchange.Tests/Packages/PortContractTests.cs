// PortContractTests.cs
// The contracts of the ports between the application and the formats (3.5, lot 3): what a package without rules nor milestones counts and carries, the members a port gains with a default, so that an implementation written before them keeps working.

using Topogenia.Application.Ports;
using Topogenia.Domain.Model;
using Topogenia.Domain.Values;
using Topogenia.Domain.Workspace;
using Topogenia.Interchange.Packages;
using Topogenia.Interchange.Pmap;
using Topogenia.Interchange.Tests.Support;

namespace Topogenia.Interchange.Tests.Packages;

public sealed class PortContractTests
{
    /// <summary>The name of the entry of the milestones (format 2.5).</summary>
    private const string MilestonesEntry = "milestones.json";

    private static readonly Guid Importer = Guid.Parse("00000000-0000-0000-0000-0000000000f7");

    private static long next;

    private static OperationContext Context() =>
        new(Importer, SampleProject.At(1000), "fr", AppSettings.Default, () => new Guid($"53000000-0000-0000-0000-{Interlocked.Increment(ref next):x12}"));

    private static PackageRequest Request(SampleProject sample) => Request(sample, sample.Workspace());

    private static PackageRequest Request(SampleProject sample, ProjectWorkspace workspace) =>
        new(workspace, sample.Logins, WithoutPeople: false, SampleProject.At(500), "EXEMPLE\\alice", BaselineProjectCode: null);

    /// <summary>A header of a milestone, as the core keeps it: its content is kept beside the core, never in the workspace.</summary>
    private static Milestone Header(SampleProject sample) =>
        new(Guid.Parse("00000000-0000-0000-0000-00000000a001"), sample.Project, "Avant la revue", null, MilestoneKind.Milestone,
            new string('a', 64), 1200, SampleProject.At(300), sample.Alice, null, null, 1);

    [Fact]
    public void A_request_without_milestone_contents_writes_no_milestone()
    {
        var sample = new SampleProject();
        var workspace = sample.Workspace();
        workspace.Put(Header(sample));
        var request = Request(sample, workspace);

        Assert.Null(request.MilestoneContents);
        var package = new PackageExporter().Write(request);

        // The header the workspace holds is not carried without its content: no entry, and the package reads as before.
        Assert.DoesNotContain(MilestonesEntry, new PackageFiles(package).Paths);
        Assert.Equal(0, new PackageImporter().Read(package).Counts.Milestones);
    }

    [Fact]
    public void A_rebuilt_package_carries_no_milestone_content_by_default()
    {
        var importer = new PackageImporter();
        var read = importer.Read(new PackageExporter().Write(Request(new SampleProject())));

        var rebuilt = importer.Rebuild(read, new ImportPlan(Context(), read.ProjectCode, _ => null, WithMembers: false));

        Assert.Empty(rebuilt.MilestoneContents);
        Assert.Empty(new RebuiltPackage([], []).MilestoneContents);
    }

    [Fact]
    public void The_exporter_hands_the_milestone_contents_to_the_writer()
    {
        var sample = new SampleProject();
        var contents = new Dictionary<Guid, FrozenContent> { [Guid.Parse("00000000-0000-0000-0000-00000000a001")] = new("2.5", []) };

        var options = PackageExporter.OptionsOf(Request(sample) with { MilestoneContents = contents });

        Assert.Same(contents, options.MilestoneContents);
        Assert.Null(PackageExporter.OptionsOf(Request(sample)).MilestoneContents);
    }

    [Fact]
    public void The_counts_of_a_package_without_rules_nor_milestones_are_zero()
    {
        var package = new PackageImporter().Read(new PackageExporter().Write(Request(new SampleProject())));

        Assert.Equal(0, package.Counts.Rules);
        Assert.Equal(0, package.Counts.Milestones);
        // The other counts are those of the records, as before: the sample has maps and steps.
        Assert.True(package.Counts.Maps > 0);
        Assert.True(package.Counts.Steps > 0);
    }

    [Fact]
    public void Counts_built_without_rules_nor_milestones_equal_those_built_with_zero()
    {
        var before = new PackageCounts(1, 2, 3, 4, 5, 6, 7, 8);

        Assert.Equal(before with { Rules = 0, Milestones = 0 }, before);
        Assert.NotEqual(before with { Rules = 1 }, before);
        Assert.NotEqual(before with { Milestones = 1 }, before);
    }

    [Fact]
    public void An_exporter_written_before_the_fingerprint_gives_the_bytes_of_its_write_and_no_fingerprint()
    {
        IPackageExporter exporter = new BytesOnlyExporter([1, 2, 3]);

        var written = exporter.WriteWithFingerprint(Request(new SampleProject()));

        Assert.Equal([1, 2, 3], written.Content);
        Assert.Null(written.ContentSha256);
    }

    [Fact]
    public void A_read_package_written_before_the_fingerprint_names_none()
    {
        IReadPackage package = new CountsOnlyPackage();

        Assert.Null(package.ContentSha256);
    }

    [Fact]
    public void The_document_of_a_project_without_rules_counts_no_rule()
    {
        var format = new PmapFiles();

        var document = format.Outline(new SampleProject().Workspace(), null, null).Document;

        Assert.Equal(0, document.RuleCount);
    }

    /// <summary>An exporter as one was written before the 3.5: only the members without a default.</summary>
    private sealed class BytesOnlyExporter(byte[] content) : IPackageExporter
    {
        public IReadOnlySet<Guid> UsersNamedBy(ProjectWorkspace workspace) => new HashSet<Guid>();

        public byte[] Write(PackageRequest request) => content;

        public IReadOnlyList<PackageText> Describe(ProjectWorkspace workspace) => [];

        public string FileName(Project project, DateTime exportedAt) => "contoso.topogenia";
    }

    /// <summary>A read package as one was written before the 3.5: only the members without a default.</summary>
    private sealed class CountsOnlyPackage : IReadPackage
    {
        public string ProjectCode => "PRET";

        public bool WithPeople => false;

        public IReadOnlyList<string> Logins => [];

        public IReadOnlyList<PackageMember> Members => [];

        public PackageCounts Counts => new(0, 0, 0, 0, 0, 0, 0, 0);

        public string? BaselineProjectCode => null;
    }
}
