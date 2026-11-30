// PackageHostileTests.cs
// The points of the independent review of the formats (29/11, 3.5, lot 3, T10b): the content fingerprint against the time and the author of an export, a rule set without rules, a hostile package (an entry twice, a key twice, a depth beyond the bound, too many entries before any is read, too many milestones, an archive beyond its bound), a 2.4 whose sheet cites rules.

using System.Text;
using System.Text.Json.Nodes;
using Topogenia.Application.Ports;
using Topogenia.Domain.Errors;
using Topogenia.Domain.Model;
using Topogenia.Domain.Projects;
using Topogenia.Domain.Values;
using Topogenia.Domain.Workspace;
using Topogenia.Interchange.Packages;
using Topogenia.Interchange.Tests.Support;

namespace Topogenia.Interchange.Tests.Packages;

public sealed class PackageHostileTests
{
    private static DomainException Refused(byte[] package, PackageLimits? limits = null) =>
        Assert.Throws<DomainException>(() => new PackageImporter(limits ?? PackageLimits.Default).Read(package));

    private static void AssertInvalid(DomainException refusal, string reason, string? entry)
    {
        Assert.Equal((ErrorCodes.InvalidPackage, (object?)reason), (refusal.Code, refusal.Details["reason"]));
        Assert.Equal(entry, refusal.Details.GetValueOrDefault("entry"));
    }

    private static byte[] Data(string name) =>
        File.ReadAllBytes(Path.Combine(RepositoryRoot.Path, "tests", "Topogenia.Interchange.Tests", "Format", "Data", name));

    private static PackageRequest Request(SampleProject sample, DateTime at, string by) =>
        new(sample.Workspace(), sample.Logins, WithoutPeople: false, at, by, BaselineProjectCode: null);

    [Fact]
    public void Two_exports_of_one_state_at_two_dates_by_two_people_have_one_fingerprint_and_another_content_another()
    {
        var sample = new SampleProject();
        var exporter = new PackageExporter();

        var first = exporter.WriteWithFingerprint(Request(sample, SampleProject.At(500), "EXEMPLE\\alice"));
        var second = exporter.WriteWithFingerprint(Request(sample, SampleProject.At(900), "EXEMPLE\\bruno"));
        var other = exporter.WriteWithFingerprint(Request(new SampleProject().With(record => record is Project project ? project with { Name = "Autre nom" } : record),
            SampleProject.At(500), "EXEMPLE\\alice"));

        // The fingerprint is made of the lines `path sha256` of the entries of the manifest alone: neither exportedAt, nor
        // exportedBy, nor appVersion, nor formatVersion enter it.
        Assert.NotEqual(first.Content, second.Content);
        Assert.Equal(first.ContentSha256, second.ContentSha256);
        Assert.NotEqual(first.ContentSha256, other.ContentSha256);
        var manifest = new PackageFiles(first.Content).Json(PackageFormat.Manifest);
        var lines = string.Concat(manifest["entries"]!.AsArray().Select(entry => entry!["path"]!.GetValue<string>() + " " + entry["sha256"]!.GetValue<string>() + "\n"));
        Assert.Equal(PackageWriter.Sha256(Encoding.UTF8.GetBytes(lines)), first.ContentSha256);
    }

    [Fact]
    public void A_rule_set_without_rules_is_never_kept_by_the_core_and_writes_no_entry()
    {
        var sample = new SampleProject();
        var header = new RuleSet(sample.Project, new DateTime(2026, 11, 25, 9, 12, 0, DateTimeKind.Utc), sample.Alice) { SourceName = "regles.json" };
        sample.Add(header);

        // A load without rules removes the header with the rules (RuleSetRules.Replace), and an imported header without a
        // rule is a fault of the core: no such state exists to be exported, and the writer writes none.
        Assert.Contains("rules.count", ImportedRecords.Violations(sample.Workspace(), new LanguageSettings(["fr", "en"], "fr",
            new Dictionary<string, string> { ["fr"] = "Acteur", ["en"] = "Actor" })));
        var package = PackageWriter.Write(sample.Workspace(), sample.Logins, new PackageOptions(false), new PackageStamp(SampleProject.At(500), null));
        Assert.DoesNotContain(PackageFormat.Rules, new PackageFiles(package).Paths);
    }

