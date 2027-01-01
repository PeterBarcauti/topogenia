// Package25Tests.cs
// The skeleton of the package 2.5 (3.5, lot 3, T05): the oldest version that holds the content, the numbers of the rules a sheet cites, the entries of each version and the chain up to 2.5.

using System.Text;
using System.Text.Json.Nodes;
using Topogenia.Application.Ports;
using Topogenia.Application.Presentation;
using Topogenia.Domain.Errors;
using Topogenia.Domain.Model;
using Topogenia.Domain.Sheets;
using Topogenia.Domain.Values;
using Topogenia.Domain.Workspace;
using Topogenia.Interchange.Packages;
using Topogenia.Interchange.Tests.Support;

namespace Topogenia.Interchange.Tests.Packages;

public sealed class Package25Tests
{
    private static readonly Guid Importer = Guid.Parse("00000000-0000-0000-0000-0000000000f5");

    private static long next;

    private static OperationContext Context() =>
        new(Importer, SampleProject.At(1000), "fr", AppSettings.Default, () => new Guid($"25000000-0000-0000-0000-{Interlocked.Increment(ref next):x12}"));

    private static byte[] Written(SampleProject sample, PackageOptions? options = null) =>
        PackageWriter.Write(sample.Workspace(), sample.Logins, options ?? new PackageOptions(WithoutPeople: false),
            new PackageStamp(SampleProject.At(500), "EXEMPLE\\alice"));

    private static string VersionOf(byte[] package) =>
        new PackageFiles(package).Json(PackageFormat.Manifest)["formatVersion"]!.GetValue<string>();

    /// <summary>The validated sheet of the step E004 of the sample, which carries two versions.</summary>
    private static Guid ValidatedSheet(SampleProject sample) =>
        sample.Records.OfType<StepSheet>().Single(sheet => sheet.StepId == sample.Steps["E004"]).Id;

    private static SampleProject Citing(string numbers)
    {
        var sample = new SampleProject();
        var sheet = ValidatedSheet(sample);
        return sample.With(record => record is StepSheet found && found.Id == sheet ? found with { RuleIds = numbers } : record);
    }

    /// <summary>The sample whose latest version of the validated sheet cites a rule, its draft citing none.</summary>
    private static SampleProject VersionCiting(string number)
    {
        var sample = new SampleProject();
        var sheet = ValidatedSheet(sample);
        var latest = sample.Records.OfType<StepSheetVersion>().Where(version => version.SheetId == sheet).Max(version => version.VersionNumber);
        return sample.With(record => record is StepSheetVersion version && version.SheetId == sheet && version.VersionNumber == latest
            ? version with { ContentJson = SheetJson.Freeze(SheetJson.Thaw(version.ContentJson).Content with { RuleIds = [number] }) }
            : record);
    }

    private static byte[] Data(string name) =>
        File.ReadAllBytes(Path.Combine(RepositoryRoot.Path, "tests", "Topogenia.Interchange.Tests", "Format", "Data", name));

    private static DomainException Refused(byte[] package) => Assert.Throws<DomainException>(() => new PackageImporter().Read(package));

    private static void AssertInvalid(DomainException refusal, string reason, string? entry)
    {
        Assert.Equal((ErrorCodes.InvalidPackage, (object?)reason), (refusal.Code, refusal.Details["reason"]));
        Assert.Equal(entry, refusal.Details.GetValueOrDefault("entry"));
    }

    /// <summary>The entries the export writes for the project rebuilt from a package, to compare two readings.</summary>
    private static string Rebuilt(byte[] package, SampleProject sample)
    {
        var importer = new PackageImporter();
        var read = importer.Read(package);
        var users = sample.Records.OfType<AppUser>().ToDictionary(user => user.LoginNormalized, user => user.Id);
        var records = importer.Build(read, new ImportPlan(Context(), read.ProjectCode,
            login => users.TryGetValue(Login.Normalize(login), out var id) ? id : null, true));
        var workspace = new ProjectWorkspace(((Project)records[0]).Id, [.. records, .. sample.Records.OfType<AppUser>()]);
        return string.Join("\n---\n", PackageWriter.Entries(workspace, sample.Logins, new PackageOptions(false))
            .Select(entry => entry.Path + "\n" + Encoding.UTF8.GetString(entry.Content)));
    }

