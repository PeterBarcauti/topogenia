// ProposalPreviewTruthTests.cs
// The preview of a proposal on the map open says what its application will do, through the whole host: refused where the application would be, with the same code; the roles that follow a step down a level, or are hidden there; what goes with a step or a flow removed; a sheet the proposal gives and the step keeps.

using System.Text.Json;
using System.Text.Json.Nodes;
using Topogenia.Assistant;
using Topogenia.Host.Tests.Infrastructure;
using Topogenia.Persistence.Tests.Infrastructure;

namespace Topogenia.Host.Tests.Assistant;

public sealed class ProposalPreviewTruthTests(ApiHosts hosts) : IClassFixture<ApiHosts>
{
    /// <summary>
    /// Four steps in a row: the first with a sheet, two roles and a note; the second detailed by two steps; the third
    /// detailed by a map that holds a note in its header and no step; the last with nothing. The first flow has a note.
    /// </summary>
    private const string Requests = """
        {
          "format": "topogenia", "version": "1.7", "project": { "name": "Demandes", "language": "fr" },
          "map": {
            "lanes": [ { "id": "c1", "name": "Demandeur" }, { "id": "c2", "name": "Achats" }, { "id": "c3", "name": "Direction" } ],
            "steps": [
              { "id": "e1", "lane": "c1", "label": "Saisir", "column": 0, "raci": { "c2": "A", "c3": "C" }, "notes": [ { "text": "Voir le modèle" } ],
                "sheet": { "purpose": "Décrire le besoin.", "tools": "Tableur", "procedure": [ { "text": "Remplir" } ], "outputs": [ { "id": "d1", "name": "Formulaire" } ] } },
              { "id": "e2", "lane": "c2", "label": "Traiter", "column": 1,
                "sub_map": { "lanes": [ { "id": "s1", "name": "Achats" } ],
                  "steps": [ { "id": "e5", "lane": "s1", "label": "Lire", "column": 0 }, { "id": "e6", "lane": "s1", "label": "Comparer", "column": 1 } ],
                  "flows": [ { "source": "e5", "target": "e6" } ] } },
              { "id": "e3", "lane": "c1", "label": "Classer", "column": 2 },
              { "id": "e4", "lane": "c1", "label": "Archiver", "column": 3 }
            ],
            "flows": [ { "source": "e1", "target": "e2", "notes": [ { "text": "Par courriel" } ] }, { "source": "e2", "target": "e3" }, { "source": "e3", "target": "e4" } ]
          }
        }
        """;

    private static JsonObject MapOf(JsonNode proposal) => proposal["map"]!.AsObject();

    private static JsonObject StepOf(JsonNode proposal, string code) =>
        MapOf(proposal)["steps"]!.AsArray().Single(step => step!["id"]!.GetValue<string>() == code)!.AsObject();

    /// <summary>The copy of the project as a model gives it back, without the notes, which a proposal would add again.</summary>
    private static async Task<JsonObject> ProposalAsync(ProposalBench bench)
    {
        var proposal = await bench.CopyAsync();
        Strip(MapOf(proposal));
        return proposal;
    }

    private static void Strip(JsonObject map)
    {
        map.Remove("notes");
        foreach (var item in map["steps"]!.AsArray().Concat(map["flows"]?.AsArray() ?? []).Select(item => item!.AsObject()))
        {
            item.Remove("notes");
            if (item["sub_map"] is JsonObject detail)
                Strip(detail);
        }
    }

    /// <summary>Leaves a step out of the proposal, with its flows; the step as it was written.</summary>
    private static JsonObject LeaveOut(JsonNode proposal, string code)
    {
        var step = StepOf(proposal, code);
        MapOf(proposal)["steps"]!.AsArray().Remove(step);
        var flows = MapOf(proposal)["flows"]!.AsArray();
        foreach (var flow in flows.Where(flow => flow!["source"]!.GetValue<string>() == code || flow["target"]!.GetValue<string>() == code).ToList())
            flows.Remove(flow);
        return step;
    }

