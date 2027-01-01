// Format26RoundTripTests.Hostile.cs
// The package 2.6 forged, and the contents a milestone alone cites (lot 13, acceptance of the review of the critical path): a note without or with two anchors, half an offset, an identifier written twice on two notes or two operations, an ink colour that is no text, an image of no pixel, a content or a volume too big; a content only a milestone cites goes with it and comes back linked to it.

using System.Text;
using System.Text.Json.Nodes;
using Topogenia.Application.Ports;
using Topogenia.Domain.Attachments;
using Topogenia.Domain.Errors;
using Topogenia.Domain.Milestones;
using Topogenia.Domain.Model;
using Topogenia.Domain.Values;
using Topogenia.Domain.Workspace;
using Topogenia.Interchange.Json;
using Topogenia.Interchange.Packages;
using Topogenia.Interchange.Tests.Support;

namespace Topogenia.Interchange.Tests.Packages;

public sealed partial class Format26RoundTripTests
{
    /// <summary>The package where notes.json is changed and announced again.</summary>
    private static byte[] WithNotes(Action<JsonArray> change) => Forged(Write(new ReopeningProject()).Content, (entries, manifest) =>
    {
        var notes = JsonNode.Parse(entries[PackageFormat.Notes])!.AsObject();
        change(notes["notes"]!.AsArray());
        entries[PackageFormat.Notes] = CanonicalJson.Write(notes);
        Announce(manifest, PackageFormat.Notes, entries[PackageFormat.Notes]);
    });

    private static JsonObject NoteOn(JsonArray notes, string anchor) => notes.OfType<JsonObject>().First(note => note.ContainsKey(anchor));

    [Fact]
    public void A_note_without_an_anchor_with_two_with_half_an_offset_or_an_identifier_written_twice_is_refused()
    {
        // No anchor: the map of a note of the map taken away.
        AssertInvalid(Refused(WithNotes(notes => NoteOn(notes, "map").Remove("map"))), "schema", PackageFormat.Notes);
        // Two anchors: a note of a step set on the map too.
        AssertInvalid(Refused(WithNotes(notes => NoteOn(notes, "step")["map"] = NoteOn(notes, "map")["map"]!.DeepClone())), "schema", PackageFormat.Notes);
        // Half an offset.
        AssertInvalid(Refused(WithNotes(notes => notes.OfType<JsonObject>().First(note => note.ContainsKey("offsetX")).Remove("offsetY"))), "schema", PackageFormat.Notes);
        // The same local identifier on two notes.
        var twice = Refused(WithNotes(notes => notes[1]!["id"] = notes[0]!["id"]!.DeepClone()));
        Assert.Equal(ErrorCodes.InvalidPackage, twice.Code);
        // A note on a step the package does not carry.
        Assert.Equal(ErrorCodes.InvalidPackage, Refused(WithNotes(notes => NoteOn(notes, "step")["step"] = "CONGES-E999")).Code);
    }

    /// <summary>
    /// The identifier of an operation names one operation of the whole package: written on two, of one sheet or of two, it is
    /// refused when the package is read, before any workspace is built, as its translations would go to either.
    /// </summary>
    [Fact]
    public void An_identifier_written_on_two_operations_of_one_sheet_or_of_two_is_refused()
    {
        // Written once on each operation, as the export writes them.
        Assert.NotNull(new PackageImporter().Read(WithOperations((_, _, _) => { })));
        // On the two operations of one sheet, then on operations of two sheets.
        AssertTwice(WithOperations((first, second, _) => second["id"] = first["id"]!.DeepClone()));
        AssertTwice(WithOperations((first, _, other) => other["id"] = first["id"]!.DeepClone()));

        static void AssertTwice(byte[] package) => AssertInvalid(Refused(package), "reference", PackageFormat.Sheets);

        static byte[] WithOperations(Action<JsonObject, JsonObject, JsonObject> change) => Forged(Write(new ReopeningProject()).Content, (entries, manifest) =>
        {
            var content = JsonNode.Parse(entries[PackageFormat.Sheets])!.AsObject();
            var procedures = content["sheets"]!.AsArray().Select(sheet => sheet!["procedure"]?.AsArray().OfType<JsonObject>().ToList() ?? []).Where(lines => lines.Count > 0).ToList();
            var several = procedures.First(lines => lines.Count > 1);
            change(several[0], several[1], procedures.First(lines => lines != several)[0]);
            entries[PackageFormat.Sheets] = CanonicalJson.Write(content);
            Announce(manifest, PackageFormat.Sheets, entries[PackageFormat.Sheets]);
        });
    }

