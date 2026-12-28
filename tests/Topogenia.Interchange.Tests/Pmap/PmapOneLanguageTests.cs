// PmapOneLanguageTests.cs
// A .pmap says one language, the one of its project, and holds every text it can in it (3.6, lot 13, ADR 161): the whole of a sheet validated before a change of the language of origin, its tools included; the copies the assistant is given, which carry no translation; and never a text longer than its opening accepts.

using System.Text.Json.Nodes;
using Topogenia.Application.Ports;
using Topogenia.Application.Presentation;
using Topogenia.Domain.Model;
using Topogenia.Domain.Projects;
using Topogenia.Domain.Sheets;
using Topogenia.Domain.Translations;
using Topogenia.Domain.Values;
using Topogenia.Domain.Workspace;
using Topogenia.Interchange.Pmap;
using static Topogenia.Interchange.Tests.Pmap.PmapBuildTests;
using static Topogenia.Interchange.Tests.Pmap.PmapReaderTests;
using static Topogenia.Interchange.Tests.Pmap.PmapRulesCopyTests;

namespace Topogenia.Interchange.Tests.Pmap;

public sealed class PmapOneLanguageTests
{
    private static readonly DateTime At = new(2026, 12, 24, 9, 0, 0, DateTimeKind.Utc);

    private static readonly SheetViewer Facilitator = new(true, true);

    private static readonly SheetViewer Reader = new(false, false);

    private static readonly PmapFiles Format = new();

    private static readonly PmapExtras NoExtras = new([], []);

    private const string Measures = """
        {
          "format": "topogenia", "version": "1.7",
          "project": { "name": "Relevés", "language": "fr", "translations": { "en": "Readings" },
            "tool_translations": [ { "name": "Tableur", "translations": { "en": "Spreadsheet" } }, { "name": "Balance", "translations": { "en": "Scale" } } ] },
          "map": {
            "lanes": [ { "id": "c1", "name": "Atelier", "translations": { "en": "Workshop" } } ],
            "steps": [ { "id": "e1", "lane": "c1", "label": "Mesurer", "translations": { "en": "Measure" }, "sheet": {
              "purpose": "Relever les cotes.", "purpose_translations": { "en": "Take the dimensions." }, "tools": "Tableur, Balance",
              "procedure": [ { "id": "o1", "text": "Noter la cote", "tool": "Tableur", "translations": { "en": "Note the dimension" } } ] } } ],
            "flows": []
          }
        }
        """;

    private static ProjectWorkspace Opened(PmapProjectBuild built) =>
        new(built.Project.Id, [built.Project, .. built.Changes.Changes.Select(change => change.After!)]);

    private static ProjectWorkspace OpenedAgain(string text) => Opened(Format.Build(Context(), Format.Read(text, Languages, "ACI"), "COP", "Copie", Inputs()));

    private static string Written(IPmapDocument document) => Format.Write(document, "Test", At);

    private static string? In(ProjectWorkspace workspace, TranslationObject type, Guid id, TranslationField field, string language) =>
        TranslationRules.Of(workspace, type, id, field).TryGetValue(language, out var found) ? found.Text : null;

    /// <summary>The project of <see cref="Measures"/>, its sheet validated in French, then its language of origin made English by the function of the domain.</summary>
    private static ProjectWorkspace EnglishSinceTheValidation()
    {
        var origin = Build(Read(Measures)).Workspace;
        var context = Context();
        SheetWorkflow.Validate(origin, context, StepOf(origin, "Mesurer").Id);
        foreach (var map in origin.All<ProcessMap>())
        {
            if (TranslationRules.Of(origin, TranslationObject.Map, map.Id).Count == 0)
                TranslationRules.WriteManual(origin, context, TranslationObject.Map, map.Id, new Dictionary<string, string?> { ["en"] = "Readings" }, Languages);
        }
        OriginLanguage.Change(origin, context, "en", Languages);
        Assert.Equal("en", origin.Project.SourceLanguage);
        return origin;
    }

