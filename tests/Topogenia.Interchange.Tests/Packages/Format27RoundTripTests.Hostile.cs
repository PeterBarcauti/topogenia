// Format27RoundTripTests.Hostile.cs
// The forged packages of the format 2.7 (3.7, lot A, ADR 165): a step the map of the image does not hold, a document the step cited does not hold, a document without a step, a sixty-first image, a link in a package that says 2.6, a milestone of the 2.7 in one; the local identifier of an operation or of a note given as a document; the milestone that keeps its links; sixty images.

using System.IO.Compression;
using System.Text.Json;
using System.Text.Json.Nodes;
using Topogenia.Application.Ports;
using Topogenia.Domain.Attachments;
using Topogenia.Domain.Errors;
using Topogenia.Domain.Model;
using Topogenia.Domain.Projects;
using Topogenia.Domain.Values;
using Topogenia.Interchange.Json;
using Topogenia.Interchange.Packages;
using Topogenia.Interchange.Tests.Support;

namespace Topogenia.Interchange.Tests.Packages;

public sealed partial class Format27RoundTripTests
{
    /// <summary>The package of the linked sample where the header of an image is changed, announced by its manifest as the export would.</summary>
    private static byte[] Forged(string image, Action<JsonObject> change, Action<JsonObject>? manifest = null) =>
        Forged(Write(new LinkedProject()).Content, attachments => change(attachments.OfType<JsonObject>().Single(header => (string?)header["name"] == image)), manifest);

    private static byte[] Forged(byte[] package, Action<JsonArray> change, Action<JsonObject>? manifest = null)
    {
        var files = new PackageFiles(package);
        var entries = files.Paths.Where(path => path != PackageFormat.Manifest).ToDictionary(path => path, path => files.Bytes[path], StringComparer.Ordinal);
        var attachments = files.Json(PackageFormat.Attachments).AsObject();
        change(attachments["attachments"]!.AsArray());
        entries[PackageFormat.Attachments] = CanonicalJson.Write(attachments);
        var announced = files.Json(PackageFormat.Manifest).AsObject();
        var item = announced["entries"]!.AsArray().OfType<JsonObject>().Single(found => (string?)found["path"] == PackageFormat.Attachments);
        (item["size"], item["sha256"]) = (entries[PackageFormat.Attachments].LongLength, PackageWriter.Sha256(entries[PackageFormat.Attachments]));
        manifest?.Invoke(announced);
        using var stream = new MemoryStream();
        using (var archive = new ZipArchive(stream, ZipArchiveMode.Create, leaveOpen: true))
        {
            foreach (var (path, bytes) in entries.Prepend(new(PackageFormat.Manifest, CanonicalJson.Write(announced))))
            {
                using var written = archive.CreateEntry(path).Open();
                written.Write(bytes);
            }
        }
        return stream.ToArray();
    }

    private static DomainException Refused(byte[] package) => Assert.Throws<DomainException>(() => new PackageImporter().Read(package));

    private static void AssertInvalid(DomainException refusal, string reason, string? entry = PackageFormat.Attachments) =>
        Assert.Equal((ErrorCodes.InvalidPackage, (object?)reason, (object?)entry), (refusal.Code, refusal.Details["reason"], refusal.Details.GetValueOrDefault("entry")));

    private static void As26(JsonObject manifest) => (manifest["formatVersion"], manifest["schemaVersion"]) = ("2.6", "2.6");

    [Fact]
    public void The_forge_of_these_tests_writes_a_package_that_is_read()
    {
        Assert.Equal(8, new PackageImporter().Read(Forged("formulaire.png", _ => { })).Counts.Attachments);
    }

    [Fact]
    public void A_step_the_map_of_the_image_does_not_hold_is_refused()
    {
        // A code no step of the package bears.
        AssertInvalid(Refused(Forged("ecran-saisie.png", header => header["step"] = "CONGES-E999")), "reference");
        // A step of the package, on the sub-map: the image is on the root map.
        AssertInvalid(Refused(Forged("ecran-saisie.png", header => header["step"] = "CONGES-E010")), "reference");
        // The other way round: an image of the sub-map under a step of the root map.
        AssertInvalid(Refused(Forged("planning.png", header => header["step"] = "CONGES-E004")), "reference");
        // The dissolved step of the open frame, deleted: admitted with the document it holds only, as the remainder shows it.
        AssertInvalid(Refused(Forged("releve.png", header => header.Remove("document"))), "reference");
        AssertInvalid(Refused(Forged("ecran-saisie.png", header => header["step"] = "CONGES-E012")), "reference");
        // What is not a code of step never reaches the rebuild.
        AssertInvalid(Refused(Forged("ecran-saisie.png", header => header["step"] = "E004")), "schema");
    }

