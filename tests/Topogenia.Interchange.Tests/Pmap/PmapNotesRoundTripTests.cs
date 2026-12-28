// PmapNotesRoundTripTests.cs
// The additions of the .pmap 1.7 through the real chain (3.6, lot 13 task 13.20): a duplication keeps the notes, their translations and the marks « to check »; a file 1.7 written, read and built again loses nothing; a project without any addition is still written as the 3.5 wrote it.

using System.Globalization;
using System.Text;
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

public sealed class PmapNotesRoundTripTests
{
    private static readonly DateTime At = new(2026, 12, 23, 9, 0, 0, DateTimeKind.Utc);

    private static readonly SheetViewer Facilitator = new(true, true);

    private static readonly PmapFiles Format = new();

    private static readonly PmapExtras NoExtras = new([], []);

    private static ProjectWorkspace Opened(PmapProjectBuild built) =>
        new(built.Project.Id, [built.Project, .. built.Changes.Changes.Select(change => change.After!)]);

    private static MapNote Note(ProjectWorkspace workspace, NoteAnchor anchor, int rank, string text, NoteInkColor? color = null, bool mark = false,
        (int X, int Y)? offset = null, string? english = null)
    {
        var context = Context();
        var note = new MapNote(context.NewId(), workspace.ProjectId, anchor.MapId, anchor.StepId, anchor.FlowId, text, "fr", offset?.X, offset?.Y, rank, mark, color,
            context.Now, context.ActorId, null, null, null, null, 1);
        workspace.Put(note);
        if (english is not null)
            TranslationRules.WriteManual(workspace, context, TranslationObject.Note, note.Id, TranslationField.Text, new Dictionary<string, string?> { ["en"] = english }, Languages);
        return note;
    }

    /// <summary>
    /// The project of the copies with what the 3.6 adds outside the sheets: notes of the header of the root map and of the
    /// detailed map, of a step and of a flow, two of the same text on one anchor, colours, marks, offsets, translations; the
    /// mark « to check » on a lane, a step and a flow; a description of the project and its translation.
    /// </summary>
    private static ProjectWorkspace Origin()
    {
        var workspace = Project();
        var context = Context();
        workspace.Put(workspace.Project with { Description = "Le circuit des achats." });
        TranslationRules.WriteManual(workspace, context, TranslationObject.Project, workspace.ProjectId, TranslationField.Description,
            new Dictionary<string, string?> { ["en"] = "The purchasing circuit." }, Languages);
        var root = workspace.RootMap;
        var first = StepOf(workspace, "Saisir la demande");
        var second = StepOf(workspace, "Comparer les devis");
        var signed = StepOf(workspace, "Signer");
        var flow = workspace.FlowsOf(root.Id).Single(link => link.SourceStepId == first.Id);
        Note(workspace, NoteAnchor.Header(root.Id), 0, "Légende : rouge = urgent", NoteInkColor.Red, english: "Legend: red = urgent");
        Note(workspace, NoteAnchor.Header(root.Id), 1, "Mot raturé, illisible", mark: true);
        Note(workspace, NoteAnchor.OnStep(first.Id), 0, "À revoir avec Camille", NoteInkColor.Blue, mark: true, offset: (120, -80), english: "To review with Camille");
        Note(workspace, NoteAnchor.OnStep(first.Id), 1, "Même texte");
        Note(workspace, NoteAnchor.OnStep(first.Id), 2, "Même texte", NoteInkColor.Other, offset: (-600, 600));
        Note(workspace, NoteAnchor.OnFlow(flow.Id), 0, "Deux jours d'attente", NoteInkColor.Green, offset: (0, 40), english: "Two days of waiting");
        Note(workspace, NoteAnchor.Header(workspace.SubMapOf(StepOf(workspace, "Commander").Id)!.Id), 0, "Note du détail", english: "Note of the detail");
        Note(workspace, NoteAnchor.OnStep(signed.Id), 0, "Signature à deux", NoteInkColor.Purple, offset: (10, 10));
        workspace.Put(workspace.LanesOf(root.Id)[1] with { NeedsReview = true });
        workspace.Put(second with { NeedsReview = true });
        workspace.Put(flow with { NeedsReview = true });
        return workspace;
    }

