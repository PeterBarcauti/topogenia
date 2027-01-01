// Format26RoundTripTests.cs
// The proof of the package 2.6 (3.6, lot 13, task 13.21): notes, attachments with their contents, names of tools, translations of every type and field with their witness and translations deposited for a version come back whole under new identifiers; a project without them stays in 2.5; the export the 3.5 reads counts what it leaves out; a later format, a content not cited, missing, or that is not the image announced is refused.

using System.IO.Compression;
using System.Text.Json.Nodes;
using Topogenia.Application.Ports;
using Topogenia.Domain.Errors;
using Topogenia.Domain.Model;
using Topogenia.Domain.Projects;
using Topogenia.Domain.Translations;
using Topogenia.Domain.Values;
using Topogenia.Domain.Workspace;
using Topogenia.Interchange.Json;
using Topogenia.Interchange.Packages;
using Topogenia.Interchange.Tests.Support;

namespace Topogenia.Interchange.Tests.Packages;

public sealed partial class Format26RoundTripTests
{
    private static readonly Guid Importer = Guid.Parse("00000000-0000-0000-0000-0000000000fb");

    private static readonly LanguageSettings Languages =
        new(["fr", "en"], "fr", new Dictionary<string, string> { ["fr"] = "Acteur", ["en"] = "Actor" });

    private static long next;

    /// <summary>
    /// The context of an import. Its identifiers grow in the order they are asked, or, <paramref name="descending"/>, come
    /// in the reverse order: a base gives random ones, and nothing written may depend on their order.
    /// </summary>
    private static OperationContext Context(bool descending = false) =>
        new(Importer, SampleProject.At(1000), "fr", AppSettings.Default, () =>
        {
            var number = Interlocked.Increment(ref next);
            return new Guid($"26100000-0000-0000-0000-{(descending ? 0xffffffffffffL - number : number):x12}");
        });

    private static PackageOptions Options(ReopeningProject project, bool compatible35 = false, bool withoutPeople = false) =>
        new(withoutPeople) { AttachmentContents = project.Contents, Compatible35 = compatible35 };

    private static WrittenPackage Write(ProjectWorkspace workspace, IReadOnlyDictionary<Guid, string> logins, PackageOptions options, int minutes = 500) =>
        PackageWriter.Written(workspace, logins, options, new PackageStamp(SampleProject.At(minutes), options.WithoutPeople ? null : "EXEMPLE\\alice"), PackageLimits.Default);

    private static WrittenPackage Write(ReopeningProject project, bool compatible35 = false, bool withoutPeople = false) =>
        Write(project.Sample.Workspace(), withoutPeople ? new Dictionary<Guid, string>() : project.Sample.Logins, Options(project, compatible35, withoutPeople));

    private static (ProjectWorkspace Workspace, IReadOnlyDictionary<string, byte[]> Contents) Imported(byte[] package, SampleProject sample, bool descending = false)
    {
        var importer = new PackageImporter();
        var read = importer.Read(package);
        var users = sample.Records.OfType<AppUser>().ToDictionary(user => user.LoginNormalized, user => user.Id);
        var rebuilt = importer.Rebuild(read, new ImportPlan(Context(descending), read.ProjectCode,
            login => users.TryGetValue(Login.Normalize(login), out var id) ? id : null, WithMembers: true));
        return (new ProjectWorkspace(((Project)rebuilt.Records[0]).Id, [.. rebuilt.Records, .. sample.Records.OfType<AppUser>()]), read.AttachmentContents);
    }

    private static string VersionOf(byte[] package) => new PackageFiles(package).Json(PackageFormat.Manifest)["formatVersion"]!.GetValue<string>();

    /// <summary>What a note says, without its identifier nor the identifiers of its anchor.</summary>
    private static IEnumerable<object> Said(ProjectWorkspace workspace) =>
        workspace.All<MapNote>().Select(note => (object)(note.MapId is not null ? "map" : note.StepId is not null ? "step" : "flow", note.Text, note.SourceLanguage,
            note.OffsetX, note.OffsetY, note.SortOrder, note.NeedsReview, note.InkColor, note.CreatedAt, note.CreatedBy, note.UpdatedAt, note.UpdatedBy, note.DeletedAt))
        .OrderBy(item => item.ToString(), StringComparer.Ordinal);

