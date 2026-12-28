// PmapFileLanguageTests.cs
// A .pmap has one language, the one of its project (3.6, lot 13 task 13.20, review of the critical path M1 and M2): a text of another language gives its place to its translation into the language of the file and becomes a translation, so that a copy, a duplication and an opening lose no text; and the copy counts the witnesses « to review » its file does not carry.

using System.Text.Json;
using System.Text.Json.Nodes;
using Topogenia.Application.Ports;
using Topogenia.Domain.Model;
using Topogenia.Domain.Sheets;
using Topogenia.Domain.Structure;
using Topogenia.Domain.Translations;
using Topogenia.Domain.Values;
using Topogenia.Domain.Workspace;
using Topogenia.Interchange.Pmap;
using Topogenia.Interchange.Schemas;
using Topogenia.Interchange.Tests.Support;
using static Topogenia.Interchange.Tests.Pmap.PmapBuildTests;
using static Topogenia.Interchange.Tests.Pmap.PmapReaderTests;
using static Topogenia.Interchange.Tests.Pmap.PmapRulesCopyTests;

namespace Topogenia.Interchange.Tests.Pmap;

public sealed class PmapFileLanguageTests
{
    private static readonly DateTime At = new(2026, 12, 23, 9, 0, 0, DateTimeKind.Utc);

    private static readonly SheetViewer Facilitator = new(true, true);

    private static readonly SheetViewer Reader = new(false, false);

    private static readonly PmapFiles Format = new();

    private static readonly PmapExtras NoExtras = new([], []);

    private static ProjectWorkspace Opened(PmapProjectBuild built) =>
        new(built.Project.Id, [built.Project, .. built.Changes.Changes.Select(change => change.After!)]);

    private static string? In(ProjectWorkspace workspace, TranslationObject type, Guid id, TranslationField field, string language) =>
        TranslationRules.Of(workspace, type, id, field).TryGetValue(language, out var found) ? found.Text : null;

    private static MapNote English(ProjectWorkspace workspace, int rank, string text, string? french)
    {
        var context = Context();
        var note = new MapNote(context.NewId(), workspace.ProjectId, workspace.RootMap.Id, null, null, text, "en", null, null, rank, false, null,
            context.Now, context.ActorId, null, null, null, null, 1);
        workspace.Put(note);
        if (french is not null)
            TranslationRules.WriteManual(workspace, context, TranslationObject.Note, note.Id, TranslationField.Text, new Dictionary<string, string?> { ["fr"] = french }, Languages);
        return note;
    }

    /// <summary>
    /// M1, the duplication: a note written in English in a French project (it came with a detail inserted from an English
    /// file) and translated into French. Before the correction the duplicate held the English text as a French one and the
    /// French text was gone. Now the French text is the note, and the English one its translation.
    /// </summary>
    [Fact]
    public void A_duplication_and_a_copy_keep_both_texts_of_a_note_written_in_another_language_than_the_project()
    {
        var origin = Project();
        English(origin, 0, "English note", "Note française");
        English(origin, 1, "Only English", null);

        var duplicate = Opened(Format.Build(Context(), Format.Model(origin, NoExtras).Document, "DUP", "Double", Inputs()));
        var text = Format.Write(Format.Outline(origin, _ => Facilitator, NoExtras).Document, "Test", At);
        var opened = Opened(Format.Build(Context(), Format.Read(text, Languages, "ACI"), "COP", "Copie", Inputs()));

        Assert.All(new[] { duplicate, opened }, project =>
        {
            var notes = NoteAnchors.NotesOf(project, NoteAnchor.Header(project.RootMap.Id));
            Assert.Equal([("Note française", "fr"), ("Only English", "fr")], notes.Select(note => (note.Text, note.SourceLanguage)));
            Assert.Equal("English note", In(project, TranslationObject.Note, notes[0].Id, TranslationField.Text, "en"));
            Assert.Null(In(project, TranslationObject.Note, notes[0].Id, TranslationField.Text, "fr"));
            Assert.Empty(TranslationRules.Of(project, TranslationObject.Note, notes[1].Id, TranslationField.Text));
        });
        // The file never carries a translation into its own language.
        var written = JsonNode.Parse(text)!;
        Assert.Equal("fr", written["project"]!["language"]!.GetValue<string>());
        Assert.Equal("{\"en\":\"English note\"}", written["map"]!["notes"]![0]!["translations"]!.ToJsonString(new JsonSerializerOptions { Encoder = System.Text.Encodings.Web.JavaScriptEncoder.UnsafeRelaxedJsonEscaping }));
    }

