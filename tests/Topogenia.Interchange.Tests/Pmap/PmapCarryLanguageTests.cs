// PmapCarryLanguageTests.cs
// A proposal of the assistant opened as a new project whose map of origin holds words of another language than the project opened (3.6, lot 13, ADR 082 and 163 point 3): a lane, a step, a flow, a summary and the description kept take their words in the language of the project opened and keep their own as a translation; a text rewritten takes nothing; two steps may bear one name, two tools never do.

using Topogenia.Application.Ports;
using Topogenia.Domain.Model;
using Topogenia.Domain.Sheets;
using Topogenia.Domain.Structure;
using Topogenia.Domain.Translations;
using Topogenia.Domain.Values;
using Topogenia.Domain.Workspace;
using Topogenia.Interchange.Pmap;
using static Topogenia.Interchange.Tests.Pmap.PmapBuildTests;
using static Topogenia.Interchange.Tests.Pmap.PmapRulesCopyTests;

namespace Topogenia.Interchange.Tests.Pmap;

public sealed class PmapCarryLanguageTests
{
    private static readonly SheetViewer Facilitator = new(true, true);

    private static readonly PmapFiles Format = new();

    private static readonly LanguageSettings Three =
        new(["fr", "en", "ja"], "fr", new Dictionary<string, string> { ["fr"] = "Acteur 1", ["en"] = "Actor 1", ["ja"] = "担当 1" });

    /// <summary>A French project: its codes are REL-C01, REL-E001 and REL-E002.</summary>
    private const string French = """
        {
          "format": "topogenia", "version": "1.7",
          "project": { "name": "Relevés", "code": "REL", "language": "fr", "description": "Les relevés du matin.", "description_translations": { "en": "The morning readings.", "ja": "朝の測定" } },
          "map": {
            "lanes": [ { "id": "c1", "name": "Atelier", "translations": { "en": "Workshop" } } ],
            "steps": [ { "id": "e1", "lane": "c1", "label": "Préparer", "column": 0, "translations": { "en": "Prepare" }, "notes": [ { "text": "Avant huit heures", "translations": { "en": "Before eight" } } ],
                         "sheet": { "actor": "Atelier", "purpose": "Sortir les cales.", "purpose_translations": { "en": "Take the blocks out." } } },
                       { "id": "e2", "lane": "c1", "label": "Contrôler", "column": 1, "translations": { "en": "Check" } } ],
            "flows": [ { "source": "e1", "target": "e2", "label": "Bac", "translations": { "en": "Tray" } } ]
          }
        }
        """;

    /// <summary>An English process inserted under the second step of the French one: its codes are REL-C02, REL-E003 and REL-E004. « Read the gap » has no French words.</summary>
    private const string English = """
        {
          "format": "topogenia", "version": "1.7",
          "project": { "name": "Calibration", "language": "en" },
          "map": {
            "summary": { "text": "The block, then the gap.", "translations": { "fr": "La cale, puis l’écart." } },
            "lanes": [ { "id": "l1", "name": "Reference room", "translations": { "fr": "Salle de référence" } } ],
            "steps": [
              { "id": "s1", "lane": "l1", "label": "Set the block", "column": 0, "translations": { "fr": "Poser la cale", "ja": "ブロックを置く" },
                "notes": [ { "text": "With gloves", "translations": { "fr": "Avec des gants" } } ],
                "sheet": { "actor": "Reference room", "actor_translations": { "fr": "Salle de référence" }, "purpose": "Give a zero.", "purpose_translations": { "fr": "Donner le zéro." } } },
              { "id": "s2", "lane": "l1", "label": "Read the gap", "column": 1, "translations": { "ja": "隙間を読む" } } ],
            "flows": [ { "source": "s1", "target": "s2", "label": "Card", "translations": { "fr": "Fiche", "ja": "カード" } } ]
          }
        }
        """;

    private static ProjectWorkspace OpenedFrom(IPmapDocument document, string code)
    {
        var built = Format.Build(Context(), document, code, document.ProjectName, Inputs() with { Languages = Three });
        return new(built.Project.Id, [built.Project, .. built.Changes.Changes.Select(change => change.After!)]);
    }

