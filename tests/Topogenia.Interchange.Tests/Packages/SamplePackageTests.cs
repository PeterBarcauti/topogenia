// SamplePackageTests.cs
// The fictional packages shipped in samples/ (spec 3.1, P5-T01), one per language of the samples (ADR 145): they follow the schema, are what the writer gives today, each dictionary holds the texts of the sample, and each carries its milestone « Avant l'atelier », an older state (ADR 156).

using System.Text.Json.Nodes;
using Topogenia.Application.Ports;
using Topogenia.Domain.Differences;
using Topogenia.Domain.Documents;
using Topogenia.Domain.Maps;
using Topogenia.Domain.Milestones;
using Topogenia.Domain.Model;
using Topogenia.Domain.Values;
using Topogenia.Domain.ValueStreams;
using Topogenia.Domain.Workspace;
using Topogenia.Interchange.Packages;
using Topogenia.Interchange.Tests.Support;

namespace Topogenia.Interchange.Tests.Packages;

/// <summary>
/// samples/conges.topogenia, samples/leave.topogenia and samples/kyuka.topogenia are the exports, without the people (the
/// default, AR-34), of the fictional project of <see cref="SampleProject"/>, written in each language of
/// <see cref="SampleProjectLanguages"/>, its contents translated as its maps are (<see cref="SampleProject.WithContentsTranslated"/>),
/// with the milestone of <see cref="SampleMilestone"/>. To write them again after a change of the format: set
/// SAMPLES_WRITE=1 and run this class.
/// </summary>
public sealed class SamplePackageTests
{
    public static TheoryData<string> Samples => [.. SampleProjectLanguages.All.Select(row => row.Language)];

    private static readonly IFrozenContents Format = new FrozenContentFormat();

    /// <summary>The marks of a French text: its accents and its most frequent short words.</summary>
    private static readonly string[] FrenchMarks = ["é", "è", "à", "ç", " la ", " le ", " de "];

    /// <summary>
    /// The texts that two languages of the samples write alike today, a closed list: « Manager » and « archive » are
    /// French and English words. The addresses are apart: they are not translated.
    /// </summary>
    private static readonly string[] WrittenAlike = ["Manager (fr, en)", "archive (fr, en)"];

    private static string SamplePath(string name) => Path.Combine(RepositoryRoot.Path, "samples", name + PackageFormat.Extension);

    /// <summary>The sample written in the language of the row, with its milestone and the frozen content it carries.</summary>
    private static byte[] Expected(SampleLanguage row)
    {
        var (sample, contents) = SampleMilestone.Of(row.Language);
        return PackageWriter.Write(sample.Workspace(), sample.Logins, new PackageOptions(WithoutPeople: true) { MilestoneContents = contents },
            new PackageStamp(SampleProject.At(300), null));
    }

    private static PackageFiles Shipped(SampleLanguage row) => new(File.ReadAllBytes(SamplePath(row.Package)));

    /// <summary>The actor, the time and the language of the import of a shipped sample.</summary>
    private static OperationContext ImportContext(SampleLanguage row) =>
        new(Guid.Parse("00000000-0000-0000-0000-0000000000f5"), SampleProject.At(1000), row.Language, AppSettings.Default);

    /// <summary>A shipped sample imported under its own code, without members, the frozen contents of its milestones kept beside.</summary>
    private static RebuiltPackage Imported(SampleLanguage row)
    {
        var importer = new PackageImporter();
        return importer.Rebuild(importer.Read(File.ReadAllBytes(SamplePath(row.Package))), new ImportPlan(ImportContext(row), row.Code, _ => null, false));
    }

    /// <summary>An address of the sample: a shared folder or a web address, which no language translates.</summary>
    private static bool IsAddress(string text) => text.StartsWith(@"\\", StringComparison.Ordinal) || text.StartsWith("https://", StringComparison.Ordinal);

    /// <summary>Every text of a JSON entry, those of the frozen forms of the sheets included.</summary>
    private static IEnumerable<string> Strings(JsonNode? node) => node switch
    {
        JsonObject members => members.SelectMany(member => Strings(member.Value)),
        JsonArray items => items.SelectMany(Strings),
        JsonValue value when value.TryGetValue<string>(out var text) => text.StartsWith('{') ? [text, .. Strings(JsonNode.Parse(text))] : [text],
        _ => [],
    };

