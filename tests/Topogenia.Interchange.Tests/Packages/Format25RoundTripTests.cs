// Format25RoundTripTests.cs
// The proof of the package 2.5 (3.5, lot 3, T17): a project with rules, milestones, comments and voices comes back whole; every earlier format rebuilds what its converted package rebuilds; each bound at its value and one beyond; a package written is always read again.

using System.Globalization;
using System.IO.Compression;
using System.Text;
using System.Text.Json;
using System.Text.Json.Nodes;
using Topogenia.Application.Ports;
using Topogenia.Application.Presentation;
using Topogenia.Domain.Errors;
using Topogenia.Domain.Milestones;
using Topogenia.Domain.Model;
using Topogenia.Domain.Projects;
using Topogenia.Domain.Rules;
using Topogenia.Domain.Sheets;
using Topogenia.Domain.Values;
using Topogenia.Domain.Workspace;
using Topogenia.Interchange.Json;
using Topogenia.Interchange.Packages;
using Topogenia.Interchange.Schemas;
using Topogenia.Interchange.Tests.Support;

namespace Topogenia.Interchange.Tests.Packages;

public sealed class Format25RoundTripTests(ITestOutputHelper output)
{
    private static readonly IFrozenContents Frozen = new FrozenContentFormat();

    private static readonly Guid Importer = Guid.Parse("00000000-0000-0000-0000-0000000000fa");

    private static readonly DateTime LoadedAt = new(2026, 11, 25, 9, 12, 0, DateTimeKind.Utc);

    /// <summary>A character outside the basic plane that is no emoji (U+1D400), written by its code.</summary>
    private static readonly string Astral = char.ConvertFromUtf32(0x1D400);

    /// <summary>The converters of the application, each one public, applied by the test itself to make a converted package.</summary>
    private static readonly IPackageConverter[] Chain = [new Package20To21(), new Package21To22(), new Package22To23(), new Package23To24(), new Package24To25()];

    private static long next;

    private static OperationContext Context() =>
        new(Importer, SampleProject.At(1000), "fr", AppSettings.Default, () => new Guid($"17000000-0000-0000-0000-{Interlocked.Increment(ref next):x12}"));

    /// <summary>What the application keeps beside the workspace and gives to an export, or takes from an import.</summary>
    private sealed record Beside(
        IReadOnlyList<PresentationComment> Comments,
        IReadOnlyList<FlowPresentationComment> FlowComments,
        IReadOnlyList<PresentationVoice> Voices,
        IReadOnlyDictionary<Guid, FrozenContent>? Contents)
    {
        public static Beside None { get; } = new([], [], [], null);

        public PackageOptions Options(bool withoutPeople) =>
            new(withoutPeople) { Comments = Comments, FlowComments = FlowComments, Voices = Voices, MilestoneContents = Contents };
    }

    private static WrittenPackage Write(ProjectWorkspace workspace, IReadOnlyDictionary<Guid, string> logins, Beside beside, bool withoutPeople,
        PackageLimits? limits = null, int minutes = 500, string? author = "EXEMPLE\\alice") =>
        PackageWriter.Written(workspace, logins, beside.Options(withoutPeople), new PackageStamp(SampleProject.At(minutes), withoutPeople ? null : author),
            limits ?? PackageLimits.Default);

    private static WrittenPackage Write(SampleProject sample, Beside beside, bool withoutPeople = false, PackageLimits? limits = null) =>
        Write(sample.Workspace(), sample.Logins, beside, withoutPeople, limits);

    /// <summary>The package read and rebuilt as in an empty base where the users of the sample exist: the workspace and what goes beside it.</summary>
    private static (ProjectWorkspace Workspace, Beside Beside) Imported(byte[] package, SampleProject sample)
    {
        var importer = new PackageImporter();
        var read = importer.Read(package);
        var users = sample.Records.OfType<AppUser>().ToDictionary(user => user.LoginNormalized, user => user.Id);
        var rebuilt = importer.Rebuild(read, new ImportPlan(Context(), read.ProjectCode,
            login => users.TryGetValue(Login.Normalize(login), out var id) ? id : null, WithMembers: true));
        var workspace = new ProjectWorkspace(((Project)rebuilt.Records[0]).Id, [.. rebuilt.Records, .. sample.Records.OfType<AppUser>()]);
        return (workspace, new Beside(rebuilt.Comments, rebuilt.FlowComments, rebuilt.Voices, rebuilt.MilestoneContents));
    }