    /// <summary>Puts steps of the first level in the detail of a new step, each in the lane of the detail named, without the roles they had.</summary>
    private static void TakeDown(JsonNode proposal, string lane, int column, string[] detailLanes, params (string Code, string Lane)[] steps)
    {
        var ids = detailLanes.Select((name, index) => (Name: name, Id: $"n{index}")).ToDictionary(pair => pair.Name, pair => pair.Id, StringComparer.Ordinal);
        var inside = new JsonArray();
        foreach (var (code, detailLane) in steps)
        {
            var step = LeaveOut(proposal, code);
            step["lane"] = ids[detailLane];
            step.Remove("raci");
            inside.Add(step);
        }
        MapOf(proposal)["steps"]!.AsArray().Add(new JsonObject
        {
            ["id"] = "regroupe", ["lane"] = lane, ["label"] = "Préparer", ["column"] = column,
            ["sub_map"] = new JsonObject
            {
                ["lanes"] = new JsonArray([.. ids.Select(pair => (JsonNode)new JsonObject { ["id"] = pair.Value, ["name"] = pair.Key })]),
                ["steps"] = inside, ["flows"] = new JsonArray(),
            },
        });
    }

    private static string? Text(JsonElement item, string field) => item.GetProperty(field).GetString();

    private static async Task<JsonElement> LabelledAsync(ProposalBench bench, string label) =>
        (await bench.MapAsync()).GetProperty("steps").EnumerateArray().Single(step => Text(step, "label") == label);

    /// <summary>The preview refuses the proposal as its application does, and leaves the map as it is.</summary>
    private static async Task AssertRefusedBeforeAsync(ProposalBench bench, JsonNode proposal, int status, string code)
    {
        var version = await bench.VersionAsync();
        (await bench.TryPreviewAsync(proposal)).Refused(status, code);
        (await bench.TryApplyAsync(proposal, version)).Refused(status, code);
        Assert.Equal(version, await bench.VersionAsync());
    }

    /// <summary>« Classer » detailed by a map whose header holds a note and which has no step yet.</summary>
    private static async Task NoteTheEmptyDetailAsync(ProposalBench bench)
    {
        var step = await LabelledAsync(bench, "Classer");
        var detail = (await bench.Client.PostAsync($"/api/steps/{step.GetProperty("id").GetGuid()}/detail", null, step.GetProperty("version").GetInt32())).Ok();
        (await bench.Client.PostAsync($"/api/maps/{detail.GetProperty("id").GetGuid()}/notes", new { text = "Bandeau" })).Ok();
    }

    [Theory]
    [MemberData(nameof(Engines.All), MemberType = typeof(Engines))]
    public async Task A_step_of_an_open_frame_taken_down_is_refused_by_the_preview(EngineKind kind)
    {
        using var bench = await ProposalBench.OpenAsync(await hosts.OfAsync(kind), Requests);
        var detailed = await LabelledAsync(bench, "Traiter");
        (await bench.Client.PostAsync($"/api/steps/{detailed.GetProperty("id").GetGuid()}/dissolve", null, detailed.GetProperty("version").GetInt32())).Ok();
        var proposal = await ProposalAsync(bench);
        TakeDown(proposal, $"{bench.Code}-C02", 1, ["Achats"], (bench.Step(5), "Achats"), (bench.Step(6), "Achats"));

        await AssertRefusedBeforeAsync(bench, proposal, 409, "REMONTEE_EN_COURS");
    }

    [Theory]
    [MemberData(nameof(Engines.All), MemberType = typeof(Engines))]
    public async Task A_step_whose_detail_holds_only_a_note_is_refused_by_the_preview_when_left_out_or_without_content(EngineKind kind)
    {
        using var bench = await ProposalBench.OpenAsync(await hosts.OfAsync(kind), Requests);
        await NoteTheEmptyDetailAsync(bench);

        var without = await ProposalAsync(bench);
        LeaveOut(without, bench.Step(3));
        await AssertRefusedBeforeAsync(bench, without, 409, "MACRO_CHOIX_REQUIS");

        var parallel = await ProposalAsync(bench);
        var step = StepOf(parallel, bench.Step(3));
        step["type"] = "parallel";
        step.Remove("sub_map");
        await AssertRefusedBeforeAsync(bench, parallel, 400, "ETAPE_NON_DETAILLABLE");
    }