    /// <summary>The French project with the English process given, or none, under its second step.</summary>
    private static ProjectWorkspace Origin(string? detail = English)
    {
        var origin = OpenedFrom(Format.Read(French, Three, "ACI"), "REL");
        if (detail is not null)
            Format.Detail(Context(), origin, Format.ReadInsertion(detail, Three, "ACI").Document, StepOf(origin, "Contrôler").Id, Three, withSheets: true);
        return origin;
    }

    private static Guid DetailOf(ProjectWorkspace origin, string label = "Contrôler") => origin.SubMapOf(StepOf(origin, label).Id)!.Id;

    private static string Proposal(string lanes, string steps, string flows = "", string summary = "", string project = """
        "language": "fr"
        """) => $$"""
        { "format": "topogenia", "version": "1.7", "project": { "name": "Proposition", {{project}} },
          "map": { {{summary}} "lanes": [ {{lanes}} ], "steps": [ {{steps}} ], "flows": [ {{flows}} ] } }
        """;

    /// <summary>A step of a proposal in the lane `l`, with what follows its label.</summary>
    private static string Step(string id, string label, int column, string more = "") =>
        $$"""{ "id": "{{id}}", "lane": "l", "label": "{{label}}", "column": {{column}}{{more}} }""";

    private const string Lane = """{ "id": "l", "name": "Poste" }""";

    /// <summary>The project a proposal opens, as `POST /api/projects/import-pmap` with its map of origin builds it.</summary>
    private static ProjectWorkspace Opened(ProjectWorkspace origin, Guid map, string proposal) =>
        OpenedFrom(Format.Carry(Format.ReadProposal(proposal, Three, "ACI"), origin, map, _ => Facilitator, new PmapExtras([], [])), "PRO");

    /// <summary>A text, its language and its translations: `fr=Poser la cale | en:Set the block`.</summary>
    private static string Said(ProjectWorkspace workspace, TranslationObject type, Guid id, TranslationField field)
    {
        var original = TranslationRules.Original(workspace, type, id, field);
        var translations = TranslationRules.Of(workspace, type, id, field).OrderBy(pair => pair.Key, StringComparer.Ordinal).Select(pair => $"{pair.Key}:{pair.Value.Text}");
        return string.Join(" | ", translations.Prepend($"{original.Language}={original.Text}"));
    }

    private static List<string> Lanes(ProjectWorkspace workspace, Guid map) => [.. workspace.LanesOf(map).Select(lane => Said(workspace, TranslationObject.Lane, lane.Id, TranslationField.Name))];

    private static List<string> Steps(ProjectWorkspace workspace, Guid map) => [.. workspace.ReadingOrder(map).Select(step => Said(workspace, TranslationObject.Step, step.Id, TranslationField.Label))];

    private static List<string> Flows(ProjectWorkspace workspace, Guid map) => [.. workspace.FlowsOf(map).Select(flow => Said(workspace, TranslationObject.Flow, flow.Id, TranslationField.Label))];

    private static List<string> Notes(ProjectWorkspace workspace, Guid step) =>
        [.. NoteAnchors.NotesOf(workspace, NoteAnchor.OnStep(step)).Select(note => Said(workspace, TranslationObject.Note, note.Id, TranslationField.Text))];

    /// <summary>
    /// The map opened by the assistant is the English one: it answers with the words it read, the codes of the steps, and the
    /// code of the lane or one of its own. Every word takes its French one, its English one and the others beside it; the
    /// step without French words keeps its own, and its Japanese ones.
    /// </summary>
    [Theory]
    [InlineData("REL-C02")]
    [InlineData("l1")]
    public void The_words_of_another_language_the_proposal_keeps_are_turned_towards_the_language_of_the_project_opened(string lane)
    {
        var origin = Origin();
        var opened = Opened(origin, DetailOf(origin), Proposal($$"""{ "id": "{{lane}}", "name": "Reference room" }""",
            $$"""{ "id": "REL-E003", "lane": "{{lane}}", "label": "Set the block", "column": 0 }, { "id": "REL-E004", "lane": "{{lane}}", "label": "Read the gap", "column": 1 }""",
            """{ "source": "REL-E003", "target": "REL-E004", "label": "Card" }""", """ "summary": { "text": "The block, then the gap." }, """));

        var map = opened.RootMap.Id;
        Assert.Equal(["fr=Salle de référence | en:Reference room"], Lanes(opened, map));
        Assert.Equal(["fr=Poser la cale | en:Set the block | ja:ブロックを置く", "fr=Read the gap | ja:隙間を読む"], Steps(opened, map));
        Assert.Equal(["fr=Fiche | en:Card | ja:カード"], Flows(opened, map));
        Assert.Equal("fr=La cale, puis l’écart. | en:The block, then the gap.", Said(opened, TranslationObject.Summary, map, TranslationField.Label));
        // The actor of the sheet carried is the name of its lane again: it follows it, with its translation.
        var sheet = Assert.Single(opened.All<StepSheet>());
        Assert.Equal(("fr=Salle de référence | en:Reference room", "fr=Donner le zéro. | en:Give a zero."),
            (Said(opened, TranslationObject.Sheet, sheet.Id, TranslationField.Actor), Said(opened, TranslationObject.Sheet, sheet.Id, TranslationField.Purpose)));
        Assert.Equal(["fr=Avec des gants | en:With gloves"], Notes(opened, StepOf(opened, "Poser la cale").Id));
    }