    [Theory]
    [MemberData(nameof(Samples))]
    public void The_sample_package_holds_exactly_what_the_writer_gives_for_the_fictional_project(string language)
    {
        var row = SampleProjectLanguages.Of(language);
        if (Environment.GetEnvironmentVariable("SAMPLES_WRITE") == "1")
            File.WriteAllBytes(SamplePath(row.Package), Expected(row));
        var shipped = Shipped(row);
        var expected = new PackageFiles(Expected(row));

        Assert.Equal(expected.Paths, shipped.Paths);
        Assert.All(expected.Paths, path => Assert.Equal(expected.Text(path), shipped.Text(path)));
    }

    [Theory]
    [MemberData(nameof(Samples))]
    public void The_sample_package_follows_the_schema_and_its_manifest_matches_its_entries(string language)
    {
        var row = SampleProjectLanguages.Of(language);
        var shipped = Shipped(row);

        foreach (var path in shipped.Paths)
            Assert.Empty(PackageDefinition.Current.Validate(path, shipped.Element(path)));
        foreach (var entry in shipped.Json("manifest.json")["entries"]!.AsArray())
            Assert.Equal((string?)entry!["sha256"], PackageWriter.Sha256(shipped.Bytes[(string)entry["path"]!]));
        Assert.DoesNotContain("EXEMPLE", string.Join('\n', shipped.Paths.Select(shipped.Text)), StringComparison.Ordinal);
        Assert.Equal((row.Code, row.Language),
            ((string?)shipped.Json("project.json")["project"]!["code"], (string?)shipped.Json("project.json")["project"]!["sourceLanguage"]));
    }

    /// <summary>
    /// The texts of an entry but the translations deposited for the validated versions of the sheets (format 2.6), which
    /// sheets.json holds beside the frozen forms, in the language of the reader.
    /// </summary>
    private static IEnumerable<string> StringsButDeposits(JsonNode entry)
    {
        foreach (var version in entry["sheets"]?.AsArray().SelectMany(sheet => sheet!["versions"]!.AsArray()) ?? [])
            version!.AsObject().Remove("translations");
        return Strings(entry);
    }

    /// <summary>
    /// The sample written in English holds no French but in its translations (translations.json, and those deposited for a
    /// validated version, in sheets.json), its glossary (project.json) and its frozen milestone: milestones.json is a copy
    /// of the project as it was, its French translations included, for the same reason as translations.json (ADR 156,
    /// point 15).
    /// </summary>
    [Fact]
    public void The_English_sample_has_no_French_text_but_its_translations_its_glossary_and_its_frozen_milestone()
    {
        var shipped = Shipped(SampleProjectLanguages.Of("en"));
        foreach (var path in shipped.Paths.Where(path => path is not "translations.json" and not "project.json" and not "manifest.json" and not "milestones.json"))
            Assert.DoesNotContain(StringsButDeposits(shipped.Json(path)), text => FrenchMarks.Any(mark => text.Contains(mark, StringComparison.Ordinal)));
    }

    /// <summary>
    /// A sample written in another language than French and translated into another one (the Japanese, into English) holds
    /// no French at all, its translations, its glossary and its manifest included: neither a mark of French nor a French
    /// text of the sample that English writes otherwise (plan 3.6, lot 7).
    /// </summary>
    [Fact]
    public void A_sample_neither_written_nor_translated_in_french_has_no_french_text()
    {
        var english = SampleProjectLanguages.Of("en");
        var frenchOnly = new SampleProject().FrenchTexts.Where(text => english.Of(text) != text).ToHashSet(StringComparer.Ordinal);
        var rows = SampleProjectLanguages.All.Where(row => row.Language != "fr" && row.Second != "fr").ToList();

        Assert.Contains(rows, row => row.Language == "ja");
        foreach (var row in rows)
        {
            var shipped = Shipped(row);
            foreach (var path in shipped.Paths)
                Assert.DoesNotContain(Strings(shipped.Json(path)),
                    text => frenchOnly.Contains(text) || FrenchMarks.Any(mark => text.Contains(mark, StringComparison.Ordinal)));
        }
    }