    [Theory]
    [MemberData(nameof(Engines.All), MemberType = typeof(Engines))]
    public async Task The_last_column_held_by_a_detailed_step_kept_is_refused_by_the_preview(EngineKind kind)
    {
        var last = Requests.Replace("\"label\": \"Traiter\", \"column\": 1", "\"label\": \"Traiter\", \"column\": 10000", StringComparison.Ordinal);
        using var bench = await ProposalBench.OpenAsync(await hosts.OfAsync(kind), last);
        var proposal = await ProposalAsync(bench);
        // The codes follow the columns: the detailed step is the fourth here.
        LeaveOut(proposal, bench.Step(4));
        MapOf(proposal)["steps"]!.AsArray().Add(new JsonObject { ["id"] = "neuf", ["lane"] = $"{bench.Code}-C02", ["label"] = "Relire", ["column"] = 10000 });

        await AssertRefusedBeforeAsync(bench, proposal, 400, "VALEUR_INVALIDE");
    }

    /// <summary>
    /// The roles of a step taken down were lost to the two matrices without a word: its lanes without a step are made after the
    /// core carries the roles. They follow to the lanes of the detail; one whose lane the detail does not have is said.
    /// </summary>
    [Theory]
    [MemberData(nameof(Engines.All), MemberType = typeof(Engines))]
    public async Task The_roles_of_a_step_taken_down_follow_it_to_the_lanes_of_the_detail(EngineKind kind)
    {
        using var bench = await ProposalBench.OpenAsync(await hosts.OfAsync(kind), Requests);
        string[] roles = ["Saisir | Achats | A", "Saisir | Direction | C"];
        Assert.Equal(roles, await bench.MatrixAsync());
        var whole = await ProposalAsync(bench);
        TakeDown(whole, $"{bench.Code}-C01", 0, ["Demandeur", "Achats", "Direction"], (bench.Step(1), "Demandeur"), (bench.Step(3), "Demandeur"));

        var preview = await bench.ApplyAsync(whole);

        Assert.Contains($"step {bench.Step(1)} changed level", ProposalBench.Changes(preview));
        Assert.Equal(roles, await bench.MatrixAsync((await LabelledAsync(bench, "Préparer")).GetProperty("sub_map_id").GetGuid()));
        Assert.Empty(await bench.MatrixAsync());
        (await bench.Client.PostAsync($"/api/maps/{bench.MapId}/undo")).Ok();
        Assert.Equal(roles, await bench.MatrixAsync());

        var narrow = await ProposalAsync(bench);
        TakeDown(narrow, $"{bench.Code}-C01", 0, ["Demandeur", "Achats"], (bench.Step(1), "Demandeur"), (bench.Step(3), "Demandeur"));
        Assert.Contains($"step {bench.Step(1)} changed level,raci", ProposalBench.Changes(await bench.PreviewAsync(narrow)));
    }

    /// <summary>A role the proposal gives in the detail wins over the one that follows; the others follow.</summary>
    [Theory]
    [MemberData(nameof(Engines.All), MemberType = typeof(Engines))]
    public async Task A_role_given_in_the_detail_wins_over_the_one_that_follows(EngineKind kind)
    {
        using var bench = await ProposalBench.OpenAsync(await hosts.OfAsync(kind), Requests);
        var proposal = await ProposalAsync(bench);
        TakeDown(proposal, $"{bench.Code}-C01", 0, ["Demandeur", "Achats", "Direction"], (bench.Step(1), "Demandeur"));
        StepOf(proposal, "regroupe")["sub_map"]!["steps"]![0]!["raci"] = new JsonObject { ["n2"] = "A" };

        var preview = await bench.ApplyAsync(proposal);

        Assert.Contains($"step {bench.Step(1)} changed level,raci", ProposalBench.Changes(preview));
        Assert.Equal(["Saisir | Direction | A"], await bench.MatrixAsync((await LabelledAsync(bench, "Préparer")).GetProperty("sub_map_id").GetGuid()));
    }

