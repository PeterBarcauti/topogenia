// SampleTranslationTests.cs
// The shipped samples are translated whole into their second language (3.6, ADR 145 revised): no translatable text left without its translation, in the project as in the state its milestone froze, for who sees the drafts and for who reads the validated versions.

using Topogenia.Application.Ports;
using Topogenia.Domain.Milestones;
using Topogenia.Domain.Model;
using Topogenia.Domain.Projects;
using Topogenia.Domain.Sheets;
using Topogenia.Domain.Translations;
using Topogenia.Domain.Values;
using Topogenia.Domain.Workspace;
using Topogenia.Interchange.Packages;
using Topogenia.Interchange.Tests.Support;

namespace Topogenia.Interchange.Tests.Packages;

/// <summary>
/// Read on the files of samples/ themselves, imported as a user opens them. A person who opens a sample and changes the
/// language of the process reads its maps and its sheets in that language: the description of the project, the fields of
/// the sheets, their operations, their validated versions, the names of tools, the documents, the pain points and their
/// action, beside the maps translated since the 3.0.
/// </summary>
public sealed class SampleTranslationTests
{
    public static TheoryData<string> Samples => [.. SampleProjectLanguages.All.Select(row => row.Language)];

    private static readonly IFrozenContents Format = new FrozenContentFormat();

    private static readonly LanguageSettings Languages =
        new([.. SampleProjectLanguages.All.Select(row => row.Language)], "fr", SampleProjectLanguages.All.ToDictionary(row => row.Language, _ => "-"));

    /// <summary>A text of the project written in its language of origin: its object, its field and the text.</summary>
    private sealed record Original(TranslationObject Type, Guid Id, TranslationField Field, string Text);

    private static OperationContext Context(SampleLanguage row) =>
        new(Guid.Parse("00000000-0000-0000-0000-0000000000f7"), SampleProject.At(1000), row.Language, AppSettings.Default);

    /// <summary>The project of a shipped sample as its import rebuilds it, then the state its milestone froze.</summary>
    private static (ProjectWorkspace Now, ProjectWorkspace Before) Opened(SampleLanguage row)
    {
        var importer = new PackageImporter();
        var package = File.ReadAllBytes(Path.Combine(RepositoryRoot.Path, "samples", row.Package + PackageFormat.Extension));
        var rebuilt = importer.Rebuild(importer.Read(package), new ImportPlan(Context(row), row.Code, _ => null, WithMembers: false));
        var header = Assert.Single(rebuilt.Records.OfType<Milestone>());
        var before = Format.Thaw(rebuilt.MilestoneContents[header.Id], new ContentMark(header.ContentSha256, header.ContentBytes), Context(row));
        return (new ProjectWorkspace(((Project)rebuilt.Records[0]).Id, rebuilt.Records), before.Workspace);
    }