    [Fact]
    public void A_project_without_rules_nor_milestones_is_written_in_2_4_or_before()
    {
        var sample = new SampleProject();
        var plain = VersionOf(Written(sample));
        var voice = new PresentationVoice(sample.Project, "fr", "Hortense", true, 1, SampleProject.At(400), sample.Alice);
        var comment = new PresentationComment(sample.Steps["E004"], "Le manager tranche.", "fr", CommentSource.Manual, 1, SampleProject.At(410), sample.Alice);

        Assert.True(Version.Parse(plain) <= Version.Parse("2.4"), plain);
        Assert.DoesNotContain(PackageFormat.Rules, new PackageFiles(Written(sample)).Paths);
        // A voice or a comment of presentation is the content of the format 2.4, which a 3.4 reads (constat P0-1).
        Assert.Equal(PackageFormat.VersionWithoutRules, VersionOf(Written(sample, new PackageOptions(false) { Voices = [voice] })));
        Assert.Equal(PackageFormat.VersionWithoutRules, VersionOf(Written(sample, new PackageOptions(false) { Comments = [comment] })));
        Assert.Equal(("2.7", "2.6", "2.5", "2.4"), (PackageFormat.Version, PackageFormat.VersionWithoutLinks, PackageFormat.VersionWithoutNotes, PackageFormat.VersionWithoutRules));
    }

    [Fact]
    public void A_sheet_that_cites_a_rule_writes_2_5()
    {
        var sample = Citing("PRET-002,PRET-001");

        var package = Written(sample);

        Assert.Equal(("2.5", "2.5"), (VersionOf(package), new PackageFiles(package).Json(PackageFormat.Manifest)["schemaVersion"]!.GetValue<string>()));
        var sheets = new PackageFiles(package).Json(PackageFormat.Sheets)["sheets"]!.AsArray();
        var citing = sheets.Single(sheet => sheet!["rules"] is not null)!;
        Assert.Equal(["PRET-002", "PRET-001"], citing["rules"]!.AsArray().Select(number => number!.GetValue<string>()));
        Assert.Single(sheets, sheet => sheet!["rules"] is not null);
    }

    [Fact]
    public void A_validated_version_that_cites_a_rule_writes_2_5()
    {
        var sample = VersionCiting("PRET-001");

        var package = Written(sample);

        Assert.Equal(PackageFormat.VersionWithoutNotes, VersionOf(package));
        // The draft cites nothing: the sheet carries no rules key, only its frozen version does.
        Assert.All(new PackageFiles(package).Json(PackageFormat.Sheets)["sheets"]!.AsArray(), sheet => Assert.Null(sheet!["rules"]));
        Assert.Contains("PRET-001", new PackageFiles(package).Text(PackageFormat.Sheets), StringComparison.Ordinal);
    }

    [Fact]
    public void The_numbers_of_a_sheet_come_back_in_their_order()
    {
        var sample = Citing("PRET-010,ACH-1,PRET-002");
        var importer = new PackageImporter();
        var read = importer.Read(Written(sample));

        var records = importer.Build(read, new ImportPlan(Context(), read.ProjectCode, _ => null, WithMembers: false));

        var sheets = records.OfType<StepSheet>().ToList();
        Assert.Equal(["PRET-010,ACH-1,PRET-002"], sheets.Where(sheet => sheet.RuleIds is not null).Select(sheet => sheet.RuleIds));
        Assert.Equal(read.Counts.Sheets - 1, sheets.Count(sheet => sheet.RuleIds is null));
    }

    [Fact]
    public void A_number_cited_twice_by_a_sheet_is_refused_with_its_field()
    {
        var forge = new PackageForge().With(PackageFormat.Sheets, node => node["sheets"]![0]!["rules"] = new JsonArray("PRET-001", "PRET-001"));

        var refusal = Refused(forge.Bytes());

        Assert.Equal((ErrorCodes.InvalidPackage, (object?)"values"), (refusal.Code, refusal.Details["reason"]));
        Assert.Equal(["sheet.rules"], (IReadOnlyList<string>)refusal.Details["fields"]!);
    }

    [Fact]
    public void A_package_2_4_that_carries_rules_json_is_refused()
    {
        static PackageForge Forge24() => new PackageForge().Manifest(manifest =>
        {
            manifest["formatVersion"] = PackageFormat.VersionWithoutRules;
            manifest["schemaVersion"] = PackageFormat.VersionWithoutRules;
        });

        // Announced, the manifest 2.4 breaks its own schema; slipped in the archive alone, it is an entry foreign to the 2.4.
        AssertInvalid(Refused(Forge24().Raw(PackageFormat.Rules, Data("rules.json")).Announce(PackageFormat.Rules).Bytes()), "schema", PackageFormat.Manifest);
        AssertInvalid(Refused(Forge24().Raw(PackageFormat.Rules, Data("rules.json")).Bytes()), "entries", PackageFormat.Rules);
        AssertInvalid(Refused(Forge24().Raw(PackageFormat.Milestones, Data("milestones.json")).Bytes()), "entries", PackageFormat.Milestones);
        // The same package 2.4 without it reads.
        Assert.Equal("CONGES", new PackageImporter().Read(Forge24().Bytes()).ProjectCode);
    }