    private static IEnumerable<object> Headers(ProjectWorkspace workspace) =>
        workspace.All<MapAttachment>().Select(header => (object)(header.Kind, header.Name, header.MediaType, header.ContentSha256, header.ContentBytes, header.WidthPx,
            header.HeightPx, header.CreatedAt, header.CreatedBy, header.UpdatedAt, header.UpdatedBy, header.DeletedAt))
        .OrderBy(item => item.ToString(), StringComparer.Ordinal);

    /// <summary>The translations the format 2.5 does not carry: those of a type or of a field of lot 13.</summary>
    private static IEnumerable<Translation> OfLot13(ProjectWorkspace workspace) =>
        workspace.All<Translation>().Where(translation => translation.ObjectType >= TranslationObject.Sheet
            || translation.Field != TranslationRules.FieldOf(translation.ObjectType));

    private static IEnumerable<object> Told(ProjectWorkspace workspace) =>
        OfLot13(workspace).Select(translation => (object)(translation.ObjectType, translation.Field, translation.Language, translation.Text, translation.Source,
            translation.Stale, translation.UpdatedAt, translation.UpdatedBy))
        .OrderBy(item => item.ToString(), StringComparer.Ordinal);

    /// <summary>Whether the object a translation names is a record of the workspace, of the type the translation says.</summary>
    private static bool Names(ProjectWorkspace workspace, Translation translation) => translation.ObjectType switch
    {
        TranslationObject.Project => translation.ObjectId == workspace.ProjectId,
        TranslationObject.Sheet => workspace.All<StepSheet>().Any(sheet => sheet.Id == translation.ObjectId),
        TranslationObject.Operation => workspace.All<SheetOperation>().Any(task => task.Id == translation.ObjectId),
        TranslationObject.Document => workspace.All<Document>().Any(document => document.Id == translation.ObjectId),
        TranslationObject.PainPoint => workspace.All<PainPoint>().Any(point => point.Id == translation.ObjectId),
        TranslationObject.Note => workspace.All<MapNote>().Any(note => note.Id == translation.ObjectId),
        TranslationObject.Tool => workspace.All<ProjectTool>().Any(tool => tool.Id == translation.ObjectId),
        _ => false,
    };

    /// <summary>The identifiers a package may not bring in a base: those of the records of the source that the format names by a local identifier.</summary>
    private static HashSet<Guid> LocalIds(ProjectWorkspace workspace) =>
        [.. workspace.All<SheetOperation>().Select(task => task.Id), .. workspace.All<Document>().Select(document => document.Id),
            .. workspace.All<MapNote>().Select(note => note.Id), .. workspace.All<ProjectTool>().Select(tool => tool.Id),
            .. workspace.All<MapAttachment>().Select(header => header.Id)];