    /// <summary>
    /// Every dictionary of the samples translates exactly the French texts the sample asks, no more, no less (a key that no
    /// text asks is dead, a text without its key fails the sample), in the groups and the order of the English one, from
    /// which the tools of the pieces write the others. Every language but French, which is its own key, has one.
    /// </summary>
    [Fact]
    public void Each_dictionary_of_the_samples_holds_exactly_the_french_texts_of_the_sample()
    {
        var french = new SampleProject().FrenchTexts.Order(StringComparer.Ordinal).ToList();
        var english = SampleProjectLanguages.Of("en");

        Assert.NotEmpty(french);
        Assert.All(SampleProjectLanguages.All.Where(row => row.Language != "fr"), row =>
        {
            Assert.Equal(french, row.French.Order(StringComparer.Ordinal));
            Assert.Equal(english.Groups.Count, row.Groups.Count);
            Assert.All(english.Groups.Zip(row.Groups), groups => Assert.Equal(groups.First, groups.Second));
            Assert.All(row.French, text => Assert.False(string.IsNullOrWhiteSpace(row.Of(text))));
        });
        Assert.All(french, text => Assert.Equal(text, SampleProjectLanguages.Of("fr").Of(text)));
    }

    /// <summary>
    /// No text of a sample is left as another language of the samples writes it, but the closed list of the words two
    /// languages write alike and the addresses, which are never translated: a sample written in another language than
    /// French keeps the addresses of the English one.
    /// </summary>
    [Fact]
    public void No_text_of_a_sample_dictionary_is_left_as_another_language_writes_it_but_its_addresses()
    {
        var french = new SampleProject().FrenchTexts;
        var rows = SampleProjectLanguages.All;
        var english = SampleProjectLanguages.Of("en");

        var alike = rows.SelectMany((row, index) => rows.Skip(index + 1).SelectMany(other => french
            .Where(text => !IsAddress(text) && row.Of(text) == other.Of(text))
            .Select(text => $"{text} ({row.Language}, {other.Language})")));

        Assert.Equal(WrittenAlike.Order(StringComparer.Ordinal), alike.Order(StringComparer.Ordinal));
        Assert.Equal(3, french.Count(IsAddress));
        Assert.All(rows.Where(row => row.Language != "fr"), row => Assert.All(french.Where(IsAddress), text => Assert.Equal(english.Of(text), row.Of(text))));
    }

    /// <summary>
    /// The translations of each sample, and the terms of its glossary, are in its second language only: English for the
    /// French and the Japanese samples, French for the English one; each term of its glossary is written as the glossary
    /// of the sample of that language writes it.
    /// </summary>
    [Theory]
    [MemberData(nameof(Samples))]
    public void The_translations_of_each_sample_are_in_its_second_language_only(string language)
    {
        var row = SampleProjectLanguages.Of(language);
        var second = SampleProjectLanguages.Of(row.Second);
        var (sample, _) = SampleMilestone.Of(language);
        var texts = sample.FrenchTexts.Select(second.Of).ToHashSet(StringComparer.Ordinal);
        var translations = Shipped(row).Json(PackageFormat.Translations)["translations"]!.AsArray();

        Assert.NotEmpty(translations);
        Assert.All(translations, translation => Assert.Equal(row.Second, (string?)translation!["language"]));
        Assert.All(translations, translation => Assert.Contains((string)translation!["text"]!, texts));
        Assert.All(sample.Records.OfType<Translation>(), translation => Assert.Equal(row.Second, translation.Language));
        Assert.All(sample.Records.OfType<StepSheetVersionTranslation>(), deposit => Assert.Equal(row.Second, deposit.Language));
        Assert.Equal(GlossaryOf(Shipped(second)).Select(term => term[0]), GlossaryOf(Shipped(row)).Select(term => term[1]));
    }

    /// <summary>The terms of the glossary of a package, each as its two sides: the language of the project, then the second one.</summary>
    private static IEnumerable<string[]> GlossaryOf(PackageFiles package) =>
        ((string)package.Json(PackageFormat.Project)["project"]!["translationGlossary"]!).Split('\n').Select(line => line.Split(" = "));