    /// <summary>
    /// Everything the 3.6 adds outside the sheets, as lines a person would read: each map by its depth and the label of the
    /// step it details, its notes in their order with their colour, mark, offset, rank, language and translations, and the
    /// marks of its lanes, steps and flows. No identifier: two projects that say the same thing give the same lines.
    /// </summary>
    private static List<string> Additions(ProjectWorkspace workspace)
    {
        var lines = new List<string>
        {
            "description " + workspace.Project.Description + Translated(workspace, TranslationObject.Project, workspace.ProjectId, TranslationField.Description),
        };
        Walk(workspace.RootMap.Id, "racine");
        return lines;

        void Walk(Guid mapId, string place)
        {
            lines.AddRange(NoteAnchors.NotesOf(workspace, NoteAnchor.Header(mapId)).Select(note => $"{place} en-tête : {Said(workspace, note)}"));
            lines.AddRange(workspace.LanesOf(mapId).Where(lane => lane.NeedsReview).Select(lane => $"{place} couloir à vérifier : {lane.Name}"));
            var steps = workspace.StepsOf(mapId).ToDictionary(step => step.Id);
            foreach (var step in steps.Values.OrderBy(step => step.Label, StringComparer.Ordinal))
            {
                if (step.NeedsReview)
                    lines.Add($"{place} étape à vérifier : {step.Label}");
                lines.AddRange(NoteAnchors.NotesOf(workspace, NoteAnchor.OnStep(step.Id)).Select(note => $"{place} étape {step.Label} : {Said(workspace, note)}"));
            }
            foreach (var flow in workspace.FlowsOf(mapId).OrderBy(flow => steps[flow.SourceStepId].Label + ">" + steps[flow.TargetStepId].Label, StringComparer.Ordinal))
            {
                var name = steps[flow.SourceStepId].Label + " > " + steps[flow.TargetStepId].Label;
                if (flow.NeedsReview)
                    lines.Add($"{place} flux à vérifier : {name}");
                lines.AddRange(NoteAnchors.NotesOf(workspace, NoteAnchor.OnFlow(flow.Id)).Select(note => $"{place} flux {name} : {Said(workspace, note)}"));
            }
            foreach (var step in steps.Values.OrderBy(step => step.Label, StringComparer.Ordinal))
            {
                if (workspace.SubMapOf(step.Id) is { } sub)
                    Walk(sub.Id, place + " / " + step.Label);
            }
        }
    }

    private static string Said(ProjectWorkspace workspace, MapNote note) => string.Create(CultureInfo.InvariantCulture,
        $"[{note.SortOrder}] {note.Text} ({note.SourceLanguage}, {note.InkColor?.ToString() ?? "sans couleur"}, {(note.NeedsReview ? "à vérifier" : "vue")}, {note.OffsetX};{note.OffsetY}){Translated(workspace, TranslationObject.Note, note.Id, TranslationField.Text)}");

    private static string Translated(ProjectWorkspace workspace, TranslationObject type, Guid id, TranslationField field) =>
        string.Concat(TranslationRules.Of(workspace, type, id, field).OrderBy(pair => pair.Key, StringComparer.Ordinal)
            .Select(pair => $" | {pair.Key} = {pair.Value.Text} ({pair.Value.Source})"));

    [Fact]
    public void A_duplication_keeps_the_notes_their_translations_and_the_marks_and_takes_neither_sheet_nor_attachment()
    {
        var origin = Origin();
        var expected = Additions(origin);

        var duplicate = Opened(Format.Build(Context(), Format.Model(origin, NoExtras).Document, "DUP", "Double", Inputs()));

        // What the origin says is not empty by accident: eight notes, three marks, four translations of notes.
        Assert.Equal(8, expected.Count(line => line.Contains(" : [", StringComparison.Ordinal)));
        Assert.Equal(3, expected.Count(line => line.Contains("à vérifier : ", StringComparison.Ordinal)));
        Assert.Equal(5, expected.Sum(line => line.Split(" | en = ").Length - 1));
        Assert.Equal(expected, Additions(duplicate));
        Assert.Equal(8, duplicate.All<MapNote>().Count());
        Assert.All(duplicate.All<MapNote>(), note => Assert.Equal((duplicate.ProjectId, Creator, 1), (note.ProjectId, note.CreatedBy, note.Version)));
        // No identifier of the origin is kept: every note of the duplicate is a new record.
        Assert.Empty(duplicate.All<MapNote>().Select(note => note.Id).Intersect(origin.All<MapNote>().Select(note => note.Id)));
        // A duplication stays what it was (AR-10): no sheet, no attachment.
        Assert.Empty(duplicate.All<StepSheet>());
        Assert.Empty(duplicate.All<MapAttachment>());
    }