    /// <summary>
    /// The version frozen cites « Tableur »; the project names it « Spreadsheet » since the change. The copy of a reader
    /// gives the tools in the language of the file and finds their names in the project: opened again, the sheet cites
    /// the tools of the project, each with its French translation. The copy without the additions keeps the same texts.
    /// </summary>
    [Fact]
    public void The_tools_of_a_version_validated_before_the_change_are_the_ones_of_the_project_in_the_copy_of_its_reader()
    {
        var origin = EnglishSinceTheValidation();
        var copy = Format.Outline(origin, _ => Reader, NoExtras);

        var opened = OpenedAgain(Written(copy.Document));
        var sheet = Assert.Single(opened.All<StepSheet>());
        var line = Assert.Single(SheetQueries.OperationsOf(opened, sheet.Id));
        Assert.Equal(("Take the dimensions.", "Spreadsheet, Scale", "Note the dimension", "Spreadsheet"), (sheet.Purpose, sheet.Tools, line.Text, line.Tool));
        Assert.Equal([("Scale", "Balance"), ("Spreadsheet", "Tableur")], opened.All<ProjectTool>().OrderBy(tool => tool.Name, StringComparer.Ordinal)
            .Select(tool => (tool.Name, In(opened, TranslationObject.Tool, tool.Id, TranslationField.Name, "fr"))));

        var reduced = JsonNode.Parse(Written(Format.Compatible(copy.Document).Document))!;
        Assert.Equal("Spreadsheet, Scale", reduced["map"]!["steps"]![0]!["sheet"]!["tools"]!.GetValue<string>());
        Assert.Null(reduced["project"]!["tool_translations"]);
    }

    /// <summary>The deposits of the tools of the version and of its line may bear the witness « to review »: the names of the project say it, once each.</summary>
    [Fact]
    public void The_witness_of_a_tool_of_a_frozen_version_counts_once_by_the_name_of_the_project()
    {
        var origin = EnglishSinceTheValidation();
        foreach (var deposit in origin.All<StepSheetVersionTranslation>().ToList())
            origin.Put(deposit with { Stale = deposit.Field is TranslationField.Tools or TranslationField.Tool });
        Assert.Equal(0, Format.Outline(origin, _ => Reader, NoExtras).StaleMarks);

        var tool = ProjectTools.Find(origin, "Spreadsheet")!;
        origin.Put(origin.All<Translation>().Single(translation => translation.ObjectId == tool.Id) with { Stale = true });
        Assert.Equal((1, 1), (Format.Outline(origin, _ => Reader, NoExtras).StaleMarks, Format.Outline(origin, _ => Reader, NoExtras).StaleMarksOfAdditions));
    }

    /// <summary>
    /// A translation may be half longer than an original (cadrage 2.3). In the place of the original, one beyond its bound
    /// would have the opening refuse the whole file: the text stays in its language and the file opens.
    /// </summary>
    [Fact]
    public void A_translation_longer_than_an_original_may_be_never_takes_its_place_in_the_file()
    {
        var origin = EnglishSinceTheValidation();
        foreach (var deposit in origin.All<StepSheetVersionTranslation>().Where(deposit => deposit.OperationRank == StepSheetVersionTranslation.NoOperation).ToList())
            origin.Put(deposit with { Text = new string('x', 5000) });
        WithALongNote(origin);

        var text = Written(Format.Outline(origin, _ => Reader, NoExtras).Document);

        var opened = OpenedAgain(text);
        var sheet = Assert.Single(opened.All<StepSheet>());
        Assert.Equal(("Relever les cotes.", "Tableur, Balance", "Voir la notice"), (sheet.Purpose, sheet.Tools, Assert.Single(opened.All<MapNote>()).Text));
        Assert.Equal("Note the dimension", Assert.Single(SheetQueries.OperationsOf(opened, sheet.Id)).Text);
        // A file never carries a translation into its own language: the long ones are not written at all.
        Assert.DoesNotContain("xxxx", text, StringComparison.Ordinal);
        Assert.DoesNotContain("yyyy", text, StringComparison.Ordinal);
    }