    [Fact]
    public void A_step_without_content_or_deleted_is_refused_by_the_core_as_the_structure_of_the_project()
    {
        // The start of the root map: a step of the map, live, that holds no content.
        var (start, _, _) = Imported(Forged("ecran-saisie.png", header => header["step"] = "CONGES-E001"), new LinkedProject().Sample);

        Assert.Contains(ImportedProjects.Violations(start), rule => rule.StartsWith("attachment-link:", StringComparison.Ordinal));
        Assert.Empty(ImportedProjects.Violations(Imported(Write(new LinkedProject()).Content, new LinkedProject().Sample).Workspace));
    }

    [Fact]
    public void A_document_the_step_cited_does_not_hold_is_refused()
    {
        var project = new LinkedProject();
        var files = new PackageFiles(Write(project).Content);
        var form = (string)Header(files, "formulaire.png")["document"]!;
        var planning = (string)Header(files, "planning.png")["document"]!;

        // The form of the step E002 under the step E004 of the same map: the rebuild resolves both, the core refuses the pair.
        var (moved, _, _) = Imported(Forged("formulaire.png", header => header["step"] = "CONGES-E004"), project.Sample);
        Assert.Equal(["attachment.document"], ImportedRecords.Violations(moved, Languages));
        // A document of another step, of another map.
        var (foreign, _, _) = Imported(Forged("formulaire.png", header => header["document"] = planning), project.Sample);
        Assert.Equal(["attachment.document"], ImportedRecords.Violations(foreign, Languages));
        // The image of the remainder under a live step: the dissolved step holds its document.
        var (raised, _, _) = Imported(Forged("releve.png", header => header["step"] = "CONGES-E004"), project.Sample);
        Assert.Equal(["attachment.document"], ImportedRecords.Violations(raised, Languages));
        // An identifier documents.json does not give, or one that is no identifier.
        AssertInvalid(Refused(Forged("formulaire.png", header => header["document"] = "27270000-0000-0000-0000-000000000000")), "reference");
        AssertInvalid(Refused(Forged("formulaire.png", header => header["document"] = project.Form.Name)), "schema");
        // The package as written is admitted: the same check, on what was not forged.
        Assert.NotEqual(form, planning);
        Assert.Empty(ImportedRecords.Violations(Imported(Write(project).Content, project.Sample).Workspace, Languages));
    }

    [Fact]
    public void A_document_without_a_step_is_refused()
    {
        AssertInvalid(Refused(Forged("formulaire.png", header => header.Remove("step"))), "schema");
        AssertInvalid(Refused(Forged("releve.png", header => header.Remove("step"))), "schema");
        // The step alone is a link: the image of a screen.
        Assert.Equal(8, new PackageImporter().Read(Forged("formulaire.png", header => header.Remove("document"))).Counts.Attachments);
    }

    [Fact]
    public void A_sixty_first_image_is_refused_and_sixty_are_read()
    {
        static JsonNode Copy(JsonArray attachments, int rank)
        {
            var header = attachments[0]!.DeepClone();
            header["name"] = $"copie-{rank:D2}.png";
            return header;
        }

        var package = Write(new LinkedProject()).Content;
        var sixty = Forged(package, attachments =>
        {
            for (var rank = attachments.Count; rank < 60; rank++)
                attachments.Add(Copy(attachments, rank));
        });
        var sixtyOne = Forged(package, attachments =>
        {
            for (var rank = attachments.Count; rank < 61; rank++)
                attachments.Add(Copy(attachments, rank));
        });

        Assert.Equal(60, new PackageImporter().Read(sixty).Counts.Attachments);
        AssertInvalid(Refused(sixtyOne), "schema");
        // The core holds the same bound on the project rebuilt, whatever the schema says.
        var crowded = new LinkedProject();
        while (crowded.Sample.Records.OfType<MapAttachment>().Count() < 61)
            crowded.Add("image.png", crowded.Sample.RootMap, AttachmentKind.Photo, null, null);
        Assert.Contains("attachment.count", ImportedRecords.Violations(crowded.Sample.Workspace(), Languages));
    }

