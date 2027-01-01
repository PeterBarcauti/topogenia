// UndoOfCreationRoutesTests.cs
// The undo of a step or a detail created, after a document or a summary was written on it out of the undo stack, through the whole host on both databases: the step or the map goes to the trash with what lies on it, the redo brings both back (audit 3.1 V4, A3 refuted); an image joined with its link or shown under another step as well, and its thumbnail (3.7, lot A).

using System.Text.Json;
using Topogenia.Host.Tests.Infrastructure;
using Topogenia.Host.Tests.Selection;
using Topogenia.Host.Tests.Steps;
using Topogenia.Persistence.Tests.Infrastructure;

namespace Topogenia.Host.Tests.Api;

/// <summary>
/// A document added to a step, a summary written for a map, are out of the undo stack (neither is undone). The undo of
/// the creation of their step or map deletes it logically (`ProjectWorkspace.ApplyInverse`): it lies in the trash with its
/// document or its summary, as any step or map deleted, until the purge takes them together (`PurgeScope`). So the undo is
/// not refused, and the redo brings the step or the map back with what was written on it.
/// </summary>
public sealed class UndoOfCreationRoutesTests(ApiHosts hosts) : IClassFixture<ApiHosts>
{
    private static (int Undo, int Redo) Stacks(JsonElement history) =>
        (history.GetProperty("undo").GetArrayLength(), history.GetProperty("redo").GetArrayLength());

    private static IEnumerable<Guid> StepsOf(JsonElement map) => map.GetProperty("steps").EnumerateArray().Select(step => step.GetProperty("id").GetGuid());

    [Theory]
    [MemberData(nameof(Engines.All), MemberType = typeof(Engines))]
    public async Task The_undo_of_a_step_created_that_got_a_document_meanwhile_keeps_the_document_and_the_redo_brings_both_back(EngineKind kind)
    {
        var project = await ApiProject.CreateAsync(await hosts.OfAsync(kind));
        using var facilitator = project.Facilitator;
        var map = $"/api/maps/{project.RootMapId}";
        var step = await MapDrawing.StepAsync(facilitator, project.RootMapId, project.FirstLaneId, 0, "Saisir");
        (await facilitator.PostAsync($"/api/steps/{step}/documents", new { direction = "output", name = "Bon de commande" })).Ok();

        var undone = (await facilitator.PostAsync($"{map}/undo")).Ok();
        Assert.DoesNotContain(step, StepsOf(undone.GetProperty("map")));
        Assert.Equal((0, 1), Stacks(undone.GetProperty("history")));
        var redone = (await facilitator.PostAsync($"{map}/redo")).Ok();

        Assert.Contains(step, StepsOf(redone.GetProperty("map")));
        var outputs = (await facilitator.GetAsync($"/api/steps/{step}/sheet")).Ok().GetProperty("outputs");
        Assert.Equal(["Bon de commande"], outputs.EnumerateArray().Select(output => output.GetProperty("document").GetProperty("name").GetString()));
    }

    [Theory]
    [MemberData(nameof(Engines.All), MemberType = typeof(Engines))]
    public async Task The_undo_of_a_detail_whose_map_got_a_summary_meanwhile_keeps_the_summary_and_the_redo_brings_both_back(EngineKind kind)
    {
        var project = await ApiProject.CreateAsync(await hosts.OfAsync(kind));
        using var facilitator = project.Facilitator;
        var map = $"/api/maps/{project.RootMapId}";
        var step = await MapDrawing.StepAsync(facilitator, project.RootMapId, project.FirstLaneId, 0, "Traiter");
        var detail = (await facilitator.PostAsync($"/api/steps/{step}/detail", null, await project.StepVersionAsync(step))).Ok().GetProperty("id").GetGuid();
        (await facilitator.PutAsync($"{map}/summaries", new { summaries = new[] { new { map_id = detail, text = "Le détail du traitement." } } })).Ok();

        var undone = (await facilitator.PostAsync($"{map}/undo")).Ok();
        Assert.Equal(JsonValueKind.Null, undone.GetProperty("map").GetProperty("steps")[0].GetProperty("sub_map_id").ValueKind);
        (await facilitator.PostAsync($"{map}/redo")).Ok();

        Assert.Equal(detail, (await project.MapAsync()).GetProperty("steps")[0].GetProperty("sub_map_id").GetGuid());
        Assert.Equal("Le détail du traitement.", (await project.MapAsync(detail)).GetProperty("summary").GetProperty("text").GetString());
    }