    /// <summary>
    /// M1, the whole chain: an English file 1.7 with French translations inserted under a step of a French project, then
    /// the project copied and opened again. Notes, sheet, lines, document, pain point and action: the French text is the
    /// text of the new project, the English one its translation; nothing is lost, nothing is refused. The tool is named in
    /// the language of the project from the insertion on, its own name its translation: the decision of 24/12/2026 (ADR 163,
    /// point 5) replaces the third case of M1, where the translation of its name was ignored.
    /// </summary>
    [Fact]
    public void A_detail_inserted_from_a_file_of_another_language_is_copied_and_opened_again_without_losing_a_text()
    {
        var target = Project();
        var host = StepOf(target, "Signer");
        // The file declares English; what it holds under "fr" are its French translations (the texts of the sample, swapped).
        var english = PmapNotesRoundTripTests.Complete().Replace("\"language\": \"fr\"", "\"language\": \"en\"", StringComparison.Ordinal)
            .Replace("{ \"en\": ", "{ \"fr\": ", StringComparison.Ordinal);
        Format.Detail(Context(), target, Format.ReadInsertion(english, Languages, "ACI").Document, host.Id, Languages, withSheets: true);
        var tool = Assert.Single(target.All<ProjectTool>());
        Assert.Equal(("Spreadsheet", "Tableur"), (tool.Name, Assert.Single(TranslationRules.Of(target, TranslationObject.Tool, tool.Id, TranslationField.Name)).Value.Text));

        var text = Format.Write(Format.Outline(target, _ => Facilitator, NoExtras).Document, "Test", At);
        var opened = Opened(Format.Build(Context(), Format.Read(text, Languages, "ACI"), "COP", "Copie", Inputs()));

        Assert.Empty(new SchemaValidator(JsonDocument.Parse(File.ReadAllText(Path.Combine(RepositoryRoot.Path, "schemas", PublishedSchemas.PmapFile))).RootElement)
            .Validate(JsonDocument.Parse(text).RootElement));
        var extract = StepOf(opened, "Extraire");
        var note = opened.NotesOfStep(extract.Id).Single(found => found.NeedsReview);
        Assert.Equal(("Unknown ink", "fr", "Encre inconnue"), (note.Text, note.SourceLanguage, In(opened, TranslationObject.Note, note.Id, TranslationField.Text, "en")));
        var sheet = opened.All<StepSheet>().Single(found => found.StepId == extract.Id);
        Assert.Equal(("The accountant", "Get the figures.", "The first working day."), (sheet.Actor, sheet.Purpose, sheet.FreeText));
        Assert.Equal(("Le comptable", "Sortir les chiffres.", "Le premier jour ouvré."), (In(opened, TranslationObject.Sheet, sheet.Id, TranslationField.Actor, "en"),
            In(opened, TranslationObject.Sheet, sheet.Id, TranslationField.Purpose, "en"), In(opened, TranslationObject.Sheet, sheet.Id, TranslationField.FreeText, "en")));
        var operations = SheetQueries.OperationsOf(opened, sheet.Id);
        Assert.Equal([("Check, first", "Contrôler"), ("Check, second", "Contrôler")],
            operations.Select(operation => (operation.Text, In(opened, TranslationObject.Operation, operation.Id, TranslationField.Text, "en")!)));
        var document = opened.All<Document>().Single();
        Assert.Equal(("Trial balance", "Balance"), (document.Name, In(opened, TranslationObject.Document, document.Id, TranslationField.Name, "en")));
        var pain = opened.All<PainPoint>().Single();
        Assert.Equal(("The balance comes late.", "La balance arrive tard.", "Extract earlier.", "Avancer l'extraction."), (pain.Description,
            In(opened, TranslationObject.PainPoint, pain.Id, TranslationField.Description, "en"), pain.Action, In(opened, TranslationObject.PainPoint, pain.Id, TranslationField.Action, "en")));
        Assert.DoesNotContain(opened.All<Translation>(), translation => translation.Language == "fr"
            && translation.ObjectType is TranslationObject.Note or TranslationObject.Sheet or TranslationObject.Operation or TranslationObject.Document or TranslationObject.PainPoint);
    }