    [Fact]
    public void A_package_that_says_2_6_carries_nothing_of_the_2_7()
    {
        // The package of the linked sample announced 2.6: its links, its kind document are foreign to that format.
        AssertInvalid(Refused(Forged("formulaire.png", _ => { }, As26)), "schema");
        // One by one, on the package of the 3.6, written in 2.6.
        var plain = new ReopeningProject();
        var package = Write(plain.Sample.Workspace(), plain.Sample.Logins, new PackageOptions(false) { AttachmentContents = plain.Contents }).Content;
        Assert.Equal("2.6", VersionOf(package));
        AssertInvalid(Refused(Forged(package, attachments => attachments[0]!["step"] = "CONGES-E004")), "schema");
        AssertInvalid(Refused(Forged(package, attachments => attachments[0]!["kind"] = "document")), "schema");
        AssertInvalid(Refused(Forged(package, attachments =>
        {
            for (var rank = attachments.Count; rank < 21; rank++)
                attachments.Add(attachments[0]!.DeepClone());
        })), "schema");
        // The same three, announced 2.7, are read.
        static void As27(JsonObject manifest) => (manifest["formatVersion"], manifest["schemaVersion"]) = ("2.7", "2.7");
        Assert.Equal(3, new PackageImporter().Read(Forged(package, attachments => attachments[0]!["step"] = "CONGES-E004", As27)).Counts.Attachments);
        Assert.Equal(3, new PackageImporter().Read(Forged(package, attachments => attachments[0]!["kind"] = "document", As27)).Counts.Attachments);
        Assert.Equal(21, new PackageImporter().Read(Forged(package, attachments =>
        {
            for (var rank = attachments.Count; rank < 21; rank++)
                attachments.Add(attachments[0]!.DeepClone());
        }, As27)).Counts.Attachments);
    }

    [Fact]
    public void The_local_identifier_of_an_operation_or_of_a_note_of_the_step_is_no_document()
    {
        // The step E004 holds a sheet whose operation bears a local identifier, and notes: the three entries share one form of
        // identifier, and the schema admits any of them under `document`. Only those of documents.json name a document.
        var files = new PackageFiles(Write(new LinkedProject()).Content);
        var sheet = files.Json(PackageFormat.Sheets)["sheets"]!.AsArray().OfType<JsonObject>().Single(found => (string?)found["step"] == "CONGES-E004");
        var operation = sheet["procedure"]!.AsArray().Select(task => (string?)task!["id"]).First(id => id is not null)!;
        var note = files.Json(PackageFormat.Notes)["notes"]!.AsArray().OfType<JsonObject>().Where(found => (string?)found["step"] == "CONGES-E004").Select(found => (string?)found["id"]).First()!;
        var documents = files.Json(PackageFormat.Documents)["documents"]!.AsArray().Select(document => (string?)document!["id"]).ToList();
        Assert.Equal("CONGES-E004", (string?)Header(files, "ecran-saisie.png")["step"]);
        Assert.DoesNotContain(operation, documents);
        Assert.DoesNotContain(note, documents);

        AssertInvalid(Refused(Forged("ecran-saisie.png", header => header["document"] = operation)), "reference");
        AssertInvalid(Refused(Forged("ecran-saisie.png", header => header["document"] = note)), "reference");
    }

    [Fact]
    public void A_package_that_says_2_6_hides_no_milestone_of_the_2_7()
    {
        // The live project is the one of the 3.6, nothing in it is of the 2.7: only its milestone, frozen with links, is.
        var linked = new LinkedProject();
        var frozen = Format.Freeze(new FreezeRequest(linked.Sample.Workspace(), [], [], []));
        var live = new ReopeningProject();
        var milestone = MilestoneOf(live.Sample, frozen);
        live.Sample.Add(milestone);
        var options = new PackageOptions(false) { AttachmentContents = linked.Contents, MilestoneContents = new Dictionary<Guid, FrozenContent> { [milestone.Id] = frozen } };
        var written = Write(live.Sample.Workspace(), live.Sample.Logins, options).Content;
        Assert.Equal(("2.7", "2.7"), (VersionOf(written), (string?)new PackageFiles(written).Json(PackageFormat.Milestones)["milestones"]![0]!["formatVersion"]));

        // Announced 2.6, the schema of the 2.6 refuses the milestone; as written, the same forge is read.
        AssertInvalid(Refused(Forged(written, _ => { }, As26)), "schema", PackageFormat.Milestones);
        Assert.Equal(3, new PackageImporter().Read(Forged(written, _ => { })).Counts.Attachments);
    }

