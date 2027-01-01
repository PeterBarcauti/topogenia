// PhotoDetailJunctionTests.cs
// The junction of the page and the host for « detail from a photo » (3.7, lot B), through the whole host on both databases with the provider of the tests: the gesture played by the requests the page itself sends (the record shared with the interface), each reply compared with what the page is given in its own test; then two facilitators at once, the second one told the conflict, and the step deleted or a frame opened by a colleague before the reading, during it and after the preview.

using System.Globalization;
using System.Text.Json;
using Microsoft.Extensions.DependencyInjection;
using Topogenia.Application.Assistant;
using Topogenia.Application.Ports;
using Topogenia.Host.Tests.Api;
using Topogenia.Host.Tests.Infrastructure;
using Topogenia.Host.Tests.Steps;
using Topogenia.Persistence.Tests.Infrastructure;

namespace Topogenia.Host.Tests.Exchange;

public sealed class PhotoDetailJunctionTests(ApiHosts hosts) : IClassFixture<ApiHosts>
{
    /// <summary>A former detail of two levels: two steps, the second detailed by two more.</summary>
    private const string Former = """
        {
          "format": "topogenia",
          "version": "1.1",
          "project": { "name": "Ancien détail" },
          "map": {
            "lanes": [{ "id": "c1", "name": "Accueil" }],
            "steps": [
              { "id": "e1", "lane": "c1", "label": "Accueillir", "column": 0 },
              { "id": "e2", "lane": "c1", "label": "Orienter", "column": 1,
                "sub_map": { "lanes": [{ "id": "c2", "name": "Accueil" }],
                             "steps": [{ "id": "e3", "lane": "c2", "label": "Écouter", "column": 0 }, { "id": "e4", "lane": "c2", "label": "Diriger", "column": 1 }],
                             "flows": [{ "source": "e3", "target": "e4" }] } }
            ],
            "flows": [{ "source": "e1", "target": "e2" }]
          }
        }
        """;

    /// <summary>A whole JPEG as the page writes one: its dimensions in its header, a colour profile, nothing else.</summary>
    private static readonly byte[] Jpeg = CapturePhotos.Jpeg(2048, 1536, before: CapturePhotos.Profile());

    public static TheoryData<EngineKind, string> Meanwhile()
    {
        var data = new TheoryData<EngineKind, string>();
        foreach (var kind in Engines.All)
        {
            data.Add(kind.Data, "gone");
            data.Add(kind.Data, "frame");
        }
        return data;
    }

    private static TestConnector Anthropic(ApiHost host) =>
        host.Services.GetServices<IAssistantConnector>().OfType<TestConnector>().Single(item => item.Kind == AssistantConnector.Anthropic);

    private static Guid? DetailOf(JsonElement map, Guid stepId) =>
        StructureCalls.StepOf(map, stepId).GetProperty("sub_map_id") is { ValueKind: JsonValueKind.String } detail ? detail.GetGuid() : null;

    private static string[] Labels(JsonElement map) => [.. map.GetProperty("steps").EnumerateArray().Select(step => step.GetProperty("label").GetString()!).Order()];

    private static async Task<JsonElement[]> ImagesAsync(ApiClient caller, Guid mapId) => [.. (await caller.GetAsync($"/api/maps/{mapId}/attachments")).Ok().EnumerateArray()];