    /// <summary>
    /// M1, the reader after a change of the language of origin (task 13.14): the validated version of a sheet is French,
    /// translated into English, and the project is now English. The reader's copy carries the English text as the text
    /// and the French one as its translation: opened again, it is the sheet the reader saw.
    /// </summary>
    [Fact]
    public void The_copy_of_a_reader_gives_a_validated_version_of_another_language_in_the_language_of_the_project()
    {
        var origin = Project();
        var context = Context();
        var step = StepOf(origin, "Comparer les devis");
        var sheet = origin.All<StepSheet>().Single(found => found.StepId == step.Id);
        TranslationRules.WriteManual(origin, context, TranslationObject.Sheet, sheet.Id, TranslationField.Purpose, new Dictionary<string, string?> { ["en"] = "Compare the quotes." }, Languages);
        SheetWorkflow.Validate(origin, context, step.Id);
        origin.Put(origin.Project with { SourceLanguage = "en" });

        var text = Format.Write(Format.Outline(origin, _ => Reader, NoExtras).Document, "Test", At);

        var written = JsonNode.Parse(text)!["map"]!["steps"]!.AsArray().Single(found => found!["label"]!.GetValue<string>() == "Comparer les devis")!["sheet"]!;
        Assert.Equal(("en", "Compare the quotes.", "Le but de Comparer les devis."), (JsonNode.Parse(text)!["project"]!["language"]!.GetValue<string>(),
            written["purpose"]!.GetValue<string>(), written["purpose_translations"]!["fr"]!.GetValue<string>()));
        Assert.Null(written["purpose_translations"]!["en"]);
        var opened = Opened(Format.Build(Context(), Format.Read(text, Languages, "ACI"), "COP", "Copie", Inputs()));
        var again = opened.All<StepSheet>().Single(found => found.StepId == StepOf(opened, "Comparer les devis").Id);
        Assert.Equal(("Compare the quotes.", "Le but de Comparer les devis."), (again.Purpose, In(opened, TranslationObject.Sheet, again.Id, TranslationField.Purpose, "fr")));
    }