    [Fact]
    public void A_duplication_leaves_the_notes_in_the_trash_behind()
    {
        var origin = Origin();
        var trashed = origin.All<MapNote>().Single(note => note.Text == "Mot raturé, illisible");
        origin.Put(trashed with { DeletedAt = At, DeletionBatchId = Guid.NewGuid() });

        var duplicate = Opened(Format.Build(Context(), Format.Model(origin, NoExtras).Document, "DUP", "Double", Inputs()));

        Assert.Equal(7, duplicate.All<MapNote>().Count());
        Assert.DoesNotContain(duplicate.All<MapNote>(), note => note.Text == trashed.Text);
    }

    [Fact]
    public void A_whole_copy_written_and_opened_again_keeps_the_notes_the_marks_and_their_translations()
    {
        var origin = Origin();

        var text = Format.Write(Format.Outline(origin, _ => Facilitator, NoExtras).Document, "Test", At);
        var opened = Opened(Format.Build(Context(), Format.Read(text, Languages, "ACI"), "COP", "Copie", Inputs()));

        Assert.Equal("1.7", JsonNode.Parse(text)!["version"]!.GetValue<string>());
        Assert.Equal(Additions(origin), Additions(opened));
        // The copy of a map alone carries its notes too, and those of the maps below it.
        var branch = Format.Write(Format.OutlineBranch(origin, origin.RootMap.Id, _ => Facilitator, NoExtras).Document, "Test", At);
        Assert.Equal(Additions(origin).Skip(1), Additions(Opened(Format.Build(Context(), Format.Read(branch, Languages, "ACI"), "BRA", "Branche", Inputs()))).Skip(1));
    }

    /// <summary>
    /// What the assistant receives carries no addition. The view in BPMN 2.0 and the project as PDF do: the notes are
    /// drawn there and the sheets shown translated (cadrage 5, « Sortir »), so their copy carries what the map shows.
    /// </summary>
    [Fact]
    public void The_copies_given_to_the_assistant_carry_no_addition_and_those_of_the_views_carry_them()
    {
        var origin = Origin();

        var assistant = new[]
        {
            Format.Write(Format.Outline(origin, _ => Facilitator, null).Document, "Test", At),
            Format.Write(Format.OutlineMap(origin, origin.RootMap.Id, _ => Facilitator, null).Document, "Test", At),
        };
        var view = Format.Write(Format.OutlineView(origin, origin.RootMap.Id, _ => Facilitator).Document, "Test", At);
        var print = Format.Write(Format.OutlinePrint(origin, origin.RootMap.Id, _ => Facilitator).Document, "Test", At);

        Assert.All(assistant, text =>
        {
            Assert.NotEqual("1.7", JsonNode.Parse(text)!["version"]!.GetValue<string>());
            Assert.DoesNotContain("\"notes\"", text, StringComparison.Ordinal);
            Assert.DoesNotContain("needs_review", text, StringComparison.Ordinal);
        });
        Assert.All(new[] { view, print }, text =>
        {
            Assert.Equal("1.7", JsonNode.Parse(text)!["version"]!.GetValue<string>());
            Assert.Contains("À revoir avec Camille", text, StringComparison.Ordinal);
            Assert.Contains("To review with Camille", text, StringComparison.Ordinal);
            Assert.Contains("needs_review", text, StringComparison.Ordinal);
        });
        // The view is the map alone, the print its whole branch: the notes of the detail are in the print only.
        var printed = Opened(Format.Build(Context(), Format.Read(print, Languages, "ACI"), "IMP", "Impression", Inputs()));
        Assert.Equal(Additions(origin).Skip(1), Additions(printed).Skip(1));
        Assert.True(Additions(Opened(Format.Build(Context(), Format.Read(view, Languages, "ACI"), "VUE", "Vue", Inputs()))).Count < Additions(origin).Count);
    }

    [Fact]
    public void A_project_without_any_addition_is_written_as_the_3_5_wrote_it()
    {
        var plain = Project();

        var text = Format.Write(Format.Outline(plain, _ => Facilitator, NoExtras).Document, "Test", At);
        var duplicate = Format.Write(Format.Model(plain, NoExtras).Document, "Test", At);

        Assert.Equal("1.6", JsonNode.Parse(text)!["version"]!.GetValue<string>());
        Assert.Equal("1.6", JsonNode.Parse(duplicate)!["version"]!.GetValue<string>());
        Assert.Empty(Schema("1.6").Validate(JsonDocument.Parse(text).RootElement));
        // The identifier of an operation alone never raises the version, and is not written below the 1.7.
        Assert.DoesNotContain("\"translations\"", text, StringComparison.Ordinal);
        Assert.False(PmapAdditions.In(Held(Format.Outline(plain, _ => Facilitator, NoExtras).Document)));
    }