    /// <summary>
    /// The photo of each shipped sample says the indicators of the sample as the core computes them today (F-110): imported,
    /// the project gives again the indicators of its photo, so that the comparison with now starts at zero. A change of the
    /// computation makes this test fall until the samples are written again.
    /// </summary>
    [Theory]
    [MemberData(nameof(Samples))]
    public void The_photo_of_the_sample_says_the_indicators_of_the_sample_as_the_core_computes_them(string language)
    {
        var row = SampleProjectLanguages.Of(language);
        var importer = new PackageImporter();
        var context = new OperationContext(Guid.Parse("00000000-0000-0000-0000-0000000000f5"), SampleProject.At(1000), row.Language, AppSettings.Default);
        var records = importer.Build(importer.Read(File.ReadAllBytes(SamplePath(row.Package))), new ImportPlan(context, row.Code, _ => null, false));
        var workspace = new ProjectWorkspace(((Project)records[0]).Id, records);

        var photo = Assert.Single(records.OfType<StreamSnapshot>());

        Assert.Equal((SnapshotOrigin.Photo, row.Of("Avant l'atelier")), (photo.Origin, photo.Label));
        Assert.Equal(StreamFacts.IndicatorsOf(workspace, MemberRole.Facilitator, context.ActorId), StreamIndicators.Of(photo));
        Assert.True(photo.LeadHours > 0 && photo.WorkMinutes > 0 && photo.ValueAddedShare > 0 && photo.Handoffs > 0);
    }

    /// <summary>
    /// Each shipped sample carries one milestone (3.6, lot 6, ADR 156 point 15), named by the text its dictionary gives to
    /// « Avant l'atelier », the name of its photo: no new text in the sample. Imported, its header comes back with its
    /// content, kept and true to its mark; it was set before the photo, which says the present.
    /// </summary>
    [Theory]
    [MemberData(nameof(Samples))]
    public void Each_sample_carries_one_milestone_named_by_the_text_of_its_dictionary(string language)
    {
        var row = SampleProjectLanguages.Of(language);
        var written = Assert.Single(Shipped(row).Json(PackageFormat.Milestones)["milestones"]!.AsArray());
        var imported = Imported(row);

        Assert.Equal((row.Of("Avant l'atelier"), "milestone"), ((string?)written!["name"], (string?)written["kind"]));
        var header = Assert.Single(imported.Records.OfType<Milestone>());
        Assert.Equal((row.Of("Avant l'atelier"), MilestoneKind.Milestone, (string?)null), (header.Name, header.Kind, header.Note));
        Assert.Equal(new ContentMark(header.ContentSha256, header.ContentBytes), Format.Mark(imported.MilestoneContents[header.Id]));
        Assert.True(header.CreatedAt < Assert.Single(imported.Records.OfType<StreamSnapshot>()).CreatedAt);
    }

