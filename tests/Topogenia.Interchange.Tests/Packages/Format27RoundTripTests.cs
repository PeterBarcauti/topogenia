// Format27RoundTripTests.cs
// The proof of the package 2.7 (3.7, lot A, ADR 165): the link of an image to a step or to a document comes back whole and the package is written again to the byte; one link, the kind document or a twenty-first image alone makes a 2.7; a package 2.6 with its images is still read; a milestone keeps its links; sixty images travel.

using System.Text.Json.Nodes;
using Topogenia.Application.Ports;
using Topogenia.Domain.Model;
using Topogenia.Domain.Projects;
using Topogenia.Domain.Values;
using Topogenia.Domain.Workspace;
using Topogenia.Interchange.Packages;
using Topogenia.Interchange.Tests.Support;

namespace Topogenia.Interchange.Tests.Packages;

public sealed partial class Format27RoundTripTests
{
    private static readonly Guid Importer = Guid.Parse("00000000-0000-0000-0000-0000000000fc");

    private static readonly LanguageSettings Languages =
        new(["fr", "en"], "fr", new Dictionary<string, string> { ["fr"] = "Acteur", ["en"] = "Actor" });

    private static readonly IFrozenContents Format = new FrozenContentFormat();

    private static long next;

    /// <summary>The context of an import, its identifiers growing or, <paramref name="descending"/>, in the reverse order: nothing written may depend on it.</summary>
    private static OperationContext Context(bool descending = false) =>
        new(Importer, SampleProject.At(1000), "fr", AppSettings.Default, () =>
        {
            var number = Interlocked.Increment(ref next);
            return new Guid($"27100000-0000-0000-0000-{(descending ? 0xffffffffffffL - number : number):x12}");
        });

    private static WrittenPackage Write(ProjectWorkspace workspace, IReadOnlyDictionary<Guid, string> logins, PackageOptions options) =>
        PackageWriter.Written(workspace, logins, options, new PackageStamp(SampleProject.At(500), options.WithoutPeople ? null : "EXEMPLE\\alice"), PackageLimits.Default);

    private static WrittenPackage Write(LinkedProject project, bool compatible35 = false) =>
        Write(project.Sample.Workspace(), project.Sample.Logins, new PackageOptions(false) { AttachmentContents = project.Contents, Compatible35 = compatible35 });

    private static (ProjectWorkspace Workspace, IReadOnlyDictionary<string, byte[]> Contents, RebuiltPackage Rebuilt) Imported(byte[] package, SampleProject sample,
        bool descending = false)
    {
        var importer = new PackageImporter();
        var read = importer.Read(package);
        var users = sample.Records.OfType<AppUser>().ToDictionary(user => user.LoginNormalized, user => user.Id);
        var rebuilt = importer.Rebuild(read, new ImportPlan(Context(descending), read.ProjectCode,
            login => users.TryGetValue(Login.Normalize(login), out var id) ? id : null, WithMembers: true));
        return (new ProjectWorkspace(((Project)rebuilt.Records[0]).Id, [.. rebuilt.Records, .. sample.Records.OfType<AppUser>()]), read.AttachmentContents, rebuilt);
    }

    private static string VersionOf(byte[] package) => new PackageFiles(package).Json(PackageFormat.Manifest)["formatVersion"]!.GetValue<string>();

    private static JsonObject Header(PackageFiles files, string name) =>
        files.Json(PackageFormat.Attachments)["attachments"]!.AsArray().OfType<JsonObject>().Single(header => (string?)header["name"] == name);