    /// <summary>The roles, the sheet, the notes, the images and the comments of presentation leave the map with their step or their flow: the preview names them.</summary>
    [Theory]
    [MemberData(nameof(Engines.All), MemberType = typeof(Engines))]
    public async Task What_goes_with_a_step_or_a_flow_removed_is_said_by_the_preview(EngineKind kind)
    {
        using var bench = await ProposalBench.OpenAsync(await hosts.OfAsync(kind), Requests);
        var map = await bench.MapAsync();
        var first = (await LabelledAsync(bench, "Saisir")).GetProperty("id").GetGuid();
        var flow = map.GetProperty("flows").EnumerateArray().Single(item => item.GetProperty("source_step_id").GetGuid() == first).GetProperty("id").GetGuid();
        (await bench.Client.PutAsync($"/api/steps/{first}/presentation-comment", new { text = "La demande part d'ici.", language = "fr" }, 0)).Ok();
        (await bench.Client.PutAsync($"/api/flows/{flow}/presentation-comment", new { text = "Le relais.", language = "fr" }, 0)).Ok();
        var proposal = await ProposalAsync(bench);
        // An image under the last step (3.7, lot A, cadrage R7): it leaves the map with it.
        var last = (await LabelledAsync(bench, "Archiver")).GetProperty("id").GetGuid();
        (await bench.Client.SendAsync(HttpMethod.Post, $"/api/maps/{bench.MapId}/attachments?kind=photo&step_id={last}", CapturePhotos.Png(12, 8), null,
            ("X-File-Name", "archives.png"))).Ok();
        LeaveOut(proposal, bench.Step(1));
        LeaveOut(proposal, bench.Step(4));

        string[] removed = ["flow - removed ", "flow - removed note,flow_presentation_comment",
            $"step {bench.Step(1)} removed raci,sheet,note,presentation_comment", $"step {bench.Step(4)} removed attachment"];
        Assert.Equal(removed, ProposalBench.Changes(await bench.PreviewAsync(proposal)).Order(StringComparer.Ordinal));
    }

    /// <summary>
    /// A flow cut by a step taken down a level is drawn again from the step that holds the detail: its notes pass to that
    /// flow, and only its comment of presentation is lost. Without a flow in its place, they go with it.
    /// </summary>
    [Theory]
    [MemberData(nameof(Engines.All), MemberType = typeof(Engines))]
    public async Task The_note_of_a_flow_drawn_again_from_the_new_level_is_not_said_lost(EngineKind kind)
    {
        using var bench = await ProposalBench.OpenAsync(await hosts.OfAsync(kind), Requests);
        var first = (await LabelledAsync(bench, "Saisir")).GetProperty("id").GetGuid();
        var flow = (await bench.MapAsync()).GetProperty("flows").EnumerateArray().Single(item => item.GetProperty("source_step_id").GetGuid() == first).GetProperty("id").GetGuid();
        (await bench.Client.PutAsync($"/api/flows/{flow}/presentation-comment", new { text = "Le relais.", language = "fr" }, 0)).Ok();
        var proposal = await ProposalAsync(bench);
        TakeDown(proposal, $"{bench.Code}-C01", 0, ["Demandeur", "Achats", "Direction"], (bench.Step(1), "Demandeur"));
        Assert.Contains("flow - removed note,flow_presentation_comment", ProposalBench.Changes(await bench.PreviewAsync(proposal)));

        MapOf(proposal)["flows"]!.AsArray().Add(new JsonObject { ["source"] = "regroupe", ["target"] = bench.Step(2) });
        Assert.Contains("flow - removed flow_presentation_comment", ProposalBench.Changes(await bench.ApplyAsync(proposal)));

        var made = (await LabelledAsync(bench, "Préparer")).GetProperty("id").GetGuid();
        var drawn = (await bench.MapAsync()).GetProperty("flows").EnumerateArray().Single(item => item.GetProperty("source_step_id").GetGuid() == made).GetProperty("id").GetGuid();
        var note = (await bench.Client.GetAsync($"/api/maps/{bench.MapId}/notes")).Ok().EnumerateArray().Single(note => Text(note, "text") == "Par courriel");
        Assert.Equal(drawn, note.GetProperty("flow_id").GetGuid());
    }