    /// <summary>
    /// What is only shown or printed is never opened again: the bound of an opening does not apply, and each text is in the
    /// language of the file, as the screen shows it, however long its translation is (a note, a sheet validated before the
    /// change of the language of origin).
    /// </summary>
    [Fact]
    public void A_view_and_a_print_show_a_translation_longer_than_an_original_may_be()
    {
        var origin = EnglishSinceTheValidation();
        foreach (var deposit in origin.All<StepSheetVersionTranslation>().Where(deposit => deposit.Field == TranslationField.Purpose).ToList())
            origin.Put(deposit with { Text = new string('x', 5000) });
        var note = WithALongNote(origin);

        var shown = new[]
        {
            Format.OutlineView(origin, origin.RootMap.Id, _ => Reader), Format.OutlinePrint(origin, origin.RootMap.Id, _ => Reader),
        };

        Assert.All(shown, outline =>
        {
            var map = JsonNode.Parse(Written(outline.Document))!["map"]!;
            Assert.Equal((new string('y', 2500), note.Text), (map["notes"]![0]!["text"]!.GetValue<string>(), map["notes"]![0]!["translations"]!["fr"]!.GetValue<string>()));
            var sheet = map["steps"]![0]!["sheet"]!;
            Assert.Equal((new string('x', 5000), "Relever les cotes."), (sheet["purpose"]!.GetValue<string>(), sheet["purpose_translations"]!["fr"]!.GetValue<string>()));
        });
    }

    /// <summary>A French note of a project that became English, its English translation longer than a note may be.</summary>
    private static MapNote WithALongNote(ProjectWorkspace origin)
    {
        var context = Context();
        var note = new MapNote(context.NewId(), origin.ProjectId, origin.RootMap.Id, null, null, "Voir la notice", "fr", null, null, 0, false, null,
            context.Now, context.ActorId, null, null, null, null, 1);
        origin.Put(note);
        TranslationRules.WriteManual(origin, context, TranslationObject.Note, note.Id, TranslationField.Text, new Dictionary<string, string?> { ["en"] = new string('y', 2500) }, Languages);
        return note;
    }

    /// <summary>
    /// The structure follows the same rule as the texts of the 3.6 (ADR 163, point 3): a lane, a step, a flow and a summary
    /// inserted from an English file into a French project, and what is said of them in presentation, give their place to
    /// their French words in a copy and in a duplication, and become their translations. Before, the file held the English
    /// words as French ones beside a translation into its own language, which every reader ignores: the French words were
    /// gone. A step without French words keeps its own.
    /// </summary>
    [Fact]
    public void The_structure_of_another_language_is_copied_and_duplicated_with_both_its_texts()
    {
        var origin = Project();
        Format.Detail(Context(), origin, Format.ReadInsertion(EnglishStructure, Languages, "ACI").Document, StepOf(origin, "Signer").Id, Languages, withSheets: true);
        var detail = origin.SubMapOf(StepOf(origin, "Signer").Id)!.Id;
        var (step, flow) = (StepOf(origin, "Set the block"), Assert.Single(origin.FlowsOf(detail)));
        Assert.Equal(("en", "en"), (step.SourceLanguage, origin.SummaryOf(detail)!.SourceLanguage));
        PmapExtras extras = new(
            [.. Said(step.Id, "Here the block is set.", "Ici, la cale est posée.").Select(PresentationComment.Of)],
            [.. Said(flow.Id, "By hand.", "De la main à la main.").Select(FlowPresentationComment.Of)]);

        var copy = Format.Outline(origin, _ => Facilitator, extras).Document;
        var text = Written(copy);
        var opened = Format.Build(Context(), Format.Read(text, Languages, "ACI"), "COP", "Copie", Inputs());
        var reduced = Format.Build(Context(), Format.Read(Written(Format.Compatible(copy).Document), Languages, "ACI"), "TRC", "Copie 3.5", Inputs());
        var duplicate = Format.Build(Context(), Format.Model(origin, extras).Document, "DUP", "Double", Inputs());

        Assert.All(new[] { opened, reduced, duplicate }, built =>
        {
            var again = Opened(built);
            var (map, set) = (again.SubMapOf(StepOf(again, "Signer").Id)!.Id, StepOf(again, "Poser la cale"));
            var (lane, link, summary) = (Assert.Single(again.LanesOf(map)), Assert.Single(again.FlowsOf(map)), again.SummaryOf(map)!);
            Assert.Equal([("Salle de référence", "Reference room"), ("Poser la cale", "Set the block"), ("Fiche", "Card"), ("La cale, puis l’écart.", "The block, then the gap.")],
            [
                (lane.Name, In(again, TranslationObject.Lane, lane.Id, TranslationField.Name, "en")), (set.Label, In(again, TranslationObject.Step, set.Id, TranslationField.Label, "en")),
                (link.Label!, In(again, TranslationObject.Flow, link.Id, TranslationField.Label, "en")), (summary.Text, In(again, TranslationObject.Summary, map, TranslationField.Label, "en")),
            ]);
            Assert.Equal([("fr", "Ici, la cale est posée."), ("en", "Here the block is set.")], built.Comments.Where(line => line.StepId == set.Id).Select(line => (line.Language, line.Text)));
            Assert.Equal([("fr", "De la main à la main."), ("en", "By hand.")], built.FlowComments.Where(line => line.FlowId == link.Id).Select(line => (line.Language, line.Text)));
            // No French words: the step keeps its own, as every text of the file does.
            Assert.Empty(TranslationRules.Of(again, TranslationObject.Step, StepOf(again, "Read the gap").Id));
        });
        // The rules say each of their languages; the map never carries a translation into the language of the file.
        Assert.DoesNotContain("\"fr\":", JsonNode.Parse(text)!["map"]!.ToJsonString(), StringComparison.Ordinal);
    }