    [Fact]
    public void An_entry_written_twice_in_the_archive_is_refused()
    {
        var forge = new PackageForge();
        var maps = forge.Json(PackageFormat.Maps);
        using var stream = new MemoryStream();
        using (var archive = new System.IO.Compression.ZipArchive(stream, System.IO.Compression.ZipArchiveMode.Create, leaveOpen: true))
        {
            foreach (var path in new PackageFiles(forge.Bytes()).Paths.Append(PackageFormat.Maps))
            {
                using var item = archive.CreateEntry(path).Open();
                item.Write(path == PackageFormat.Maps ? Encoding.UTF8.GetBytes(maps.ToJsonString()) : new PackageFiles(forge.Bytes()).Bytes[path]);
            }
        }

        AssertInvalid(Refused(stream.ToArray()), "entries", PackageFormat.Maps);
    }

    [Fact]
    public void A_key_written_twice_in_an_entry_is_refused()
    {
        var forge = new PackageForge();
        var text = Encoding.UTF8.GetString(new PackageFiles(forge.Bytes()).Bytes[PackageFormat.Translations]);
        var twice = Encoding.UTF8.GetBytes("{\"translations\":[]," + text[1..]);

        AssertInvalid(Refused(forge.Raw(PackageFormat.Translations, twice).Announce(PackageFormat.Translations).Bytes()), "json", PackageFormat.Translations);
    }

    [Fact]
    public void A_json_deeper_than_its_bound_is_not_read()
    {
        static byte[] Nested(int arrays) => Encoding.UTF8.GetBytes("{\"translations\":" + new string('[', arrays) + new string(']', arrays) + "}");
        var forge = new PackageForge();

        // At the bound the document reads, and its schema refuses it; one level beyond, it is not read at all.
        AssertInvalid(Refused(forge.Raw(PackageFormat.Translations, Nested(PackageLimits.MaxDepth - 1)).Announce(PackageFormat.Translations).Bytes()), "schema", PackageFormat.Translations);
        AssertInvalid(Refused(new PackageForge().Raw(PackageFormat.Translations, Nested(PackageLimits.MaxDepth)).Announce(PackageFormat.Translations).Bytes()), "json", PackageFormat.Translations);
        Assert.Equal(64, PackageLimits.MaxDepth);
    }

    [Fact]
    public void Too_many_entries_are_refused_before_any_entry_is_decompressed()
    {
        var bytes = new PackageForge().Bytes();
        // The compressed data of maps.json broken: reading it would fail on the archive.
        var name = Encoding.ASCII.GetBytes(PackageFormat.Maps);
        var at = bytes.AsSpan().IndexOf(name) + name.Length;
        for (var i = 0; i < 24; i++)
            bytes[at + i] = 0xFF;

        AssertInvalid(Refused(bytes), "archive", PackageFormat.Maps);
        AssertInvalid(Refused(bytes, PackageLimits.Default with { MaxEntries = 7 }), "entries", null);
    }

    [Fact]
    public void More_milestones_than_the_bound_are_refused_by_the_schema_before_they_are_rebuilt()
    {
        var example = JsonNode.Parse(Data("milestones.json"))!["milestones"]![0]!;
        var many = new JsonObject { ["milestones"] = new JsonArray([.. Enumerable.Range(0, 31).Select(_ => example.DeepClone())]) };
        var forge = new PackageForge().Raw(PackageFormat.Milestones, Topogenia.Interchange.Json.CanonicalJson.Write(many)).Announce(PackageFormat.Milestones);

        AssertInvalid(Refused(forge.Bytes()), "schema", PackageFormat.Milestones);
    }