    /// <summary>A role held on a lane the proposal leaves out goes with the lane: the step that loses it is said.</summary>
    [Theory]
    [MemberData(nameof(Engines.All), MemberType = typeof(Engines))]
    public async Task A_step_that_loses_a_role_with_its_lane_is_said_by_the_preview(EngineKind kind)
    {
        using var bench = await ProposalBench.OpenAsync(await hosts.OfAsync(kind), Requests);
        var proposal = await ProposalAsync(bench);
        MapOf(proposal)["lanes"]!.AsArray().RemoveAt(2);
        StepOf(proposal, bench.Step(1))["raci"]!.AsObject().Remove($"{bench.Code}-C03");

        var preview = await bench.ApplyAsync(proposal);

        Assert.Equal([$"lane {bench.Code}-C03 removed ", $"step {bench.Step(1)} changed raci"], ProposalBench.Changes(preview));
        Assert.Equal(["Saisir | Achats | A"], await bench.MatrixAsync());
    }

    /// <summary>A sheet entered is never replaced (ADR 082): the preview says which step keeps its own, and says nothing of a sheet given back as it is.</summary>
    [Theory]
    [MemberData(nameof(Engines.All), MemberType = typeof(Engines))]
    public async Task A_sheet_the_step_keeps_is_said_by_the_preview_and_the_copy_given_back_changes_nothing(EngineKind kind)
    {
        using var bench = await ProposalBench.OpenAsync(await hosts.OfAsync(kind), Requests);
        var version = await bench.VersionAsync();
        var same = await bench.PreviewAsync(await ProposalAsync(bench));
        Assert.True(same.GetProperty("empty").GetBoolean());
        Assert.Empty(ProposalBench.Changes(same));
        Assert.Equal(version, await bench.VersionAsync());

        foreach (var change in new Action<JsonObject>[]
        {
            sheet => sheet["purpose"] = "Dire ce qui manque.", sheet => sheet["duration_minutes"] = 15,
            sheet => sheet["procedure"]!.AsArray().Add(new JsonObject { ["text"] = "Signer" }),
            sheet => sheet["outputs"]!.AsArray().Add(new JsonObject { ["name"] = "Accusé de réception" }),
        })
        {
            var proposal = await ProposalAsync(bench);
            change(StepOf(proposal, bench.Step(1))["sheet"]!.AsObject());
            var preview = await bench.PreviewAsync(proposal);
            Assert.True(preview.GetProperty("empty").GetBoolean());
            Assert.Equal([$"step {bench.Step(1)} kept sheet"], ProposalBench.Changes(preview));
        }

        // A sheet given in part, an entry left out: what is left out is not another content.
        var part = await ProposalAsync(bench);
        StepOf(part, bench.Step(1))["sheet"] = new JsonObject { ["purpose"] = "Décrire le besoin." };
        Assert.Empty(ProposalBench.Changes(await bench.PreviewAsync(part)));
    }

    /// <summary>The sample project, whole sheets, documents, uses and roles: its copy given back leaves nothing aside.</summary>
    [Theory]
    [MemberData(nameof(Engines.All), MemberType = typeof(Engines))]
    public async Task The_copy_of_the_sample_project_given_back_is_said_to_change_and_to_leave_nothing(EngineKind kind)
    {
        using var client = (await hosts.OfAsync(kind)).As(Logins.Admin);
        var package = await File.ReadAllBytesAsync(RepositoryPaths.Of("samples", "conges.topogenia"), TestContext.Current.CancellationToken);
        var opened = (await client.SendAsync(HttpMethod.Post, $"/api/projects/import?with_members=false&code={ApiProject.NewCode()}", package, null)).Ok(201);
        var copy = JsonNode.Parse((await client.GetAsync($"/api/projects/{opened.GetProperty("id").GetGuid()}/pmap?with_sheets=true")).Body)!.AsObject();
        copy.Remove("generated_at");
        Strip(MapOf(copy));

        var preview = (await client.PostAsync($"/api/maps/{opened.GetProperty("root_map_id").GetGuid()}/assistant/preview", new { pmap = copy.ToJsonString() })).Ok();

        Assert.Empty(ProposalBench.Changes(preview));
        Assert.True(preview.GetProperty("empty").GetBoolean());
    }