    /// <summary>
    /// A proposal of the assistant answers in the words it read, which are those written: the step of origin is found by
    /// its English label (ADR 082), and what the proposal does not give of it follows. Read in French, the origin would
    /// have no step of that label, and the Japanese words would be left behind. The step found takes its French words, the
    /// project opened being French, and its English ones stay beside them (`PmapCarryLanguageTests`).
    /// </summary>
    [Fact]
    public void A_proposal_opened_as_a_project_finds_a_step_of_another_language_by_the_words_the_assistant_read()
    {
        var origin = Project();
        Format.Detail(Context(), origin, Format.ReadInsertion(EnglishStructure, Languages, "ACI").Document, StepOf(origin, "Signer").Id, Languages, withSheets: true);
        var step = StepOf(origin, "Set the block");
        TranslationRules.WriteManual(origin, Context(), TranslationObject.Step, step.Id, new Dictionary<string, string?> { ["ja"] = "ブロックを置く" },
            new LanguageSettings(["fr", "en", "ja"], "fr", new Dictionary<string, string> { ["fr"] = "Acteur 1", ["en"] = "Actor 1", ["ja"] = "担当 1" }));
        var read = JsonNode.Parse(Written(Format.OutlineMap(origin, step.MapId, _ => Facilitator, null).Document))!;
        var answered = read["map"]!["steps"]!.AsArray().Single(found => found!["label"]!.GetValue<string>() == "Set the block")!;
        answered.AsObject().Remove("translations");

        var carried = Format.Carry(Format.Read(read.ToJsonString(), Languages, "ACI"), origin, step.MapId, _ => Facilitator, NoExtras);

        var kept = JsonNode.Parse(Written(carried))!["map"]!["steps"]!.AsArray().Single(found => found!["id"]!.GetValue<string>() == step.Code)!;
        Assert.Equal("Poser la cale", kept["label"]!.GetValue<string>());
        Assert.Equal([("en", "Set the block"), ("ja", "ブロックを置く")], kept["translations"]!.AsObject().Select(pair => (pair.Key, pair.Value!.GetValue<string>())).Order());
    }

    /// <summary>An English process whose lane, first step and flow have their French words; its second step has none.</summary>
    private const string EnglishStructure = """
        {
          "format": "topogenia", "version": "1.7",
          "project": { "name": "Calibration", "language": "en", "translations": { "fr": "Étalonnage" } },
          "map": {
            "summary": { "text": "The block, then the gap.", "translations": { "fr": "La cale, puis l’écart." } },
            "lanes": [ { "id": "l1", "name": "Reference room", "translations": { "fr": "Salle de référence" } } ],
            "steps": [ { "id": "s1", "lane": "l1", "label": "Set the block", "column": 0, "translations": { "fr": "Poser la cale" } }, { "id": "s2", "lane": "l1", "label": "Read the gap", "column": 1 } ],
            "flows": [ { "source": "s1", "target": "s2", "label": "Card", "translations": { "fr": "Fiche" } } ]
          }
        }
        """;