    /// <summary>
    /// M2: the file carries the text of a translation alone. The copy counts the translations it writes that bore the
    /// witness « to review », those of the 3.5 (a label) and those of the 3.6 (a note) apart, so that a copy
    /// « compatible 3.5 », which leaves the second ones out, counts the first ones only.
    /// </summary>
    [Fact]
    public void A_copy_counts_the_witnesses_to_review_of_the_translations_it_writes()
    {
        var origin = Project();
        var context = Context();
        var step = StepOf(origin, "Saisir la demande");
        var note = English(origin, 0, "English note", "Note française");
        TranslationRules.WriteManual(origin, context, TranslationObject.Step, step.Id, new Dictionary<string, string?> { ["en"] = "Enter the request" }, Languages);
        Assert.Equal((0, 0), (Format.Outline(origin, _ => Facilitator, NoExtras).StaleMarks, Format.Outline(origin, _ => Facilitator, NoExtras).StaleMarksOfAdditions));
        foreach (var translation in origin.All<Translation>().Where(found => found.ObjectId == step.Id || found.ObjectId == note.Id).ToList())
            origin.Put(translation with { Stale = true });

        var whole = Format.Outline(origin, _ => Facilitator, NoExtras);
        var duplication = Format.Model(origin, NoExtras);
        var assistant = Format.Outline(origin, _ => Facilitator, null);

        Assert.Equal((2, 1), (whole.StaleMarks, whole.StaleMarksOfAdditions));
        Assert.Equal((2, 1), (duplication.StaleMarks, duplication.StaleMarksOfAdditions));
        // A copy without the additions writes the label alone, and counts its witness alone.
        Assert.Equal((1, 0), (assistant.StaleMarks, assistant.StaleMarksOfAdditions));
        // Opened again, each is a confirmed translation: this is what the count announces.
        var opened = Opened(Format.Build(Context(), Format.Read(Format.Write(whole.Document, "Test", At), Languages, "ACI"), "COP", "Copie", Inputs()));
        Assert.DoesNotContain(opened.All<Translation>(), translation => translation.Stale);
    }

    /// <summary>The schema of the 1.7 refuses what the reader refuses of the additions: a tag in a text, an offset of one axis, an attachment.</summary>
    [Theory]
    [InlineData("\"text\": \"Encre inconnue\"", "\"text\": \"<script>alert(1)</script>\"")]
    [InlineData("\"name\": \"Tableur\", \"translations\"", "\"name\": \"<b>Tableur</b>\", \"translations\"")]
    [InlineData("\"offset\": { \"x\": -30, \"y\": 45 }", "\"offset\": { \"x\": -30 }")]
    [InlineData("\"lanes\": [", "\"attachments\": [], \"lanes\": [")]
    [InlineData("\"needs_review\": true, \"offset\"", "\"needs_review\": \"yes\", \"offset\"")]
    public void The_schema_of_the_1_7_and_the_reader_refuse_the_same_faults_of_the_additions(string found, string replaced)
    {
        var complete = PmapNotesRoundTripTests.Complete();
        Assert.Contains(found, complete, StringComparison.Ordinal);
        var faulty = complete.Replace(found, replaced, StringComparison.Ordinal);
        var schema = new SchemaValidator(JsonDocument.Parse(File.ReadAllText(Path.Combine(RepositoryRoot.Path, "schemas", PublishedSchemas.PmapFile))).RootElement);

        Assert.NotEmpty(schema.Validate(JsonDocument.Parse(faulty).RootElement));
        Assert.NotEmpty(Faults(faulty));
    }

    /// <summary>
    /// A project with sheets and lines but none of the additions is written as the 3.5 wrote it, the identifiers of its
    /// lines left out.
    /// </summary>
    [Fact]
    public void A_project_with_lines_and_no_addition_writes_no_identifier_of_line()
    {
        var (_, plain) = Build(Read(Sample("cloture-mensuelle.pmap")));

        var text = Format.Write(Format.Outline(plain, _ => Facilitator, NoExtras).Document, "Test", At);

        Assert.NotEqual("1.7", JsonNode.Parse(text)!["version"]!.GetValue<string>());
        var lines = JsonNode.Parse(text)!["map"]!["steps"]!.AsArray().Where(step => step!["sheet"]?["procedure"] is not null)
            .SelectMany(step => step!["sheet"]!["procedure"]!.AsArray()).ToList();
        Assert.NotEmpty(lines);
        Assert.All(lines, line => Assert.Null(line!["id"]));
    }