    /// <summary>
    /// A project whose map holds a lane « Compta » and a step to fill, an AI provider that reads images, and two
    /// facilitators: the one of every test and a colleague. Each plays the record with the values of this project.
    /// </summary>
    private async Task<(ApiProject Project, Guid Step, PhotoDetailGesture Hers, PhotoDetailGesture His, TestConnector Connector)> BenchAsync(EngineKind kind)
    {
        var host = await hosts.OfAsync(kind);
        var project = await ApiProject.CreateAsync(host);
        var compta = await project.AddLaneAsync("Compta");
        var step = (await project.AddStepAsync(0, "Vérifier le dossier")).Id;
        using (var admin = host.As(Logins.Admin))
        {
            var version = (await admin.GetAsync("/api/admin/assistant")).Ok().GetProperty("version").GetInt32();
            (await admin.PutAsync("/api/admin/assistant", new { connector = "anthropic", secret = "sk-ant-test-capture-0123456789", allowed_classifications = new[] { "internal" } }, version)).Ok();
        }
        using (var facilitator = project.Facilitator)
        {
            var members = new[] { Logins.Facilitator, Logins.Contributor }.Select(login => new { login, role = "facilitator", is_sponsor = login == Logins.Facilitator }).ToArray();
            (await facilitator.PutAsync($"/api/projects/{project.Id}/members", members, await project.ProjectVersionAsync())).Ok();
        }
        // The host of the tests on SQL Server runs in server mode, the one on SQLite in desktop mode.
        PhotoDetailGesture Play() => new(project.RootMapId, step, Jpeg, kind == EngineKind.SqlServer) { ["lane"] = compta.ToString() };
        return (project, step, Play(), Play(), Anthropic(host));
    }

    /// <summary>The reading and the preview of one person, as the page chains them; the version of the preview is bound, and the next one.</summary>
    private static async Task<JsonElement> ReadAndPreviewAsync(PhotoDetailGesture gesture, ApiClient caller, TestConnector connector)
    {
        connector.Next(PhotoDetailGesture.Answer);
        gesture.Stream(await gesture.SendAsync(caller, "reading"));
        var preview = gesture.Served("preview", await gesture.SendAsync(caller, "preview"));
        gesture["next_version"] = (gesture.Number("version") + 1).ToString(CultureInfo.InvariantCulture);
        return preview;
    }

    [Theory]
    [MemberData(nameof(Engines.All), MemberType = typeof(Engines))]
    public async Task The_gesture_as_the_page_sends_it_is_read_previewed_written_with_its_photo_and_undone(EngineKind kind)
    {
        var (project, step, gesture, _, connector) = await BenchAsync(kind);
        using var facilitator = project.Facilitator;
        Assert.False((await facilitator.GetAsync("/api/me")).Ok().GetProperty("is_admin").GetBoolean());

        gesture.Served("status", await gesture.SendAsync(facilitator, "status"));
        var prompts = connector.Prompts.Count;
        await ReadAndPreviewAsync(gesture, facilitator, connector);
        Assert.Equal(prompts + 1, connector.Prompts.Count);
        Assert.Null(DetailOf(await project.MapAsync(), step));

        gesture.Served("writing", await gesture.SendAsync(facilitator, "writing"));
        var detail = gesture.Id("detail");
        Assert.Equal(detail, DetailOf(await project.MapAsync(), step));
        var filled = await project.MapAsync(detail);
        Assert.Equal(["Classer le dossier", "Contrôler les pièces", "Déposer le dossier"], Labels(filled));
        // What the preview said of the lanes is what is written: the copy of the lane of the map, then the lane made as read, to check.
        Assert.Equal(new[] { ("Compta", false), ("Client", true) },
            filled.GetProperty("lanes").EnumerateArray().Select(lane => (lane.GetProperty("name").GetString()!, lane.GetProperty("needs_review").GetBoolean())).ToArray());
        // The photo the page sent without a name is an image of the new detail, named by the host, served in its bytes.
        var photo = Assert.Single(await ImagesAsync(facilitator, detail));
        Assert.Equal(("photo-1.jpg", "photo"), (photo.GetProperty("name").GetString(), photo.GetProperty("kind").GetString()));
        Assert.Equal(Jpeg, (await facilitator.GetAsync($"/api/attachments/{photo.GetProperty("id").GetGuid()}/content")).Bytes);

        // The undo the page sends from the map of the step takes the detail and its photo away, and names the kind the page has a text for.
        gesture.Served("undo", await gesture.SendAsync(facilitator, "undo"));
        Assert.Null(DetailOf(await project.MapAsync(), step));
        (await facilitator.GetAsync($"/api/maps/{detail}")).Refused(404, "INTROUVABLE");
        (await facilitator.GetAsync($"/api/attachments/{photo.GetProperty("id").GetGuid()}/content")).Refused(404, "INTROUVABLE");
    }