    /// <summary>The entries the export writes for a workspace and what goes beside it, to compare two rebuilds.</summary>
    private static string Entries(ProjectWorkspace workspace, IReadOnlyDictionary<Guid, string> logins, Beside beside, bool withoutPeople = false) =>
        string.Join("\n---\n", PackageWriter.Entries(workspace, logins, beside.Options(withoutPeople))
            .Select(entry => entry.Path + "\n" + Encoding.UTF8.GetString(entry.Content)));

    private static string VersionOf(byte[] package) => new PackageFiles(package).Json(PackageFormat.Manifest)["formatVersion"]!.GetValue<string>();

    private static Guid FlowOf(SampleProject sample, string source, string target) =>
        sample.Records.OfType<Flow>().Single(flow => flow.DeletedAt is null && flow.SourceStepId == sample.Steps[source] && flow.TargetStepId == sample.Steps[target]).Id;

    private static Guid ValidatedSheet(SampleProject sample) =>
        sample.Records.OfType<StepSheet>().Single(sheet => sheet.StepId == sample.Steps["E004"]).Id;

    private static RuleText Text(params (string Language, string Text)[] entries) =>
        new(entries.Select(entry => new RuleTextEntry(entry.Language, entry.Text)));

    private static RuleSet Header(SampleProject sample) =>
        new(sample.Project, LoadedAt, sample.Alice) { DefaultLanguage = "fr", GeneratedAt = "2026-11-24T08:00:00+02:00", SourceName = "regles-musee.json" };

    /// <summary>
    /// A rule set as the core keeps it, a sheet whose draft cites a known and an unknown number, and the latest validated
    /// version of that sheet citing a retired rule.
    /// </summary>
    private static void WithRules(SampleProject sample)
    {
        sample.Add(Header(sample));
        sample.Add(new Rule(sample.Project, "PRET-001", Text(("fr", "  Prêt d’une œuvre <b>" + Astral), ("en", "Loan of a work")),
            Text(("fr", "Toute sortie d’une œuvre demande un constat d’état (a < b > c).")), RuleStatus.Approved)
        {
            Example = Text(("fr", "Un tableau prêté.")), SourceVersion = 3, ApprovedBy = "Direction des collections",
            ApprovedOn = new DateOnly(2026, 11, 2), UpdatedOn = new DateOnly(2026, 11, 20), Url = "https://contoso.example/regles?id=1",
        });
        sample.Add(new Rule(sample.Project, "PRET-002", Text(("fr", "Retour d’une œuvre")), Text(("fr", "Le retour est constaté.")), RuleStatus.Retired));
        var sheet = ValidatedSheet(sample);
        var latest = sample.Records.OfType<StepSheetVersion>().Where(version => version.SheetId == sheet).Max(version => version.VersionNumber);
        sample.With(record => record switch
        {
            StepSheet found when found.Id == sheet => found with { RuleIds = "PRET-001,ACH-009" },
            StepSheetVersion version when version.SheetId == sheet && version.VersionNumber == latest =>
                version with { ContentJson = SheetJson.Freeze(SheetJson.Thaw(version.ContentJson).Content with { RuleIds = ["PRET-002"] }) },
            _ => record,
        });
    }

    private static Guid MilestoneId(int n) => new($"00000000-0000-0000-0000-00000017{n:x4}");

    private static void AddMilestone(SampleProject sample, Dictionary<Guid, FrozenContent> contents, int n, MilestoneKind kind, string name, FrozenContent content)
    {
        var mark = Frozen.Mark(content);
        sample.Add(new Milestone(MilestoneId(n), sample.Project, name, n == 1 ? null : "Note " + n, kind, mark.Sha256, mark.Bytes, SampleProject.At(300 + n),
            sample.Alice, n == 2 ? SampleProject.At(320) : null, n == 2 ? sample.Bruno : null, 1));
        contents[MilestoneId(n)] = content;
    }