    /// <summary>
    /// The second review, M-PMAP-4: a detail prepared with notes on its header and no step yet. The reader, the build,
    /// the copy and the duplication keep it with its notes; a copy « compatible 3.5 » counts the notes it leaves and
    /// writes no empty detail.
    /// </summary>
    [Fact]
    public void A_detail_without_a_step_that_holds_notes_is_read_copied_and_duplicated_with_its_notes()
    {
        const string Prepared = """
            {
              "format": "topogenia", "version": "1.7",
              "project": { "code": "DET", "name": "Détail préparé", "language": "fr" },
              "map": {
                "lanes": [ { "id": "c1", "name": "Acheteur" } ],
                "steps": [
                  { "id": "e1", "lane": "c1", "label": "Commander", "column": 0,
                    "sub_map": { "lanes": [ { "id": "d1", "name": "Acheteur" } ], "steps": [], "flows": [],
                      "notes": [ { "text": "À détailler avec Camille", "needs_review": true }, { "text": "Voir le contrat" } ] } }
                ],
                "flows": []
              }
            }
            """;
        var (_, first) = Build(Read(Prepared));
        string[] Notes(ProjectWorkspace workspace) => workspace.SubMapOf(StepOf(workspace, "Commander").Id) is { } detail
            ? [.. NoteAnchors.NotesOf(workspace, NoteAnchor.Header(detail.Id)).Select(note => note.Text)] : ["aucun détail"];
        string[] expected = ["À détailler avec Camille", "Voir le contrat"];
        Assert.Equal(expected, Notes(first));

        var whole = Format.Outline(first, _ => Facilitator, NoExtras);
        var text = Format.Write(whole.Document, "Test", At);
        var compatible = Format.Compatible(whole.Document);
        var reduced = Format.Write(compatible.Document, "Test", At);

        Assert.Equal(expected, Notes(Opened(Format.Build(Context(), Format.Read(text, Languages, "ACI"), "COP", "Copie", Inputs()))));
        Assert.Equal(expected, Notes(Opened(Format.Build(Context(), Format.Model(first, NoExtras).Document, "DUP", "Double", Inputs()))));
        Assert.Empty(new SchemaValidator(JsonDocument.Parse(File.ReadAllText(Path.Combine(RepositoryRoot.Path, "schemas", PublishedSchemas.PmapFile))).RootElement)
            .Validate(JsonDocument.Parse(text).RootElement));
        Assert.Equal(new PmapAdditionsLeft(2, 0, 0), compatible.Left);
        Assert.DoesNotContain("sub_map", reduced, StringComparison.Ordinal);
        Assert.DoesNotContain(Read(reduced).Map.Steps, step => step.SubMap is not null);
    }

    [Fact]
    public void A_proposal_opened_as_a_project_keeps_the_names_of_tools_of_its_origin_and_takes_those_it_brings()
    {
        IReadOnlyDictionary<string, string> Of(string language, string text) => new Dictionary<string, string> { [language] = text };
        var origin = new PmapProject(null, "Origine", "fr", null, new Dictionary<string, string>())
        {
            ToolTranslations = [new PmapToolName("Tableur", new Dictionary<string, string> { ["en"] = "Spreadsheet", ["ja"] = "表計算" })],
        };
        var proposal = origin with { ToolTranslations = [new PmapToolName("TABLEUR", Of("en", "Sheet")), new PmapToolName("Messagerie", Of("en", "Mail"))] };
        var map = new PmapMap([new PmapLane("c1", "Acheteur", "person", null, new Dictionary<string, string>())], [], []);

        var carried = PmapCarry.Of(new PmapDocument(proposal, map, []), new PmapDocument(origin, map, []));

        Assert.Equal(["Tableur", "Messagerie"], carried.Project.ToolTranslations.Select(tool => tool.Name));
        Assert.Equal(("Sheet", "表計算"), (carried.Project.ToolTranslations[0].Translations["en"], carried.Project.ToolTranslations[0].Translations["ja"]));
        Assert.Equal("Mail", carried.Project.ToolTranslations[1].Translations["en"]);
    }
}