    /// <summary>The two lines of a comment of presentation, its English original and its French translation.</summary>
    private static CommentLine[] Said(Guid subject, string english, string french) =>
        [new(subject, english, "en", CommentSource.Manual, 1, At, Guid.Empty), new(subject, french, "fr", CommentSource.Manual, 1, At, Guid.Empty)];

    /// <summary>
    /// The copies given to the assistant say the language of the project and carry no translation: a text of another
    /// language (a detail inserted from an English file into a French project) is given by its French translation, on the
    /// sheet as on its document and its pain point, and nothing is written beside it.
    /// </summary>
    [Fact]
    public void The_copies_given_to_the_assistant_hold_their_texts_in_the_language_they_say()
    {
        var target = WithEnglishDetail(out var extract);
        var detail = target.SubMapOf(StepOf(target, "Signer").Id)!.Id;

        var texts = new[] { Written(Format.Outline(target, _ => Facilitator, null).Document), Written(Format.OutlineMap(target, detail, _ => Facilitator, null).Document) };

        Assert.All(texts, text =>
        {
            Assert.Equal("fr", JsonNode.Parse(text)!["project"]!["language"]!.GetValue<string>());
            foreach (var french in new[] { "Get the figures.", "The accountant", "Check, first", "Trial balance", "The balance comes late.", "Extract earlier." })
                Assert.Contains(french, text, StringComparison.Ordinal);
            foreach (var english in new[] { "Sortir les chiffres.", "Le comptable", "La balance arrive tard.", "_translations" })
                Assert.DoesNotContain(english, text, StringComparison.Ordinal);
        });
        Assert.Equal("en", extract.SourceLanguage);
    }

    /// <summary>
    /// The practice `notes` sorts the notes of a sheet in the language they were typed in (ADR 143): the sheet of the step
    /// aimed keeps its own words in the map open, the sheets of the others are given in the language of the file.
    /// </summary>
    [Fact]
    public void The_sheet_whose_notes_are_to_be_sorted_keeps_its_own_words_in_the_map_open()
    {
        var target = WithEnglishDetail(out var extract);
        var detail = target.SubMapOf(StepOf(target, "Signer").Id)!.Id;

        var aimed = Written(Format.OutlineMap(target, detail, _ => Facilitator, extract.StepId).Document);
        var beside = Written(Format.OutlineMap(target, detail, _ => Facilitator, StepOf(target, "Signer").Id).Document);

        Assert.Contains("Le premier jour ouvré.", aimed, StringComparison.Ordinal);
        Assert.DoesNotContain("The first working day.", aimed, StringComparison.Ordinal);
        Assert.Contains("The first working day.", beside, StringComparison.Ordinal);
        Assert.DoesNotContain("Le premier jour ouvré.", beside, StringComparison.Ordinal);
    }

    /// <summary>
    /// The French project of the tests with, under its step « Signer », the detail of a file that declares English; what
    /// that file holds under "fr" are its French translations (the texts of the sample, swapped). The sheet of its step
    /// « Extraire » is given back, English.
    /// </summary>
    private static ProjectWorkspace WithEnglishDetail(out StepSheet extract)
    {
        var target = Project();
        var english = PmapNotesRoundTripTests.Complete().Replace("\"language\": \"fr\"", "\"language\": \"en\"", StringComparison.Ordinal)
            .Replace("{ \"en\": ", "{ \"fr\": ", StringComparison.Ordinal);
        Format.Detail(Context(), target, Format.ReadInsertion(english, Languages, "ACI").Document, StepOf(target, "Signer").Id, Languages, withSheets: true);
        extract = target.All<StepSheet>().Single(sheet => sheet.StepId == StepOf(target, "Extraire").Id);
        return target;
    }
}
