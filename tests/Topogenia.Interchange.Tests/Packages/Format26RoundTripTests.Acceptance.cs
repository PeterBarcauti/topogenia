// Format26RoundTripTests.Acceptance.cs
// The acceptance the review of the critical path asked of the package 2.6 (lot 13): a JPEG and the three shapes of a WebP, a map of more than 500 notes, milestones frozen in 2.5 and in 2.6 side by side and thawed after an import, a content cited that the store lacks refused as the reader refuses it.

using System.Globalization;
using System.IO.Compression;
using Topogenia.Application.Exchange;
using Topogenia.Application.Ports;
using Topogenia.Domain.Milestones;
using Topogenia.Domain.Model;
using Topogenia.Domain.Notes;
using Topogenia.Domain.Projects;
using Topogenia.Domain.Values;
using Topogenia.Domain.Workspace;
using Topogenia.Interchange.Packages;
using Topogenia.Interchange.Tests.Support;

namespace Topogenia.Interchange.Tests.Packages;

public sealed partial class Format26RoundTripTests
{
    /// <summary>The header of a photo of the root map that cites <paramref name="content"/>, a real image.</summary>
    private static MapAttachment PhotoOf(SampleProject sample, int rank, byte[] content, int width, int height, AttachmentMediaType type) =>
        new(new Guid($"26500000-0000-0000-0000-{rank:x12}"), sample.Project, sample.RootMap, AttachmentKind.Photo, $"photo-{rank}.{(type == AttachmentMediaType.Jpeg ? "jpg" : "webp")}",
            type, ReopeningProject.Mark(content), content.LongLength, width, height, SampleProject.At(70 + rank), sample.Alice, null, null, null, null, 1);

    /// <summary>Everything a package of the 3.6 gives back, compared with its source; the core admits it.</summary>
    private static void AssertWhole(ProjectWorkspace source, ProjectWorkspace again)
    {
        Assert.Equal(Said(source), Said(again));
        Assert.Equal(Headers(source), Headers(again));
        Assert.Equal(Told(source), Told(again));
        Assert.All(OfLot13(again), translation => Assert.True(Names(again, translation), $"{translation.ObjectType} {translation.Field}"));
        Assert.Empty(ImportedRecords.Violations(again, Languages));
        Assert.Empty(ImportedProjects.Violations(again));
    }

    /// <summary>The mark of each real image is the one of the bytes a decoder opened: what these tests carry is an image, not only its header.</summary>
    [Fact]
    public void The_real_images_of_the_tests_are_the_bytes_a_decoder_opened()
    {
        Assert.All(RealImages.Files, file =>
        {
            Assert.Equal(file.Mark, ReopeningProject.Mark(file.Content));
            var header = ImageHeaders.Read(file.Content);
            Assert.Equal((file.Width, file.Height), (header?.WidthPx, header?.HeightPx));
        });
    }

    [Fact]
    public void A_real_jpeg_and_real_webp_come_back_byte_for_byte_with_the_notes_and_the_translations()
    {
        var project = new ReopeningProject();
        var contents = new Dictionary<string, byte[]>(project.Contents, StringComparer.Ordinal);
        foreach (var (file, rank) in RealImages.Files.Select((file, rank) => (file, rank)))
        {
            contents[file.Mark] = file.Content;
            project.Sample.Add(PhotoOf(project.Sample, rank, file.Content, file.Width, file.Height, rank == 0 ? AttachmentMediaType.Jpeg : AttachmentMediaType.Webp));
        }
        var source = project.Sample.Workspace();

        var written = Write(source, project.Sample.Logins, new PackageOptions(false) { AttachmentContents = contents });
        var (again, carried) = Imported(written.Content, project.Sample);

        Assert.Equal(6, carried.Count);
        Assert.All(contents, pair => Assert.Equal(pair.Value, carried[pair.Key]));
        Assert.Equal(7, again.All<MapAttachment>().Count());
        Assert.Single(again.All<MapAttachment>(), header => header.MediaType == AttachmentMediaType.Jpeg);
        Assert.Equal(3, again.All<MapAttachment>().Count(header => header.MediaType == AttachmentMediaType.Webp));
        AssertWhole(source, again);
        // An image is compressed already: its entry holds its bytes as they are.
        using var archive = new ZipArchive(new MemoryStream(written.Content), ZipArchiveMode.Read);
        Assert.All(RealImages.Files, file => Assert.True(archive.GetEntry(PackageFormat.ContentPath(file.Mark))!.CompressedLength >= file.Content.Length));
        Assert.Equal(written.ContentSha256, Write(again, project.Sample.Logins, new PackageOptions(false) { AttachmentContents = carried }, minutes: 900).ContentSha256);
    }