    [Theory]
    [InlineData(false)]
    [InlineData(true)]
    public void A_project_of_the_3_6_comes_back_whole_under_new_identifiers(bool withoutPeople)
    {
        var project = new ReopeningProject();
        var source = project.Sample.Workspace();
        var logins = withoutPeople ? new Dictionary<Guid, string>() : project.Sample.Logins;

        var first = Write(project, withoutPeople: withoutPeople);

        Assert.Equal((PackageFormat.VersionWithoutLinks, PackageFormat.VersionWithoutLinks, PackageLeftOut.None), (VersionOf(first.Content), first.FormatVersion, first.LeftOut));
        var files = new PackageFiles(first.Content);
        // The two entries of the 2.6 after those of the 2.5, then one binary entry per content, the content cited twice once.
        var mine = files.Paths.SkipWhile(path => path != PackageFormat.Notes).ToList();
        Assert.Equal([PackageFormat.Notes, PackageFormat.Attachments, .. project.Contents.Keys.Order(StringComparer.Ordinal).Select(PackageFormat.ContentPath)], mine);
        var read = new PackageImporter().Read(first.Content);
        Assert.Equal((4, 3), (read.Counts.Notes, read.Counts.Attachments));

        var (again, contents) = Imported(first.Content, project.Sample);

        Assert.Equal(project.Contents.Keys.Order(StringComparer.Ordinal), contents.Keys.Order(StringComparer.Ordinal));
        Assert.All(project.Contents, pair => Assert.Equal(pair.Value, contents[pair.Key]));
        if (!withoutPeople)
        {
            Assert.Equal(Said(source), Said(again));
            Assert.Equal(Headers(source), Headers(again));
            Assert.Equal(Told(source), Told(again));
        }
        Assert.Equal(4, again.All<MapNote>().Count());
        Assert.Equal(3, again.All<MapAttachment>().Count());
        Assert.Equal(9, OfLot13(again).Count());
        Assert.Equal(2, OfLot13(again).Count(translation => translation.Stale));
        Assert.All(OfLot13(again), translation => Assert.True(Names(again, translation), $"{translation.ObjectType} {translation.Field}"));
        Assert.Equal(["Formulaire", "Messagerie"], again.All<ProjectTool>().Select(tool => tool.Name).Order(StringComparer.Ordinal));
        var deposit = Assert.Single(again.All<StepSheetVersionTranslation>());
        Assert.Equal((TranslationField.Purpose, StepSheetVersionTranslation.NoOperation, "en", "Grant or refuse", TranslationSource.Manual, false),
            (deposit.Field, deposit.OperationRank, deposit.Language, deposit.Text, deposit.Source, deposit.Stale));
        Assert.Contains(again.All<StepSheetVersion>(), version => version.Id == deposit.VersionId);
        Assert.Equal(source.All<Step>().Where(step => step.NeedsReview).Select(step => step.Label), again.All<Step>().Where(step => step.NeedsReview).Select(step => step.Label));
        Assert.Single(again.All<Step>(), step => step.NeedsReview);
        // No identifier of the base of the source is written in the file: the local ones are drawn from the content.
        var texts = string.Concat(files.Paths.Where(path => path.EndsWith(".json", StringComparison.Ordinal)).Select(files.Text));
        Assert.All(LocalIds(source), id => Assert.DoesNotContain(id.ToString("D"), texts, StringComparison.OrdinalIgnoreCase));
        // Every record the file names by a local identifier gets a new one: none of the source comes in the base.
        Assert.Empty(LocalIds(again).Intersect(LocalIds(source)));
        Assert.Empty(ImportedProjects.Violations(again));

        // Exported again at another time: the same content fingerprint, so nothing was lost nor reordered.
        var second = Write(again, logins, new PackageOptions(withoutPeople) { AttachmentContents = contents }, minutes: 900);
        Assert.Equal(first.ContentSha256, second.ContentSha256);
        foreach (var path in files.Paths.Where(path => path != PackageFormat.Manifest))
            Assert.Equal(files.Bytes[path], new PackageFiles(second.Content).Bytes[path]);

        // The same package imported twice: two projects that share no identifier of these records.
        var (twice, _) = Imported(first.Content, project.Sample);
        Assert.Empty(LocalIds(twice).Intersect(LocalIds(again)));
    }

    [Fact]
    public void The_core_admits_the_project_a_package_2_6_rebuilds()
    {
        var project = new ReopeningProject();

        var (again, _) = Imported(Write(project).Content, project.Sample);

        Assert.Empty(ImportedRecords.Violations(again, Languages));
        Assert.Empty(ImportedProjects.Violations(again));
    }

    [Fact]
    public void A_project_without_anything_of_the_3_6_stays_in_a_format_the_3_5_reads()
    {
        var sample = new SampleProject();

        var written = PackageWriter.Written(sample.Workspace(), sample.Logins, new PackageOptions(false), new PackageStamp(SampleProject.At(500), null), PackageLimits.Default);

        Assert.True(Version.Parse(VersionOf(written.Content)) <= Version.Parse(PackageFormat.VersionWithoutNotes), VersionOf(written.Content));
        Assert.Equal(PackageLeftOut.None, written.LeftOut);
        var paths = new PackageFiles(written.Content).Paths;
        Assert.DoesNotContain(PackageFormat.Notes, paths);
        Assert.DoesNotContain(PackageFormat.Attachments, paths);
        Assert.DoesNotContain(paths, path => path.StartsWith(PackageFormat.ContentFolder, StringComparison.Ordinal));
        Assert.DoesNotContain("\"id\"", new PackageFiles(written.Content).Text(PackageFormat.Sheets), StringComparison.Ordinal);
        Assert.DoesNotContain("\"tools\":[", new PackageFiles(written.Content).Text(PackageFormat.Project), StringComparison.Ordinal);
    }