    /// <summary>The bounds a published schema writes: the entries a manifest announces, the headers of attachments.json, the versions of a frozen content, the kinds.</summary>
    private static (int Entries, int Headers, string Versions, string Kinds) BoundsOf(string version)
    {
        using var schema = JsonDocument.Parse(File.ReadAllBytes(Path.Combine(RepositoryRoot.Path, "schemas", PackageFormat.Name + "-" + version + ".schema.json")));
        var definitions = schema.RootElement.GetProperty("$defs");
        static string Listed(JsonElement list) => string.Join(',', list.GetProperty("enum").EnumerateArray().Select(item => item.GetString()));
        return (definitions.GetProperty("manifest").GetProperty("properties").GetProperty("entries").GetProperty("maxItems").GetInt32(),
            definitions.GetProperty("attachments").GetProperty("properties").GetProperty("attachments").GetProperty("maxItems").GetInt32(),
            Listed(definitions.GetProperty("milestone").GetProperty("properties").GetProperty("formatVersion")),
            Listed(definitions.GetProperty("attachment").GetProperty("properties").GetProperty("kind")));
    }

    [Fact]
    public void The_schema_2_7_holds_the_bounds_of_the_3_7_and_the_schema_2_6_keeps_its_own()
    {
        Assert.Equal((1871, 60, "2.5,2.6,2.7", "diagram,photo,document"), BoundsOf("2.7"));
        Assert.Equal((631, 20, "2.5,2.6", "diagram,photo"), BoundsOf("2.6"));
        // The bounds of the reader and of the core, which the schema 2.7 writes: the manifest is not an entry it announces.
        Assert.Equal((1871, 60), (PackageLimits.Default.MaxEntries - 1, AttachmentRules.MaxPerProject));
        Assert.Equal(20, PackageFormat.AttachmentsOf26Max);
        Assert.Equal(["2.5", "2.6", "2.7"], ContentMarks.ContentVersions);
    }

    private static Milestone MilestoneOf(SampleProject sample, FrozenContent content)
    {
        var mark = Format.Mark(content);
        return new Milestone(Guid.Parse("27400000-0000-0000-0000-000000000001"), sample.Project, "Avant le bandeau", null, MilestoneKind.Milestone,
            mark.Sha256, mark.Bytes, SampleProject.At(100), sample.Alice, null, null, 1);
    }

    [Fact]
    public void A_milestone_keeps_its_links_and_makes_the_package_a_2_7_whatever_the_live_project_holds()
    {
        var linked = new LinkedProject();
        var frozen = Format.Freeze(new FreezeRequest(linked.Sample.Workspace(), [], [], []));
        Assert.Equal("2.7", frozen.FormatVersion);
        // The live project is the one of the 3.6: three images, none linked. Alone, it is a package 2.6.
        var live = new ReopeningProject();
        var milestone = MilestoneOf(live.Sample, frozen);
        live.Sample.Add(milestone);
        var options = new PackageOptions(false) { AttachmentContents = linked.Contents, MilestoneContents = new Dictionary<Guid, FrozenContent> { [milestone.Id] = frozen } };

        var written = Write(live.Sample.Workspace(), live.Sample.Logins, options);
        var alone = Write(live.Sample.Workspace(), live.Sample.Logins, options with { MilestoneContents = null });
        var compatible = Write(live.Sample.Workspace(), live.Sample.Logins, options with { Compatible35 = true });

        Assert.Equal(("2.7", "2.6"), (VersionOf(written.Content), VersionOf(alone.Content)));
        Assert.Equal("2.7", (string?)new PackageFiles(written.Content).Json(PackageFormat.Milestones)["milestones"]![0]!["formatVersion"]);
        // The contents the milestone alone cites travel with it.
        Assert.Equal(linked.Contents.Count, new PackageFiles(written.Content).Paths.Count(path => PackageFormat.ContentMarkOf(path) is not null));
        // The export the 3.5 reads leaves the milestone out and counts it.
        Assert.True(Version.Parse(VersionOf(compatible.Content)) <= Version.Parse(PackageFormat.VersionWithoutNotes), VersionOf(compatible.Content));
        Assert.Equal(1, compatible.LeftOut.Milestones);

        var (again, _, rebuilt) = Imported(written.Content, live.Sample);

        Assert.All(again.All<MapAttachment>(), header => Assert.Null(header.StepId));
        var kept = Assert.Single(rebuilt.MilestoneContents).Value;
        Assert.Equal("2.7", kept.FormatVersion);
        var thawed = Format.Thaw(kept, Format.Mark(kept), Context()).Workspace;
        Assert.Equal(LinkedProject.Links(linked.Sample.Workspace()), LinkedProject.Links(thawed));
        Assert.Equal(3, thawed.All<MapAttachment>().Count(header => header.DocumentId is not null));
    }