    /// <summary>
    /// The enriched sample (a trash, an open frame, an empty detailed map, homonymous documents, a dropped character) with
    /// a comment of a step, a comment of a flow and a voice; an origin frozen before the rule set; then the rule set, the
    /// numbers cited and a milestone frozen after it, and a third milestone on that same content.
    /// </summary>
    private static (SampleProject Sample, Beside Beside, IReadOnlyDictionary<string, FrozenContent> ByName) Rich()
    {
        var sample = EnrichedProject.Create();
        PresentationComment[] comments = [new(sample.Steps["E004"], "Le manager tranche.", "fr", CommentSource.Manual, 1, SampleProject.At(410), sample.Alice)];
        FlowPresentationComment[] flows = [new(FlowOf(sample, "E001", "E002"), "La demande part.", "fr", CommentSource.Manual, 1, SampleProject.At(411), sample.Alice)];
        PresentationVoice[] voices = [new(sample.Project, "fr", "Hortense", true, 1, SampleProject.At(412), sample.Alice)];
        var before = Frozen.Freeze(new FreezeRequest(sample.Workspace(), comments, flows, voices));
        WithRules(sample);
        var after = Frozen.Freeze(new FreezeRequest(sample.Workspace(), comments, flows, voices));
        var contents = new Dictionary<Guid, FrozenContent>();
        AddMilestone(sample, contents, 1, MilestoneKind.Origin, "Origine", before);
        AddMilestone(sample, contents, 2, MilestoneKind.Milestone, "Revue", after);
        AddMilestone(sample, contents, 3, MilestoneKind.Milestone, "Revue bis", after);
        return (sample, new Beside(comments, flows, voices, contents), new Dictionary<string, FrozenContent> { ["Origine"] = before, ["Revue"] = after, ["Revue bis"] = after });
    }

    private static void AssertSameDocuments(FrozenContent expected, FrozenContent actual)
    {
        Assert.Equal(expected.FormatVersion, actual.FormatVersion);
        Assert.Equal(expected.Documents.Select(document => document.Path).Order(StringComparer.Ordinal), actual.Documents.Select(document => document.Path).Order(StringComparer.Ordinal));
        foreach (var document in expected.Documents)
            Assert.Equal(Encoding.UTF8.GetBytes(document.Content), Encoding.UTF8.GetBytes(actual.Documents.Single(found => found.Path == document.Path).Content));
    }

    private static void AssertContentsOf(ProjectWorkspace workspace, Beside beside, IReadOnlyDictionary<string, FrozenContent> byName)
    {
        var headers = workspace.All<Milestone>().ToList();
        Assert.Equal(byName.Keys.Order(StringComparer.Ordinal), headers.Select(header => header.Name).Order(StringComparer.Ordinal));
        foreach (var header in headers)
        {
            AssertSameDocuments(byName[header.Name], beside.Contents![header.Id]);
            Assert.Equal(new ContentMark(header.ContentSha256, header.ContentBytes), Frozen.Mark(beside.Contents[header.Id]));
        }
    }

    private static readonly LanguageSettings Languages =
        new(["fr", "en"], "fr", new Dictionary<string, string> { ["fr"] = "Acteur", ["en"] = "Actor" });

    /// <summary>What the application checks on an imported workspace before it writes: the fields, then the structure.</summary>
    private static void AssertAdmitted(ProjectWorkspace workspace, LanguageSettings? languages = null)
    {
        Assert.Empty(ImportedRecords.Violations(workspace, languages ?? Languages));
        Assert.Empty(ImportedProjects.Violations(workspace));
    }

    [Theory]
    [InlineData(false)]
    [InlineData(true)]
    public void A_project_with_rules_and_milestones_comes_back_whole(bool withoutPeople)
    {
        var (sample, beside, byName) = Rich();
        var logins = withoutPeople ? new Dictionary<Guid, string>() : sample.Logins;
        var first = Write(sample, beside, withoutPeople);
        Assert.Equal(PackageFormat.VersionWithoutNotes, VersionOf(first.Content));
        var read = new PackageImporter().Read(first.Content);
        Assert.Equal((2, 3, first.ContentSha256), (read.Counts.Rules, read.Counts.Milestones, read.ContentSha256));

        var (again, besideAgain) = Imported(first.Content, sample);
        AssertAdmitted(again);
        AssertContentsOf(again, besideAgain, byName);
        Assert.Single(again.All<Milestone>(), header => header.Kind == MilestoneKind.Origin);
        Assert.Equal(["PRET-001", "PRET-002"], again.All<Rule>().Select(rule => rule.Id).Order(StringComparer.Ordinal));
        Assert.Equal((beside.Comments.Count, beside.FlowComments.Count, beside.Voices.Count),
            (besideAgain.Comments.Count, besideAgain.FlowComments.Count, besideAgain.Voices.Count));

        // Exported again at another time by another person: other bytes, the same content fingerprint.
        var second = Write(again, logins, besideAgain, withoutPeople, minutes: 900, author: "EXEMPLE\\bruno");
        Assert.NotEqual(first.Content, second.Content);
        Assert.Equal(first.ContentSha256, second.ContentSha256);
        Assert.Equal(first.ContentSha256, new PackageImporter().Read(second.Content).ContentSha256);

        // And once more through an empty base: every document of every frozen content is still the one Freeze wrote.
        var (third, besideThird) = Imported(second.Content, sample);
        AssertContentsOf(third, besideThird, byName);
        Assert.Equal(first.ContentSha256, Write(third, logins, besideThird, withoutPeople).ContentSha256);
    }