    [Theory]
    [InlineData("note")]
    [InlineData("attachment")]
    [InlineData("stale")]
    [InlineData("field")]
    [InlineData("deposit")]
    public void One_thing_of_the_3_6_alone_makes_the_package_a_2_6(string what)
    {
        var sample = new SampleProject();
        var rich = new ReopeningProject();
        var contents = new Dictionary<string, byte[]>(StringComparer.Ordinal);
        switch (what)
        {
            case "note":
                sample.Add(rich.MapNote with { ProjectId = sample.Project, MapId = sample.RootMap, CreatedBy = sample.Alice, UpdatedBy = sample.Bruno });
                break;
            case "attachment":
                var header = rich.Sample.Records.OfType<MapAttachment>().First();
                sample.Add(header with { ProjectId = sample.Project, MapId = sample.RootMap, CreatedBy = sample.Bruno });
                contents[header.ContentSha256] = rich.Contents[header.ContentSha256];
                break;
            case "stale":
                var name = sample.Records.OfType<Translation>().First(translation => translation.ObjectType == TranslationObject.Project && translation.Source == TranslationSource.Manual);
                sample.With(record => ReferenceEquals(record, name) ? name with { Stale = true } : record);
                break;
            case "field":
                sample.Add(new Translation(TranslationObject.Project, sample.Project, TranslationField.Description, "en", "A description.", TranslationSource.Manual, SampleProject.At(95), sample.Alice));
                break;
            default:
                var version = sample.Records.OfType<StepSheetVersion>().First();
                sample.Add(new StepSheetVersionTranslation(version.Id, TranslationField.Purpose, StepSheetVersionTranslation.NoOperation, "en", "Purpose", TranslationSource.Manual, false));
                break;
        }

        var options = new PackageOptions(false) { AttachmentContents = contents };
        var written = PackageWriter.Written(sample.Workspace(), sample.Logins, options, new PackageStamp(SampleProject.At(500), null), PackageLimits.Default);
        var compatible = PackageWriter.Written(sample.Workspace(), sample.Logins, options with { Compatible35 = true }, new PackageStamp(SampleProject.At(500), null), PackageLimits.Default);

        Assert.Equal(PackageFormat.VersionWithoutLinks, VersionOf(written.Content));
        Assert.Equal(PackageLeftOut.None, written.LeftOut);
        Assert.Equal("CONGES", new PackageImporter().Read(written.Content).ProjectCode);
        // The export the 3.5 reads writes none of it and counts exactly that one thing.
        Assert.True(Version.Parse(VersionOf(compatible.Content)) <= Version.Parse(PackageFormat.VersionWithoutNotes), VersionOf(compatible.Content));
        Assert.Equal(1, compatible.LeftOut.Total);
        Assert.Equal(1, what switch
        {
            "note" => compatible.LeftOut.Notes,
            "attachment" => compatible.LeftOut.Attachments,
            "stale" => compatible.LeftOut.StaleMarks,
            _ => compatible.LeftOut.Translations,
        });
    }

    /// <summary>
    /// The save of a sheet gives the project the names of tools it cites (lot 13, task 13.13): untranslated, they say no
    /// more than the sheets, whose import gives them back. The package is the one written without them, which the 3.5 reads,
    /// and the export made for it leaves nothing out.
    /// </summary>
    [Theory]
    [InlineData(false)]
    [InlineData(true)]
    public void Names_of_tools_without_a_translation_leave_the_package_as_the_3_5_reads_it(bool compatible35)
    {
        var (plain, sample, rich) = (new SampleProject(), new SampleProject(), new ReopeningProject());
        sample.Add(rich.Tool with { ProjectId = sample.Project, CreatedBy = sample.Alice, UpdatedBy = sample.Bruno });
        var options = new PackageOptions(false) { Compatible35 = compatible35 };

        var written = PackageWriter.Written(sample.Workspace(), sample.Logins, options, new PackageStamp(SampleProject.At(500), null), PackageLimits.Default);

        Assert.Equal(PackageLeftOut.None, written.LeftOut);
        Assert.Equal(PackageWriter.Write(plain.Workspace(), plain.Logins, options, new PackageStamp(SampleProject.At(500), null)), written.Content);
    }