    [Theory]
    [InlineData(false)]
    [InlineData(true)]
    public void A_project_with_linked_images_is_a_2_7_that_comes_back_whole_and_is_written_again_to_the_byte(bool descending)
    {
        var project = new LinkedProject();
        var source = project.Sample.Workspace();

        var first = Write(project);

        Assert.Equal((PackageFormat.Version, PackageFormat.Version, PackageLeftOut.None), (VersionOf(first.Content), first.FormatVersion, first.LeftOut));
        var files = new PackageFiles(first.Content);
        Assert.Equal("2.7", (string?)files.Json(PackageFormat.Manifest)["schemaVersion"]);
        // The step by its code, the document by the identifier documents.json gives it; an image linked to nothing says neither.
        var documents = files.Json(PackageFormat.Documents)["documents"]!.AsArray().OfType<JsonObject>().ToList();
        var form = documents.Single(document => (string?)document["name"] == project.Form.Name);
        Assert.Equal(("CONGES-E002", (string?)form["id"]), ((string?)Header(files, "formulaire.png")["step"], (string?)Header(files, "formulaire.png")["document"]));
        Assert.Equal(("CONGES-E004", null), ((string?)Header(files, "ecran-saisie.png")["step"], (string?)Header(files, "ecran-saisie.png")["document"]));
        Assert.Equal(("CONGES-E012", "document"), ((string?)Header(files, "releve.png")["step"], (string?)Header(files, "releve.png")["kind"]));
        Assert.Equal((null, null, "document"), ((string?)Header(files, "modele.png")["step"], (string?)Header(files, "modele.png")["document"], (string?)Header(files, "modele.png")["kind"]));
        Assert.Equal((null, null), ((string?)Header(files, "tableau-blanc.png")["step"], (string?)Header(files, "tableau-blanc.png")["document"]));
        // A document that an image cites is named, as one a translation names; no thumbnail travels.
        Assert.All(new[] { project.Form, project.Planning, project.Remainder }, cited => Assert.NotNull(documents.Single(document => (string?)document["name"] == cited.Name)["id"]));
        var texts = string.Concat(files.Paths.Where(path => path.EndsWith(".json", StringComparison.Ordinal)).Select(files.Text));
        Assert.DoesNotContain("thumbnail", texts, StringComparison.OrdinalIgnoreCase);
        // No identifier of the base goes out: neither the one of a step, nor of a document, nor of an image.
        Assert.All(source.All<MapAttachment>().SelectMany(header => new[] { header.Id, header.StepId, header.DocumentId }).OfType<Guid>(),
            id => Assert.DoesNotContain(id.ToString("D"), texts, StringComparison.OrdinalIgnoreCase));
        Assert.Equal(8, new PackageImporter().Read(first.Content).Counts.Attachments);

        var (again, contents, _) = Imported(first.Content, project.Sample, descending);

        Assert.Equal(LinkedProject.Links(source), LinkedProject.Links(again));
        Assert.Equal(4, again.All<MapAttachment>().Count(header => header.StepId is not null));
        Assert.Equal(3, again.All<MapAttachment>().Count(header => header.DocumentId is not null));
        Assert.Empty(again.All<MapAttachment>().Select(header => header.Id).Intersect(source.All<MapAttachment>().Select(header => header.Id)));
        // The core admits it: the image of the remainder is on a deleted step, the dissolved step of the open frame.
        Assert.NotNull(again.Step(again.All<MapAttachment>().Single(header => header.Name == "releve.png").StepId!.Value)!.DeletedAt);
        Assert.Empty(ImportedRecords.Violations(again, Languages));
        Assert.Empty(ImportedProjects.Violations(again));

        // Exported again at the same instant: the same archive, byte for byte.
        var second = Write(again, project.Sample.Logins, new PackageOptions(false) { AttachmentContents = contents });
        Assert.Equal(first.ContentSha256, second.ContentSha256);
        Assert.Equal(first.Content, second.Content);
    }

    [Fact]
    public void A_package_2_6_with_its_images_is_still_read_now_that_the_current_format_is_the_2_7()
    {
        var project = new ReopeningProject();
        var written = Write(project.Sample.Workspace(), project.Sample.Logins, new PackageOptions(false) { AttachmentContents = project.Contents });
        Assert.Equal(("2.6", "2.7"), (VersionOf(written.Content), PackageFormat.Version));
        Assert.Contains(new PackageFiles(written.Content).Paths, path => PackageFormat.ContentMarkOf(path) is not null);

        var read = new PackageImporter().Read(written.Content);
        var (again, contents, _) = Imported(written.Content, project.Sample);

        Assert.Equal((3, 2), (read.Counts.Attachments, read.AttachmentContents.Count));
        Assert.All(project.Contents, pair => Assert.Equal(pair.Value, contents[pair.Key]));
        // Images of their map, linked to nothing, of the two kinds of the 2.6.
        Assert.All(again.All<MapAttachment>(), header => Assert.Equal((null, null), (header.StepId, header.DocumentId)));
        Assert.DoesNotContain(again.All<MapAttachment>(), header => header.Kind == AttachmentKind.Document);
        Assert.Empty(ImportedRecords.Violations(again, Languages));
        Assert.Empty(ImportedProjects.Violations(again));
        // Its fingerprint is the one of the file, taken before the conversion.
        Assert.Equal(written.ContentSha256, read.ContentSha256);
    }