    /// <summary>
    /// A map takes 500 notes from a person, and holds more when a detail or a file brings them (cadrage 2.9): the package
    /// carries them all, the import refuses none, and their ranks and their translations follow.
    /// </summary>
    [Fact]
    public void A_map_of_more_than_five_hundred_notes_comes_back_whole()
    {
        const int added = MapNoteRules.MaxPerMap + 20;
        var project = new ReopeningProject();
        var sample = project.Sample;
        for (var rank = 1; rank <= added; rank++)
        {
            var note = project.MapNote with
            {
                Id = new Guid($"26600000-0000-0000-0000-{rank:x12}"),
                Text = string.Create(CultureInfo.InvariantCulture, $"Relevé {rank}"),
                SortOrder = rank,
                NeedsReview = rank % 7 == 0,
            };
            sample.Add(note);
            if (rank % 10 == 0)
            {
                sample.Add(new Translation(TranslationObject.Note, note.Id, TranslationField.Text, "en", string.Create(CultureInfo.InvariantCulture, $"Reading {rank}"),
                    TranslationSource.Manual, SampleProject.At(90), sample.Alice) { Stale = rank % 20 == 0 });
            }
        }
        var source = sample.Workspace();

        var written = Write(project);
        var (again, contents) = Imported(written.Content, sample);

        Assert.Equal(added + 1, again.All<MapNote>().Count(note => note.MapId is not null));
        Assert.Equal(added + 4, new PackageImporter().Read(written.Content).Counts.Notes);
        Assert.Equal(added / 10 + 2, again.All<Translation>().Count(translation => translation.ObjectType == TranslationObject.Note));
        Assert.All(project.Contents, pair => Assert.Equal(pair.Value, contents[pair.Key]));
        AssertWhole(source, again);
        // Each translation stays on its own note: the reading 30 is the translation of the note 30.
        var texts = again.All<MapNote>().ToDictionary(note => note.Id, note => note.Text);
        Assert.All(again.All<Translation>().Where(translation => translation.ObjectType == TranslationObject.Note && translation.Text.StartsWith("Reading ", StringComparison.Ordinal)),
            translation => Assert.Equal(translation.Text.Replace("Reading", "Relevé", StringComparison.Ordinal), texts[translation.ObjectId]));
        Assert.Equal(written.ContentSha256, Write(again, sample.Logins, new PackageOptions(false) { AttachmentContents = contents }, minutes: 900).ContentSha256);
    }

    /// <summary>A project with a milestone set before the 3.6 touched it, frozen in 2.5, and one set since, frozen in 2.6.</summary>
    private static (ReopeningProject Project, IReadOnlyDictionary<Guid, FrozenContent> Milestones, Guid Recent) WithTwoMilestones()
    {
        IFrozenContents format = new FrozenContentFormat();
        var (sample, before) = SampleMilestone.Of("fr", translated: false);
        var project = new ReopeningProject(sample);
        // A milestone freezes the project without its milestones.
        var frozen = format.Freeze(new FreezeRequest(new ProjectWorkspace(sample.Project, sample.Records.Where(record => record is not Milestone)), [], [], []));
        var mark = format.Mark(frozen);
        var recent = Guid.Parse("26400000-0000-0000-0000-000000000002");
        sample.Add(new Milestone(recent, sample.Project, "Après l'atelier", null, MilestoneKind.Milestone, mark.Sha256, mark.Bytes, SampleProject.At(100), sample.Alice, null, null, 1));
        return (project, new Dictionary<Guid, FrozenContent>(before) { [recent] = frozen }, recent);
    }

