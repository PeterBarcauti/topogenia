// MilestoneWritingTests.cs
// The frozen content of a milestone and milestones.json at the writing (3.5, lot 3, T08, format 2.3, arbitrage of the port): Freeze, Mark, the entry and its orders, the guard of a readable package, the content fingerprint of a package.

using System.Text;
using System.Text.Json.Nodes;
using Topogenia.Application.Ports;
using Topogenia.Domain.Errors;
using Topogenia.Domain.Milestones;
using Topogenia.Domain.Model;
using Topogenia.Domain.Values;
using Topogenia.Domain.Workspace;
using Topogenia.Interchange.Json;
using Topogenia.Interchange.Packages;
using Topogenia.Interchange.Tests.Support;

namespace Topogenia.Interchange.Tests.Packages;

public sealed class MilestoneWritingTests
{
    private static readonly IFrozenContents Format = new FrozenContentFormat();

    private static FreezeRequest Request(ProjectWorkspace workspace) => new(workspace, [], [], []);

    private static FrozenContent Frozen(SampleProject sample) => Format.Freeze(Request(sample.Workspace()));

    private static Milestone Header(SampleProject sample, Guid id, ContentMark mark, int minute, string name = "Avant l’atelier") =>
        new(id, sample.Project, name, "Note.", MilestoneKind.Milestone, mark.Sha256, mark.Bytes, SampleProject.At(minute), sample.Alice, null, null, 1);

    private static Guid Id(int n) => new($"00000000-0000-0000-0000-0000000{n:x5}");

    /// <summary>The sample with milestones whose contents are those of the sample frozen now, and the contents to carry.</summary>
    private static (SampleProject Sample, Dictionary<Guid, FrozenContent> Contents) WithMilestones(params (int Minute, string Name)[] milestones)
    {
        var sample = new SampleProject();
        var content = Frozen(sample);
        var mark = Format.Mark(content);
        var contents = new Dictionary<Guid, FrozenContent>();
        var n = 1;
        foreach (var (minute, name) in milestones)
        {
            var id = Id(n++);
            sample.Add(Header(sample, id, mark, minute, name));
            contents[id] = content;
        }
        return (sample, contents);
    }

    private static byte[] Written(SampleProject sample, IReadOnlyDictionary<Guid, FrozenContent>? contents, bool withoutPeople = false, PackageLimits? limits = null) =>
        PackageWriter.Written(sample.Workspace(), sample.Logins, new PackageOptions(withoutPeople) { MilestoneContents = contents },
            new PackageStamp(SampleProject.At(500), null), limits ?? PackageLimits.Default).Content;

    private static JsonArray MilestonesOf(byte[] package) => new PackageFiles(package).Json(PackageFormat.Milestones)["milestones"]!.AsArray();

    private static byte[] Data(string name) =>
        File.ReadAllBytes(Path.Combine(RepositoryRoot.Path, "tests", "Topogenia.Interchange.Tests", "Format", "Data", name));

    [Fact]
    public void The_example_milestone_has_its_published_hash()
    {
        var milestone = JsonNode.Parse(Data("milestones.json"))!["milestones"]![0]!;
        var content = milestone["content"]!.AsObject();

        var documents = content.Select(pair => new PackageText(pair.Key + ".json", Encoding.UTF8.GetString(CanonicalJson.Write(pair.Value!)))).ToList();

        Assert.Equal("58732ad301b95cf56c5b9f640f1cb17e3dc5c306dbd02cc5185721da2182a4be", Format.Mark(new FrozenContent("2.5", documents)).Sha256);
        Assert.Equal(milestone["contentSha256"]!.GetValue<string>(), Format.Mark(new FrozenContent("2.5", documents)).Sha256);
    }

    [Fact]
    public void The_documents_of_a_freeze_are_the_entries_of_an_export_without_people()
    {
        var sample = new SampleProject();
        var export = PackageWriter.Entries(sample.Workspace(), sample.Logins, new PackageOptions(WithoutPeople: true));

        var content = Frozen(sample);

        Assert.Equal(PackageFormat.VersionWithoutNotes, content.FormatVersion);
        Assert.Equal(export.Select(entry => (entry.Path, Encoding.UTF8.GetString(entry.Content))), content.Documents.Select(document => (document.Path, document.Content)));
        Assert.Equal(ContentMarks.Documents.Take(6), content.Documents.Select(document => document.Path));
    }