    /// <summary>The sample without the value stream (the content of the 2.0 and of the 2.1), routed on two flows (the content of the 2.2).</summary>
    private static SampleProject Routed()
    {
        var sample = new SampleProject().Before23();
        var first = FlowOf(sample, "E001", "E002");
        var second = FlowOf(sample, "E002", "E003");
        return sample.With(record => record switch
        {
            Flow flow when flow.Id == first => flow with { SourceSide = FlowSide.Top, ViaLaneId = sample.Lanes["C02"], ViaRow = 0, ViaEdge = FlowSide.Bottom },
            Flow flow when flow.Id == second => flow with { TargetSide = FlowSide.Left, ViaAisle = -1 },
            _ => record,
        });
    }

    /// <summary>A package of each earlier format, as the application writes it (the 2.0 as the 2.1 less its work time, the application writing it no longer).</summary>
    private static (byte[] Package, SampleProject Sample, Beside Beside) Earlier(string version)
    {
        switch (version)
        {
            case "2.0":
                var forge = new PackageForge(sample: new SampleProject(valueStream: false)).With(PackageFormat.Project, node =>
                {
                    node["project"]!.AsObject().Remove("workdayHours");
                    node["project"]!.AsObject().Remove("fteHoursPerMonth");
                }).Manifest(manifest => (manifest["formatVersion"], manifest["schemaVersion"]) = ("2.0", "2.0"));
                return (forge.Bytes(), forge.Sample, Beside.None);
            case "2.4":
                var sample = new SampleProject();
                var beside = new Beside([new(sample.Steps["E004"], "Le manager tranche.", "fr", CommentSource.Manual, 1, SampleProject.At(410), sample.Alice)], [],
                    [new(sample.Project, "fr", "Hortense", true, 1, SampleProject.At(412), sample.Alice)], null);
                return (Write(sample, beside).Content, sample, beside);
            default:
                var plain = version switch { "2.1" => new SampleProject(valueStream: false), "2.2" => Routed(), _ => new SampleProject() };
                return (Write(plain, Beside.None).Content, plain, Beside.None);
        }
    }

    /// <summary>
    /// The package brought to the current format by the published converters, applied here, then written as a package of
    /// the current format: each entry in its canonical writing, announced again in the manifest.
    /// </summary>
    private static byte[] Converted(byte[] package)
    {
        var files = new PackageFiles(package);
        var manifest = files.Json(PackageFormat.Manifest).AsObject();
        var content = files.Paths.Where(path => path != PackageFormat.Manifest).ToDictionary(path => path, path => files.Json(path).AsObject(), StringComparer.Ordinal);
        var version = manifest["formatVersion"]!.GetValue<string>();
        foreach (var link in Chain.SkipWhile(link => link.From.Version != version))
            link.Convert(manifest, content);
        (manifest["formatVersion"], manifest["schemaVersion"]) = (PackageFormat.Version, PackageFormat.Version);
        var entries = PackageFormat.Entries.Where(content.ContainsKey).Select(path => (Path: path, Bytes: CanonicalJson.Write(content[path]))).ToList();
        manifest["entries"] = new JsonArray([.. entries.Select(entry => (JsonNode)new JsonObject
        {
            ["path"] = entry.Path, ["size"] = entry.Bytes.LongLength, ["sha256"] = PackageWriter.Sha256(entry.Bytes),
        })]);
        return Zip([(PackageFormat.Manifest, CanonicalJson.Write(manifest)), .. entries]);
    }

    private static byte[] Zip(IEnumerable<(string Path, byte[] Bytes)> entries)
    {
        using var stream = new MemoryStream();
        using (var archive = new ZipArchive(stream, ZipArchiveMode.Create, leaveOpen: true))
        {
            foreach (var (path, bytes) in entries)
            {
                using var item = archive.CreateEntry(path).Open();
                item.Write(bytes);
            }
        }
        return stream.ToArray();
    }