    /// <summary>The package with a milestone whose frozen content holds <paramref name="ink"/> on its first note, its mark right.</summary>
    private static (byte[] Package, FrozenContent Content, ContentMark Mark) WithFrozenInk(string ink)
    {
        var project = new ReopeningProject();
        IFrozenContents format = new FrozenContentFormat();
        var frozen = format.Freeze(new FreezeRequest(project.Sample.Workspace(), [], [], []));
        var notes = JsonNode.Parse(frozen.Documents.Single(document => document.Path == PackageFormat.Notes).Content)!;
        notes["notes"]![0]!["inkColor"] = ink;
        var text = Encoding.UTF8.GetString(CanonicalJson.Write(notes));
        var forged = frozen with { Documents = [.. frozen.Documents.Select(document => document.Path == PackageFormat.Notes ? document with { Content = text } : document)] };
        var mark = format.Mark(forged);
        var milestone = new Milestone(Guid.Parse("26400000-0000-0000-0000-000000000002"), project.Sample.Project, "Relevé", null, MilestoneKind.Milestone,
            mark.Sha256, mark.Bytes, SampleProject.At(100), project.Sample.Alice, null, null, 1);
        project.Sample.Add(milestone);
        var options = Options(project) with { MilestoneContents = new Dictionary<Guid, FrozenContent> { [milestone.Id] = forged } };
        return (Write(project.Sample.Workspace(), project.Sample.Logins, options).Content, forged, mark);
    }

    /// <summary>
    /// M-RESTES-1: the colour of a note is a live text of the package, in its notes and in the content a milestone keeps
    /// (which would be stored, then exported again, as it came): one that no text may be refuses the package.
    /// </summary>
    [Theory]
    [InlineData("red\u202E")]
    [InlineData("\uFFFE")]
    [InlineData("<b>red</b>")]
    [InlineData("red\u0007")]
    [InlineData("   ")]
    public void An_ink_colour_no_text_may_be_is_refused_in_the_notes_and_in_the_content_of_a_milestone(string ink)
    {
        AssertInvalid(Refused(WithNotes(notes => notes[0]!["inkColor"] = ink)), "schema", PackageFormat.Notes);
        var (package, content, mark) = WithFrozenInk(ink);
        AssertInvalid(Refused(package), "schema", PackageFormat.Milestones);
        AssertInvalid(Assert.Throws<DomainException>(() => new FrozenContentFormat().Read(content, mark)), "schema", PackageFormat.Milestones);
    }

    /// <summary>A colour out of the list is no fault: it is read as `other`, in the notes and in the content of a milestone.</summary>
    [Theory]
    [InlineData("turquoise")]
    [InlineData("Turquoise du feutre")]
    public void An_ink_colour_out_of_the_list_is_read_as_other_in_the_notes_and_in_the_content_of_a_milestone(string ink)
    {
        // The first note of the sample, on its map, is blue; the one of a flow is already of another colour than those of the list.
        var (again, _) = Imported(WithNotes(notes => notes[0]!["inkColor"] = ink), new SampleProject());
        AssertOther(again);
        var (package, content, mark) = WithFrozenInk(ink);
        Assert.Single(Imported(package, new SampleProject()).Workspace.All<Milestone>());
        AssertOther(new FrozenContentFormat().Thaw(content, mark, Context()).Workspace);

        static void AssertOther(ProjectWorkspace workspace)
        {
            Assert.Equal(NoteInkColor.Other, Assert.Single(workspace.All<MapNote>(), note => note.MapId is not null).InkColor);
            Assert.DoesNotContain(workspace.All<MapNote>(), note => note.InkColor == NoteInkColor.Blue);
        }
    }

    [Fact]
    public void An_image_of_no_pixel_a_content_too_big_or_a_volume_too_big_is_refused()
    {
        var project = new ReopeningProject();
        // A PNG whose header says 0 pixel wide: no image, whatever its header in the package says.
        var flat = ReopeningProject.Png(0, 480, seed: 5);
        AssertInvalid(Refused(WithPhoto(project, flat)), "image", PackageFormat.ContentPath(ReopeningProject.Mark(flat)));
        AssertInvalid(Refused(WithPhoto(project, flat, header => header["widthPx"] = 0)), "schema", PackageFormat.Attachments);
        // One byte more than the largest content.
        var heavy = ReopeningProject.Png(640, 480, seed: 6, length: (int)AttachmentRules.ContentBytesMax + 1);
        var refusal = Refused(WithPhoto(project, heavy));
        Assert.Equal(ErrorCodes.InvalidPackage, refusal.Code);
        Assert.Contains(refusal.Details["reason"], new object?[] { "size", "schema" });
        // The largest content itself is read.
        var largest = ReopeningProject.Png(640, 480, seed: 6, length: (int)AttachmentRules.ContentBytesMax);
        Assert.Equal(largest.Length, new PackageImporter().Read(WithPhoto(project, largest)).AttachmentContents[ReopeningProject.Mark(largest)].Length);
        // The volume of the contents together, here against a limit the two contents of the sample pass.
        var package = Write(project).Content;
        var tight = PackageLimits.Default with { Contents = project.Photo.Length + project.Diagram.Length - 1 };
        var volume = Assert.Throws<DomainException>(() => new PackageImporter(tight).Read(package));
        Assert.Equal((ErrorCodes.InvalidPackage, (object?)"size"), (volume.Code, volume.Details["reason"]));
        Assert.Equal(2, new PackageImporter(PackageLimits.Default with { Contents = project.Photo.Length + project.Diagram.Length }).Read(package).AttachmentContents.Count);
    }

