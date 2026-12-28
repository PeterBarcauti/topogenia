// ActorFollowsLaneRoutesTests.cs
// The actor of a sheet that is the name of its lane follows the translations of the lane through the whole host (3.6, lot 13 cadrage 2.5, task 13.12): a lane renamed or translated, a step taken to another lane by each gesture that moves one, and the undo; for the one who fills the sheet and for the reader of its validated version.

using System.Text.Json;
using Topogenia.Host.Tests.Api;
using Topogenia.Host.Tests.Infrastructure;
using Topogenia.Host.Tests.Sheets;
using Topogenia.Host.Tests.Steps;
using Topogenia.Persistence.Tests.Infrastructure;

namespace Topogenia.Host.Tests.Translations;

/// <summary>
/// The rules live in the core (ActorMirrorTests, ActorMirrorMovesTests); what is proved here is that the workspace each
/// command runs on holds the sheets, without which the rule finds no actor and writes nothing, in silence. The
/// translation of the actor is read where a person takes it: in the .pmap copy of the project, with its sheets. The sheet
/// is validated: the facilitator reads his draft and the reader the validated version, whose actor is the same text, and
/// both must read the same translation (cadrage 2.6: a correction reaches the reader as long as nothing was deposited).
/// </summary>
public sealed class ActorFollowsLaneRoutesTests(ApiHosts hosts) : IClassFixture<ApiHosts>
{
    private const string Measure = "Mesurer";

    /// <summary>A project whose first lane holds one step, with a sheet whose actor is the name of no lane yet; a lane takes that name in the tests.</summary>
    private async Task<(ApiProject Project, Guid Step)> ProjectAsync(EngineKind kind)
    {
        var project = await ApiProject.CreateAsync(await hosts.OfAsync(kind));
        await PatchLaneAsync(project, project.FirstLaneId, new { name = "Atelier" });
        var step = (await project.AddStepAsync(0, Measure)).Id;
        using var facilitator = project.Facilitator;
        var saved = await SaveAsync(project, step, "Contrôle");
        (await facilitator.PostAsync($"/api/steps/{step}/sheet/validate", null, StepSheets.VersionOf(saved))).Ok();
        return (project, step);
    }

    private static async Task<JsonElement> SaveAsync(ApiProject project, Guid step, string actor)
    {
        using var facilitator = project.Facilitator;
        return (await facilitator.PutAsync($"/api/steps/{step}/sheet", new { fields = new { actor = new { value = actor }, purpose = new { value = "Relever la cote" } } },
            await StepSheets.ReadVersionAsync(facilitator, step))).Ok();
    }

    private static async Task PatchLaneAsync(ApiProject project, Guid lane, object change)
    {
        using var facilitator = project.Facilitator;
        (await facilitator.PatchAsync($"/api/lanes/{lane}", change, await project.LaneVersionAsync(lane))).Ok();
    }

    /// <summary>The English translation of the actor that bears the name of the first lane, the same for the facilitator and for the reader; null without one.</summary>
    private static async Task<string?> ActorAsync(ApiProject project)
    {
        using var facilitator = project.Facilitator;
        using var reader = project.Reader;
        var seen = await SeenAsync(facilitator, project);
        Assert.Equal("Contrôle", seen.Actor);
        Assert.Equal(seen, await SeenAsync(reader, project));
        return seen.English;
    }

    /// <summary>The actor of the sheet of the step « Mesurer » and its English translation, as the copy of the project one person takes carries them.</summary>
    private static async Task<(string? Actor, string? English)> SeenAsync(ApiClient client, ApiProject project)
    {
        using var copy = JsonDocument.Parse((await client.GetAsync($"/api/projects/{project.Id}/pmap?with_sheets=true")).Body);
        var sheet = StepsOf(copy.RootElement.GetProperty("map")).Single(step => step.GetProperty("label").GetString() == Measure).GetProperty("sheet");
        return (sheet.GetProperty("actor").GetString(),
            sheet.TryGetProperty("actor_translations", out var translations) && translations.TryGetProperty("en", out var english) ? english.GetString() : null);
    }

