// IfMatchCoverageTests.Notes.cs
// The routes of the notes, the images, the marks « to check » and the translation of one text read the version of their element in If-Match (3.6, lot 13, task 13.22).

using System.Text.Json;
using Topogenia.Host.Tests.Infrastructure;
using Topogenia.Host.Tests.Steps;
using Topogenia.Persistence.Tests.Infrastructure;

namespace Topogenia.Host.Tests.Api;

public sealed partial class IfMatchCoverageTests
{
    public static TheoryData<EngineKind, string> NoteGestures()
    {
        var cases = new TheoryData<EngineKind, string>();
        foreach (var kind in new[] { EngineKind.Sqlite, EngineKind.SqlServer })
        {
            foreach (var gesture in new[] { "change", "delete", "rank", "file", "translate", "mark" })
                cases.Add(kind, gesture);
        }
        return cases;
    }

    [Theory]
    [MemberData(nameof(NoteGestures))]
    public async Task Every_gesture_on_a_note_needs_the_version_read_of_the_note(EngineKind kind, string gesture)
    {
        var project = await ProjectAsync(kind);
        using var facilitator = project.Facilitator;
        var map = await project.InsertMarkedAsync();
        // The marked note of the step of the inserted map, and a second note beside it, so that the rank has somewhere to go.
        var marked = (await project.NotesAsync(facilitator, map)).Single(note => note.GetProperty("step_id").ValueKind != JsonValueKind.Null);
        var (id, step, stale) = (marked.GetProperty("id").GetGuid(), marked.GetProperty("step_id").GetGuid(), marked.GetProperty("version").GetInt32());
        await project.AddNoteAsync(facilitator, "Seconde", stepId: step, mapId: map);
        (await facilitator.PatchAsync($"/api/notes/{id}", new { offset_x = 4, offset_y = 5 }, stale)).Ok();
        async Task<JsonElement?> NoteAsync() =>
            (await project.NotesAsync(facilitator, map)).Select(note => (JsonElement?)note).SingleOrDefault(note => note!.Value.GetProperty("id").GetGuid() == id);
        (Send Send, Func<JsonElement?, bool> Done) proof = gesture switch
        {
            "change" => (version => facilitator.PatchAsync($"/api/notes/{id}", new { text = "Relu" }, version), note => note!.Value.GetProperty("text").GetString() == "Relu"),
            "delete" => (version => facilitator.DeleteAsync($"/api/notes/{id}", version), note => note is null),
            "rank" => (version => facilitator.PutAsync($"/api/notes/{id}/rank", new { position = 1 }, version), note => note!.Value.GetProperty("sort_order").GetInt32() == 1),
            "file" => (version => facilitator.PostAsync($"/api/notes/{id}/file-into-sheet", null, version), note => note is null),
            "translate" => (version => facilitator.PutAsync($"/api/projects/{project.Id}/translations/note/{id}", new { translations = new { en = "Crossed out" } }, version),
                note => note!.Value.GetProperty("translations").TryGetProperty("en", out _)),
            _ => (version => facilitator.DeleteAsync($"/api/notes/{id}/review-mark", version), note => !note!.Value.GetProperty("needs_review").GetBoolean()),
        };
        await ProveAsync(kind, proof.Send, stale, async () => (await NoteAsync())!.Value.GetProperty("version").GetInt32(), async () => proof.Done(await NoteAsync()));
    }

    [Theory]
    [MemberData(nameof(Engines.All), MemberType = typeof(Engines))]
    public async Task Taking_a_mark_off_a_lane_a_step_or_a_flow_needs_the_version_read_of_it(EngineKind kind)
    {
        var project = await ProjectAsync(kind);
        using var facilitator = project.Facilitator;
        var map = await project.InsertMarkedAsync();
        // A change that keeps the text: a text a person writes again takes the mark off by itself.
        foreach (var (type, change) in new (string, object)[] { ("lanes", new { headcount = 2 }), ("steps", new { type = "wait" }), ("flows", new { source_side = "bottom" }) })
        {
            async Task<JsonElement> MarkedAsync(Guid? id) => (await project.MapAsync(map)).GetProperty(type).EnumerateArray()
                .First(item => id is { } known ? item.GetProperty("id").GetGuid() == known : item.GetProperty("needs_review").GetBoolean());
            var first = await MarkedAsync(null);
            var (element, stale) = (first.GetProperty("id").GetGuid(), first.GetProperty("version").GetInt32());
            (type == "flows" ? await facilitator.PutAsync($"/api/flows/{element}/route", change, stale) : await facilitator.PatchAsync($"/api/{type}/{element}", change, stale)).Ok();
            await ProveAsync(kind, version => facilitator.DeleteAsync($"/api/{type}/{element}/review-mark", version), stale,
                async () => (await MarkedAsync(element)).GetProperty("version").GetInt32(), async () => !(await MarkedAsync(element)).GetProperty("needs_review").GetBoolean());
        }
    }