    [Fact]
    public void A_content_is_written_without_people_milestones_nor_baseline()
    {
        var (sample, _) = WithMilestones((300, "Avant"));

        var content = Frozen(sample);

        Assert.DoesNotContain(content.Documents, document => document.Path is PackageFormat.Members or PackageFormat.Milestones);
        var project = content.Documents.Single(document => document.Path == PackageFormat.Project).Content;
        Assert.DoesNotContain("baselineProject", project, StringComparison.Ordinal);
        Assert.DoesNotContain("createdBy", string.Concat(content.Documents.Select(document => document.Content)), StringComparison.Ordinal);
        Assert.DoesNotContain("EXEMPLE", string.Concat(content.Documents.Select(document => document.Content)), StringComparison.Ordinal);
    }

    [Fact]
    public void A_freeze_reads_no_milestone_header()
    {
        var (sample, _) = WithMilestones((300, "Avant"), (310, "Après"));

        Assert.Equal(Frozen(new SampleProject()), Frozen(sample), new ContentComparer());
    }

    [Fact]
    public void Two_freezes_of_the_same_state_give_the_same_documents_and_mark()
    {
        var sample = new SampleProject();

        var first = Format.Freeze(Request(sample.Workspace()));
        var second = Format.Freeze(Request(sample.ShuffledWorkspace()));

        Assert.Equal(first, second, new ContentComparer());
        Assert.Equal(Format.Mark(first), Format.Mark(second));
    }

    [Fact]
    public void The_bytes_of_a_mark_are_those_of_the_documents()
    {
        var content = Frozen(new SampleProject());

        var mark = Format.Mark(content);

        Assert.Equal(content.Documents.Sum(document => (long)Encoding.UTF8.GetByteCount(document.Content)), mark.Bytes);
        var lines = string.Concat(content.Documents.Select(document => document.Path + " " + PackageWriter.Sha256(Encoding.UTF8.GetBytes(document.Content)) + "\n"));
        Assert.Equal(PackageWriter.Sha256(Encoding.UTF8.GetBytes(lines)), mark.Sha256);
        Assert.True(mark.IsValid);
    }

    [Fact]
    public void The_mark_reads_no_json()
    {
        string[] names = ["project.json", "maps.json", "sheets.json", "documents.json", "painpoints.json", "translations.json"];
        var content = new FrozenContent("2.5", [.. names.Select(name => new PackageText(name, "not json { " + name))]);

        var mark = Format.Mark(content);

        Assert.Equal(names.Sum(name => (long)("not json { " + name).Length), mark.Bytes);
    }

    [Fact]
    public void The_mark_does_not_depend_on_the_order_of_the_documents()
    {
        var content = Frozen(new SampleProject());

        var reversed = content with { Documents = [.. content.Documents.Reverse()] };

        Assert.Equal(Format.Mark(content), Format.Mark(reversed));
    }

    [Fact]
    public void An_unknown_a_repeated_or_a_missing_document_is_refused_by_the_mark()
    {
        var content = Frozen(new SampleProject());
        static void AssertHash(Action act)
        {
            var refusal = Assert.Throws<DomainException>(act);
            Assert.Equal((ErrorCodes.InvalidPackage, (object?)"hash", (object?)PackageFormat.Milestones), (refusal.Code, refusal.Details["reason"], refusal.Details["entry"]));
        }

        AssertHash(() => Format.Mark(content with { Documents = [.. content.Documents, new PackageText("notes.json", "{}")] }));
        AssertHash(() => Format.Mark(content with { Documents = [.. content.Documents, content.Documents[0]] }));
        AssertHash(() => Format.Mark(content with { Documents = [.. content.Documents.Skip(1)] }));
        AssertHash(() => Format.Mark(content with { Documents = [.. content.Documents.Take(5), new PackageText(PackageFormat.Translations, "")] }));
        AssertHash(() => Format.Mark(content with { Documents = [.. content.Documents.Take(5), new PackageText(PackageFormat.Translations, "{\"a\":\"\uD800\"}")] }));
        Assert.Equal(ErrorCodes.PackageTooRecent, Assert.Throws<DomainException>(() => Format.Mark(content with { FormatVersion = "2.7" })).Code);
        Assert.Equal(ErrorCodes.InvalidPackage, Assert.Throws<DomainException>(() => Format.Mark(content with { FormatVersion = "2.4" })).Code);
    }