    [Fact]
    public void The_copy_compatible_with_the_3_5_leaves_the_additions_out_and_counts_them_exactly()
    {
        var origin = Origin();
        var whole = Format.Outline(origin, _ => Facilitator, NoExtras).Document;

        var compatible = Format.Compatible(whole);
        var text = Format.Write(compatible.Document, "Test", At);

        // Eight notes; a lane, a step and a flow marked (the mark of a note leaves with its note); the translations of four
        // notes and of the description of the project.
        Assert.Equal(new PmapAdditionsLeft(8, 3, 5), compatible.Left);
        Assert.Equal("1.6", JsonNode.Parse(text)!["version"]!.GetValue<string>());
        Assert.Empty(Schema("1.6").Validate(JsonDocument.Parse(text).RootElement));
        var opened = Opened(Format.Build(Context(), Format.Read(text, Languages, "ACI"), "COP", "Copie", Inputs()));
        Assert.Empty(opened.All<MapNote>());
        Assert.Equal(new PmapAdditionsLeft(0, 0, 0), Format.Compatible(Format.Outline(Project(), _ => Facilitator, NoExtras).Document).Left);
    }

    /// <summary>A file 1.7 as a person or an AI writes it: every addition of the version, 520 notes on the header of its map.</summary>
    internal static string Complete()
    {
        var notes = new StringBuilder();
        for (var i = 0; i < 520; i++)
            notes.Append(CultureInfo.InvariantCulture, $"{(i == 0 ? "" : ",")}{{ \"text\": \"Note {i}\" }}");
        return $$"""
            {
              "format": "topogenia", "version": "1.7",
              "project": { "name": "Clôture", "code": "CLO", "language": "fr", "description": "La clôture du mois.",
                "description_translations": { "en": "The month end." },
                "tool_translations": [ { "name": "Tableur", "translations": { "en": "Spreadsheet" } }, { "name": "Jamais cité", "translations": { "en": "Never cited" } } ] },
              "map": {
                "notes": [ {{notes}} ],
                "lanes": [ { "id": "c1", "name": "Comptable", "needs_review": true }, { "id": "c2", "name": "Direction" } ],
                "steps": [
                  { "id": "e1", "lane": "c1", "label": "Extraire", "needs_review": true,
                    "notes": [ { "text": "Encre inconnue", "ink_color": "teal", "needs_review": true, "offset": { "x": -30, "y": 45 }, "translations": { "en": "Unknown ink" } },
                               { "text": "Doublon" }, { "text": "Doublon", "ink_color": "red" } ],
                    "sheet": { "actor": "Le comptable", "actor_translations": { "en": "The accountant" },
                      "purpose": "Sortir les chiffres.", "purpose_translations": { "en": "Get the figures." },
                      "free_text": "Le premier jour ouvré.", "free_text_translations": { "en": "The first working day." },
                      "tools": "Tableur",
                      "procedure": [
                        { "id": "op-a", "text": "Contrôler", "tool": "Tableur", "translations": { "en": "Check, first" } },
                        { "id": "op-b", "text": "Contrôler", "translations": { "en": "Check, second" } } ],
                      "outputs": [ { "id": "d1", "name": "Balance", "translations": { "en": "Trial balance" } } ] } },
                  { "id": "e2", "lane": "c2", "label": "Valider",
                    "sheet": { "uses": [ { "document": "d1", "pain_point": "La balance arrive tard.", "pain_point_translations": { "en": "The balance comes late." },
                      "action": "Avancer l'extraction.", "action_translations": { "en": "Extract earlier." } } ] } }
                ],
                "flows": [ { "source": "e1", "target": "e2", "needs_review": true, "notes": [ { "text": "Par courriel", "offset": { "x": 0, "y": 0 } } ] } ]
              }
            }
            """;
    }