    /// <summary>
    /// An image has no gesture that changes it in place: replaced, it is another one. The version sent is checked all the
    /// same, here one the image never had; without it the server refuses, before it reads the body of a replacement.
    /// </summary>
    [Theory]
    [MemberData(nameof(Engines.All), MemberType = typeof(Engines))]
    public async Task Replacing_or_removing_an_image_needs_the_version_read_of_it(EngineKind kind)
    {
        var project = await ProjectAsync(kind);
        using var facilitator = project.Facilitator;
        var list = $"/api/maps/{project.RootMapId}/attachments";
        foreach (var replaced in new[] { true, false })
        {
            var id = (await facilitator.SendAsync(HttpMethod.Post, $"{list}?kind=photo", CapturePhotos.Png(12, 8), null, ("X-File-Name", "photo.png"))).Ok().GetProperty("id").GetGuid();
            async Task<JsonElement?> ImageAsync() => (await facilitator.GetAsync(list)).Ok().EnumerateArray().Select(image => (JsonElement?)image)
                .SingleOrDefault(image => image!.Value.GetProperty("id").GetGuid() == id);
            await ProveAsync(kind, version => replaced ? facilitator.PutAsync($"/api/attachments/{id}/content", CapturePhotos.Png(9, 9), version)
                    : facilitator.DeleteAsync($"/api/attachments/{id}", version), 7,
                async () => (await ImageAsync())!.Value.GetProperty("version").GetInt32(), async () => await ImageAsync() is null);
        }
    }

    /// <summary>The link of an image changes its header in place (3.7, lot A): the version read of the image is required as for any edit.</summary>
    [Theory]
    [MemberData(nameof(Engines.All), MemberType = typeof(Engines))]
    public async Task Linking_an_image_to_a_step_needs_the_version_read_of_the_image(EngineKind kind)
    {
        var project = await ProjectAsync(kind);
        using var facilitator = project.Facilitator;
        var list = $"/api/maps/{project.RootMapId}/attachments";
        var steps = new[] { (await project.AddStepAsync(0, "Commander")).Id, (await project.AddStepAsync(1, "Livrer")).Id };
        var id = (await facilitator.SendAsync(HttpMethod.Post, $"{list}?kind=photo", CapturePhotos.Png(12, 8), null, ("X-File-Name", "photo.png"))).Ok().GetProperty("id").GetGuid();
        async Task<JsonElement> ImageAsync() => (await facilitator.GetAsync(list)).Ok().EnumerateArray().Single(image => image.GetProperty("id").GetGuid() == id);
        var stale = (await ImageAsync()).GetProperty("version").GetInt32();
        (await facilitator.PutAsync($"/api/attachments/{id}/link", new { step_id = steps[0] }, stale)).Ok();
        await ProveAsync(kind, version => facilitator.PutAsync($"/api/attachments/{id}/link", new { step_id = steps[1] }, version), stale,
            async () => (await ImageAsync()).GetProperty("version").GetInt32(), async () => (await ImageAsync()).GetProperty("step_id").GetGuid() == steps[1]);
    }

    [Theory]
    [MemberData(nameof(Engines.All), MemberType = typeof(Engines))]
    public async Task Translating_a_text_alone_needs_the_version_read_of_what_bears_it(EngineKind kind)
    {
        var project = await ProjectAsync(kind);
        using var facilitator = project.Facilitator;
        var step = (await project.AddStepAsync(0, "Commander")).Id;
        var stale = await project.StepVersionAsync(step);
        (await facilitator.PatchAsync($"/api/steps/{step}", new { label = "Commander vite" }, stale)).Ok();
        await ProveAsync(kind, version => facilitator.PutAsync($"/api/projects/{project.Id}/translations/step/{step}", new { translations = new { en = "Order" } }, version), stale,
            () => project.StepVersionAsync(step), async () => StructureCalls.StepOf(await project.MapAsync(), step).GetProperty("translations").TryGetProperty("en", out _));
    }
}