    [Fact]
    public void Milestones_are_ordered_by_date_then_hash_then_name()
    {
        var sample = new SampleProject();
        var content = Frozen(sample);
        var mark = Format.Mark(content);
        var other = content with { Documents = [.. content.Documents.Take(5), new PackageText(PackageFormat.Translations, "{\n  \"translations\": []\n}\n")] };
        var otherMark = Format.Mark(other);
        var (low, high) = string.CompareOrdinal(mark.Sha256, otherMark.Sha256) < 0 ? ((content, mark), (other, otherMark)) : ((other, otherMark), (content, mark));
        sample.Add(Header(sample, Id(1), high.Item2, 300, "A"));
        sample.Add(Header(sample, Id(2), low.Item2, 300, "Z"));
        sample.Add(Header(sample, Id(3), low.Item2, 300, "B"));
        sample.Add(Header(sample, Id(4), high.Item2, 200, "Z"));
        var contents = new Dictionary<Guid, FrozenContent> { [Id(1)] = high.Item1, [Id(2)] = low.Item1, [Id(3)] = low.Item1, [Id(4)] = high.Item1 };

        var milestones = MilestonesOf(Written(sample, contents));

        Assert.Equal(["Z", "B", "Z", "A"], milestones.Select(milestone => milestone!["name"]!.GetValue<string>()));
        Assert.Equal(high.Item2.Sha256, milestones[0]!["contentSha256"]!.GetValue<string>());
        Assert.Equal(low.Item2.Sha256, milestones[1]!["contentSha256"]!.GetValue<string>());
    }

    [Fact]
    public void Authors_of_a_milestone_go_with_the_people_only()
    {
        var (sample, contents) = WithMilestones((300, "Avant"));
        sample.With(record => record is Milestone milestone ? milestone with { UpdatedAt = SampleProject.At(320), UpdatedBy = sample.Bruno } : record);

        var with = MilestonesOf(Written(sample, contents))[0]!.AsObject();
        var without = MilestonesOf(Written(sample, contents, withoutPeople: true))[0]!.AsObject();

        Assert.Equal((sample.Logins[sample.Alice], sample.Logins[sample.Bruno]), (with["createdBy"]!.GetValue<string>(), with["updatedBy"]!.GetValue<string>()));
        Assert.False(without.ContainsKey("createdBy") || without.ContainsKey("updatedBy"));
        Assert.Equal(("2.5", "milestone"), (without["formatVersion"]!.GetValue<string>(), without["kind"]!.GetValue<string>()));
        Assert.True(without.ContainsKey("updatedAt"));
        // The content is carried as it is kept, document by document.
        var kept = contents.Values.Single().Documents;
        Assert.Equal(kept.Select(document => document.Content),
            kept.Select(document => Encoding.UTF8.GetString(CanonicalJson.Write(without["content"]![document.Path[..^5]]!))));
    }

    [Fact]
    public void A_header_without_its_content_is_left_out()
    {
        var (sample, contents) = WithMilestones((300, "Avant"), (310, "Après"));
        contents.Remove(Id(2));

        Assert.Equal(["Avant"], MilestonesOf(Written(sample, contents)).Select(milestone => milestone!["name"]!.GetValue<string>()));
        Assert.DoesNotContain(PackageFormat.Milestones, new PackageFiles(Written(sample, new Dictionary<Guid, FrozenContent>())).Paths);
        Assert.DoesNotContain(PackageFormat.Milestones, new PackageFiles(Written(sample, null)).Paths);
    }

    [Fact]
    public void A_content_without_its_header_is_a_fault_of_the_caller()
    {
        var (sample, contents) = WithMilestones((300, "Avant"));
        contents[Id(9)] = contents[Id(1)];

        Assert.Throws<ArgumentException>(() => Written(sample, contents));
    }

    [Fact]
    public void A_content_that_does_not_match_its_header_is_never_written()
    {
        var (sample, contents) = WithMilestones((300, "Avant"));
        var content = contents[Id(1)];
        contents[Id(1)] = content with { Documents = [.. content.Documents.Take(5), new PackageText(PackageFormat.Translations, "{\n  \"translations\": []\n}\n")] };

        Assert.Throws<InvalidOperationException>(() => Written(sample, contents));
    }