    /// <summary>
    /// Every text of a state that takes a translation, read on its records and not by the catalogue of the core: the
    /// remainder of the open dissolution is there too, which no list of texts to translate gives.
    /// </summary>
    private static List<Original> Originals(ProjectWorkspace state)
    {
        var project = state.Project;
        IEnumerable<(TranslationObject Type, Guid Id, TranslationField Field, string? Text)> texts =
        [
            (TranslationObject.Project, project.Id, TranslationField.Name, project.Name),
            (TranslationObject.Project, project.Id, TranslationField.Description, project.Description),
            .. state.All<ProcessMap>().Select(map => (TranslationObject.Map, map.Id, TranslationField.Name, (string?)map.Name)),
            .. state.All<Lane>().Select(lane => (TranslationObject.Lane, lane.Id, TranslationField.Name, (string?)lane.Name)),
            .. state.All<Step>().Select(step => (TranslationObject.Step, step.Id, TranslationField.Label, (string?)step.Label)),
            .. state.All<Flow>().Select(flow => (TranslationObject.Flow, flow.Id, TranslationField.Label, flow.Label)),
            .. state.All<MapSummary>().Select(summary => (TranslationObject.Summary, summary.MapId, TranslationField.Label, (string?)summary.Text)),
            .. state.All<StepSheet>().Select(sheet => (TranslationObject.Sheet, sheet.Id, TranslationField.Actor, sheet.Actor)),
            .. state.All<StepSheet>().Select(sheet => (TranslationObject.Sheet, sheet.Id, TranslationField.Purpose, sheet.Purpose)),
            .. state.All<StepSheet>().Select(sheet => (TranslationObject.Sheet, sheet.Id, TranslationField.FreeText, sheet.FreeText)),
            .. state.All<SheetOperation>().Select(operation => (TranslationObject.Operation, operation.Id, TranslationField.Text, (string?)operation.Text)),
            .. state.All<Document>().Select(document => (TranslationObject.Document, document.Id, TranslationField.Name, (string?)document.Name)),
            .. state.All<PainPoint>().Select(point => (TranslationObject.PainPoint, point.Id, TranslationField.Description, (string?)point.Description)),
            .. state.All<PainPoint>().Select(point => (TranslationObject.PainPoint, point.Id, TranslationField.Action, point.Action)),
            .. state.All<MapNote>().Select(note => (TranslationObject.Note, note.Id, TranslationField.Text, (string?)note.Text)),
            .. state.All<ProjectTool>().Select(tool => (TranslationObject.Tool, tool.Id, TranslationField.Name, (string?)tool.Name)),
        ];
        return [.. texts.Where(text => text.Text is not null).Select(text => new Original(text.Type, text.Id, text.Field, text.Text!))];
    }

    /// <summary>The names of tools the sheets of a state cite, each once.</summary>
    private static IEnumerable<string> ToolsCited(ProjectWorkspace state) =>
        state.All<StepSheet>().SelectMany(sheet => ProjectTools.NamesIn(sheet.Tools, state.All<SheetOperation>().Where(operation => operation.SheetId == sheet.Id).Select(operation => operation.Tool)))
            .Distinct(ProjectTools.Comparer);

    private static string? TranslationOf(ProjectWorkspace state, Original text, string language) =>
        state.Find<Translation>(TranslationRules.KeyOf(text.Type, text.Id, text.Field, language))?.Text;

    /// <summary>
    /// The sample holds a text of every translated field but the notes, of which it has none, so that a field opened to the
    /// translations later makes this test ask for it; and none of these texts is without its translation.
    /// </summary>
    [Theory]
    [MemberData(nameof(Samples))]
    public void No_translatable_text_of_a_shipped_sample_is_left_without_its_translation_into_its_second_language(string language)
    {
        var row = SampleProjectLanguages.Of(language);
        var (now, before) = Opened(row);

        foreach (var state in new[] { now, before })
        {
            var originals = Originals(state);
            var missing = originals.Where(text => TranslationOf(state, text, row.Second) is null).Select(text => $"{text.Type}.{text.Field}: {text.Text}")
                .Concat(ToolsCited(state).Where(name => ProjectTools.Find(state, name) is null).Select(name => $"no name of tool: {name}"));
            Assert.Empty(missing);
            Assert.Equal(Enum.GetValues<TranslationObject>().Where(type => type != TranslationObject.Note)
                .SelectMany(type => TranslationRules.FieldsOf(type).Select(field => (type, field))).Order(), originals.Select(text => (text.Type, text.Field)).Distinct().Order());
        }
    }

    /// <summary>
    /// What the box of the translations counts, for each role: the maps and the sheets are read whole in the second
    /// language, nothing « to review ». A reader reads the validated version of the step that approves the request, whose
    /// draft was rewritten since: the translations deposited for that version give it to him.
    /// </summary>
    [Theory]
    [MemberData(nameof(Samples))]
    public void Every_role_reads_the_maps_and_the_sheets_of_a_shipped_sample_whole_in_its_second_language(string language)
    {
        var row = SampleProjectLanguages.Of(language);
        var (now, before) = Opened(row);

        foreach (var state in new[] { now, before })
        {
            foreach (var role in Enum.GetValues<MemberRole>())
            {
                var coverage = SheetCoverage.For(state, role);
                Assert.True(coverage.Map.Total > 0 && coverage.Sheets.Total > 0);
                Assert.Equal((role, coverage.Map.Total, coverage.Sheets.Total),
                    (role, coverage.Map.Written.GetValueOrDefault(row.Second), coverage.Sheets.Written.GetValueOrDefault(row.Second)));
                Assert.Empty(coverage.Stale);
            }
        }
    }