    /// <summary>
    /// A translation that only brings a comment of presentation writes no operation: the reply says it, and the page then does
    /// not promise that Ctrl+Z undoes it, which would undo the operation before.
    /// </summary>
    [Theory]
    [MemberData(nameof(Engines.All), MemberType = typeof(Engines))]
    public async Task A_translation_of_comments_alone_names_no_operation_and_one_of_the_map_does(EngineKind kind)
    {
        using var bench = await ProposalBench.OpenAsync(await hosts.OfAsync(kind), Requests);
        var step = (await LabelledAsync(bench, "Saisir")).GetProperty("id").GetGuid();
        (await bench.Client.PutAsync($"/api/steps/{step}/presentation-comment", new { text = "La demande part d'ici.", language = "fr" }, 0)).Ok();
        var pmap = await ProposalAsync(bench);

        async Task<JsonElement> AppliedAsync()
        {
            var body = new { pmap = pmap.ToJsonString(), language = "en", comments = new[] { new { step_id = step, original = "La demande part d'ici.", text = "The request starts here." } } };
            return (await bench.Client.PostAsync($"/api/maps/{bench.MapId}/assistant/apply", body, await bench.VersionAsync())).Ok();
        }

        Assert.Equal(JsonValueKind.Null, (await AppliedAsync()).GetProperty("operation_id").ValueKind);
        StepOf(pmap, bench.Step(4))["translations"] = new JsonObject { ["en"] = "File" };
        Assert.Equal(JsonValueKind.String, (await AppliedAsync()).GetProperty("operation_id").ValueKind);
    }

    /// <summary>The model is told what a proposal does not do, and never to name a new step as a code: it cannot see the codes of the details.</summary>
    [Fact]
    public void The_instruction_says_what_a_proposal_does_not_do()
    {
        var common = AssistantInstructions.Resource("Instructions.common.md").ReplaceLineEndings(" ").Replace("  ", " ", StringComparison.Ordinal);
        Assert.Contains("never written as a code (`ABC-E012`)", common, StringComparison.Ordinal);
        Assert.Contains("it never replaces the sheet of a step that has one", common, StringComparison.Ordinal);
        Assert.Contains("it never clears an entry", common, StringComparison.Ordinal);
        Assert.Contains("`uses` names the `id` of an output of the same file", common, StringComparison.Ordinal);
    }

    /// <summary>An output that exists is used by a new step once the sheet that makes it is given back with it: what the instruction asks of the model.</summary>
    [Theory]
    [MemberData(nameof(Engines.All), MemberType = typeof(Engines))]
    public async Task A_new_step_uses_an_output_that_exists_when_the_sheet_that_makes_it_is_given_back(EngineKind kind)
    {
        using var bench = await ProposalBench.OpenAsync(await hosts.OfAsync(kind), Requests);
        var proposal = await ProposalAsync(bench);
        MapOf(proposal)["steps"]!.AsArray().Add(new JsonObject
        {
            ["id"] = "neuf", ["lane"] = $"{bench.Code}-C03", ["label"] = "Relire", ["column"] = 4,
            ["sheet"] = new JsonObject { ["uses"] = new JsonArray(new JsonObject { ["document"] = $"{bench.Step(1)}-S1" }) },
        });

        await bench.ApplyAsync(proposal);

        var workspace = await bench.WorkspaceAsync();
        var use = Assert.Single(workspace.All<Domain.Model.DocumentUse>());
        Assert.Equal(("Relire", "Formulaire"), (workspace.Step(use.StepId)!.Label, workspace.All<Domain.Model.Document>().Single(document => document.Id == use.DocumentId).Name));
    }
}
