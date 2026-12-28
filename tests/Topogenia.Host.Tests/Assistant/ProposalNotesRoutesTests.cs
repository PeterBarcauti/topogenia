// ProposalNotesRoutesTests.cs
// The notes and the marks « to check » of a proposal applied to the map open through the whole host (3.6, lot 13 task 13.15, cadrage 2.9): added on their anchors, cut without loss beyond 2,000 characters, two of the same text kept, refused whole beyond the bounds with the count, the marks of the team never taken off in silence, one undo and one redo for everything.

using System.Text.Json.Nodes;
using Topogenia.Domain.Model;
using Topogenia.Domain.Structure;
using Topogenia.Domain.Values;
using Topogenia.Domain.Workspace;
using Topogenia.Host.Tests.Infrastructure;
using Topogenia.Persistence.Tests.Infrastructure;

namespace Topogenia.Host.Tests.Assistant;

public sealed class ProposalNotesRoutesTests(ApiHosts hosts) : IClassFixture<ApiHosts>
{
    private static JsonNode StepOf(JsonNode copy, int rank) => copy["map"]!["steps"]![rank - 1]!;

    private static JsonObject Note(string text) => new() { ["text"] = text };

    /// <summary>The copy of the project as a model gives it back: its notes are not the ones it adds, so that it gives none of them.</summary>
    private static async Task<JsonObject> ProposalAsync(ProposalBench bench)
    {
        var proposal = await bench.CopyAsync();
        Strip(proposal["map"]!.AsObject());
        return proposal;

        static void Strip(JsonObject map)
        {
            map.Remove("notes");
            foreach (var item in map["steps"]!.AsArray().Concat(map["flows"]?.AsArray() ?? []).Select(item => item!.AsObject()))
            {
                item.Remove("notes");
                if (item["sub_map"] is JsonObject detail)
                    Strip(detail);
            }
        }
    }

    private static List<(string Text, bool NeedsReview, (int?, int?) Offset)> Notes(ProjectWorkspace workspace, NoteAnchor anchor) =>
        [.. NoteAnchors.NotesOf(workspace, anchor).Select(note => (note.Text, note.NeedsReview, (note.OffsetX, note.OffsetY)))];

    /// <summary>The lanes, the steps and the flows marked « to check ».</summary>
    private static List<string> Marked(ProjectWorkspace workspace) =>
    [
        .. workspace.All<Lane>().Where(lane => lane.NeedsReview).Select(lane => $"lane {lane.Name}"),
        .. workspace.All<Step>().Where(step => step.NeedsReview).Select(step => $"step {step.Label}"),
        .. workspace.All<Flow>().Where(flow => flow.NeedsReview).Select(flow => $"flow {flow.Label}"),
    ];

    /// <summary>The proposal applied to the map open wrote neither note nor mark (review of the core, major): it writes both, and says so before.</summary>
    [Theory]
    [MemberData(nameof(Engines.All), MemberType = typeof(Engines))]
    public async Task A_proposal_applied_to_the_map_open_writes_its_notes_and_its_marks_beside_those_there(EngineKind kind)
    {
        using var bench = await ProposalBench.OpenAsync(await hosts.OfAsync(kind));
        var proposal = await ProposalAsync(bench);
        proposal["map"]!["notes"] = new JsonArray(new JsonObject { ["text"] = "Mot raturé", ["needs_review"] = true, ["ink_color"] = "teal" });
        proposal["map"]!["lanes"]![1]!["needs_review"] = true;
        StepOf(proposal, 1)["needs_review"] = true;
        StepOf(proposal, 1)["notes"] = new JsonArray(new JsonObject
        {
            ["text"] = "Demander le gabarit", ["ink_color"] = "blue", ["offset"] = new JsonObject { ["x"] = 12, ["y"] = -8 }, ["translations"] = new JsonObject { ["en"] = "Ask for the gauge" },
        });
        proposal["map"]!["flows"]![0]!["needs_review"] = true;
        proposal["map"]!["flows"]![0]!["notes"] = new JsonArray(Note("Par le chariot"));

        var preview = await bench.ApplyAsync(proposal);

        Assert.Equal([$"lane {bench.Code}-C02 changed needs_review", $"step {bench.Step(1)} changed needs_review", "flow - changed needs_review",
            "note - added ", $"note {bench.Step(1)} added ", "note - added "], ProposalBench.Changes(preview));
        var workspace = await bench.WorkspaceAsync();
        var first = workspace.All<Step>().Single(step => step.Code == bench.Step(1));
        var flow = workspace.FlowsOf(bench.MapId).Single(flow => flow.SourceStepId == first.Id);
        Assert.Equal([("Légende : rouge = urgent", false, (null, null)), ("Mot raturé", true, (null, null))], Notes(workspace, NoteAnchor.Header(bench.MapId)));
        Assert.Equal([("Vérifier le délai", false, (-30, 45)), ("Demander le gabarit", false, (12, -8))], Notes(workspace, NoteAnchor.OnStep(first.Id)));
        Assert.Equal([("Par le chariot", false, (null, null))], Notes(workspace, NoteAnchor.OnFlow(flow.Id)));
        Assert.Equal(["Demander le gabarit blue", "Légende : rouge = urgent red", "Mot raturé other"],
            workspace.All<MapNote>().Where(note => note.InkColor is not null).Select(note => $"{note.Text} {Codes.Of(note.InkColor!.Value)}").Order(StringComparer.Ordinal));
        Assert.Equal(["lane Contrôle", "step Mesurer", "flow prêt"], Marked(workspace));
        Assert.Equal(["note.text Demander le gabarit = Ask for the gauge auto"], await bench.TranslationsAsync("en"));

        // The next proposal says nothing of the marks: those there stay, except on the step it writes again.
        var next = await ProposalAsync(bench);
        foreach (var item in new[] { next["map"]!["lanes"]![1]!, StepOf(next, 1), next["map"]!["flows"]![0]! })
            item.AsObject().Remove("needs_review");
        StepOf(next, 1)["label"] = "Mesurer la pièce";
        Assert.Equal([$"step {bench.Step(1)} changed label,needs_review"], ProposalBench.Changes(await bench.ApplyAsync(next)));
        workspace = await bench.WorkspaceAsync();
        Assert.Equal(["lane Contrôle", "flow prêt"], Marked(workspace));
        Assert.Equal(5, workspace.All<MapNote>().Count());
    }

