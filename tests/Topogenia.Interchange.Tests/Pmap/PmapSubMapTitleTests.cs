// PmapSubMapTitleTests.cs
// The title of a sub-map built from a .pmap or from the model of a duplication, with its translations (independent review, M-Z1-2, m-Z1-2): the ones of the step it details, at every level; and the own name of a sub-map moved under another step, which a duplication keeps and a file cannot say.

using Topogenia.Application.Ports;
using Topogenia.Domain.SubMaps;
using Topogenia.Domain.Translations;
using Topogenia.Domain.Values;
using Topogenia.Domain.Workspace;
using Topogenia.Interchange.Pmap;
using static Topogenia.Interchange.Tests.Pmap.PmapBuildTests;
using static Topogenia.Interchange.Tests.Pmap.PmapReaderTests;
using static Topogenia.Interchange.Tests.Pmap.PmapRulesCopyTests;

namespace Topogenia.Interchange.Tests.Pmap;

public sealed class PmapSubMapTitleTests
{
    private static readonly PmapFiles Format = new();

    private static readonly PmapExtras NoExtras = new([], []);

    /// <summary>A file of the 1.7 whose steps, sub-maps on two levels below the root, all have their label translated.</summary>
    private const string TwoLevels = """
        {
          "format": "topogenia", "version": "1.7",
          "project": { "name": "Achats", "code": "ACH", "language": "fr", "translations": { "en": "Purchasing" } },
          "map": {
            "lanes": [ { "id": "c1", "name": "Acheteur", "translations": { "en": "Buyer" } } ],
            "steps": [
              { "id": "e1", "lane": "c1", "label": "Contrôler", "column": 0, "translations": { "en": "Check" }, "sub_map": {
                "lanes": [ { "id": "c2", "name": "Acheteur", "translations": { "en": "Buyer" } } ],
                "steps": [ { "id": "e3", "lane": "c2", "label": "Vérifier le prix", "column": 0, "translations": { "en": "Check the price" }, "sub_map": {
                  "lanes": [ { "id": "c3", "name": "Acheteur", "translations": { "en": "Buyer" } } ],
                  "steps": [ { "id": "e4", "lane": "c3", "label": "Comparer", "column": 0, "translations": { "en": "Compare" } } ], "flows": [] } } ],
                "flows": [] } },
              { "id": "e2", "lane": "c1", "label": "Commander", "column": 1, "translations": { "en": "Order" } }
            ],
            "flows": [ { "source": "e1", "target": "e2" } ]
          }
        }
        """;

    /// <summary>The same first level written in English for a project in English, its labels translated into French.</summary>
    private const string InEnglish = """
        {
          "format": "topogenia", "version": "1.7",
          "project": { "name": "Checks", "language": "en", "translations": { "fr": "Contrôles" } },
          "map": {
            "lanes": [ { "id": "c1", "name": "Buyer", "translations": { "fr": "Acheteur" } } ],
            "steps": [ { "id": "e1", "lane": "c1", "label": "Check the price", "translations": { "fr": "Vérifier le prix" }, "sub_map": {
              "lanes": [ { "id": "c2", "name": "Buyer", "translations": { "fr": "Acheteur" } } ],
              "steps": [ { "id": "e2", "lane": "c2", "label": "Compare", "translations": { "fr": "Comparer" } } ], "flows": [] } } ],
            "flows": []
          }
        }
        """;

    private static ProjectWorkspace Opened(PmapProjectBuild built) =>
        new(built.Project.Id, [built.Project, .. built.Changes.Changes.Select(change => change.After!)]);

    private static ProjectWorkspace OpenedFrom(string text) => Opened(Format.Build(Context(), Format.Read(text, Languages, "ACI"), "ACH", "Achats", Inputs()));

    /// <summary>The project duplicated under its own name, which keeps its translations: a new name has none.</summary>
    private static ProjectWorkspace Duplicated(ProjectWorkspace origin) =>
        Opened(Format.Build(Context(), Format.Model(origin, NoExtras).Document, "COP", origin.Project.Name, Inputs()));

    /// <summary>
    /// The titles of the live sub-maps under a map, from the highest level down: the name, its language, and the text a
    /// reader of the other language sees above the map (null when there is none).
    /// </summary>
    private static List<(string Name, string Language, string? Translated)> Titles(ProjectWorkspace workspace, Guid? under = null) =>
        [.. workspace.Subtree(under ?? workspace.RootMap.Id).Select(id => workspace.LiveMap(id)).Where(map => !map.IsRoot)
            .OrderBy(map => workspace.Depth(map.Id)).ThenBy(map => map.Name, StringComparer.Ordinal)
            .Select(map => (map.Name, map.SourceLanguage, TranslationRules.Of(workspace, TranslationObject.Map, map.Id).Values.SingleOrDefault()?.Text))];