    private static IEnumerable<JsonElement> StepsOf(JsonElement map) => map.GetProperty("steps").EnumerateArray()
        .SelectMany(step => step.TryGetProperty("sub_map", out var detail) ? StepsOf(detail).Prepend(step) : [step]);

    [Theory]
    [MemberData(nameof(Engines.All), MemberType = typeof(Engines))]
    public async Task A_lane_renamed_gives_its_translation_to_the_actor_that_starts_to_bear_its_name_and_each_new_one_after(EngineKind kind)
    {
        var (project, _) = await ProjectAsync(kind);
        Assert.Null(await ActorAsync(project));

        // The lane takes the name the actor bears, with its translation: the actor follows it from now on.
        await PatchLaneAsync(project, project.FirstLaneId, new { name = "Contrôle", translations = new { en = "Inspection" } });
        Assert.Equal("Inspection", await ActorAsync(project));
        await PatchLaneAsync(project, project.FirstLaneId, new { translations = new { en = "Quality check" } });
        Assert.Equal("Quality check", await ActorAsync(project));

        // Renamed again, the lane leaves the actor behind: its text keeps the translation it had.
        await PatchLaneAsync(project, project.FirstLaneId, new { name = "Finition", translations = new { en = "Finishing" } });
        Assert.Equal("Quality check", await ActorAsync(project));
    }

    /// <summary>
    /// The workbook translates the lane, never the actor, which is no text of its own: the actor follows, for both. Then
    /// the draft names another actor: what the reader read is deposited with his version, and no translation of the lane
    /// given afterwards, in its form or by the workbook, moves it any more, while the actor that comes back follows again.
    /// </summary>
    [Theory]
    [MemberData(nameof(Engines.All), MemberType = typeof(Engines))]
    public async Task A_lane_translated_by_the_workbook_translates_its_actor_and_the_reader_keeps_what_he_read_once_the_draft_leaves_it(EngineKind kind)
    {
        var (project, step) = await ProjectAsync(kind);
        using var facilitator = project.Facilitator;
        using var reader = project.Reader;
        await PatchLaneAsync(project, project.FirstLaneId, new { name = "Contrôle" });
        await ImportAsync(project, "Inspection");
        Assert.Equal("Inspection", await ActorAsync(project));
        await ImportAsync(project, "Control");
        Assert.Equal("Control", await ActorAsync(project));

        await SaveAsync(project, step, "Régleur");
        Assert.Equal(("Contrôle", "Control"), await SeenAsync(reader, project));
        await PatchLaneAsync(project, project.FirstLaneId, new { translations = new { en = "Quality check" } });
        await SaveAsync(project, step, "Contrôle");
        await ImportAsync(project, "Checks");

        Assert.Equal(("Contrôle", "Checks"), await SeenAsync(facilitator, project));
        Assert.Equal(("Contrôle", "Control"), await SeenAsync(reader, project));
    }

    /// <summary>The first lane translated by the workbook of the project, whose list holds the lane and not the actor that follows it.</summary>
    private static async Task ImportAsync(ApiProject project, string english)
    {
        using var facilitator = project.Facilitator;
        var texts = (await facilitator.GetAsync($"/api/projects/{project.Id}/translations?scope=all&languages=en")).Ok().GetProperty("texts").EnumerateArray();
        var lane = Assert.Single(texts, text => text.GetProperty("original").GetString() == "Contrôle");
        Assert.Equal(("lane", project.FirstLaneId), (lane.GetProperty("type").GetString(), lane.GetProperty("id").GetGuid()));
        var row = new { line = 2, type = "lane", id = project.FirstLaneId, field = "name", original = "Contrôle", translations = new { en = english } };
        var outcome = (await facilitator.PutAsync($"/api/projects/{project.Id}/translations", new { scope = "all", rows = new[] { row } })).Ok();
        Assert.Equal(1, outcome.GetProperty("written").GetInt32());
    }