    /// <summary>The sample of the 3.6, changed by one thing only the 3.7 writes; <c>twenty</c> changes nothing the 2.6 does not hold.</summary>
    private static LinkedProject With(string what)
    {
        var project = new LinkedProject();
        var s = project.Sample;
        // Back to the three images of the 3.6, linked to nothing.
        s.With(record => record is MapAttachment header ? header with { StepId = null, DocumentId = null, Kind = AttachmentKind.Photo } : record);
        var first = s.Records.OfType<MapAttachment>().First();
        IRecord Changed(MapAttachment header) => what switch
        {
            "step" => header with { StepId = s.Steps["E004"] },
            "document" => header with { StepId = s.Steps["E002"], DocumentId = project.Form.Id },
            "kind" => header with { Kind = AttachmentKind.Document },
            _ => header,
        };
        s.With(record => ReferenceEquals(record, first) ? Changed(first) : record);
        for (var count = s.Records.OfType<MapAttachment>().Count(); count < (what == "twenty-one" ? 21 : 20); count++)
            project.Add($"image-{count:D2}.png", s.RootMap, AttachmentKind.Photo, null, null);
        return project;
    }

    [Theory]
    [InlineData("twenty", "2.6")]
    [InlineData("step", "2.7")]
    [InlineData("document", "2.7")]
    [InlineData("kind", "2.7")]
    [InlineData("twenty-one", "2.7")]
    public void One_thing_of_the_3_7_alone_makes_the_package_a_2_7_and_twenty_plain_images_stay_a_2_6(string what, string version)
    {
        var project = With(what);
        var count = project.Sample.Records.OfType<MapAttachment>().Count();

        var written = Write(project);
        var compatible = Write(project, compatible35: true);

        Assert.Equal((version, version, PackageLeftOut.None), (VersionOf(written.Content), written.FormatVersion, written.LeftOut));
        Assert.Equal(count, new PackageImporter().Read(written.Content).Counts.Attachments);
        var (again, _, _) = Imported(written.Content, project.Sample);
        Assert.Equal(LinkedProject.Links(project.Sample.Workspace()), LinkedProject.Links(again));
        Assert.Empty(ImportedRecords.Violations(again, Languages));
        Assert.Empty(ImportedProjects.Violations(again));
        // The frozen content of a milestone takes the same version as the package: the oldest that holds it.
        Assert.Equal(version, Format.Freeze(new FreezeRequest(project.Sample.Workspace(), [], [], [])).FormatVersion);
        // The export the 3.5 reads writes no image, so no link: it counts the images and nothing else changes.
        Assert.True(Version.Parse(VersionOf(compatible.Content)) <= Version.Parse(PackageFormat.VersionWithoutNotes), VersionOf(compatible.Content));
        Assert.Equal(count, compatible.LeftOut.Attachments);
        var reference = Write(new ReopeningProject().Sample.Workspace(), project.Sample.Logins, new PackageOptions(false) { Compatible35 = true });
        Assert.Equal(new PackageFiles(reference.Content).Text(PackageFormat.Documents), new PackageFiles(compatible.Content).Text(PackageFormat.Documents));
    }

    [Fact]
    public void A_document_an_image_cites_is_named_whether_a_translation_names_it_or_not_and_two_alike_stay_apart()
    {
        var project = new LinkedProject();
        var s = project.Sample;
        // A second document of the same step, direction, date and name as the planning, which no image cites.
        var twin = project.Planning with { Id = Guid.Parse("27200000-0000-0000-0000-000000000001") };
        s.Add(twin);

        var first = Write(project);
        // The same project where the image cites the other of the two: the base gave them their identifiers the other way round.
        var other = new LinkedProject();
        other.Sample.Add(twin);
        other.Sample.With(record => record is MapAttachment { Name: "planning.png" } header ? header with { DocumentId = twin.Id } : record);
        var second = Write(other);

        var alike = new PackageFiles(first.Content).Json(PackageFormat.Documents)["documents"]!.AsArray().OfType<JsonObject>()
            .Where(document => (string?)document["name"] == project.Planning.Name).ToList();
        Assert.Equal(2, alike.Count);
        Assert.Equal((string?)Header(new PackageFiles(first.Content), "planning.png")["document"], (string?)Assert.Single(alike, document => document["id"] is not null)["id"]);
        Assert.Equal(first.ContentSha256, second.ContentSha256);
        var (again, _, _) = Imported(first.Content, s);
        Assert.Equal(LinkedProject.Links(s.Workspace()), LinkedProject.Links(again));
    }
}