    /// <summary>
    /// A step created then undone in the detail, an image joined there then taken away, lie in the trash and still name the map of
    /// the detail. The undo of the detail deletes that map logically too, so that nothing they name goes: it is not refused, and
    /// the stack of the parent map is not held.
    /// </summary>
    [Theory]
    [MemberData(nameof(Engines.All), MemberType = typeof(Engines))]
    public async Task The_undo_of_a_detail_used_then_left_empty_goes_through_and_the_stack_of_the_parent_map_goes_on(EngineKind kind)
    {
        var project = await ApiProject.CreateAsync(await hosts.OfAsync(kind));
        using var facilitator = project.Facilitator;
        var map = $"/api/maps/{project.RootMapId}";
        var step = await MapDrawing.StepAsync(facilitator, project.RootMapId, project.FirstLaneId, 0, "Traiter");
        var detail = (await facilitator.PostAsync($"/api/steps/{step}/detail", null, await project.StepVersionAsync(step))).Ok().GetProperty("id").GetGuid();
        await MapDrawing.StepAsync(facilitator, detail, MapDrawing.FirstLane(await project.MapAsync(detail)), 0, "Contrôler");
        (await facilitator.PostAsync($"/api/maps/{detail}/undo")).Ok();
        var joined = (await facilitator.SendAsync(HttpMethod.Post, $"/api/maps/{detail}/attachments?kind=photo", CapturePhotos.Png(40, 30), null, ("X-File-Name", "tableau.png")))
            .Ok().GetProperty("id").GetGuid();
        (await facilitator.DeleteAsync($"/api/attachments/{joined}", 1)).Ok();

        var undone = (await facilitator.PostAsync($"{map}/undo")).Ok();
        Assert.Equal(JsonValueKind.Null, undone.GetProperty("map").GetProperty("steps")[0].GetProperty("sub_map_id").ValueKind);
        Assert.Equal((1, 1), Stacks(undone.GetProperty("history")));
        var before = (await facilitator.PostAsync($"{map}/undo")).Ok();

        Assert.Empty(StepsOf(before.GetProperty("map")));
        Assert.Equal((0, 2), Stacks(before.GetProperty("history")));
    }

    /// <summary>
    /// An image joined with its link, then shown under another step as well (3.7, lot A), are two creations of the journal;
    /// the thumbnail written meanwhile is out of the undo stack, as a document or a summary. Each undo takes one header
    /// away, the thumbnail stays beside the content, and each redo brings a header back with its link and its thumbnail.
    /// </summary>
    [Theory]
    [MemberData(nameof(Engines.All), MemberType = typeof(Engines))]
    public async Task The_undo_of_an_image_joined_with_its_link_or_shown_under_another_step_keeps_its_thumbnail_and_the_redo_brings_the_link_back(EngineKind kind)
    {
        var project = await ApiProject.CreateAsync(await hosts.OfAsync(kind));
        using var facilitator = project.Facilitator;
        var map = $"/api/maps/{project.RootMapId}";
        var first = await MapDrawing.StepAsync(facilitator, project.RootMapId, project.FirstLaneId, 0, "Saisir");
        var second = await MapDrawing.StepAsync(facilitator, project.RootMapId, project.FirstLaneId, 1, "Classer");
        var joined = (await facilitator.SendAsync(HttpMethod.Post, $"{map}/attachments?kind=photo&step_id={first}", CapturePhotos.Png(40, 30), null, ("X-File-Name", "tableau.png")))
            .Ok().GetProperty("id").GetGuid();
        var also = (await facilitator.PostAsync($"/api/attachments/{joined}/also", new { step_id = second })).Ok().GetProperty("id").GetGuid();
        var written = (await facilitator.PutAsync($"/api/attachments/{also}/thumbnail", CapturePhotos.Webp(CapturePhotos.Lossy(20, 15)))).Ok();
        Assert.Equal(JsonValueKind.Null, written.GetProperty("history").ValueKind);
        static IEnumerable<(Guid, Guid, bool)> Shown(JsonElement reply) => reply.GetProperty("map").GetProperty("attachments").EnumerateArray()
            .Select(image => (image.GetProperty("id").GetGuid(), image.GetProperty("step_id").GetGuid(), image.GetProperty("has_thumbnail").GetBoolean()));

        var undone = (await facilitator.PostAsync($"{map}/undo")).Ok();
        Assert.Equal("associer_image", undone.GetProperty("code").GetString());
        Assert.Equal([(joined, first, true)], Shown(undone));
        var before = (await facilitator.PostAsync($"{map}/undo")).Ok();
        Assert.Equal("joindre_image", before.GetProperty("code").GetString());
        Assert.Empty(Shown(before));
        Assert.Equal((2, 2), Stacks(before.GetProperty("history")));

        Assert.Equal([(joined, first, true)], Shown((await facilitator.PostAsync($"{map}/redo")).Ok()));
        var redone = (await facilitator.PostAsync($"{map}/redo")).Ok();
        Assert.Equal([(joined, first, true), (also, second, true)], Shown(redone));
        Assert.Equal((4, 0), Stacks(redone.GetProperty("history")));
    }
}