    /// <summary>
    /// A process brought back to one level (ADR 082): the steps of the detail come up on the root with their codes, their
    /// lane under its identifier, one of the assistant, or the one of another lane, whose name it no longer has. A detail
    /// kept takes its words too, and a detail is named as the step it details, turned.
    /// </summary>
    [Theory]
    [InlineData("REL-C02")]
    [InlineData("b")]
    [InlineData("REL-C01")]
    public void The_steps_of_a_detail_brought_up_and_the_ones_of_a_detail_kept_are_turned_alike(string lane)
    {
        var origin = Origin();
        var (root, step) = (origin.RootMap.Id, $$"""{ "id": "REL-E003", "lane": "{{lane}}", "label": "Set the block", "column": 1 }""");
        var room = $$"""{ "id": "{{lane}}", "name": "Reference room" }""";

        var flat = Opened(origin, root, Proposal($$"""{ "id": "a", "name": "Atelier" }, {{room}}""", $$"""{ "id": "REL-E001", "lane": "a", "label": "Préparer", "column": 0 }, {{step}}"""));
        Assert.Equal(["fr=Atelier | en:Workshop", "fr=Salle de référence | en:Reference room"], Lanes(flat, flat.RootMap.Id));
        Assert.Equal(["fr=Préparer | en:Prepare", "fr=Poser la cale | en:Set the block | ja:ブロックを置く"], Steps(flat, flat.RootMap.Id));

        var levels = Opened(origin, root, Proposal(Lane, Step("REL-E002", "Contrôler", 0, $$""", "sub_map": { "summary": { "text": "The block, then the gap." }, "lanes": [ {{room}} ], "steps": [ {{step}} ] }""")));
        var detail = DetailOf(levels);
        Assert.Equal(["fr=Salle de référence | en:Reference room"], Lanes(levels, detail));
        Assert.Equal(["fr=Poser la cale | en:Set the block | ja:ブロックを置く"], Steps(levels, detail));
        Assert.Equal("fr=La cale, puis l’écart. | en:The block, then the gap.", Said(levels, TranslationObject.Summary, detail, TranslationField.Label));

        // A new step of the assistant takes the English lane down with its steps (a map split into levels): it has no map of origin.
        var split = Opened(origin, root, Proposal(Lane, Step("n1", "Étalonner", 0, $$""", "sub_map": { "lanes": [ {{room}} ], "steps": [ {{step}} ] }""")));
        Assert.Equal(["fr=Salle de référence | en:Reference room"], Lanes(split, DetailOf(split, "Étalonner")));

        var detailed = Opened(origin, root, Proposal(Lane, Step("REL-E003", "Set the block", 0, """, "sub_map": { "lanes": [ { "id": "n", "name": "Poste froid" } ], "steps": [ { "id": "n1", "lane": "n", "label": "Essuyer" } ] }""")));
        Assert.Equal("Poser la cale", detailed.SubMapOf(StepOf(detailed, "Poser la cale").Id)!.Name);
    }