    /// <summary>
    /// The rules of the product hold on every translation, not on the import alone: the project of a sample takes its
    /// second language as its language of origin, which refuses a text left without translation, one too long for an
    /// original, a name of tool that holds a separator and two tools of one name; then its first language again.
    /// </summary>
    [Theory]
    [MemberData(nameof(Samples))]
    public void A_shipped_sample_takes_its_second_language_as_its_language_of_origin_and_gives_its_texts_back(string language)
    {
        var row = SampleProjectLanguages.Of(language);
        var (now, before) = Opened(row);

        foreach (var state in new[] { now, before })
        {
            var texts = Originals(state).Select(text => text.Text).Order(StringComparer.Ordinal).ToList();
            var tools = ToolsCited(state).ToList();
            Assert.Equal(2, tools.Count);
            Assert.Empty(ImportedRecords.Violations(state, Languages));

            OriginLanguage.Change(state, Context(row), row.Second, Languages);

            Assert.Equal((row.Second, 2), (state.Project.SourceLanguage, ToolsCited(state).Count()));
            Assert.Empty(ToolsCited(state).Intersect(tools, ProjectTools.Comparer));
            Assert.Empty(ImportedRecords.Violations(state, Languages));
            Assert.Empty(ImportedProjects.Violations(state));

            OriginLanguage.Change(state, Context(row), row.Language, Languages);

            Assert.Equal(texts, Originals(state).Select(text => text.Text).Order(StringComparer.Ordinal));
        }
    }

    /// <summary>The distinct pairs of a state, an original and its translation into the second language of the sample, those deposited for a validated version included.</summary>
    private static HashSet<(string Original, string Translation)> PairsOf(ProjectWorkspace state, string second)
    {
        var pairs = Originals(state).Select(text => (text.Text, TranslationOf(state, text, second)!)).ToHashSet();
        foreach (var deposit in state.All<StepSheetVersionTranslation>())
        {
            Assert.Equal((second, false), (deposit.Language, deposit.Stale));
            var frozen = SheetJson.Thaw(state.All<StepSheetVersion>().Single(version => version.Id == deposit.VersionId).ContentJson).Content;
            var original = deposit.Field switch
            {
                TranslationField.Purpose => frozen.Purpose,
                TranslationField.Text => frozen.Procedure[deposit.OperationRank].Text,
                _ => null,
            };
            pairs.Add((Assert.IsType<string>(original), deposit.Text));
        }
        return pairs;
    }

    /// <summary>
    /// One text, one translation: in a sample, and from a sample to another. Two samples that translate each other hold
    /// the same pairs, turned round; two samples of one second language hold the same translations.
    /// </summary>
    [Fact]
    public void A_text_is_translated_the_same_way_in_a_sample_and_from_a_sample_to_another()
    {
        var rows = SampleProjectLanguages.All;
        var pairs = rows.ToDictionary(row => row.Language, row =>
        {
            var (now, before) = Opened(row);
            return PairsOf(now, row.Second).Union(PairsOf(before, row.Second)).ToHashSet();
        });

        Assert.All(pairs.Values, held => Assert.Equal(held.Count, held.Select(pair => pair.Original).Distinct(StringComparer.Ordinal).Count()));
        foreach (var row in rows)
        {
            foreach (var other in rows.Where(other => other.Language == row.Second && other.Second == row.Language))
                Assert.Equal(pairs[row.Language].Order(), pairs[other.Language].Select(pair => (pair.Translation, pair.Original)).Order());
            foreach (var other in rows.Where(other => other.Second == row.Second))
                Assert.Equal(pairs[row.Language].Select(pair => pair.Translation).Order(StringComparer.Ordinal), pairs[other.Language].Select(pair => pair.Translation).Order(StringComparer.Ordinal));
        }
    }
}