    /// <summary>A file written, without what changes from a build to the next: the identifiers of the operations, always new.</summary>
    private static JsonNode Comparable(string text)
    {
        var node = JsonNode.Parse(text)!;
        Strip(node);
        return node;

        static void Strip(JsonNode? at)
        {
            switch (at)
            {
                case JsonObject found:
                    if (found["procedure"] is JsonArray lines)
                    {
                        foreach (var line in lines.OfType<JsonObject>())
                            line.Remove("id");
                    }
                    foreach (var child in found.Select(pair => pair.Value).ToList())
                        Strip(child);
                    break;
                case JsonArray list:
                    foreach (var child in list)
                        Strip(child);
                    break;
            }
        }
    }

    [Fact]
    public void A_complete_file_of_the_1_7_built_written_and_built_again_loses_nothing()
    {
        var first = Opened(Format.Build(Context(), Format.Read(Complete(), Languages, "ACI"), "CLO", "Clôture", Inputs()));

        // What the file said is in the project built: 524 notes, 520 on one map (the bound of 500 by map is not checked).
        Assert.Equal(524, first.All<MapNote>().Count());
        Assert.Equal(520, NoteAnchors.NotesOf(first, NoteAnchor.Header(first.RootMap.Id)).Count);
        var extract = StepOf(first, "Extraire");
        var unknown = first.NotesOfStep(extract.Id).Single(note => note.Text == "Encre inconnue");
        Assert.Equal((NoteInkColor.Other, true, -30, 45), (unknown.InkColor, unknown.NeedsReview, unknown.OffsetX, unknown.OffsetY));
        Assert.Equal(["Encre inconnue", "Doublon", "Doublon"], NoteAnchors.NotesOf(first, NoteAnchor.OnStep(extract.Id)).Select(note => note.Text));
        Assert.True(first.LanesOf(first.RootMap.Id)[0].NeedsReview && extract.NeedsReview && first.FlowsOf(first.RootMap.Id).Single().NeedsReview);
        var sheet = first.All<StepSheet>().Single(found => found.StepId == extract.Id);
        var operations = SheetQueries.OperationsOf(first, sheet.Id);
        Assert.Equal(["Check, first", "Check, second"], operations.Select(operation =>
            TranslationRules.Of(first, TranslationObject.Operation, operation.Id, TranslationField.Text)["en"].Text));
        Assert.Equal(("The accountant", "Get the figures.", "The first working day."), (English(first, TranslationObject.Sheet, sheet.Id, TranslationField.Actor),
            English(first, TranslationObject.Sheet, sheet.Id, TranslationField.Purpose), English(first, TranslationObject.Sheet, sheet.Id, TranslationField.FreeText)));
        var pain = first.All<PainPoint>().Single();
        Assert.Equal(("The balance comes late.", "Extract earlier."), (English(first, TranslationObject.PainPoint, pain.Id, TranslationField.Description),
            English(first, TranslationObject.PainPoint, pain.Id, TranslationField.Action)));
        Assert.Equal("Trial balance", English(first, TranslationObject.Document, first.All<Document>().Single().Id, TranslationField.Name));
        Assert.Equal("The month end.", English(first, TranslationObject.Project, first.ProjectId, TranslationField.Description));
        // A name of tool no sheet cites is not written: nothing would keep it.
        var tool = Assert.Single(first.All<ProjectTool>());
        Assert.Equal(("Tableur", "Spreadsheet"), (tool.Name, English(first, TranslationObject.Tool, tool.Id, TranslationField.Name)));
        // No identifier of the file is an identifier of the project.
        Assert.DoesNotContain(first.All<SheetOperation>(), operation => operation.Id == Guid.Empty);

        var written = Format.Write(Format.Outline(first, _ => Facilitator, NoExtras).Document, "Test", At);
        var second = Opened(Format.Build(Context(), Format.Read(written, Languages, "ACI"), "CLO", "Clôture", Inputs()));
        var again = Format.Write(Format.Outline(second, _ => Facilitator, NoExtras).Document, "Test", At);

        Assert.Equal("1.7", JsonNode.Parse(written)!["version"]!.GetValue<string>());
        Assert.Empty(Schema("1.7").Validate(JsonDocument.Parse(written).RootElement));
        Assert.True(JsonNode.DeepEquals(Comparable(written), Comparable(again)), "The second copy is not the first one.");
        Assert.Equal(Additions(first), Additions(second));
        // The identifiers of the operations are written, and never those of the project they come from.
        var ids = JsonNode.Parse(written)!["map"]!["steps"]![0]!["sheet"]!["procedure"]!.AsArray().Select(line => line!["id"]!.GetValue<string>()).ToList();
        Assert.Equal(operations.Select(operation => operation.Id.ToString("D", CultureInfo.InvariantCulture)), ids);
        Assert.Empty(SheetQueries.OperationsOf(second, second.All<StepSheet>().Single(found => found.StepId == StepOf(second, "Extraire").Id).Id)
            .Select(operation => operation.Id).Intersect(operations.Select(operation => operation.Id)));
    }