    /// <summary>
    /// The assistant may write the French words the map already knew: the step is the same, its English and Japanese ones
    /// stay. A label it really rewrites takes none of them, and the step keeps its sheet and its notes. A translation it
    /// gives wins over the one of the origin, the French words among them.
    /// </summary>
    [Fact]
    public void A_known_translation_written_as_the_label_keeps_the_others_whereas_a_new_label_drops_them_and_a_given_one_wins()
    {
        var origin = Origin();
        ProjectWorkspace With(string label, string more = "") => Opened(origin, DetailOf(origin), Proposal(Lane, Step("REL-E003", label, 0, more)));

        var known = With("Poser la cale");
        Assert.Equal(["fr=Poser la cale | en:Set the block | ja:ブロックを置く"], Steps(known, known.RootMap.Id));

        var rewritten = With("Caler autrement", """, "translations": { "en": "Set it otherwise" }""");
        Assert.Equal(["fr=Caler autrement | en:Set it otherwise"], Steps(rewritten, rewritten.RootMap.Id));
        Assert.Equal("Donner le zéro.", Assert.Single(rewritten.All<StepSheet>()).Purpose);
        Assert.Equal(["fr=Avec des gants | en:With gloves"], Notes(rewritten, StepOf(rewritten, "Caler autrement").Id));

        var given = With("Set the block", """, "translations": { "fr": "Placer la cale", "ja": "ブロック" }""");
        Assert.Equal(["fr=Placer la cale | en:Set the block | ja:ブロック"], Steps(given, given.RootMap.Id));

        var beside = With("Poser la cale", """, "translations": { "en": "Put the block" }""");
        Assert.Equal(["fr=Poser la cale | en:Put the block | ja:ブロックを置く"], Steps(beside, beside.RootMap.Id));
        var read = Opened(origin, DetailOf(origin), Proposal(Lane, Step("REL-E004", "Read the gap", 0, """, "translations": { "fr": "Lire l’écart" }""")));
        Assert.Equal(["fr=Lire l’écart | en:Read the gap | ja:隙間を読む"], Steps(read, read.RootMap.Id));
    }

    /// <summary>A lane, a flow and a summary follow the same rule; a flow whose label the proposal empties takes no translation of the one it had.</summary>
    [Fact]
    public void A_lane_a_flow_or_a_summary_rewritten_or_emptied_takes_nothing_and_a_known_translation_keeps_the_other_words()
    {
        var origin = Origin();
        ProjectWorkspace With(string lane, string label, string summary) => Opened(origin, DetailOf(origin), Proposal($$"""{ "id": "REL-C02", "name": "{{lane}}" }""",
            """{ "id": "REL-E003", "lane": "REL-C02", "label": "Set the block", "column": 0 }, { "id": "REL-E004", "lane": "REL-C02", "label": "Read the gap", "column": 1 }""",
            $$"""{ "source": "REL-E003", "target": "REL-E004"{{label}} }""", $$""" "summary": { "text": "{{summary}}" }, """));

        var known = With("Salle de référence", """, "label": "Fiche" """, "La cale, puis l’écart.");
        var map = known.RootMap.Id;
        Assert.Equal(["fr=Salle de référence | en:Reference room", "fr=Fiche | en:Card | ja:カード"], [.. Lanes(known, map), .. Flows(known, map)]);
        Assert.Equal("fr=La cale, puis l’écart. | en:The block, then the gap.", Said(known, TranslationObject.Summary, map, TranslationField.Label));

        var rewritten = With("Salle froide", """, "label": "Étiquette" """, "Tout en une fois.");
        map = rewritten.RootMap.Id;
        Assert.Equal(["fr=Salle froide", "fr=Étiquette"], [.. Lanes(rewritten, map), .. Flows(rewritten, map)]);
        Assert.Equal("fr=Tout en une fois.", Said(rewritten, TranslationObject.Summary, map, TranslationField.Label));

        var emptied = With("Reference room", "", "The block, then the gap.");
        Assert.Equal(["fr="], Flows(emptied, emptied.RootMap.Id));
    }