    [Theory]
    [MemberData(nameof(Engines.All), MemberType = typeof(Engines))]
    public async Task Two_facilitators_fill_the_same_step_the_second_is_told_the_conflict_and_nothing_is_written_twice(EngineKind kind)
    {
        var (project, step, hers, his, connector) = await BenchAsync(kind);
        using var facilitator = project.Facilitator;
        using var colleague = project.Contributor;
        // Both read their photo and are shown a preview of the same state of the project.
        await ReadAndPreviewAsync(hers, facilitator, connector);
        await ReadAndPreviewAsync(his, colleague, connector);
        Assert.Equal(hers["version"], his["version"]);

        hers.Served("writing", await hers.SendAsync(facilitator, "writing"));
        var first = hers.Id("detail");
        // The colleague writes under the version of his preview, now stale: refused whole, as the page reads it.
        his.Served("conflict", await his.SendAsync(colleague, "writing"));
        Assert.Equal(first, DetailOf(await project.MapAsync(), step));
        Assert.Single(await ImagesAsync(facilitator, first));
        Assert.Equal(hers.Number("next_version"), (await project.MapAsync()).GetProperty("structure_version").GetInt32());

        // The page asks the preview again: the same reading, now a replacement of what the first one wrote, photo included.
        his.Forget("version");
        var again = (await his.SendAsync(colleague, "preview")).Ok();
        Assert.Equal(hers.Number("next_version"), again.GetProperty("structure_version").GetInt32());
        var replaced = again.GetProperty("replaced");
        Assert.Equal((1, 3, 0, 1), (replaced.GetProperty("maps").GetInt32(), replaced.GetProperty("steps").GetInt32(), replaced.GetProperty("notes").GetInt32(),
            replaced.GetProperty("images").GetInt32()));
        his["version"] = hers["next_version"];
        his["next_version"] = (hers.Number("next_version") + 1).ToString(CultureInfo.InvariantCulture);
        // He fills the detail, the box of the photo unticked: his detail takes the place of hers, without an image.
        his.Served("writing", await his.SendAsync(colleague, "writing_without_photo"));
        var second = his.Id("detail");
        Assert.NotEqual(first, second);
        Assert.Equal(second, DetailOf(await project.MapAsync(), step));
        Assert.Empty(await ImagesAsync(colleague, second));
        (await facilitator.GetAsync($"/api/maps/{first}")).Refused(404, "INTROUVABLE");

        // His undo gives her detail back, with its photo.
        his.Served("undo", await his.SendAsync(colleague, "undo"));
        Assert.Equal(first, DetailOf(await project.MapAsync(), step));
        Assert.Equal("photo-1.jpg", Assert.Single(await ImagesAsync(facilitator, first)).GetProperty("name").GetString());
    }

    /// <summary>What the colleague does meanwhile: she deletes the step, or opens a frame under its detail; gives the refusal the step then owes.</summary>
    private static async Task<(int Status, string Code)> ChangeAsync(ApiProject project, ApiClient facilitator, Guid step, string change)
    {
        if (change == "gone")
        {
            (await facilitator.DeleteAsync($"/api/steps/{step}?sub_map=delete", await project.StepVersionAsync(step))).Ok();
            return (404, "INTROUVABLE");
        }
        var detail = DetailOf(await project.MapAsync(), step)!.Value;
        var macro = (await project.MapAsync(detail)).GetProperty("steps").EnumerateArray().Single(found => found.GetProperty("label").GetString() == "Orienter");
        (await facilitator.PostAsync($"/api/steps/{macro.GetProperty("id").GetGuid()}/dissolve", null, macro.GetProperty("version").GetInt32())).Ok();
        return (409, "REMONTEE_EN_COURS_DESSOUS");
    }