    /// <summary>One name translated makes the package a 2.6, which then carries every name of tool; the export the 3.5 reads counts the names and the translation.</summary>
    [Fact]
    public void One_name_of_tool_translated_makes_the_package_a_2_6_that_carries_every_name()
    {
        var (sample, rich) = (new SampleProject(), new ReopeningProject());
        var tool = rich.Tool with { ProjectId = sample.Project, CreatedBy = sample.Alice, UpdatedBy = sample.Bruno };
        sample.Add(tool);
        sample.Add(tool with { Id = Guid.CreateVersion7(), Name = "Formulaire" });
        sample.Add(new Translation(TranslationObject.Tool, tool.Id, TranslationField.Name, "en", "Messenger", TranslationSource.Manual, SampleProject.At(95), sample.Alice));

        var written = PackageWriter.Written(sample.Workspace(), sample.Logins, new PackageOptions(false), new PackageStamp(SampleProject.At(500), null), PackageLimits.Default);
        var compatible = PackageWriter.Written(sample.Workspace(), sample.Logins, new PackageOptions(false) { Compatible35 = true },
            new PackageStamp(SampleProject.At(500), null), PackageLimits.Default);

        Assert.Equal((PackageFormat.VersionWithoutLinks, PackageLeftOut.None), (VersionOf(written.Content), written.LeftOut));
        var project = System.Text.Json.Nodes.JsonNode.Parse(new PackageFiles(written.Content).Text(PackageFormat.Project))!["project"]!;
        Assert.Equal(["Formulaire", "Messagerie"], project["tools"]!.AsArray().Select(item => (string)item!["name"]!));
        Assert.True(Version.Parse(VersionOf(compatible.Content)) <= Version.Parse(PackageFormat.VersionWithoutNotes), VersionOf(compatible.Content));
        Assert.Equal(PackageLeftOut.None with { Tools = 2, Translations = 1 }, compatible.LeftOut);
    }

    [Fact]
    public void The_export_the_3_5_reads_leaves_everything_of_the_3_6_out_counts_it_and_is_admitted_again()
    {
        var project = new ReopeningProject();
        var plain = new SampleProject();

        var written = Write(project, compatible35: true);

        Assert.True(Version.Parse(VersionOf(written.Content)) <= Version.Parse(PackageFormat.VersionWithoutNotes), VersionOf(written.Content));
        // Nine translations of a type or a field of lot 13 and one deposited for a version; their two witnesses go with
        // them and are not counted twice; four notes, three attachments, two names of tools, the mark « to check » of a
        // step (the one of a note goes with its note).
        Assert.Equal(new PackageLeftOut(Translations: 10, StaleMarks: 0, Notes: 4, Attachments: 3, ReviewMarks: 1, Tools: 2, Milestones: 0), written.LeftOut);
        Assert.Equal(written.LeftOut.Translations, written.LeftOutTranslations);
        var files = new PackageFiles(written.Content);
        Assert.DoesNotContain(files.Paths, path => path is PackageFormat.Notes or PackageFormat.Attachments || path.StartsWith(PackageFormat.ContentFolder, StringComparison.Ordinal));
        // What is written is, entry by entry, what the sample without anything of the 3.6 writes.
        var reference = new PackageFiles(PackageWriter.Write(plain.Workspace(), plain.Logins, new PackageOptions(false), new PackageStamp(SampleProject.At(500), "EXEMPLE\\alice")));
        Assert.Equal(reference.Paths, files.Paths);
        foreach (var path in reference.Paths.Where(path => path != PackageFormat.Manifest))
            Assert.Equal(reference.Text(path), files.Text(path));
        var (again, contents) = Imported(written.Content, project.Sample);
        Assert.Empty(contents);
        Assert.Empty(ImportedRecords.Violations(again, Languages));
        Assert.Empty(ImportedProjects.Violations(again));
    }

    /// <summary>The package rewritten after a change of its entries; the manifest follows what <paramref name="change"/> did to it.</summary>
    private static byte[] Forged(byte[] package, Action<Dictionary<string, byte[]>, JsonObject> change)
    {
        var files = new PackageFiles(package);
        var manifest = files.Json(PackageFormat.Manifest).AsObject();
        var entries = files.Paths.Where(path => path != PackageFormat.Manifest).ToDictionary(path => path, path => files.Bytes[path], StringComparer.Ordinal);
        change(entries, manifest);
        using var stream = new MemoryStream();
        using (var archive = new ZipArchive(stream, ZipArchiveMode.Create, leaveOpen: true))
        {
            foreach (var (path, bytes) in entries.Prepend(new(PackageFormat.Manifest, CanonicalJson.Write(manifest))))
            {
                using var item = archive.CreateEntry(path).Open();
                item.Write(bytes);
            }
        }
        return stream.ToArray();
    }