    /// <summary>Test 5 of the reading grid: a character of two units across the cut, two notes of the same text.</summary>
    [Theory]
    [MemberData(nameof(Engines.All), MemberType = typeof(Engines))]
    public async Task A_note_longer_than_a_note_is_cut_into_notes_that_follow_and_two_notes_of_the_same_text_stay_two(EngineKind kind)
    {
        using var bench = await ProposalBench.OpenAsync(await hosts.OfAsync(kind));
        var face = char.ConvertFromUtf32(0x1F600);
        var text = new string('a', 1999) + face + new string('b', 2499);
        var translation = new string('c', 2600);
        var proposal = await ProposalAsync(bench);
        StepOf(proposal, 3)["notes"] = new JsonArray(new JsonObject { ["text"] = text, ["translations"] = new JsonObject { ["en"] = translation } }, Note("Vérifier le délai"), Note("Vérifier le délai"));

        await bench.ApplyAsync(proposal);

        var workspace = await bench.WorkspaceAsync();
        var third = workspace.All<Step>().Single(step => step.Code == bench.Step(3));
        var notes = workspace.NotesOfStep(third.Id).OrderBy(note => note.SortOrder).ToList();
        Assert.Equal([1999, 2000, 501, 17, 17], notes.Select(note => note.Text.Length));
        Assert.Equal(text, string.Concat(notes.Take(3).Select(note => note.Text)));
        Assert.Equal(["Vérifier le délai", "Vérifier le délai"], notes.Skip(3).Select(note => note.Text));
        Assert.Equal(5, notes.Select(note => note.Id).Distinct().Count());
        var held = Assert.Single(workspace.All<Translation>());
        Assert.Equal((TranslationObject.Note, notes[0].Id, translation, false), (held.ObjectType, held.ObjectId, held.Text, held.Stale));
    }

    /// <summary>A project whose root map and its detailed maps hold as many notes in their header.</summary>
    private static string Full(int onRoot, params int[] onDetails)
    {
        static JsonArray Notes(int count) => [.. Enumerable.Range(1, count).Select(rank => (JsonNode)Note($"Note {rank}"))];
        static JsonObject Lane() => new() { ["id"] = "c1", ["name"] = "Atelier" };
        return new JsonObject
        {
            ["format"] = "topogenia", ["version"] = "1.7", ["project"] = new JsonObject { ["name"] = "Relevés", ["language"] = "fr" },
            ["map"] = new JsonObject
            {
                ["notes"] = Notes(onRoot), ["lanes"] = new JsonArray(Lane()),
                ["steps"] = new JsonArray([.. onDetails.Append(0).Select((count, index) => (JsonNode)new JsonObject
                {
                    ["id"] = $"e{index}", ["lane"] = "c1", ["label"] = $"Étape {index}",
                    ["sub_map"] = count == 0 ? null : new JsonObject
                    {
                        ["notes"] = Notes(count), ["lanes"] = new JsonArray(new JsonObject { ["id"] = $"d{index}", ["name"] = "Atelier" }),
                        ["steps"] = new JsonArray(new JsonObject { ["id"] = $"f{index}", ["lane"] = $"d{index}", ["label"] = "Mesurer" }),
                    },
                })]),
            },
        }.ToJsonString();
    }