    /// <summary>A step that already has a detail of two levels, which a frame can be opened under.</summary>
    private static async Task DetailedAsync(ApiProject project, ApiClient facilitator, Guid step)
    {
        var version = (await project.MapAsync()).GetProperty("structure_version").GetInt32();
        (await facilitator.PostAsync($"/api/steps/{step}/replace-pmap", new { content = Former }, version)).Ok();
    }

    [Theory]
    [MemberData(nameof(Meanwhile))]
    public async Task A_colleague_deletes_the_step_or_opens_a_frame_after_the_preview_the_writing_is_refused_and_the_preview_asked_again_says_why(EngineKind kind, string change)
    {
        var (project, step, _, his, connector) = await BenchAsync(kind);
        using var facilitator = project.Facilitator;
        using var colleague = project.Contributor;
        await DetailedAsync(project, facilitator, step);
        his.Forget("lane");
        connector.Next(PhotoDetailGesture.Answer);
        his.Stream(await his.SendAsync(colleague, "reading"));
        his["version"] = (await his.SendAsync(colleague, "preview")).Ok().GetProperty("structure_version").GetInt32().ToString(CultureInfo.InvariantCulture);

        var (status, code) = await ChangeAsync(project, facilitator, step, change);
        var after = (await project.MapAsync()).GetProperty("structure_version").GetInt32();
        // His writing, under the version of his preview, writes nothing. A frame opened moved the version: a conflict. A
        // step deleted is judged before the version: not found, never a conflict (the page asks its preview again on both).
        his.Served(change == "gone" ? "gone" : "conflict", await his.SendAsync(colleague, "writing"));
        // The page asks the preview again, and this refusal is the one it shows (the record gives it to the dialog).
        var refused = await his.SendAsync(colleague, "preview");
        refused.Refused(status, code);
        his.Served(change, refused);
        Assert.Equal(after, (await project.MapAsync()).GetProperty("structure_version").GetInt32());
    }

    [Theory]
    [MemberData(nameof(Meanwhile))]
    public async Task A_colleague_deletes_the_step_or_opens_a_frame_before_or_during_the_reading_nothing_is_sent_after_and_a_reading_under_way_is_not_lost(EngineKind kind, string change)
    {
        var (project, step, _, his, connector) = await BenchAsync(kind);
        using var facilitator = project.Facilitator;
        using var colleague = project.Contributor;
        await DetailedAsync(project, facilitator, step);

        // The provider holds his reading; she changes the project meanwhile. No unit of work waits on the provider: she is not held.
        connector.Next(PhotoDetailGesture.Answer);
        var held = connector.Hold();
        var reading = his.SendAsync(colleague, "reading");
        (int Status, string Code) owed;
        try
        {
            await held.WaitAsync(ReadRace.Patience, TestContext.Current.CancellationToken);
            owed = await ChangeAsync(project, facilitator, step, change);
        }
        finally
        {
            // Whatever happened, the provider answers: a reading left held would hold the host of the class.
            connector.Open();
        }
        var (status, code) = owed;
        // The reading paid for comes back whole; the preview that follows says why nothing can be filled.
        var lines = his.Stream(await reading);
        Assert.Equal(PhotoDetailGesture.Answer, lines[^1].GetProperty("raw_text").GetString());
        var refused = await his.SendAsync(colleague, "preview");
        refused.Refused(status, code);
        his.Served(change, refused);

        // A reading asked after her change is refused before the provider is called: no photo leaves.
        var prompts = connector.Prompts.Count;
        (await his.SendAsync(colleague, "reading")).Refused(status, code);
        Assert.Equal(prompts, connector.Prompts.Count);
    }
}