    private static JsonObject Item(JsonObject manifest, string path) =>
        manifest["entries"]!.AsArray().OfType<JsonObject>().Single(item => (string?)item["path"] == path);

    private static void Announce(JsonObject manifest, string path, byte[] bytes)
    {
        var item = manifest["entries"]!.AsArray().OfType<JsonObject>().SingleOrDefault(found => (string?)found["path"] == path);
        if (item is null)
            manifest["entries"]!.AsArray().Add(item = new JsonObject { ["path"] = path });
        (item["size"], item["sha256"]) = (bytes.LongLength, PackageWriter.Sha256(bytes));
    }

    private static DomainException Refused(byte[] package) => Assert.Throws<DomainException>(() => new PackageImporter().Read(package));

    private static void AssertInvalid(DomainException refusal, string reason, string? entry) =>
        Assert.Equal((ErrorCodes.InvalidPackage, (object?)reason, (object?)entry), (refusal.Code, refusal.Details["reason"], refusal.Details.GetValueOrDefault("entry")));

    /// <summary>The package where the content of the photo is replaced by <paramref name="bytes"/>, cited and announced as the photo was.</summary>
    private static byte[] WithPhoto(ReopeningProject project, byte[] bytes, Action<JsonObject>? header = null)
    {
        var (old, mark) = (ReopeningProject.Mark(project.Photo), ReopeningProject.Mark(bytes));
        return Forged(Write(project).Content, (entries, manifest) =>
        {
            entries.Remove(PackageFormat.ContentPath(old));
            entries[PackageFormat.ContentPath(mark)] = bytes;
            var item = Item(manifest, PackageFormat.ContentPath(old));
            (item["path"], item["size"], item["sha256"]) = (PackageFormat.ContentPath(mark), bytes.LongLength, mark);
            var attachments = JsonNode.Parse(entries[PackageFormat.Attachments])!.AsObject();
            foreach (var cited in attachments["attachments"]!.AsArray().OfType<JsonObject>().Where(cited => (string?)cited["contentSha256"] == old))
            {
                (cited["contentSha256"], cited["contentBytes"]) = (mark, bytes.LongLength);
                header?.Invoke(cited);
            }
            entries[PackageFormat.Attachments] = CanonicalJson.Write(attachments);
            Announce(manifest, PackageFormat.Attachments, entries[PackageFormat.Attachments]);
        });
    }

    [Fact]
    public void The_forge_of_these_tests_writes_a_package_that_is_read()
    {
        var project = new ReopeningProject();
        var other = ReopeningProject.Png(640, 480, seed: 9);

        Assert.Equal("CONGES", new PackageImporter().Read(Forged(Write(project).Content, (_, _) => { })).ProjectCode);
        Assert.Equal(other, new PackageImporter().Read(WithPhoto(project, other)).AttachmentContents[ReopeningProject.Mark(other)]);
    }

    [Fact]
    public void A_package_of_a_later_format_with_an_entry_unknown_here_is_too_recent_never_an_entry_too_many()
    {
        var later = Forged(Write(new ReopeningProject()).Content, (entries, manifest) =>
        {
            (manifest["formatVersion"], manifest["schemaVersion"]) = ("2.8", "2.8");
            entries["gestes.json"] = "{\"gestes\":[]}"u8.ToArray();
            Announce(manifest, "gestes.json", entries["gestes.json"]);
        });

        var refusal = Refused(later);

        Assert.Equal((ErrorCodes.PackageTooRecent, (object?)"2.8", (object?)"2.7"), (refusal.Code, refusal.Details["version"], refusal.Details["supported"]));
        // The same entry in a package that says 2.6 is an entry too many.
        AssertInvalid(Refused(Forged(Write(new ReopeningProject()).Content, (entries, _) => entries["gestes.json"] = "{}"u8.ToArray())), "entries", "gestes.json");
    }

