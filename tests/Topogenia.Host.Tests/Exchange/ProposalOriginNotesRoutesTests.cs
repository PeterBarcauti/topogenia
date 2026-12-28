// ProposalOriginNotesRoutesTests.cs
// A proposal opened as a new project with the map it comes from, through the whole host (3.6, lot 13, ADR 163; review of the host tests, rank 9): no note of the map of origin is lost, those whose step or flow the proposal did not keep go to the header, to check, and the names of tools keep their translations; a map of origin written in another language than the project takes its words in it.

using System.Text.Json;
using System.Text.Json.Nodes;
using Topogenia.Domain.Notes;
using Topogenia.Domain.Values;
using Topogenia.Host.Tests.Infrastructure;
using Topogenia.Host.Tests.Sheets;
using Topogenia.Host.Tests.Steps;
using Topogenia.Persistence.Tests.Infrastructure;

namespace Topogenia.Host.Tests.Exchange;

/// <summary>The rule lives in PmapCarry; what is proved here is that the opening reads the origin whole (its notes, its sheets, its tools and their translations) and writes what is carried.</summary>
public sealed class ProposalOriginNotesRoutesTests(ApiHosts hosts) : IClassFixture<ApiHosts>
{
    private static Task<Guid> NoteAsync(ApiProject project, CreateNoteRequest note) =>
        CoreGestures.RunAsync(project, (workspace, context) => NoteOperations.Create(workspace, context, MemberRole.Facilitator, note).Id);

    /// <summary>The notes of an object of a copy, each as its text, its English translation, whether it is to check and its offset.</summary>
    private static List<string> NotesOf(JsonNode? holder) => [.. (holder!["notes"]?.AsArray() ?? []).Select(note =>
        $"{note!["text"]}|{note["translations"]?["en"]}|{(note["needs_review"] is null ? "sure" : "to check")}|{note["offset"]?["x"]},{note["offset"]?["y"]}")];

    [Theory]
    [MemberData(nameof(Engines.All), MemberType = typeof(Engines))]
    public async Task A_proposal_opened_from_its_map_of_origin_keeps_every_note_and_the_translated_tools_and_leaves_the_origin_as_it_was(EngineKind kind)
    {
        var project = await ApiProject.CreateAsync(await hosts.OfAsync(kind));
        using var facilitator = project.Facilitator;
        using var admin = project.Admin;
        var (measure, check, file) = (await project.AddStepAsync(0, "Mesurer"), await project.AddStepAsync(1, "Contrôler"), await project.AddStepAsync(2, "Classer"));
        await project.AddFlowAsync(measure.Id, check.Id);
        var dropped = await project.AddFlowAsync(check.Id, file.Id);
        (await facilitator.PutAsync($"/api/steps/{measure.Id}/sheet", new
        {
            fields = new { purpose = new { value = "Relever la cote" }, tools = new { value = "Jauge" } }, procedure = new[] { new { text = "Lire la cote", tool = "Jauge" } },
        }, await StepSheets.ReadVersionAsync(facilitator, measure.Id))).Ok();
        await NoteAsync(project, new CreateNoteRequest(project.RootMapId, null, null, "Tableau du matin"));
        await NoteAsync(project, new CreateNoteRequest(null, measure.Id, null, "Cote à reprendre", 40, -120));
        await NoteAsync(project, new CreateNoteRequest(null, file.Id, null, "Classeur du bas", 10, 20));
        await NoteAsync(project, new CreateNoteRequest(null, null, dropped, "Remis en main propre", 0, 30));
        Assert.True(await ProjectTranslations.TranslateAllAsync(facilitator, project.Id, "en") > 0);
        var before = (await admin.GetAsync($"/api/projects/{project.Id}/translations?scope=all")).Ok().GetRawText();
        var lane = (await project.MapAsync()).GetProperty("lanes")[0];
        var (code, name) = (lane.GetProperty("code").GetString(), lane.GetProperty("name").GetString());
        var proposal = JsonSerializer.Serialize(new
        {
            format = "topogenia", version = "1.7", project = new { name = "Mesures, version courte" },
            map = new
            {
                lanes = new[] { new { id = code, name } },
                steps = new[] { new { id = measure.Code, lane = code, label = "Mesurer", column = 0 }, new { id = check.Code, lane = code, label = "Contrôler et classer", column = 1 } },
                flows = new[] { new { source = measure.Code, target = check.Code } },
            },
        });

        var opened = (await admin.PostAsync("/api/projects/import-pmap", new { content = proposal, code = ApiProject.NewCode(), origin_map_id = project.RootMapId })).Ok(201).GetProperty("id").GetGuid();

        var copy = JsonNode.Parse((await admin.GetAsync($"/api/projects/{opened}/pmap?with_sheets=true")).Body)!;
        var steps = copy["map"]!["steps"]!.AsArray().ToDictionary(step => step!["label"]!.GetValue<string>(), step => step!);
        Assert.Equal(["Tableau du matin|en Tableau du matin|sure|,", "Classeur du bas|en Classeur du bas|to check|,", "Remis en main propre|en Remis en main propre|to check|,"], NotesOf(copy["map"]));
        Assert.Equal(["Cote à reprendre|en Cote à reprendre|sure|40,-120"], NotesOf(steps["Mesurer"]));
        Assert.Empty(NotesOf(steps["Contrôler et classer"]));
        var tool = Assert.Single(copy["project"]!["tool_translations"]!.AsArray())!;
        Assert.Equal(("Jauge", "en Jauge"), (tool["name"]!.GetValue<string>(), tool["translations"]!["en"]!.GetValue<string>()));
        var sheet = steps["Mesurer"]["sheet"]!;
        Assert.Equal(("en Relever la cote", "en Lire la cote"), (sheet["purpose_translations"]!["en"]!.GetValue<string>(), sheet["procedure"]![0]!["translations"]!["en"]!.GetValue<string>()));
        Assert.Equal(before, (await admin.GetAsync($"/api/projects/{project.Id}/translations?scope=all")).Ok().GetRawText());
    }