    /// <summary>The gestures that take a step to another lane, each through its own route and its own command.</summary>
    public static TheoryData<EngineKind, string> Gestures()
    {
        var data = new TheoryData<EngineKind, string>();
        foreach (var kind in Engines.All)
        {
            foreach (var gesture in new[] { "move", "layout", "step", "transfer", "delete", "proposal" })
                data.Add(kind.Data, gesture);
        }
        return data;
    }

    [Theory]
    [MemberData(nameof(Gestures))]
    public async Task A_step_taken_to_the_lane_its_actor_names_takes_the_translation_of_that_lane_and_the_undo_takes_it_back(EngineKind kind, string gesture)
    {
        var (project, step) = await ProjectAsync(kind);
        using var facilitator = project.Facilitator;
        var lane = await project.AddLaneAsync("Contrôle");
        await PatchLaneAsync(project, lane, new { translations = new { en = "Inspection" } });
        Assert.Null(await ActorAsync(project));

        var map = project.RootMapId;
        switch (gesture)
        {
            case "move":
                (await facilitator.PostAsync($"/api/maps/{map}/move", new { steps = new[] { new { id = step, lane_id = lane, column = 1 } } })).Ok();
                break;
            case "layout":
                (await facilitator.PutAsync($"/api/maps/{map}/layout", new { steps = new[] { new { id = step, lane_id = lane, column = 1 } } })).Ok();
                break;
            case "step":
                (await facilitator.PatchAsync($"/api/steps/{step}", new { lane_id = lane }, await project.StepVersionAsync(step))).Ok();
                break;
            case "proposal":
                // A proposal of the assistant that changes the lane of the step and nothing else, applied to the map.
                var pmap = await MovedAsync(project);
                var preview = (await facilitator.PostAsync($"/api/maps/{map}/assistant/preview", new { pmap })).Ok();
                (await facilitator.PostAsync($"/api/maps/{map}/assistant/apply", new { pmap }, preview.GetProperty("structure_version").GetInt32())).Ok();
                break;
            case "delete":
                // The lane of the step deleted, its steps kept: they go to the lane named.
                (await facilitator.DeleteAsync($"/api/lanes/{project.FirstLaneId}?steps=move&to={lane}", ifMatch: await project.LaneVersionAsync(project.FirstLaneId))).Ok();
                break;
            default:
                // A detail whose lane is a copy of the lane the actor names, its translation with it: the step is cut and pasted there.
                var other = (await project.AddStepAsync(3, "Vérifier", lane)).Id;
                map = (await facilitator.PostAsync($"/api/maps/{map}/group", new { steps = new[] { other }, label = "Contrôle final" })).Ok().Ids()[0];
                var inside = (await project.MapAsync(map)).GetProperty("lanes")[0].GetProperty("id").GetGuid();
                (await facilitator.PostAsync($"/api/maps/{map}/transfer", new { steps = new[] { new { id = step, lane_id = inside, column = 2 } }, cut = true })).Ok();
                break;
        }
        Assert.Equal("Inspection", await ActorAsync(project));

        (await facilitator.PostAsync($"/api/maps/{map}/undo")).Ok();
        Assert.Null(await ActorAsync(project));
    }

    /// <summary>The lane translated between an undo and a redo by the list of the texts of the project, which leaves no operation to undo.</summary>
    [Theory]
    [MemberData(nameof(Engines.All), MemberType = typeof(Engines))]
    public async Task A_step_the_redo_takes_to_the_lane_its_actor_names_takes_the_translation_the_lane_has_now(EngineKind kind)
    {
        var (project, step) = await ProjectAsync(kind);
        using var facilitator = project.Facilitator;
        var lane = await project.AddLaneAsync("Contrôle");
        (await facilitator.PostAsync($"/api/maps/{project.RootMapId}/move", new { steps = new[] { new { id = step, lane_id = lane, column = 1 } } })).Ok();
        foreach (var english in new[] { "Inspection", "Quality check" })
        {
            (await facilitator.PostAsync($"/api/maps/{project.RootMapId}/undo")).Ok();
            Assert.Null(await ActorAsync(project));
            (await facilitator.PutAsync($"/api/projects/{project.Id}/translations/lane/{lane}", new { field = "name", translations = new { en = english } },
                await project.LaneVersionAsync(lane))).Ok();

            (await facilitator.PostAsync($"/api/maps/{project.RootMapId}/redo")).Ok();
            Assert.Equal(english, await ActorAsync(project));
        }
    }