    [Theory]
    [InlineData("2.0")]
    [InlineData("2.1")]
    [InlineData("2.2")]
    [InlineData("2.3")]
    [InlineData("2.4")]
    public void A_package_of_each_earlier_format_rebuilds_the_project_its_converted_package_rebuilds(string version)
    {
        var (package, sample, beside) = Earlier(version);
        Assert.Equal(version, VersionOf(package));
        var converted = Converted(package);
        Assert.Equal(PackageFormat.Version, VersionOf(converted));

        var (fromEarlier, besideEarlier) = Imported(package, sample);
        var (fromConverted, besideConverted) = Imported(converted, sample);

        AssertAdmitted(fromEarlier);
        Assert.Equal(Entries(fromConverted, sample.Logins, besideConverted), Entries(fromEarlier, sample.Logins, besideEarlier));
        // The converters being those of both sides, the project the package was written from is the witness: each earlier
        // format rebuilds it, the 2.0 with the work time by default, which the project of the 2.0 has.
        Assert.Equal(Entries(sample.Workspace(), sample.Logins, beside), Entries(fromEarlier, sample.Logins, besideEarlier));
        Assert.Equal(beside.Comments.Count + beside.Voices.Count, besideEarlier.Comments.Count + besideEarlier.Voices.Count);
        // The fingerprint of a package read is that of its file, before any conversion (constat P0-2): the same for a
        // conversion that changes no entry (2.1 to 2.4), another one for the 2.0, whose project gains its work time.
        var importer = new PackageImporter();
        Assert.Equal(ContentMarks.PackageFingerprint(new PackageFiles(package).Bytes[PackageFormat.Manifest]), importer.Read(package).ContentSha256);
        Assert.Equal(version != "2.0", importer.Read(package).ContentSha256 == importer.Read(converted).ContentSha256);
    }

    [Fact]
    public void A_package_2_4_with_a_dropped_character_keeps_the_fingerprint_of_its_file_and_its_writing_again_that_of_its_cleaned_entries()
    {
        var forge = new PackageForge().Manifest(manifest => (manifest["formatVersion"], manifest["schemaVersion"]) = ("2.4", "2.4"))
            .With(PackageFormat.Maps, node => node["maps"]![0]!["steps"]![0]!["label"] = "‮" + node["maps"]![0]!["steps"]![0]!["label"]!.GetValue<string>());
        var package = forge.Bytes();
        var converted = Converted(package);
        var importer = new PackageImporter();

        Assert.Equal(ContentMarks.PackageFingerprint(new PackageFiles(package).Bytes[PackageFormat.Manifest]), importer.Read(package).ContentSha256);
        Assert.NotEqual(importer.Read(package).ContentSha256, importer.Read(converted).ContentSha256);
        var (workspace, beside) = Imported(package, forge.Sample);
        Assert.Equal(importer.Read(converted).ContentSha256, Write(workspace, forge.Sample.Logins, beside, withoutPeople: false).ContentSha256);
    }

    /// <summary>The packages kept in the repository: the samples, and the export of a demonstration written by the 2.0.0.</summary>
    private static IEnumerable<string> RepositoryPackages() =>
        new[] { "samples", "docs" }.SelectMany(folder => Directory.EnumerateFiles(Path.Combine(RepositoryRoot.Path, folder), "*" + PackageFormat.Extension, SearchOption.AllDirectories))
            .Order(StringComparer.Ordinal);

    [Fact]
    public void Every_sample_of_the_repository_is_read_and_converted()
    {
        var found = RepositoryPackages().ToList();
        string[] samples = ["conges.topogenia", "kyuka.topogenia", "leave.topogenia"];
        Assert.Equal(DemonstrationExports.ArePresent ? [DemonstrationExports.Name, .. samples] : samples, found.Select(Path.GetFileName).Order(StringComparer.Ordinal));
        var nobody = new SampleProject();
        foreach (var file in found)
        {
            var package = File.ReadAllBytes(file);
            var (workspace, beside) = Imported(package, nobody);
            var (converted, besideConverted) = Imported(Converted(package), nobody);
            var language = workspace.Project.SourceLanguage;
            var languages = new LanguageSettings([.. new[] { "fr", "en", language }.Distinct(StringComparer.Ordinal)], language,
                new Dictionary<string, string> { ["fr"] = "Acteur", ["en"] = "Actor", [language] = "-" });
            AssertAdmitted(workspace, languages);
            Assert.Equal(Entries(converted, nobody.Logins, besideConverted, withoutPeople: true), Entries(workspace, nobody.Logins, beside, withoutPeople: true));
            output.WriteLine($"{Path.GetFileName(file)}: {VersionOf(package)}, read and converted to {PackageFormat.Version}");
        }
    }