    [Fact]
    public void A_frozen_content_whose_link_names_a_document_of_another_step_is_refused_as_a_content()
    {
        var frozen = Format.Freeze(new FreezeRequest(new LinkedProject().Sample.Workspace(), [], [], []));
        FrozenContent Changed(Action<JsonObject> change) => frozen with
        {
            Documents = [.. frozen.Documents.Select(document =>
            {
                if (document.Path != PackageFormat.Attachments)
                    return document;
                var attachments = JsonNode.Parse(document.Content)!.AsObject();
                change(attachments["attachments"]!.AsArray().OfType<JsonObject>().Single(header => (string?)header["name"] == "formulaire.png"));
                return document with { Content = System.Text.Encoding.UTF8.GetString(CanonicalJson.Write(attachments)) };
            })],
        };
        DomainException Thawed(FrozenContent content) => Assert.Throws<DomainException>(() => Format.Thaw(content, Format.Mark(content), Context()));

        var moved = Thawed(Changed(header => header["step"] = "CONGES-E004"));
        Assert.Equal((ErrorCodes.InvalidPackage, (object?)"values", (object?)PackageFormat.Milestones), (moved.Code, moved.Details["reason"], moved.Details["entry"]));
        Assert.Equal(["attachment.document"], (IReadOnlyList<string>)moved.Details["fields"]!);
        AssertInvalid(Thawed(Changed(header => header["step"] = "CONGES-E010")), "reference", PackageFormat.Milestones);
        AssertInvalid(Thawed(Changed(header => header.Remove("step"))), "schema", PackageFormat.Milestones);
        // The step E001 is a start: it holds the form no more than it holds a content.
        AssertInvalid(Thawed(Changed(header => header["step"] = "CONGES-E001")), "values", PackageFormat.Milestones);
        var start = Thawed(Changed(header =>
        {
            header["step"] = "CONGES-E001";
            header.Remove("document");
        }));
        Assert.Equal((ErrorCodes.InvalidPackage, (object?)"structure"), (start.Code, start.Details["reason"]));
        Assert.Equal(["attachment-link"], (IReadOnlyList<string>)start.Details["rules"]!);
        // A content that says 2.6 carries no link: its own schema refuses it.
        var as26 = frozen with { FormatVersion = "2.6" };
        AssertInvalid(Thawed(as26), "schema", PackageFormat.Milestones);
        // As frozen, it thaws.
        Assert.Equal(8, Format.Thaw(frozen, Format.Mark(frozen), Context()).Workspace.All<MapAttachment>().Count());
    }

    [Fact]
    public void Sixty_images_half_of_them_linked_travel_in_a_2_7_and_come_back()
    {
        var sample = new SampleProject();
        var project = new LinkedProject();
        // Sixty images of sixty contents on the plain sample: one in two under the step E004.
        var contents = new Dictionary<string, byte[]>(StringComparer.Ordinal);
        for (var rank = 0; rank < 60; rank++)
        {
            var content = ReopeningProject.Png(320, 200, seed: 500 + rank);
            contents[ReopeningProject.Mark(content)] = content;
            sample.Add(project.Screen with
            {
                Id = new Guid($"27600000-0000-0000-0000-{rank:x12}"), ProjectId = sample.Project, MapId = sample.RootMap, Name = $"ecran-{rank:D2}.png",
                ContentSha256 = ReopeningProject.Mark(content), ContentBytes = content.LongLength, WidthPx = 320, HeightPx = 200,
                StepId = rank % 2 == 0 ? sample.Steps["E004"] : null, CreatedBy = sample.Bruno, CreatedAt = SampleProject.At(200 + (rank / 7)),
            });
        }
        var options = new PackageOptions(false) { AttachmentContents = contents };

        var first = Write(sample.Workspace(), sample.Logins, options);

        Assert.Equal("2.7", VersionOf(first.Content));
        var files = new PackageFiles(first.Content);
        Assert.Equal(60, files.Paths.Count(path => PackageFormat.ContentMarkOf(path) is not null));
        Assert.Equal(60, new PackageImporter().Read(first.Content).Counts.Attachments);
        var (again, back, _) = Imported(first.Content, sample, descending: true);
        Assert.Equal((60, 30), (again.All<MapAttachment>().Count(), again.All<MapAttachment>().Count(header => header.StepId is not null)));
        Assert.Empty(ImportedRecords.Violations(again, Languages));
        Assert.Empty(ImportedProjects.Violations(again));
        Assert.Equal(first.Content, Write(again, sample.Logins, new PackageOptions(false) { AttachmentContents = back }).Content);
    }
}