    [Fact]
    public void An_archive_beyond_its_bound_is_never_written_and_never_opened()
    {
        var sample = new SampleProject();
        var size = PackageWriter.Write(sample.Workspace(), sample.Logins, new PackageOptions(false), new PackageStamp(SampleProject.At(500), null)).LongLength;
        var limits = PackageLimits.Default with { Archive = size - 1 };

        // The writer refuses the archive one byte above its bound, as its other bounds, and writes it at the bound.
        var refusal = Assert.Throws<DomainException>(() =>
            PackageWriter.Written(sample.Workspace(), sample.Logins, new PackageOptions(false), new PackageStamp(SampleProject.At(500), null), limits));
        Assert.Equal(ErrorCodes.FileTooLarge, refusal.Code);
        Assert.Equal(size, PackageWriter.Written(sample.Workspace(), sample.Logins, new PackageOptions(false), new PackageStamp(SampleProject.At(500), null),
            limits with { Archive = size }).Content.LongLength);
        // The reader refuses it before it opens anything: even bytes that are no archive are refused on their size.
        AssertInvalid(Refused(new byte[size], limits), "size", null);
        AssertInvalid(Refused(new byte[size - 1], limits), "archive", null);
        Assert.Equal(100L * 1024 * 1024, PackageLimits.Default.Archive);
    }

    [Fact]
    public void A_package_2_4_whose_sheet_cites_rules_is_refused_by_its_schema()
    {
        var forge = new PackageForge().With(PackageFormat.Sheets, node => node["sheets"]![0]!["rules"] = new JsonArray("PRET-001")).Manifest(manifest =>
        {
            manifest["formatVersion"] = PackageFormat.VersionWithoutRules;
            manifest["schemaVersion"] = PackageFormat.VersionWithoutRules;
        });

        AssertInvalid(Refused(forge.Bytes()), "schema", PackageFormat.Sheets);
    }

    [Fact]
    public void A_package_of_ten_entries_rebuilds_its_rules_and_its_milestones()
    {
        var sample = new SampleProject();
        var forge = new PackageForge(sample: sample)
            .Raw(PackageFormat.Rules, Data("rules.json")).Announce(PackageFormat.Rules)
            .Raw(PackageFormat.Milestones, Data("milestones.json")).Announce(PackageFormat.Milestones);
        var importer = new PackageImporter();
        var read = importer.Read(forge.Bytes());

        var rebuilt = importer.Rebuild(read, new ImportPlan(new OperationContext(Guid.Parse("00000000-0000-0000-0000-0000000000fb"), SampleProject.At(1000), "fr",
            AppSettings.Default), read.ProjectCode, _ => null, WithMembers: false));

        var rules = JsonNode.Parse(Data("rules.json"))!["ruleSet"]!["rules"]!.AsArray().Count;
        Assert.Equal((rules, 1), (read.Counts.Rules, read.Counts.Milestones));
        Assert.Single(rebuilt.Records.OfType<RuleSet>());
        Assert.Equal(rules, rebuilt.Records.OfType<Rule>().Count());
        var header = rebuilt.Records.OfType<Milestone>().Single();
        var published = JsonNode.Parse(Data("milestones.json"))!["milestones"]![0]!;
        Assert.Equal(published["contentSha256"]!.GetValue<string>(), header.ContentSha256);
        Assert.Equal(new FrozenContentFormat().Mark(rebuilt.MilestoneContents[header.Id]), new Topogenia.Domain.Milestones.ContentMark(header.ContentSha256, header.ContentBytes));
        // Each document of the content comes back as the canonical writing of the published one, byte for byte.
        foreach (var document in rebuilt.MilestoneContents[header.Id].Documents)
            Assert.Equal(Encoding.UTF8.GetString(Topogenia.Interchange.Json.CanonicalJson.Write(published["content"]![document.Path[..^5]]!)), document.Content);
    }
}