    /// <summary>A sheet saved while the lane had another name, then the rename undone: the actor follows the lane again, whose own translation came back with its name.</summary>
    [Theory]
    [MemberData(nameof(Engines.All), MemberType = typeof(Engines))]
    public async Task A_lane_whose_name_comes_back_by_the_undo_gives_its_translation_to_the_actor_written_since(EngineKind kind)
    {
        var (project, step) = await ProjectAsync(kind);
        using var facilitator = project.Facilitator;
        await SaveAsync(project, step, "Régleur");
        await PatchLaneAsync(project, project.FirstLaneId, new { name = "Contrôle", translations = new { en = "Inspection" } });
        await PatchLaneAsync(project, project.FirstLaneId, new { name = "Finition" });
        await SaveAsync(project, step, "Contrôle");
        Assert.Equal(("Contrôle", null), await SeenAsync(facilitator, project));

        (await facilitator.PostAsync($"/api/maps/{project.RootMapId}/undo")).Ok();
        Assert.Equal(("Contrôle", "Inspection"), await SeenAsync(facilitator, project));

        (await facilitator.PostAsync($"/api/maps/{project.RootMapId}/redo")).Ok();
        Assert.Equal(("Contrôle", null), await SeenAsync(facilitator, project));
    }

    /// <summary>A proposal of the assistant that renames the lane, applied to the map: the actor takes the translation the proposal gives the lane, and one undo takes both back.</summary>
    [Theory]
    [MemberData(nameof(Engines.All), MemberType = typeof(Engines))]
    public async Task A_proposal_applied_that_renames_a_lane_gives_its_translation_to_the_actor_that_bears_its_new_name(EngineKind kind)
    {
        var (project, _) = await ProjectAsync(kind);
        using var facilitator = project.Facilitator;
        var map = await project.MapAsync();
        string Code(string list) => map.GetProperty(list)[0].GetProperty("code").GetString()!;
        var pmap = JsonSerializer.Serialize(new
        {
            format = "topogenia", version = "1.1", project = new { name = "Projet" },
            map = new
            {
                lanes = new[] { new { id = Code("lanes"), name = "Contrôle", translations = new { en = "Inspection" } } },
                steps = new[] { new { id = Code("steps"), lane = Code("lanes"), label = Measure, column = 0 } },
                flows = Array.Empty<object>(),
            },
        });
        Assert.Null(await ActorAsync(project));

        var preview = (await facilitator.PostAsync($"/api/maps/{project.RootMapId}/assistant/preview", new { pmap })).Ok();
        (await facilitator.PostAsync($"/api/maps/{project.RootMapId}/assistant/apply", new { pmap }, preview.GetProperty("structure_version").GetInt32())).Ok();
        Assert.Equal("Contrôle", (await project.MapAsync()).GetProperty("lanes")[0].GetProperty("name").GetString());
        Assert.Equal("Inspection", await ActorAsync(project));

        (await facilitator.PostAsync($"/api/maps/{project.RootMapId}/undo")).Ok();
        Assert.Null(await ActorAsync(project));
    }

    /// <summary>The map of two lanes and one step as a proposal gives it back, the step in the second lane.</summary>
    private static async Task<string> MovedAsync(ApiProject project)
    {
        var map = await project.MapAsync();
        var lanes = map.GetProperty("lanes").EnumerateArray().Select(lane => new { id = lane.GetProperty("code").GetString(), name = lane.GetProperty("name").GetString() }).ToList();
        var step = Assert.Single(map.GetProperty("steps").EnumerateArray());
        return JsonSerializer.Serialize(new
        {
            format = "topogenia", version = "1.1", project = new { name = "Projet" },
            map = new { lanes, steps = new[] { new { id = step.GetProperty("code").GetString(), lane = lanes[1].id, label = Measure, column = 1 } }, flows = Array.Empty<object>() },
        });
    }
}