    [Fact]
    public void A_content_not_cited_a_content_missing_or_a_content_under_another_name_is_refused()
    {
        var project = new ReopeningProject();
        var package = Write(project).Content;
        var photo = PackageFormat.ContentPath(ReopeningProject.Mark(project.Photo));
        var foreign = ReopeningProject.Png(10, 10, seed: 7);
        var foreignPath = PackageFormat.ContentPath(ReopeningProject.Mark(foreign));

        // A content no attachment cites, announced by the manifest as the others are.
        AssertInvalid(Refused(Forged(package, (entries, manifest) =>
        {
            entries[foreignPath] = foreign;
            Announce(manifest, foreignPath, foreign);
        })), "entries", foreignPath);
        // A content an attachment cites, taken away with its line of the manifest.
        AssertInvalid(Refused(Forged(package, (entries, manifest) =>
        {
            entries.Remove(photo);
            manifest["entries"]!.AsArray().Remove(Item(manifest, photo));
        })), "entries", photo);
        // Other bytes under the name of the photo: the name is the mark of the content.
        Assert.Equal(ErrorCodes.InvalidPackage, Refused(Forged(package, (entries, _) => entries[photo] = ReopeningProject.Png(640, 480, seed: 8))).Code);
        AssertInvalid(Refused(Forged(package, (entries, manifest) =>
        {
            entries[photo] = ReopeningProject.Png(640, 480, seed: 8);
            Announce(manifest, photo, entries[photo]);
        })), "hash", photo);
        // A binary entry out of its folder, or whose name is not a mark.
        Assert.Equal(ErrorCodes.InvalidPackage, Refused(Forged(package, (entries, _) => entries["attachments/photo.png"] = project.Photo)).Code);
        Assert.Equal(ErrorCodes.InvalidPackage, Refused(Forged(package, (entries, _) => entries["attachments/../" + photo] = project.Photo)).Code);
    }

    [Fact]
    public void A_content_that_is_not_the_image_its_header_announces_is_refused()
    {
        var project = new ReopeningProject();
        // An executable renamed: its first bytes are those of no image.
        var executable = new byte[256];
        "MZ"u8.CopyTo(executable);
        var executablePath = PackageFormat.ContentPath(ReopeningProject.Mark(executable));
        AssertInvalid(Refused(WithPhoto(project, executable)), "image", executablePath);
        // A PNG of 40 000 pixels wide: its header says it, or lies about it.
        var wide = ReopeningProject.Png(40_000, 480, seed: 3);
        var widePath = PackageFormat.ContentPath(ReopeningProject.Mark(wide));
        AssertInvalid(Refused(WithPhoto(project, wide)), "image", widePath);
        AssertInvalid(Refused(WithPhoto(project, wide, header => header["widthPx"] = 40_000)), "schema", PackageFormat.Attachments);
        // An image of another size or another type than its header says.
        var small = ReopeningProject.Png(639, 480, seed: 4);
        AssertInvalid(Refused(WithPhoto(project, small)), "image", PackageFormat.ContentPath(ReopeningProject.Mark(small)));
        AssertInvalid(Refused(WithPhoto(project, project.Photo, header => header["mediaType"] = "jpeg")), "image", PackageFormat.ContentPath(ReopeningProject.Mark(project.Photo)));
        // An empty content.
        Assert.Equal(ErrorCodes.InvalidPackage, Refused(WithPhoto(project, [])).Code);
    }

    [Fact]
    public void The_writer_refuses_to_cite_a_content_it_was_not_given_or_that_is_not_the_image_announced()
    {
        var project = new ReopeningProject();
        var workspace = project.Sample.Workspace();
        var stamp = new PackageStamp(SampleProject.At(500), null);
        var executable = new byte[256];
        "MZ"u8.CopyTo(executable);
        var wrong = new Dictionary<string, byte[]>(project.Contents, StringComparer.Ordinal) { [ReopeningProject.Mark(project.Photo)] = executable };

        DomainException Refusal(IReadOnlyDictionary<string, byte[]> contents) => Assert.Throws<DomainException>(() =>
            PackageWriter.Written(workspace, project.Sample.Logins, new PackageOptions(false) { AttachmentContents = contents }, stamp, PackageLimits.Default));

        AssertInvalid(Refusal(new Dictionary<string, byte[]>()), "entries", PackageFormat.ContentPath(project.Contents.Keys.Order(StringComparer.Ordinal).First()));
        AssertInvalid(Refusal(wrong), "hash", PackageFormat.ContentPath(ReopeningProject.Mark(project.Photo)));
        // The export the 3.5 reads cites none: it needs none.
        Assert.NotEmpty(PackageWriter.Written(workspace, project.Sample.Logins, new PackageOptions(false) { Compatible35 = true }, stamp, PackageLimits.Default).Content);
    }
}