    private static string English(ProjectWorkspace workspace, TranslationObject type, Guid id, TranslationField field) =>
        TranslationRules.Of(workspace, type, id, field)["en"].Text;

    [Fact]
    public void A_file_of_a_later_version_is_refused_for_its_version_alone()
    {
        var future = Complete().Replace("\"version\": \"1.7\"", "\"version\": \"1.8\", \"future\": true, \"unknown_future_block\": {}", StringComparison.Ordinal);

        var fault = Assert.Single(Faults(future));

        Assert.Equal(("version", Domain.Errors.FileErrorCodes.WrongVersion, (object?)"1.8"), (fault.Path, fault.Code, fault.Values["version"]));
    }

    [Fact]
    public void A_property_of_the_1_7_in_a_file_of_the_1_6_is_an_unknown_property()
    {
        var older = Complete().Replace("\"version\": \"1.7\"", "\"version\": \"1.6\"", StringComparison.Ordinal);

        var faults = Faults(older);

        Assert.All(faults, fault => Assert.Equal(Domain.Errors.FileErrorCodes.UnknownProperty, fault.Code));
        Assert.Contains(faults, fault => fault.Path == "map.notes");
        Assert.Contains(faults, fault => fault.Path == "map.lanes[0].needs_review");
        Assert.Contains(faults, fault => fault.Path == "project.description_translations");
    }

    [Fact]
    public void More_notes_than_a_project_holds_are_refused_and_more_than_a_map_takes_from_a_person_are_not()
    {
        static string With(int count)
        {
            var notes = string.Join(",", Enumerable.Range(0, count).Select(i => $"{{ \"text\": \"N{i.ToString(CultureInfo.InvariantCulture)}\" }}"));
            return $$"""
                { "format": "topogenia", "version": "1.7", "project": { "name": "Essai" },
                  "map": { "notes": [ {{notes}} ], "lanes": [ { "id": "c1", "name": "Demandeur" } ], "steps": [ { "id": "e1", "lane": "c1", "label": "Saisir" } ], "flows": [] } }
                """;
        }

        var (_, full) = Build(Read(With(PmapFormat.NotesMax)));
        var refused = Faults(With(PmapFormat.NotesMax + 1));

        Assert.Equal(PmapFormat.NotesMax, full.All<MapNote>().Count());
        var fault = Assert.Single(refused);
        Assert.Equal(("map", Domain.Errors.ErrorCodes.ProjectNoteLimit), (fault.Path, fault.Code));
    }

    [Fact]
    public void The_notes_of_a_file_follow_the_rules_of_the_domain()
    {
        static string With(string note) => $$"""
            { "format": "topogenia", "version": "1.7", "project": { "name": "Essai" },
              "map": { "notes": [ {{note}} ], "lanes": [ { "id": "c1", "name": "Demandeur" } ], "steps": [ { "id": "e1", "lane": "c1", "label": "Saisir" } ], "flows": [] } }
            """;

        // A note of the header has no offset; a text is 2 000 characters at most in a file; an unknown property is a fault.
        Assert.Equal("map.notes[0].offset", Assert.Single(Faults(With("""{ "text": "En-tête", "offset": { "x": 1, "y": 1 } }"""))).Path);
        Assert.Equal("map.notes[0].text", Assert.Single(Faults(With($$"""{ "text": "{{new string('a', PmapFormat.NoteTextMax + 1)}}" }"""))).Path);
        Assert.Equal(Domain.Errors.FileErrorCodes.UnknownProperty, Assert.Single(Faults(With("""{ "text": "Bon", "colour": "red" }"""))).Code);
        Assert.Single(Read(With($$"""{ "text": "{{new string('a', PmapFormat.NoteTextMax)}}" }""")).Map.Notes);
    }