    [Fact]
    public void A_content_only_a_milestone_cites_goes_with_the_milestone_and_comes_back_linked_to_it()
    {
        var project = new ReopeningProject();
        IFrozenContents format = new FrozenContentFormat();
        var frozen = format.Freeze(new FreezeRequest(project.Sample.Workspace(), [], [], []));
        var mark = format.Mark(frozen);
        var milestone = new Milestone(Guid.Parse("26400000-0000-0000-0000-000000000001"), project.Sample.Project, "Avant la purge", null, MilestoneKind.Milestone,
            mark.Sha256, mark.Bytes, SampleProject.At(100), project.Sample.Alice, null, null, 1);
        project.Sample.Add(milestone);
        // The attachments leave the map and its trash: only the milestone cites their contents.
        var purged = new ProjectWorkspace(project.Sample.Project, [.. project.Sample.Records.Where(record => record is not MapAttachment)]);
        var options = new PackageOptions(false) { AttachmentContents = project.Contents, MilestoneContents = new Dictionary<Guid, FrozenContent> { [milestone.Id] = frozen } };

        var written = Write(purged, project.Sample.Logins, options);

        Assert.Equal(PackageFormat.VersionWithoutLinks, frozen.FormatVersion);
        var files = new PackageFiles(written.Content);
        Assert.DoesNotContain(PackageFormat.Attachments, files.Paths);
        Assert.Equal(project.Contents.Keys.Order(StringComparer.Ordinal).Select(PackageFormat.ContentPath), files.Paths.Where(path => PackageFormat.ContentMarkOf(path) is not null));
        var (again, contents) = Imported(written.Content, project.Sample);
        Assert.All(project.Contents, pair => Assert.Equal(pair.Value, contents[pair.Key]));
        Assert.Empty(again.All<MapAttachment>());
        var set = Assert.Single(again.All<Milestone>());
        Assert.NotEqual(milestone.Id, set.Id);
        Assert.Equal(
            project.Contents.Select(pair => (pair.Key, pair.Value.LongLength)).OrderBy(link => link.Key, StringComparer.Ordinal),
            again.All<MilestoneAttachment>().Where(link => link.MilestoneId == set.Id).Select(link => (link.ContentSha256, link.ContentBytes)).OrderBy(link => link.ContentSha256, StringComparer.Ordinal));
        Assert.Equal(2, again.All<MilestoneAttachment>().Count());
        // Without the milestones, nothing cites them: no content is carried, and none is asked for.
        var alone = Write(purged, project.Sample.Logins, new PackageOptions(false));
        Assert.DoesNotContain(new PackageFiles(alone.Content).Paths, path => PackageFormat.ContentMarkOf(path) is not null);
        // A content the milestone cites, taken away: the package is refused.
        var photo = PackageFormat.ContentPath(ReopeningProject.Mark(project.Photo));
        AssertInvalid(Refused(Forged(written.Content, (entries, manifest) =>
        {
            entries.Remove(photo);
            manifest["entries"]!.AsArray().Remove(Item(manifest, photo));
        })), "entries", photo);
    }

    /// <summary>The door of the import asks an identifier of every operation: a package that names none (2.5 and before) gets new ones too.</summary>
    [Fact]
    public void The_operations_of_a_package_that_names_none_get_new_identifiers_at_each_import()
    {
        var sample = new SampleProject();
        var package = PackageWriter.Written(sample.Workspace(), sample.Logins, new PackageOptions(false), new PackageStamp(SampleProject.At(500), null), PackageLimits.Default);
        Assert.DoesNotContain("\"id\"", new PackageFiles(package.Content).Text(PackageFormat.Sheets), StringComparison.Ordinal);
        var source = sample.Workspace().All<SheetOperation>().Select(task => task.Id).ToHashSet();

        var first = Imported(package.Content, sample).Workspace.All<SheetOperation>().Select(task => task.Id).ToList();
        var second = Imported(package.Content, sample).Workspace.All<SheetOperation>().Select(task => task.Id).ToList();

        Assert.Equal(source.Count, first.Count);
        Assert.DoesNotContain(Guid.Empty, first);
        Assert.Equal(first.Count, first.Distinct().Count());
        Assert.Empty(first.Intersect(source));
        Assert.Empty(first.Intersect(second));
    }
}