    [Fact]
    public void A_package_of_ten_entries_is_read_and_eleven_refused()
    {
        // A package announced 2.5: its ten entries are all the format 2.5 holds, the manifest with them.
        PackageForge Ten() => new PackageForge(withoutPeople: false)
            .Raw(PackageFormat.Rules, Data("rules.json")).Announce(PackageFormat.Rules)
            .Raw(PackageFormat.Milestones, Data("milestones.json")).Announce(PackageFormat.Milestones)
            .Manifest(manifest => (manifest["formatVersion"], manifest["schemaVersion"]) = (PackageFormat.VersionWithoutNotes, PackageFormat.VersionWithoutNotes));

        Assert.Equal(10, new PackageFiles(Ten().Bytes()).Paths.Count);
        Assert.Equal("CONGES", new PackageImporter().Read(Ten().Bytes()).ProjectCode);
        // An eleventh one is an entry of the 2.6 only (lot 13): foreign to the 2.5, slipped in or announced, it is refused.
        AssertInvalid(Refused(Ten().Raw(PackageFormat.Notes, "{}").Bytes()), "entries", PackageFormat.Notes);
        AssertInvalid(Refused(Ten().Raw(PackageFormat.Notes, "{\"notes\":[]}").Announce(PackageFormat.Notes).Bytes()), "schema", PackageFormat.Manifest);
        AssertInvalid(Refused(Ten().Raw("autre.json", "{}").Bytes()), "entries", "autre.json");
        // The archive holds the manifest, eleven JSON entries and 1 860 contents of attachments at most: sixty for the
        // project and sixty for each of its thirty milestones, since the 3.7 (ADR 165); 620 and 632 in 2.6.
        Assert.Equal(1872, PackageLimits.Default.MaxEntries);
    }

    [Fact]
    public void Rules_and_milestones_are_optional_in_2_5_only()
    {
        string[] optional25 = [PackageFormat.Members, PackageFormat.Rules, PackageFormat.Milestones];
        var format25 = new Package25To26().From;

        Assert.Equal(("2.5", "2.6"), (format25.Version, new Package25To26().To));
        Assert.Equal(optional25, format25.Optional);
        Assert.Equal(PackageFormat.EntriesOf25, format25.Entries);
        // The 2.6 adds its two entries at the end, optional as well.
        Assert.Equal([.. optional25, PackageFormat.Notes, PackageFormat.Attachments], PackageDefinition.Current.Optional);
        Assert.Equal([.. PackageFormat.EntriesOf25, PackageFormat.Notes, PackageFormat.Attachments], PackageFormat.Entries);
        Assert.Equal(PackageFormat.Entries, PackageDefinition.Current.Entries);
        foreach (var converter in new IPackageConverter[] { new Package20To21(), new Package21To22(), new Package22To23(), new Package23To24(), new Package24To25() })
        {
            Assert.Equal(PackageFormat.EntriesBefore25, converter.From.Entries);
            Assert.Equal([PackageFormat.Members], converter.From.Optional);
        }
        // A package 2.5 reads without them, never without a required entry.
        Assert.Equal("CONGES", new PackageImporter().Read(new PackageForge(withoutPeople: true).Bytes()).ProjectCode);
        AssertInvalid(Refused(new PackageForge().Without(PackageFormat.Translations).Bytes()), "entries", PackageFormat.Translations);
        Assert.Throws<ArgumentException>(() => new PackageDefinition("2.5", PackageFormat.EntriesBefore25, PackageDefinition.Current.Optional, PackageSchemaOf25()));
    }

    private static Topogenia.Interchange.Schemas.SchemaValidator PackageSchemaOf25() =>
        new(System.Text.Json.JsonDocument.Parse(File.ReadAllBytes(Path.Combine(RepositoryRoot.Path, "schemas", "topogenia-package-2.5.schema.json"))).RootElement);

    [Fact]
    public void Every_earlier_format_still_reaches_2_5()
    {
        var chain = new IPackageConverter[] { new Package20To21(), new Package21To22(), new Package22To23(), new Package23To24(), new Package24To25(), new Package25To26(),
            new Package26To27() };
        Assert.Equal(["2.1", "2.2", "2.3", "2.4", "2.5", "2.6", "2.7"], chain.Select(converter => converter.To));
        Assert.Equal(["2.0", "2.1", "2.2", "2.3", "2.4", "2.5", "2.6"], chain.Select(converter => converter.From.Version));

        // The content of the sample without the value stream is that of the format 2.1: announced in each later format, it
        // reads and rebuilds the same project.
        var sample = new SampleProject(valueStream: false);
        var expected = Rebuilt(new PackageForge(sample: sample).Bytes(), sample);
        foreach (var version in new[] { "2.1", "2.2", "2.3", "2.4", "2.5", "2.6" })
        {
            var forge = new PackageForge(sample: sample).Manifest(manifest =>
            {
                manifest["formatVersion"] = version;
                manifest["schemaVersion"] = version;
            });
            Assert.Equal(expected, Rebuilt(forge.Bytes(), sample));
        }
    }
}