    [Fact]
    public void A_proposal_cuts_a_note_too_long_into_notes_that_follow_each_other()
    {
        var text = string.Join(" ", Enumerable.Repeat("mot", 1200));
        var proposal = PmapReader.Read($$"""
            { "format": "topogenia", "version": "1.7", "project": { "name": "Essai" },
              "map": { "notes": [ { "text": "{{text}}", "needs_review": true, "translations": { "en": "word" } } ],
                "lanes": [ { "id": "c1", "name": "Demandeur" } ], "steps": [ { "id": "e1", "lane": "c1", "label": "Saisir" } ], "flows": [] } }
            """, new PmapReadSettings(Languages, "ACI") { Proposal = true });

        Assert.Empty(proposal.Errors);
        var notes = proposal.Document!.Map.Notes;
        Assert.True(notes.Count > 1);
        Assert.All(notes, note => Assert.True(note.Text.Length <= PmapFormat.NoteTextMax && note.NeedsReview));
        Assert.Equal(text, string.Join(" ", notes.Select(note => note.Text)));
        Assert.Equal([1, .. Enumerable.Repeat(0, notes.Count - 1)], notes.Select(note => note.Translations.Count));
    }

    [Fact]
    public void The_schema_of_the_1_7_takes_the_complete_file_and_refuses_a_tag_in_an_uncertainty()
    {
        var complete = JsonDocument.Parse(Complete()).RootElement;
        var tagged = JsonDocument.Parse(Complete().Replace("\"map\": {", "\"uncertainties\": [ \"<script>alert(1)</script>\" ], \"map\": {", StringComparison.Ordinal)).RootElement;

        Assert.Empty(Schema("1.7").Validate(complete));
        Assert.NotEmpty(Schema("1.7").Validate(tagged));
        // The reader refuses it too: the schema and the reader say the same thing.
        Assert.NotEmpty(Faults(tagged.GetRawText()));
    }

    [Fact]
    public void An_insertion_brings_the_notes_the_marks_and_the_translations_of_the_file_in_the_language_of_the_file()
    {
        var target = Project();
        var host = StepOf(target, "Signer");
        var english = Complete().Replace("\"language\": \"fr\"", "\"language\": \"en\"", StringComparison.Ordinal).Replace("{ \"en\": ", "{ \"fr\": ", StringComparison.Ordinal);

        Format.Detail(Context(), target, Format.ReadInsertion(english, Languages, "ACI").Document, host.Id, Languages, withSheets: true);

        var detail = target.SubMapOf(host.Id)!;
        // 520 notes on one map: an insertion checks the bound of the project only, as an opening does.
        Assert.Equal(520, NoteAnchors.NotesOf(target, NoteAnchor.Header(detail.Id)).Count);
        Assert.Equal(524, target.All<MapNote>().Count());
        Assert.All(target.All<MapNote>(), note => Assert.Equal("en", note.SourceLanguage));
        var extract = target.StepsOf(detail.Id).Single(step => step.Label == "Extraire");
        var unknown = target.NotesOfStep(extract.Id).Single(note => note.Text == "Encre inconnue");
        Assert.Equal("Unknown ink", TranslationRules.Of(target, TranslationObject.Note, unknown.Id, TranslationField.Text)["fr"].Text);
        Assert.True(extract.NeedsReview && target.FlowsOf(detail.Id).Single().NeedsReview && target.LanesOf(detail.Id)[0].NeedsReview);
        Assert.Equal("Par courriel", Assert.Single(target.NotesOfFlow(target.FlowsOf(detail.Id).Single().Id)).Text);
    }

    /// <summary>
    /// A translation of a note into a language the application does not have: a fault of an opening, at its place, as
    /// for every translation of a file; an insertion leaves it out and says the language, as for the other texts.
    /// </summary>
    [Fact]
    public void A_translation_of_a_note_into_a_language_not_configured_is_a_fault_of_an_opening_and_left_out_by_an_insertion()
    {
        const string Text = """
            { "format": "topogenia", "version": "1.7", "project": { "name": "Essai" },
              "map": { "notes": [ { "text": "Note", "translations": { "de": "Notiz", "en": "Note in English" } } ],
                "lanes": [ { "id": "c1", "name": "Demandeur" } ], "steps": [ { "id": "e1", "lane": "c1", "label": "Saisir" } ], "flows": [] } }
            """;

        var fault = Assert.Single(Faults(Text));
        var inserted = Held(Format.ReadInsertion(Text, Languages, "ACI").Document);

        Assert.Equal(("map.notes[0].translations.de", Domain.Errors.FileErrorCodes.UnknownLanguage), (fault.Path, fault.Code));
        Assert.Equal(["en"], Assert.Single(inserted.Map.Notes).Translations.Keys);
        Assert.Contains("de", inserted.DroppedLanguages);
    }