    public static TheoryData<EngineKind, string> Bounds()
    {
        var data = new TheoryData<EngineKind, string>();
        foreach (var kind in Engines.All)
        {
            data.Add(kind, "NOTES_CARTE_LIMITE");
            data.Add(kind, "NOTES_PROJET_LIMITE");
        }
        return data;
    }

    /// <summary>Test 6 of the reading grid: the notes are counted once cut, the preview refuses as the application does, nothing is written.</summary>
    [Theory]
    [MemberData(nameof(Bounds))]
    public async Task Notes_beyond_the_bound_of_the_map_or_of_the_project_refuse_the_whole_proposal_with_the_count(EngineKind kind, string code)
    {
        var onMap = code == "NOTES_CARTE_LIMITE";
        using var bench = await ProposalBench.OpenAsync(await hosts.OfAsync(kind), onMap ? Full(499) : Full(399, 400, 400, 400, 400));
        var proposal = await ProposalAsync(bench);
        // Two notes once cut: 501 on the map, 2,001 in the project.
        proposal["map"]!["notes"] = new JsonArray(Note(new string('a', 2500)));
        StepOf(proposal, 1)["label"] = "Étape écrite de nouveau";
        var version = await bench.VersionAsync();
        var expected = onMap ? (500, 501) : (2000, 2001);

        foreach (var refused in new[] { await bench.TryPreviewAsync(proposal), await bench.TryApplyAsync(proposal, version) })
        {
            var details = refused.Refused(409, code);
            Assert.Equal(expected, (details.GetProperty("max").GetInt32(), details.GetProperty("count").GetInt32()));
        }
        var workspace = await bench.WorkspaceAsync();
        Assert.Equal((onMap ? 499 : 1999, version), (workspace.All<MapNote>().Count(), await bench.VersionAsync()));
        Assert.DoesNotContain(workspace.All<Step>(), step => step.Label == "Étape écrite de nouveau");

        // One note fits: the bound is reached, never passed.
        proposal["map"]!["notes"] = new JsonArray(Note("La dernière"));
        await bench.ApplyAsync(proposal);
        Assert.Equal(expected.Item1, (await bench.WorkspaceAsync()).All<MapNote>().Count());
    }

    /// <summary>Test 10 of the reading grid: everything a proposal writes goes with one Ctrl+Z and comes back with one Ctrl+Y.</summary>
    [Theory]
    [MemberData(nameof(Engines.All), MemberType = typeof(Engines))]
    public async Task One_undo_gives_back_all_that_was_there_and_one_redo_all_that_the_proposal_wrote(EngineKind kind)
    {
        using var bench = await ProposalBench.OpenAsync(await hosts.OfAsync(kind));
        // An automatic translation there, which the proposal replaces.
        var translation = await bench.CopyAsync();
        StepOf(translation, 1)["sheet"]!["purpose_translations"] = new JsonObject { ["en"] = "Former purpose" };
        await bench.ApplyAsync(translation, "en");
        var proposal = await ProposalAsync(bench);
        proposal["project"]!["tool_translations"] = new JsonArray(new JsonObject { ["name"] = "Balance de précision", ["translations"] = new JsonObject { ["en"] = "Precision scale" } });
        StepOf(proposal, 1)["sheet"]!["purpose_translations"] = new JsonObject { ["en"] = "New purpose" };
        StepOf(proposal, 1)["needs_review"] = true;
        StepOf(proposal, 2)["notes"] = new JsonArray(Note(new string('a', 4100)));
        proposal["map"]!["steps"]!.AsArray().Add(new JsonObject
        {
            ["id"] = "new", ["lane"] = $"{bench.Code}-C01", ["label"] = "Peser", ["column"] = 3,
            ["sheet"] = new JsonObject { ["purpose"] = "Connaître la masse.", ["tools"] = "Balance de précision", ["purpose_translations"] = new JsonObject { ["en"] = "Know the mass." } },
        });
        async Task<string> StateAsync() => string.Join('\n', (await bench.TranslationsAsync("en"))
            .Concat((await bench.WorkspaceAsync()).All<ProjectTool>().Select(tool => tool.Name).Order(StringComparer.Ordinal))
            .Append((await bench.CopyAsync()).ToJsonString()));
        var before = await StateAsync();

        await bench.ApplyAsync(proposal);
        var after = await StateAsync();
        foreach (var part in new[] { "= New purpose auto", "= Know the mass. auto", "= Precision scale auto", "\"needs_review\"" })
            Assert.Contains(part, after, StringComparison.Ordinal);
        Assert.Equal(5, (await bench.WorkspaceAsync()).All<MapNote>().Count(note => note.DeletedAt is null));
        (await bench.Client.PostAsync($"/api/maps/{bench.MapId}/undo")).Ok();
        Assert.Equal(before, await StateAsync());
        (await bench.Client.PostAsync($"/api/maps/{bench.MapId}/redo")).Ok();
        Assert.Equal(after, await StateAsync());
    }
}