    [Fact]
    public void A_project_with_a_milestone_is_written_in_2_5()
    {
        var (sample, contents) = WithMilestones((300, "Avant"));

        var package = Written(sample, contents);

        Assert.Equal(PackageFormat.VersionWithoutNotes, new PackageFiles(package).Json(PackageFormat.Manifest)["formatVersion"]!.GetValue<string>());
        Assert.Equal(PackageFormat.Milestones, new PackageFiles(package).Paths[^1]);
    }

    [Fact]
    public void The_fingerprint_of_a_package_does_not_depend_on_the_time_of_the_export()
    {
        var sample = new SampleProject();
        var exporter = new PackageExporter();
        var request = new PackageRequest(sample.Workspace(), sample.Logins, WithoutPeople: false, SampleProject.At(500), "EXEMPLE\\alice", BaselineProjectCode: null);

        var first = exporter.WriteWithFingerprint(request);
        var second = exporter.WriteWithFingerprint(request with { ExportedAt = SampleProject.At(900) });

        Assert.NotEqual(first.Content, second.Content);
        Assert.Equal(first.ContentSha256, second.ContentSha256);
        Assert.Matches("^[0-9a-f]{64}\\z", first.ContentSha256!);
        // The reader gives the same fingerprint, from the manifest as it is in the file.
        Assert.Equal(first.ContentSha256, new PackageImporter().Read(first.Content).ContentSha256);
        Assert.Equal(first.ContentSha256, ContentMarks.PackageFingerprint(new PackageFiles(first.Content).Bytes[PackageFormat.Manifest]));
    }

    [Fact]
    public void The_fingerprint_of_a_package_read_is_that_of_its_file_before_any_conversion()
    {
        // A package 2.4 whose live text carries a dropped character: the conversion cleans it in memory, the fingerprint
        // stays that of the manifest as it is in the file (constat P0-2).
        var forge = new PackageForge().With(PackageFormat.Maps, node => node["maps"]![0]!["steps"]![0]!["label"] = "‮" + node["maps"]![0]!["steps"]![0]!["label"]!.GetValue<string>())
            .Manifest(manifest =>
            {
                manifest["formatVersion"] = "2.4";
                manifest["schemaVersion"] = "2.4";
            });
        var bytes = forge.Bytes();

        var read = new PackageImporter().Read(bytes);

        Assert.Equal(ContentMarks.PackageFingerprint(new PackageFiles(bytes).Bytes[PackageFormat.Manifest]), read.ContentSha256);
    }

    [Fact]
    public void A_milestones_entry_beyond_the_reader_limit_is_not_written()
    {
        var (sample, contents) = WithMilestones((300, "Avant"));
        var entry = new PackageFiles(Written(sample, contents)).Bytes[PackageFormat.Milestones].LongLength;
        var limits = PackageLimits.Default with { Entry = entry - 1 };

        var refusal = Assert.Throws<DomainException>(() => Written(sample, contents, limits: limits));

        Assert.Equal(ErrorCodes.FileTooLarge, refusal.Code);
        Assert.True(refusal.Details.ContainsKey("max"));
        Assert.NotEmpty(Written(sample, contents, limits: limits with { Entry = entry }));
        // The whole is held too, and the bound of the application names its mebibytes.
        Assert.Equal(ErrorCodes.FileTooLarge, Assert.Throws<DomainException>(() => Written(sample, contents, limits: limits with { Entry = entry, Total = entry })).Code);
        Assert.Equal(200, PackageWriter.Megabytes(PackageLimits.Default.Entry));
    }

    /// <summary>Two frozen contents are equal when they have the same version and the same documents in the same order.</summary>
    private sealed class ContentComparer : IEqualityComparer<FrozenContent>
    {
        public bool Equals(FrozenContent? x, FrozenContent? y) =>
            x is not null && y is not null && x.FormatVersion == y.FormatVersion && x.Documents.SequenceEqual(y.Documents);

        public int GetHashCode(FrozenContent obj) => obj.FormatVersion.GetHashCode(StringComparison.Ordinal);
    }
}