    [Fact]
    public void A_project_written_without_rules_is_a_valid_2_4_package_for_the_3_4()
    {
        var (package, _, _) = Earlier("2.4");
        var files = new PackageFiles(package);
        var schema = new SchemaValidator(JsonDocument.Parse(File.ReadAllBytes(Path.Combine(RepositoryRoot.Path, "schemas", "topogenia-package-2.4.schema.json"))).RootElement);
        var published = new PackageDefinition("2.4", PackageFormat.EntriesBefore25, schema);

        Assert.Equal(PackageFormat.VersionWithoutRules, VersionOf(package));
        Assert.Equal([PackageFormat.Manifest, .. PackageFormat.EntriesBefore25], files.Paths);
        foreach (var path in files.Paths)
            Assert.Empty(published.Validate(path, files.Element(path)));
        // The frozen forms of the versions are those a 3.4 reads: no key rules, no point that no character holds (limit 3.23).
        var forms = files.Json(PackageFormat.Sheets)["sheets"]!.AsArray().SelectMany(sheet => sheet!["versions"]!.AsArray()).Select(version => version!["content"]!.GetValue<string>()).ToList();
        Assert.NotEmpty(forms);
        Assert.All(forms, form => Assert.False(JsonNode.Parse(form)!.AsObject().ContainsKey("rules")));
        Assert.All(forms, form => Assert.DoesNotContain(form.EnumerateRunes(), rune => Rune.GetUnicodeCategory(rune) == System.Globalization.UnicodeCategory.OtherNotAssigned));
    }

    [Fact]
    public void A_rule_set_taken_away_by_a_load_without_rules_leaves_a_package_that_is_read_again()
    {
        var sample = new SampleProject();
        WithRules(sample);
        var workspace = sample.Workspace();
        var empty = RuleSetReading.Read(sample.Project, new RuleSetDocument("fr", null, [])).Content!;

        RuleSetRules.Replace(workspace, Context(), empty, "regles-vides.json");

        Assert.Null(RuleSetRules.Of(workspace));
        Assert.Empty(workspace.All<Rule>());
        var package = Write(workspace, sample.Logins, Beside.None, withoutPeople: false).Content;
        Assert.DoesNotContain(PackageFormat.Rules, new PackageFiles(package).Paths);
        // The numbers the sheet cites stay, and the package that carries them is read and rebuilt as the core admits it.
        Assert.Equal(PackageFormat.VersionWithoutNotes, VersionOf(package));
        var (again, _) = Imported(package, sample);
        AssertAdmitted(again);
        Assert.Null(RuleSetRules.Of(again));
        Assert.Contains(again.All<StepSheet>(), sheet => sheet.RuleIds == "PRET-001,ACH-009");
    }

    /// <summary>
    /// The sample at the bounds of the core: 2 000 rules, the first one with a title in 200 languages of 200 points beyond
    /// the basic plane, a text and an example of 5 000; a sheet that cites 50 numbers of 40 characters; 30 milestones,
    /// one origin, on one frozen content. One more of a count is asked for to go one beyond.
    /// </summary>
    private static (SampleProject Sample, Beside Beside) AtTheBounds(int rules = 2000, int numbers = RuleIdList.MaxPerSheet, int milestones = MilestoneRules.MaxPerProject)
    {
        var sample = new SampleProject();
        var content = Frozen.Freeze(new FreezeRequest(sample.Workspace(), [], [], []));
        sample.Add(Header(sample));
        var line = string.Concat(Enumerable.Repeat(Astral, 200));
        var block = string.Concat(Enumerable.Repeat(Astral, 5000));
        var languages = new[] { "fr" }.Concat(Enumerable.Range(1, 199).Select(n => "fr-a" + n.ToString("D3", CultureInfo.InvariantCulture)));
        sample.Add(new Rule(sample.Project, "R-0000", new RuleText(languages.Select(language => new RuleTextEntry(language, line))), Text(("fr", block)), RuleStatus.Approved)
        {
            Example = Text(("fr", block)), ApprovedBy = line,
        });
        for (var n = 1; n < rules; n++)
            sample.Add(new Rule(sample.Project, "R-" + n.ToString("D4", CultureInfo.InvariantCulture), Text(("fr", "Règle " + n)), Text(("fr", "Texte " + n)), RuleStatus.Approved));
        var cited = string.Join(',', Enumerable.Range(0, numbers).Select(n => "N" + n.ToString("D39", CultureInfo.InvariantCulture)));
        var sheet = ValidatedSheet(sample);
        sample.With(record => record is StepSheet found && found.Id == sheet ? found with { RuleIds = cited } : record);
        var contents = new Dictionary<Guid, FrozenContent>();
        for (var n = 1; n <= milestones; n++)
            AddMilestone(sample, contents, n, n == 1 ? MilestoneKind.Origin : MilestoneKind.Milestone, "Jalon " + n, content);
        return (sample, new Beside([], [], [], contents));
    }