    [Fact]
    public void Milestones_of_the_2_5_and_of_the_2_6_travel_together_and_each_one_opens_with_what_it_holds()
    {
        var (project, milestones, recent) = WithTwoMilestones();
        var sample = project.Sample;
        Assert.Equal((PackageFormat.VersionWithoutNotes, PackageFormat.VersionWithoutLinks), (milestones[SampleMilestone.Id].FormatVersion, milestones[recent].FormatVersion));

        var written = Write(sample.Workspace(), sample.Logins, new PackageOptions(false) { AttachmentContents = project.Contents, MilestoneContents = milestones });
        var importer = new PackageImporter();
        var read = importer.Read(written.Content);
        var rebuilt = importer.Rebuild(read, new ImportPlan(Context(), read.ProjectCode, _ => null, WithMembers: false));

        var headers = rebuilt.Records.OfType<Milestone>().ToDictionary(milestone => milestone.Name, StringComparer.Ordinal);
        Assert.Equal(2, headers.Count);
        var (older, newer) = (headers[SampleMilestone.Name], headers["Après l'atelier"]);
        // Each content keeps the version it was frozen in, and its mark: an import rewrites none.
        Assert.Equal((PackageFormat.VersionWithoutNotes, PackageFormat.VersionWithoutLinks),
            (rebuilt.MilestoneContents[older.Id].FormatVersion, rebuilt.MilestoneContents[newer.Id].FormatVersion));
        // Only the milestone of the 2.6 cites contents.
        Assert.Equal([newer.Id], rebuilt.Records.OfType<MilestoneAttachment>().Select(link => link.MilestoneId).Distinct());
        Assert.Equal(project.Contents.Keys.Order(StringComparer.Ordinal), rebuilt.Records.OfType<MilestoneAttachment>().Select(link => link.ContentSha256).Order(StringComparer.Ordinal));

        IFrozenContents format = new FrozenContentFormat();
        ProjectWorkspace Opened(Milestone header) =>
            format.Thaw(rebuilt.MilestoneContents[header.Id], new ContentMark(header.ContentSha256, header.ContentBytes), Context()).Workspace;
        var (first, second) = (Opened(older), Opened(newer));
        // The one of the 2.5 opens as it was: the step the trash took since, and nothing of the 3.6.
        Assert.Contains(first.All<Step>(), step => step.Code.EndsWith("-" + SampleMilestone.ArchiveStep, StringComparison.Ordinal) && step.DeletedAt is null);
        Assert.Empty(first.All<MapNote>());
        Assert.Empty(first.All<MapAttachment>());
        Assert.Empty(OfLot13(first));
        Assert.NotEmpty(first.All<Translation>());
        // The one of the 2.6 opens with its notes, its photos, which cite the contents of the package, and its translations.
        Assert.Equal(sample.Records.OfType<MapNote>().Select(note => note.Text).Order(StringComparer.Ordinal), second.All<MapNote>().Select(note => note.Text).Order(StringComparer.Ordinal));
        Assert.Equal(3, second.All<MapAttachment>().Count());
        Assert.All(second.All<MapAttachment>(), header => Assert.Equal(project.Contents[header.ContentSha256], read.AttachmentContents[header.ContentSha256]));
        Assert.Equal(OfLot13(sample.Workspace()).Select(translation => translation.Text).Order(StringComparer.Ordinal), OfLot13(second).Select(translation => translation.Text).Order(StringComparer.Ordinal));
        Assert.Single(second.All<StepSheetVersionTranslation>());
        Assert.All(new[] { first, second }, workspace => Assert.Empty(ImportedProjects.Violations(workspace)));
    }

    [Fact]
    public void The_export_the_3_5_reads_carries_the_milestone_of_the_2_5_and_counts_the_one_of_the_2_6_left_out()
    {
        var (project, milestones, _) = WithTwoMilestones();
        var sample = project.Sample;

        var written = Write(sample.Workspace(), sample.Logins, new PackageOptions(false) { Compatible35 = true, MilestoneContents = milestones });

        Assert.Equal(PackageFormat.VersionWithoutNotes, VersionOf(written.Content));
        Assert.Equal((1, 4, 3), (written.LeftOut.Milestones, written.LeftOut.Notes, written.LeftOut.Attachments));
        var (again, contents) = Imported(written.Content, sample);
        Assert.Equal(SampleMilestone.Name, Assert.Single(again.All<Milestone>()).Name);
        Assert.Empty(again.All<MilestoneAttachment>());
        Assert.Empty(contents);
    }

    /// <summary>
    /// A header whose bytes the store lost (a base restored in part, a row erased by hand): the export is refused with the
    /// code, the reason and the entry the reader of such a package gives, whether the map or a milestone cites the content.
    /// </summary>
    [Fact]
    public void A_content_cited_that_the_store_lacks_is_refused_at_the_writing_as_at_the_reading()
    {
        var (project, milestones, _) = WithTwoMilestones();
        var sample = project.Sample;
        var lost = PackageFormat.ContentPath(ReopeningProject.Mark(project.Photo));
        var kept = project.Contents.Where(pair => pair.Key != ReopeningProject.Mark(project.Photo)).ToDictionary(pair => pair.Key, pair => pair.Value, StringComparer.Ordinal);
        var purged = new ProjectWorkspace(sample.Project, sample.Records.Where(record => record is not MapAttachment));
        Domain.Errors.DomainException Refusal(ProjectWorkspace workspace, IReadOnlyDictionary<Guid, FrozenContent>? carried) =>
            Assert.Throws<Domain.Errors.DomainException>(() => Write(workspace, sample.Logins, new PackageOptions(false) { AttachmentContents = kept, MilestoneContents = carried }));

        AssertInvalid(Refusal(sample.Workspace(), null), "entries", lost);
        AssertInvalid(Refusal(purged, milestones), "entries", lost);
        // Nothing cites the content any more, or the package the 3.5 reads: the export goes.
        Assert.NotEmpty(Write(purged, sample.Logins, new PackageOptions(false) { AttachmentContents = kept }).Content);
        Assert.NotEmpty(Write(sample.Workspace(), sample.Logins, new PackageOptions(false) { AttachmentContents = kept, Compatible35 = true }).Content);
    }
}