    /// <summary>
    /// The milestone of each sample freezes the sample before the workshop (ADR 156, point 15). Compared with the present
    /// by the single rule of the core, for every role: the step E015 (« Archive the paper » in English) is removed since,
    /// with its lane (C07), its flow from E004, its sheet, its document and its pain point (I004); E004 loses the role of
    /// that lane; nothing else changes. The indicators say one handoff fewer, one open pain point fewer and its hours. As
    /// the pain points of a side are listed (the action plan of the root map, then the detached ones, ADR 155), I004
    /// (« Lost paper » in English) is open before, on its step, with its hours, and in no line after: closed since; every
    /// other line stays as it was.
    /// </summary>
    [Theory]
    [MemberData(nameof(Samples))]
    public void The_milestone_freezes_an_older_state_one_step_removed_and_one_pain_point_closed_since(string language)
    {
        var row = SampleProjectLanguages.Of(language);
        var imported = Imported(row);
        var now = new ProjectWorkspace(((Project)imported.Records[0]).Id, imported.Records);
        var header = Assert.Single(imported.Records.OfType<Milestone>());
        var before = Format.Thaw(imported.MilestoneContents[header.Id], new ContentMark(header.ContentSha256, header.ContentBytes), ImportContext(row)).Workspace;

        var removedSince = new (StateObject, ChangeNature, int?)[]
        {
            (StateObject.Lane, ChangeNature.Removed, 7), (StateObject.Step, ChangeNature.Changed, 4), (StateObject.Step, ChangeNature.Removed, 15),
            (StateObject.Flow, ChangeNature.Removed, 4), (StateObject.Sheet, ChangeNature.Removed, 15), (StateObject.Document, ChangeNature.Removed, 15),
            (StateObject.PainPoint, ChangeNature.Removed, 4),
        };

        foreach (var role in new[] { MemberRole.Facilitator, MemberRole.Contributor, MemberRole.Reader })
        {
            var difference = StateDifferences.Of(before, now, role);
            Assert.Equal(removedSince, difference.Changes.Select(change => (change.Object, change.Nature, change.Key.Number)));
            Assert.Equal(["raci"], difference.Changes.Single(change => change.Nature == ChangeNature.Changed).Fields);
            var gains = StateDifferences.Indicators(before, now, role).ToDictionary(change => change.Indicator, change => change.Gain);
            Assert.Equal<(double?, double?, double?)>((-1d, -1d, -(double)SampleMilestone.LostHours),
                (gains["handoffs"], gains["open_pain_points"], gains["lost_hours_per_month"]));
        }
        var lines = LinesOf(before);
        Assert.Equal<(int?, bool, int?, decimal?)>((4, true, 15, SampleMilestone.LostHours), Assert.Single(lines, line => line.Number == 4));
        Assert.Equal(lines.Where(line => line.Number != 4), LinesOf(now));
    }

    /// <summary>
    /// The pain point closed since, I004 (« Lost paper » in English), carries in the milestone of each sample its action
    /// plan: its action, its owner and its due date, written in the language of the sample by the texts of its dictionary.
    /// The summary sheet reads them in the state before (lot 6, point 4): the present no longer holds that pain point,
    /// which went to the trash with its step and is left out of the package.
    /// </summary>
    [Theory]
    [MemberData(nameof(Samples))]
    public void The_pain_point_closed_since_carries_its_action_its_owner_and_its_due_date_in_the_milestone(string language)
    {
        var row = SampleProjectLanguages.Of(language);
        var imported = Imported(row);
        var now = new ProjectWorkspace(((Project)imported.Records[0]).Id, imported.Records);
        var header = Assert.Single(imported.Records.OfType<Milestone>());
        var before = Format.Thaw(imported.MilestoneContents[header.Id], new ContentMark(header.ContentSha256, header.ContentBytes), ImportContext(row)).Workspace;

        var closed = Assert.Single(before.All<PainPoint>(), point => NumberOf(point.Code) == 4);
        Assert.Equal<(string?, string?, DateOnly?)>((row.Of("Supprimer l'archivage papier"), row.Of("Service RH"), new DateOnly(2026, 10, 15)),
            (closed.Action, closed.Owner, closed.DueDate));
        Assert.DoesNotContain(now.All<PainPoint>(), point => NumberOf(point.Code) == 4);
    }

    /// <summary>
    /// The pain points of one side as the comparison lists them (ADR 155): the action plan of its root map, then those
    /// detached from their step; each by the number of its code, open or not as the map shows it, the number of its step
    /// and its hours lost a month.
    /// </summary>
    private static List<(int? Number, bool Open, int? Step, decimal? Hours)> LinesOf(ProjectWorkspace state) =>
    [
        .. ActionPlan.Of(state, state.RootMap.Id)
            .Select(entry => (NumberOf(entry.PainPoint.Code), MapMarkers.IsOpen(entry.PainPoint), NumberOf(entry.Step.Code), entry.PainPoint.LostHoursPerMonth)),
        .. state.All<PainPoint>().Where(point => point.StepId is null)
            .Select(point => (NumberOf(point.Code), MapMarkers.IsOpen(point), (int?)null, point.LostHoursPerMonth)),
    ];

    private static int? NumberOf(string code) => ReadableCode.TryParse(code, out var parsed) ? parsed.Number : null;
}