    /// <summary>The deepest level of a JSON document, its root being the first.</summary>
    private static int Depth(byte[] json)
    {
        var reader = new Utf8JsonReader(json, new JsonReaderOptions { MaxDepth = 1000 });
        var deepest = 0;
        while (reader.Read())
            deepest = Math.Max(deepest, reader.CurrentDepth + 1);
        return deepest;
    }

    [Fact]
    public void A_package_at_the_bounds_is_read()
    {
        var (sample, beside) = AtTheBounds();
        var written = Write(sample, beside);

        var read = new PackageImporter().Read(written.Content);
        Assert.Equal((2000, 30, PackageFormat.VersionWithoutNotes), (read.Counts.Rules, read.Counts.Milestones, VersionOf(written.Content)));
        var (again, besideAgain) = Imported(written.Content, sample);
        AssertAdmitted(again);
        Assert.Equal(50, RuleIdList.Split(again.All<StepSheet>().Single(sheet => sheet.RuleIds is not null).RuleIds).Count);
        var bound = again.All<Rule>().Single(rule => rule.Id == "R-0000");
        Assert.Equal((200, 200, 5000, 5000), (bound.Title.Entries.Count, bound.Title.Entries[^1].Text.EnumerateRunes().Count(),
            bound.Text.Entries[0].Text.EnumerateRunes().Count(), bound.Example.Entries[0].Text.EnumerateRunes().Count()));
        Assert.Equal(written.ContentSha256, Write(again, sample.Logins, besideAgain, withoutPeople: false).ContentSha256);
        // The deepest entry the format writes, a frozen content in milestones.json, stays far below the bound of the reading.
        var files = new PackageFiles(written.Content);
        var deepest = files.Bytes.Values.Max(Depth);
        Assert.InRange(deepest, 1, PackageLimits.MaxDepth / 4);
        output.WriteLine($"depth {deepest}; " + string.Join(", ", files.Paths.Select(path => $"{path} {files.Bytes[path].LongLength}")) + $"; archive {written.Content.LongLength}");
    }

    [Theory]
    [InlineData("rules", PackageFormat.Rules, "rules.count")]
    [InlineData("numbers", PackageFormat.Sheets, "sheet.rules")]
    [InlineData("milestones", PackageFormat.Milestones, "milestone.count")]
    public void One_beyond_a_count_of_the_core_is_refused_by_the_core_and_by_the_schema_of_the_reading(string count, string entry, string field)
    {
        var (sample, beside) = count switch
        {
            "rules" => AtTheBounds(rules: 2001),
            "numbers" => AtTheBounds(numbers: RuleIdList.MaxPerSheet + 1),
            _ => AtTheBounds(milestones: MilestoneRules.MaxPerProject + 1),
        };

        // The core never holds such a workspace (it refuses the load, the sheet or the milestone): the bound of the reading is its own.
        Assert.Contains(field, ImportedRecords.Violations(sample.Workspace(), Languages));
        var refusal = Assert.Throws<DomainException>(() => new PackageImporter().Read(Write(sample, beside).Content));
        Assert.Equal((ErrorCodes.InvalidPackage, (object?)"schema", (object?)entry), (refusal.Code, refusal.Details["reason"], refusal.Details["entry"]));
    }

    private static PackageLimits LimitsAt(string bound, long value) => bound switch
    {
        "manifest" => PackageLimits.Default with { Manifest = value },
        "entry" => PackageLimits.Default with { Entry = value },
        "total" => PackageLimits.Default with { Total = value },
        _ => PackageLimits.Default with { Archive = value },
    };

    [Theory]
    [InlineData("manifest")]
    [InlineData("entry")]
    [InlineData("total")]
    [InlineData("archive")]
    public void Each_bound_of_the_package_writes_and_reads_at_its_value_and_neither_writes_nor_reads_one_byte_below(string bound)
    {
        var (sample, beside) = AtTheBounds();
        var written = Write(sample, beside);
        var files = new PackageFiles(written.Content);
        var largest = files.Bytes.Where(pair => pair.Key != PackageFormat.Manifest).MaxBy(pair => pair.Value.LongLength);
        var size = bound switch
        {
            "manifest" => files.Bytes[PackageFormat.Manifest].LongLength,
            "entry" => largest.Value.LongLength,
            "total" => files.Bytes.Values.Sum(bytes => bytes.LongLength),
            _ => written.Content.LongLength,
        };

        Assert.Equal(written.Content, Write(sample, beside, limits: LimitsAt(bound, size)).Content);
        Assert.Equal(30, new PackageImporter(LimitsAt(bound, size)).Read(written.Content).Counts.Milestones);
        var refused = Assert.Throws<DomainException>(() => Write(sample, beside, limits: LimitsAt(bound, size - 1)));
        Assert.Equal((ErrorCodes.FileTooLarge, (object?)PackageWriter.Megabytes(size - 1)), (refused.Code, refused.Details["max"]));
        var unread = Assert.Throws<DomainException>(() => new PackageImporter(LimitsAt(bound, size - 1)).Read(written.Content));
        var at = bound switch { "manifest" => PackageFormat.Manifest, "entry" => largest.Key, "total" => PackageFormat.Milestones, _ => null };
        Assert.Equal((ErrorCodes.InvalidPackage, (object?)"size", (object?)at), (unread.Code, unread.Details["reason"], unread.Details.GetValueOrDefault("entry")));
        output.WriteLine($"{bound}: {size} bytes ({largest.Key} the largest entry)");
    }