    /// <summary>The coverage of a project by the parts of its texts, as the page shows it.</summary>
    private static string CoverageOf(ProjectWorkspace workspace)
    {
        var coverage = TranslationCatalog.Coverage(workspace);
        return string.Join(" | ", new[] { ("all", coverage.Total, coverage.Written), ("map", coverage.Map.Total, coverage.Map.Written),
                ("sheets", coverage.Sheets.Total, coverage.Sheets.Written), ("notes", coverage.Notes.Total, coverage.Notes.Written) }
            .Select(part => $"{part.Item1} {part.Item2}: {string.Join(", ", part.Item3.OrderBy(pair => pair.Key, StringComparer.Ordinal).Select(pair => $"{pair.Key} {pair.Value}"))}"));
    }

    [Fact]
    public void A_file_opened_gives_each_sub_map_the_translations_of_the_step_it_details()
    {
        var opened = OpenedFrom(TwoLevels);

        Assert.Equal([("Contrôler", "fr", "Check"), ("Vérifier le prix", "fr", "Check the price")], Titles(opened));
    }

    /// <summary>
    /// The titles of the origin are translated as a person does it, by the label of each step, which its sub-map follows:
    /// the duplicated project shows the same ones, and its coverage is the one of its origin.
    /// </summary>
    [Fact]
    public void A_project_duplicated_keeps_the_translations_of_the_titles_of_its_sub_maps_and_its_coverage()
    {
        var origin = OpenedFrom(TwoLevels);
        foreach (var (label, translated) in new[] { ("Contrôler", "Inspect"), ("Vérifier le prix", "Inspect the price") })
            TranslationRules.WriteManual(origin, Context(), TranslationObject.Step, StepOf(origin, label).Id, new Dictionary<string, string?> { ["en"] = translated }, Languages);
        Assert.Equal([("Contrôler", "fr", "Inspect"), ("Vérifier le prix", "fr", "Inspect the price")], Titles(origin));

        var copy = Duplicated(origin);

        Assert.Equal(Titles(origin), Titles(copy));
        Assert.Equal(CoverageOf(origin), CoverageOf(copy));
    }

    /// <summary>A file inserted as the detail of a step: its own sub-maps, below the first level, bear the translations of their steps too.</summary>
    [Fact]
    public void A_file_inserted_gives_its_sub_maps_the_translations_of_the_steps_they_detail_at_every_level()
    {
        var workspace = Project();
        var step = StepOf(workspace, "Comparer les devis");

        var built = Format.Detail(Context(), workspace, Format.ReadInsertion(TwoLevels, Languages, "ACI").Document, step.Id, Languages, withSheets: true);

        Assert.Equal([("Contrôler", "fr", "Check"), ("Vérifier le prix", "fr", "Check the price")], Titles(workspace, built.MapId).Skip(1));
    }

    /// <summary>A file of another language than the project keeps its words: the title of its sub-map is in its language, translated into the one of the project.</summary>
    [Fact]
    public void The_sub_map_of_a_file_inserted_in_another_language_keeps_its_words_and_their_translation()
    {
        var workspace = Project();
        var step = StepOf(workspace, "Comparer les devis");

        var built = Format.Detail(Context(), workspace, Format.ReadInsertion(InEnglish, Languages, "ACI").Document, step.Id, Languages, withSheets: true);

        Assert.Equal(("Check the price", "en", "Vérifier le prix"), Titles(workspace, built.MapId)[^1]);
        // Duplicated, every text of the project is in its language, the title of that sub-map included.
        Assert.Equal(("Vérifier le prix", "fr", "Check the price"), Titles(Duplicated(workspace))[^1]);
    }

    /// <summary>
    /// A sub-map given to another step keeps its name: the copy keeps it too, with its translations, instead of the label
    /// of the new step. A file has no place for it (the format is frozen): opened, the sub-map takes the label of its step.
    /// </summary>
    [Fact]
    public void A_sub_map_with_a_name_of_its_own_keeps_it_when_its_project_is_duplicated()
    {
        var origin = OpenedFrom(TwoLevels);
        var moved = origin.SubMapOf(StepOf(origin, "Contrôler").Id)!;
        SubMapRules.Reattach(origin, Context(), moved.Id, StepOf(origin, "Commander").Id);
        TranslationRules.WriteManual(origin, Context(), TranslationObject.Map, moved.Id, new Dictionary<string, string?> { ["en"] = "Check" }, Languages);
        Assert.Equal([("Contrôler", "fr", "Check"), ("Vérifier le prix", "fr", "Check the price")], Titles(origin));

        var copy = Duplicated(origin);

        Assert.Equal(Titles(origin), Titles(copy));
        Assert.Equal("Contrôler", copy.SubMapOf(StepOf(copy, "Commander").Id)!.Name);
        Assert.Equal(CoverageOf(origin), CoverageOf(copy));
        var file = Format.Write(Format.Outline(origin, _ => new(true, true), NoExtras).Document, "Test", new DateTime(2026, 12, 24, 9, 0, 0, DateTimeKind.Utc));
        Assert.Equal(("Commander", "fr", "Order"), Titles(OpenedFrom(file))[0]);
    }
}