    /// <summary>
    /// The language of the project opened is the one the proposal says, whatever the one of its origin: a French map
    /// proposed in English takes its English words, those of its sheet, its note and its description too, and its French
    /// ones become translations. The words already English stay.
    /// </summary>
    [Fact]
    public void A_proposal_in_another_language_than_its_project_of_origin_turns_every_word_towards_its_own()
    {
        var origin = Origin();
        var steps = $$"""{{Step("REL-E001", "Préparer", 0)}}, {{Step("REL-E002", "Check", 1)}}, {{Step("REL-E003", "Set the block", 2)}}""";

        var opened = Opened(origin, origin.RootMap.Id, Proposal("""{ "id": "l", "name": "Atelier" }""", steps, """{ "source": "REL-E001", "target": "REL-E002", "label": "Bac" }""",
            project: """ "language": "en", "description": "Les relevés du matin." """));

        var map = opened.RootMap.Id;
        Assert.Equal(["en=Workshop | fr:Atelier", "en=Tray | fr:Bac"], [.. Lanes(opened, map), .. Flows(opened, map)]);
        Assert.Equal(["en=Prepare | fr:Préparer", "en=Check | fr:Contrôler", "en=Set the block | fr:Poser la cale | ja:ブロックを置く"], Steps(opened, map));
        Assert.Equal("en=The morning readings. | fr:Les relevés du matin. | ja:朝の測定", Said(opened, TranslationObject.Project, opened.ProjectId, TranslationField.Description));
        Assert.Equal(["en=Give a zero. | fr:Donner le zéro.", "en=Take the blocks out. | fr:Sortir les cales."],
            opened.All<StepSheet>().Select(sheet => Said(opened, TranslationObject.Sheet, sheet.Id, TranslationField.Purpose)).Order(StringComparer.Ordinal));
        Assert.Equal(["en=Before eight | fr:Avant huit heures"], Notes(opened, StepOf(opened, "Prepare").Id));
    }

    /// <summary>
    /// The description of the project follows the rule of every text: its translations go with it language by language, the
    /// ones the proposal gives first. One longer than a description may be never takes its place, which would have the
    /// opening refused: the description stays in its language.
    /// </summary>
    [Fact]
    public void The_description_kept_takes_the_translations_the_proposal_does_not_give()
    {
        var origin = Origin();
        string With(string description, string language = "fr")
        {
            var opened = Opened(origin, origin.RootMap.Id, Proposal(Lane, Step("REL-E001", "Préparer", 0), project: $$""" "language": "{{language}}", {{description}} """));
            return Said(opened, TranslationObject.Project, opened.ProjectId, TranslationField.Description);
        }

        Assert.Equal("fr=Les relevés du matin. | en:Morning readings. | ja:朝の測定", With(""" "description": "Les relevés du matin.", "description_translations": { "en": "Morning readings." } """));
        Assert.Equal("fr=Les relevés du soir.", With(""" "description": "Les relevés du soir." """));
        TranslationRules.WriteManual(origin, Context(), TranslationObject.Project, origin.ProjectId, TranslationField.Description, new Dictionary<string, string?> { ["en"] = new string('x', 5000) }, Three);
        Assert.Equal("en=Les relevés du matin. | ja:朝の測定", With(""" "description": "Les relevés du matin." """, "en"));
    }

    /// <summary>A lane of the assistant named as several of the origin takes the words of the one of its own map; without one, those they all agree on.</summary>
    [Fact]
    public void A_lane_found_by_its_name_takes_the_words_of_its_own_map_first_and_none_two_lanes_would_dispute()
    {
        static string Rooms(params string[] lanes) => $$"""
            { "format": "topogenia", "version": "1.7", "project": { "name": "Calibration", "language": "en" },
              "map": { "lanes": [ {{string.Join(", ", lanes)}} ], "steps": [ { "id": "s1", "lane": "a", "label": "Set the block", "column": 0 } ], "flows": [] } }
            """;
        static string Room(string id, string translations) => $$"""{ "id": "{{id}}", "name": "Reference room", "translations": { {{translations}} } }""";
        const string Proposed = """{ "id": "l", "name": "Reference room" }""";
        var inserted = Origin(Rooms(Room("a", """ "fr": "Salle de référence" """)));
        Format.Detail(Context(), inserted, Format.ReadInsertion(Rooms(Room("a", """ "fr": "Salle étalon", "ja": "基準室" """)), Three, "ACI").Document,
            StepOf(inserted, "Préparer").Id, Three, withSheets: true);

        static List<string> Of(ProjectWorkspace origin, Guid map)
        {
            var opened = Opened(origin, map, Proposal(Proposed, Step("n1", "Ranger", 0)));
            return Lanes(opened, opened.RootMap.Id);
        }

        Assert.Equal(["fr=Salle de référence | en:Reference room"], Of(inserted, DetailOf(inserted)));
        Assert.Equal(["fr=Salle étalon | en:Reference room | ja:基準室"], Of(inserted, DetailOf(inserted, "Préparer")));
        // From the root, the two rooms are as near: their French names differ, neither is chosen; the Japanese one is not disputed.
        Assert.Equal(["fr=Reference room | ja:基準室"], Of(inserted, inserted.RootMap.Id));
        var twice = Origin(Rooms(Room("a", """ "fr": "Salle A" """), Room("b", """ "fr": "Salle B" """)));
        Assert.Equal(["fr=Reference room"], Of(twice, DetailOf(twice)));
    }