    [Fact]
    public void A_proposal_opened_as_a_project_loses_no_note_of_its_origin()
    {
        var origin = Origin();
        var code = StepOf(origin, "Saisir la demande").Code;
        var proposal = Format.ReadProposal($$"""
            { "format": "topogenia", "version": "1.7", "project": { "name": "Proposition" },
              "map": { "lanes": [ { "id": "c1", "name": "Acheteur" } ],
                "steps": [ { "id": "{{code}}", "lane": "c1", "label": "Saisir la demande", "notes": [ { "text": "Proposée", "needs_review": true } ] },
                           { "id": "N1", "lane": "c1", "label": "Nouvelle" } ],
                "flows": [] } }
            """, Languages, "ACI");

        var opened = Opened(Format.Build(Context(), Format.Carry(proposal, origin, origin.RootMap.Id, _ => Facilitator, NoExtras), "PRO", "Proposition", Inputs()));

        // The eight notes of the origin and the one of the proposal: none is lost.
        Assert.Equal(9, opened.All<MapNote>().Count());
        var kept = NoteAnchors.NotesOf(opened, NoteAnchor.OnStep(StepOf(opened, "Saisir la demande").Id));
        Assert.Equal(["À revoir avec Camille", "Même texte", "Même texte", "Proposée"], kept.Select(note => note.Text));
        Assert.Equal((120, -80), (kept[0].OffsetX, kept[0].OffsetY));
        Assert.Equal("To review with Camille", TranslationRules.Of(opened, TranslationObject.Note, kept[0].Id, TranslationField.Text)["en"].Text);
        // The header keeps its own, then takes the notes whose flow, step or map the proposal did not keep: to check, without offset.
        var header = NoteAnchors.NotesOf(opened, NoteAnchor.Header(opened.RootMap.Id));
        Assert.Equal(["Légende : rouge = urgent", "Mot raturé, illisible", "Deux jours d'attente", "Note du détail", "Signature à deux"], header.Select(note => note.Text));
        Assert.Equal([false, true, true, true, true], header.Select(note => note.NeedsReview));
        Assert.All(header, note => Assert.Equal(((int?)null, (int?)null), (note.OffsetX, note.OffsetY)));
        Assert.Equal("Two days of waiting", TranslationRules.Of(opened, TranslationObject.Note, header[2].Id, TranslationField.Text)["en"].Text);
    }

    [Fact]
    public void A_copy_carries_no_image_and_counts_the_live_ones_of_its_maps()
    {
        var origin = Origin();
        var detail = origin.SubMapOf(StepOf(origin, "Commander").Id)!;
        MapAttachment Image(Guid mapId, string name) => new(Context().NewId(), origin.ProjectId, mapId, AttachmentKind.Photo, name, AttachmentMediaType.Png,
            new string('a', 64), 1024, 800, 600, At, Creator, null, null, null, null, 1);
        origin.Put(Image(origin.RootMap.Id, "tableau.png"));
        origin.Put(Image(origin.RootMap.Id, "tableau-2.png"));
        origin.Put(Image(origin.RootMap.Id, "jetee.png") with { DeletedAt = At, DeletionBatchId = Guid.NewGuid() });
        origin.Put(Image(detail.Id, "detail.png"));

        var text = Format.Write(Format.Outline(origin, _ => Facilitator, NoExtras).Document, "Test", At);

        // What the copy of the project and the copy of a map announce: the images of the trash are not counted.
        Assert.Equal((3, 1), (Application.Exchange.PmapCopyCounts.Attachments(origin, origin.RootMap.Id), Application.Exchange.PmapCopyCounts.Attachments(origin, detail.Id)));
        Assert.All(new[] { "tableau", "detail.png", "attachment", "sha256" }, word => Assert.DoesNotContain(word, text, StringComparison.OrdinalIgnoreCase));
        Assert.Empty(Opened(Format.Build(Context(), Format.Read(text, Languages, "ACI"), "COP", "Copie", Inputs())).All<MapAttachment>());
    }

    private static SchemaValidator Schema(string version) =>
        new(JsonDocument.Parse(File.ReadAllText(Path.Combine(RepositoryRoot.Path, "schemas", PublishedSchemas.For(version)))).RootElement);

    private static PmapDocument Held(IPmapDocument document) => (PmapDocument)document.GetType().GetProperty("Document")!.GetValue(document)!;
}