    [Fact]
    public void Ten_entries_are_written_and_read_and_a_bound_of_nine_neither_writes_nor_reads_them()
    {
        var (sample, beside) = AtTheBounds(rules: 1, numbers: 1, milestones: 1);
        var written = Write(sample, beside);
        var nine = PackageLimits.Default with { MaxEntries = 9 };

        Assert.Equal(10, new PackageFiles(written.Content).Paths.Count);
        Assert.Equal((1, 1), (new PackageImporter().Read(written.Content).Counts.Rules, new PackageImporter().Read(written.Content).Counts.Milestones));
        Assert.Throws<InvalidOperationException>(() => Write(sample, beside, limits: nine));
        var refusal = Assert.Throws<DomainException>(() => new PackageImporter(nine).Read(written.Content));
        Assert.Equal((ErrorCodes.InvalidPackage, (object?)"entries"), (refusal.Code, refusal.Details["reason"]));
    }

    [Fact]
    public void The_ratio_of_a_milestones_entry_is_measured()
    {
        var (sample, beside, _) = Rich();
        var written = Write(sample, beside);
        var entry = new PackageFiles(written.Content).Bytes[PackageFormat.Milestones].LongLength;
        var marks = sample.Records.OfType<Milestone>().Sum(header => header.ContentBytes);
        long compressed;
        using (var archive = new ZipArchive(new MemoryStream(written.Content), ZipArchiveMode.Read))
            compressed = archive.GetEntry(PackageFormat.Milestones)!.CompressedLength;

        var ratio = (double)entry / marks;
        var packed = (double)compressed / entry;
        output.WriteLine(FormattableString.Invariant($"milestones.json {entry} bytes for {marks} bytes of contents: ratio {ratio:F4}; compressed {compressed} ({packed:F4})"));
        // At the volume the core admits (100 MB of contents), contents of this shape make an entry the reader reads
        // (200 MiB) in an archive the route of the import receives (100 MiB).
        Assert.InRange(ratio, 1.0, (double)PackageLimits.Default.Entry / MilestoneRules.ContentBytesMax);
        Assert.True(MilestoneRules.ContentBytesMax * ratio * packed < PackageLimits.DefaultArchive);
    }

    [Fact]
    public void A_dropped_character_in_a_frozen_content_of_a_package_2_5_is_refused_never_cleaned()
    {
        var (sample, beside, _) = Rich();
        var files = new PackageFiles(Write(sample, beside).Content);
        var forge = new PackageForge(sample: sample).Raw(PackageFormat.Milestones, files.Bytes[PackageFormat.Milestones]).Announce(PackageFormat.Milestones)
            .With(PackageFormat.Milestones, node =>
            {
                // The label changed in the content, and its mark made again on it: only the character is at fault.
                var milestone = node["milestones"]![0]!.AsObject();
                var step = milestone["content"]!["maps"]!["maps"]![0]!["steps"]![0]!;
                step["label"] = "‮" + step["label"]!.GetValue<string>();
                var documents = milestone["content"]!.AsObject()
                    .Select(pair => new PackageText(pair.Key + ".json", Encoding.UTF8.GetString(CanonicalJson.Write(pair.Value!)))).ToList();
                milestone["contentSha256"] = Frozen.Mark(new FrozenContent(PackageFormat.VersionWithoutNotes, documents)).Sha256;
            });

        var refusal = Assert.Throws<DomainException>(() => new PackageImporter().Read(forge.Bytes()));

        Assert.Equal((ErrorCodes.InvalidPackage, (object?)"schema", (object?)PackageFormat.Milestones), (refusal.Code, refusal.Details["reason"], refusal.Details["entry"]));
    }
}