    /// <summary>
    /// A name of step may be borne twice: two steps translated alike both turn, each with its own English words. Two tools
    /// translated alike stay two (ADR 163, point 5): each keeps its own name, where one name for both would lose one.
    /// </summary>
    [Fact]
    public void Two_steps_translated_alike_both_turn_whereas_two_tools_translated_alike_stay_two()
    {
        var origin = EnglishBench();

        var opened = Opened(origin, origin.RootMap.Id, Proposal(Lane, $$"""{{Step("BEN-E001", "Check value", 0)}}, {{Step("BEN-E002", "Verify value", 1)}}"""));

        Assert.Equal(["fr=Vérifier la valeur | en:Check value", "fr=Vérifier la valeur | en:Verify value"], Steps(opened, opened.RootMap.Id));
        Assert.Equal(["Scale, Jauge", "Weighbridge, Jauge"], opened.All<StepSheet>().Select(sheet => sheet.Tools!).Order(StringComparer.Ordinal));
        Assert.Equal(["fr=Jauge | en:Gauge", "fr=Scale", "fr=Weighbridge"], Tools(opened));
    }

    /// <summary>
    /// The sheets the assistant writes name a tool of the origin by its name in the language of the project opened, or by the
    /// one it read: it is the same tool, once, with what the proposal says of it.
    /// </summary>
    [Theory]
    [InlineData("Jauge")]
    [InlineData("Gauge")]
    public void A_tool_of_the_origin_the_sheets_of_the_proposal_cite_too_stays_one_tool(string cited)
    {
        var origin = EnglishBench();
        var steps = $$"""{{Step("BEN-E001", "Check value", 0)}}, {{Step("n1", "Ranger", 1, $$""", "sheet": { "tools": "{{cited}}", "procedure": [ { "text": "Poser", "tool": "{{cited}}" } ] }""")}}""";

        var opened = Opened(origin, origin.RootMap.Id, Proposal(Lane, steps, project: """
            "language": "fr", "tool_translations": [ { "name": "Jauge", "translations": { "ja": "ゲージ" } }, { "name": "Brosse", "translations": { "en": "Brush" } } ]
            """));

        // « Weighbridge » is on a step the proposal drops: nothing disputes « Balance ».
        Assert.Equal(["Balance, Jauge", "Jauge"], opened.All<StepSheet>().Select(sheet => sheet.Tools!).Order(StringComparer.Ordinal));
        Assert.Equal(["fr=Balance | en:Scale", "fr=Jauge | en:Gauge | ja:ゲージ"], Tools(opened));
        Assert.Equal("Jauge", Assert.Single(opened.All<SheetOperation>()).Tool);
    }

    private static List<string> Tools(ProjectWorkspace workspace) =>
        [.. workspace.All<ProjectTool>().Select(tool => Said(workspace, TranslationObject.Tool, tool.Id, TranslationField.Name)).Order(StringComparer.Ordinal)];

    /// <summary>An English project: two steps and two tools translated alike in French, and a third tool both cite.</summary>
    private static ProjectWorkspace EnglishBench() => OpenedFrom(Format.Read("""
        {
          "format": "topogenia", "version": "1.7",
          "project": { "name": "Bench", "language": "en", "tool_translations": [
            { "name": "Scale", "translations": { "fr": "Balance" } }, { "name": "Weighbridge", "translations": { "fr": "Balance" } }, { "name": "Gauge", "translations": { "fr": "Jauge" } } ] },
          "map": {
            "lanes": [ { "id": "l1", "name": "Bench" } ],
            "steps": [ { "id": "s1", "lane": "l1", "label": "Check value", "column": 0, "translations": { "fr": "Vérifier la valeur" }, "sheet": { "tools": "Scale, Gauge" } },
                       { "id": "s2", "lane": "l1", "label": "Verify value", "column": 1, "translations": { "fr": "Vérifier la valeur" }, "sheet": { "tools": "Weighbridge, Gauge" } } ],
            "flows": []
          }
        }
        """, Three, "ACI"), "BEN");
}