    private const string English = """
        { "format": "topogenia", "version": "1.7", "project": { "name": "Calibration", "language": "en" },
          "map": { "summary": { "text": "The block, then the gap.", "translations": { "fr": "La cale, puis l’écart." } },
            "lanes": [ { "id": "l1", "name": "Reference room", "translations": { "fr": "Salle de référence" } } ],
            "steps": [ { "id": "s1", "lane": "l1", "label": "Set the block", "column": 0, "translations": { "fr": "Poser la cale" }, "sheet": { "purpose": "Give a zero.", "purpose_translations": { "fr": "Donner le zéro." } } },
                       { "id": "s2", "lane": "l1", "label": "Read the gap", "column": 1 } ],
            "flows": [ { "source": "s1", "target": "s2", "label": "Card", "translations": { "fr": "Fiche" } } ] } }
        """;

    /// <summary>
    /// An English process inserted into a French project, then a proposal made on its map in the words the assistant read
    /// there: the project it opens is French, and says each word in French with its English one beside it.
    /// </summary>
    [Theory]
    [MemberData(nameof(Engines.All), MemberType = typeof(Engines))]
    public async Task A_proposal_opened_from_a_map_of_another_language_takes_its_words_in_the_language_of_the_project(EngineKind kind)
    {
        var project = await ApiProject.CreateAsync(await hosts.OfAsync(kind));
        using var facilitator = project.Facilitator;
        using var admin = project.Admin;
        var insert = $"/api/maps/{project.RootMapId}/insert-pmap";
        var version = (await facilitator.PostAsync($"{insert}/preview", new { content = English })).Ok().GetProperty("structure_version").GetInt32();
        (await facilitator.PostAsync(insert, new { content = English, lane_id = project.FirstLaneId, column = 0, row = 0, with_sheets = true }, version)).Ok();
        var detail = JsonNode.Parse((await admin.GetAsync($"/api/projects/{project.Id}/pmap")).Body)!["map"]!["steps"]![0]!["sub_map"]!;
        var (set, read) = (detail["steps"]![0]!["id"]!.GetValue<string>(), detail["steps"]![1]!["id"]!.GetValue<string>());
        var proposal = JsonSerializer.Serialize(new
        {
            format = "topogenia", version = "1.7", project = new { name = "Étalonnage, version courte", language = "fr" },
            map = new
            {
                summary = new { text = "The block, then the gap." },
                lanes = new[] { new { id = "l1", name = "Reference room" } },
                steps = new[] { new { id = set, lane = "l1", label = "Set the block", column = 0 }, new { id = read, lane = "l1", label = "Read the gap", column = 1 }, new { id = "n1", lane = "l1", label = "Ranger", column = 2 } },
                flows = new[] { new { source = set, target = read, label = "Card" } },
            },
        });

        // From the root, whose detail holds the steps, and from the map the assistant read: the same words.
        var map = (await project.MapAsync()).GetProperty("steps")[0].GetProperty("sub_map_id").GetGuid();
        foreach (var origin in new[] { map, project.RootMapId })
        {
            var opened = (await admin.PostAsync("/api/projects/import-pmap", new { content = proposal, code = ApiProject.NewCode(), origin_map_id = origin })).Ok(201).GetProperty("id").GetGuid();

            var copy = JsonNode.Parse((await admin.GetAsync($"/api/projects/{opened}/pmap?with_sheets=true")).Body)!;
            string Said(JsonNode? holder, string text) => $"{holder![text]} | {holder["translations"]?["en"]} | {holder["translations"]?["fr"]}";
            Assert.Equal("fr", copy["project"]!["language"]!.GetValue<string>());
            Assert.Equal(["Poser la cale | Set the block | ", "Read the gap |  | ", "Ranger |  | "], copy["map"]!["steps"]!.AsArray().Select(step => Said(step, "label")));
            Assert.Equal(("Salle de référence | Reference room | ", "Fiche | Card | "), (Said(copy["map"]!["lanes"]![0], "name"), Said(copy["map"]!["flows"]![0], "label")));
            // The summary is the one of the map read: the root has none of its own.
            if (origin == map)
                Assert.Equal("La cale, puis l’écart. | The block, then the gap. | ", Said(copy["map"]!["summary"], "text"));
            var sheet = copy["map"]!["steps"]![0]!["sheet"]!;
            Assert.Equal(("Donner le zéro.", "Give a zero."), (sheet["purpose"]!.GetValue<string>(), sheet["purpose_translations"]!["en"]!.GetValue<string>()));
        }
    }
}
