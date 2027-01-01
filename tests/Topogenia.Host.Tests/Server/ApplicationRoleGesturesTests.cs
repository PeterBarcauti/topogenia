// ApplicationRoleGesturesTests.cs
// The gestures of the 3.6 one by one with the rights the host holds in operation (3.6, lot 13, E-2): notes, images, sheets, languages, milestones, target states, proposals, the capture of a whiteboard, the settings, the trash, the retention of the audit; and the detail of a step filled from a photo (3.7, lot B).

using System.Globalization;
using System.Text.Json;
using Microsoft.Extensions.DependencyInjection;
using Topogenia.Application.Assistant;
using Topogenia.Application.Ports;
using Topogenia.Host.Tests.Api;
using Topogenia.Host.Tests.Exchange;
using Topogenia.Host.Tests.Infrastructure;
using Topogenia.Host.Tests.Sheets;
using Topogenia.Host.Tests.Steps;
using Topogenia.Persistence.Tests.Infrastructure;
using static Topogenia.Host.Tests.Milestones.MilestoneCalls;

namespace Topogenia.Host.Tests.Server;

/// <summary>
/// In server mode the host runs as the application role alone, whom the server refuses to rewrite a history (ADR 032): a
/// gesture that would do so answers 500 here, and nowhere else in the tests. In desktop mode, which has no role, the same
/// gestures run on the data file: what they answer is thus proven on both databases.
/// </summary>
public sealed class ApplicationRoleGesturesTests(OperationHosts hosts) : IClassFixture<OperationHosts>
{
    private static CancellationToken Token => TestContext.Current.CancellationToken;

    private static Task<ApiResponse> AttachAsync(ApiClient caller, Guid mapId, byte[] content) =>
        caller.SendAsync(HttpMethod.Post, $"/api/maps/{mapId}/attachments?kind=photo", content, null, ("X-File-Name", "tableau.png"));

    private static async Task<JsonElement[]> ImagesAsync(ApiProject project, ApiClient caller) =>
        [.. (await caller.GetAsync($"/api/maps/{project.RootMapId}/attachments")).Ok().EnumerateArray()];

    [Theory]
    [MemberData(nameof(Engines.All), MemberType = typeof(Engines))]
    public async Task The_notes_and_the_images_of_a_map_are_added_changed_and_removed(EngineKind kind)
    {
        var project = await ApiProject.CreateAsync(await hosts.OfAsync(kind));
        using var facilitator = project.Facilitator;
        var step = await StepSheets.StepAsync(project, 0);
        var note = await project.AddNoteAsync(facilitator, "Voir le quai", step);
        await project.AddNoteAsync(facilitator, "Voir la porte", step);
        (await facilitator.PatchAsync($"/api/notes/{note}", new { text = "Voir le quai nord" }, await project.NoteVersionAsync(note))).Ok();
        (await facilitator.PutAsync($"/api/notes/{note}/rank", new { position = 1 }, await project.NoteVersionAsync(note))).Ok();
        Assert.Equal("Voir le quai nord", (await project.NoteAsync(note)).GetProperty("text").GetString());
        Assert.InRange((await facilitator.DeleteAsync($"/api/notes/{note}", await project.NoteVersionAsync(note))).Status, 200, 204);
        Assert.Single(await project.NotesAsync(facilitator));

        var (first, second) = (CapturePhotos.Png(640, 480), CapturePhotos.Png(320, 200));
        Assert.InRange((await AttachAsync(facilitator, project.RootMapId, first)).Status, 200, 201);
        var image = Assert.Single(await ImagesAsync(project, facilitator));
        Assert.Equal(first, (await facilitator.GetAsync($"/api/attachments/{IdOf(image)}/content")).Bytes);
        (await facilitator.SendAsync(HttpMethod.Put, $"/api/attachments/{IdOf(image)}/content", second, VersionOf(image))).Ok();
        var replaced = Assert.Single(await ImagesAsync(project, facilitator));
        Assert.Equal(second, (await facilitator.GetAsync($"/api/attachments/{IdOf(replaced)}/content")).Bytes);
        Assert.InRange((await facilitator.DeleteAsync($"/api/attachments/{IdOf(replaced)}", VersionOf(replaced))).Status, 200, 204);
        Assert.Empty(await ImagesAsync(project, facilitator));
    }

    private static async Task ValidateSheetAsync(ApiClient facilitator, Guid step, string purpose)
    {
        (await facilitator.PutAsync($"/api/steps/{step}/sheet", new
        {
            fields = new { purpose = new { value = purpose }, tools = new { value = "Jauge" } },
            procedure = new[] { new { text = "Relever la cote", tool = "Jauge" } }, free_text = "Voir le classeur",
        }, await StepSheets.ReadVersionAsync(facilitator, step))).Ok();
        (await facilitator.PostAsync($"/api/steps/{step}/sheet/validate", null, await StepSheets.ReadVersionAsync(facilitator, step))).Ok();
    }

    /// <summary>The frozen version of a sheet keeps its translations when a next one is validated, then when the language of origin changes: two histories written.</summary>
    [Theory]
    [MemberData(nameof(Engines.All), MemberType = typeof(Engines))]
    public async Task A_sheet_validated_twice_and_its_project_change_of_language_and_a_pain_point_is_followed(EngineKind kind)
    {
        var project = await ApiProject.CreateAsync(await hosts.OfAsync(kind));
        using var facilitator = project.Facilitator;
        var (producer, step) = (await StepSheets.StepAsync(project, 0, "Préparer"), await StepSheets.StepAsync(project, 1, "Mesurer"));
        await ValidateSheetAsync(facilitator, step, "Relever les mesures");
        Assert.True(await ProjectTranslations.TranslateAllAsync(facilitator, project.Id, "en") > 0);
        await ValidateSheetAsync(facilitator, step, "Relever toutes les mesures");

        var made = (await facilitator.PostAsync($"/api/steps/{producer}/documents", new { direction = "output", name = "Bon" })).Ok();
        var document = made.GetProperty("outputs")[0].GetProperty("document").GetProperty("id").GetGuid();
        var used = (await facilitator.PutAsync($"/api/steps/{step}/uses/{document}", new { pain_point = "Double saisie", lost_hours_per_month = 2m }, StepSheets.NoRecord)).Ok();
        var point = Assert.Single(used.GetProperty("pain_points").EnumerateArray());
        (await facilitator.PutAsync($"/api/steps/{step}/pain-points/{IdOf(point)}/status", new { status = "implemented" }, VersionOf(point))).Ok();

        Assert.True(await ProjectTranslations.TranslateAllAsync(facilitator, project.Id, "en") > 0);
        (await facilitator.PutAsync($"/api/projects/{project.Id}/origin-language", new { language = "en" }, await project.ProjectVersionAsync())).Ok();
        var sheet = (await facilitator.GetAsync($"/api/steps/{step}/sheet")).Ok();
        Assert.Equal("implemented", Assert.Single(sheet.GetProperty("pain_points").EnumerateArray()).GetProperty("status").GetString());
    }

    /// <summary>The bytes of a photo that a milestone alone cites leave with it, its frozen content too: both deleted, neither rewritten.</summary>
    [Theory]
    [MemberData(nameof(Engines.All), MemberType = typeof(Engines))]
    public async Task A_milestone_and_a_target_state_are_set_refreshed_and_removed_with_the_photo_they_alone_cite(EngineKind kind)
    {
        var host = await hosts.OfAsync(kind);
        var project = await ApiProject.CreateAsync(host);
        using var admin = host.As(Logins.Admin);
        using var facilitator = project.Facilitator;
        await StepSheets.StepAsync(project, 0, "Recevoir");
        Assert.InRange((await AttachAsync(facilitator, project.RootMapId, CapturePhotos.Png(640, 480))).Status, 200, 201);
        var milestone = await SetAsync(project, "Au départ");
        var image = Assert.Single(await ImagesAsync(project, facilitator));
        Assert.InRange((await facilitator.DeleteAsync($"/api/attachments/{IdOf(image)}", VersionOf(image))).Status, 200, 204);

        var target = (await admin.PostAsync($"/api/projects/{project.Id}/target", new { code = ApiProject.NewCode(), name = "Cible", label = "Au départ" })).Ok(201).GetProperty("id").GetGuid();
        await StepSheets.StepAsync(project, 1, "Traiter");
        Assert.InRange((await admin.PostAsync($"/api/projects/{target}/baseline", new { label = "Un mois après" })).Status, 200, 201);
        Assert.InRange((await facilitator.DeleteAsync(Milestone(project.Id, IdOf(milestone)), VersionOf(milestone))).Status, 200, 204);
        Assert.Empty(Of((await facilitator.GetAsync(MilestonesUrl(project.Id))).Ok()));
    }

    [Theory]
    [MemberData(nameof(Engines.All), MemberType = typeof(Engines))]
    public async Task Each_gesture_that_makes_a_project_from_another_one_goes_through(EngineKind kind)
    {
        var host = await hosts.OfAsync(kind);
        var project = await ApiProject.CreateAsync(host);
        using var admin = host.As(Logins.Admin);
        await StepSheets.StepAsync(project, 0, "Recevoir");
        foreach (var gesture in Births.All)
        {
            var born = await (await Births.OfAsync(project, gesture))(admin, ApiProject.NewCode());
            Assert.True(born.Status == 201, $"{gesture}: {born.Status} {born.Body}");
        }
    }

    [Theory]
    [MemberData(nameof(Engines.All), MemberType = typeof(Engines))]
    public async Task The_settings_of_a_person_of_a_project_and_of_the_assistant_are_saved_and_a_whiteboard_is_captured(EngineKind kind)
    {
        var host = await hosts.OfAsync(kind);
        var project = await ApiProject.CreateAsync(host);
        using var admin = host.As(Logins.Admin);
        var me = (await admin.GetAsync("/api/me")).Ok();
        // The host is shared by the class and a project is born in the language of its creator: the administrator is given back the one
        // read, or French, the default of the application, when the profile holds none of its own.
        var before = me.GetProperty("language").GetString() is { Length: > 0 } own ? own : "fr";
        (await admin.PatchAsync("/api/me", new { language = "en" }, me.GetProperty("version").GetInt32())).Ok();
        try
        {
            (await admin.PutAsync($"/api/projects/{project.Id}/members", new[] { new { login = Logins.Facilitator, role = "facilitator", is_sponsor = true } }, await project.ProjectVersionAsync())).Ok();
            (await admin.PutAsync("/api/admin/assistant", new { connector = "anthropic", secret = "sk-ant-test-role-0123456789", allowed_classifications = new[] { "internal" } },
                (await admin.GetAsync("/api/admin/assistant")).Ok().GetProperty("version").GetInt32())).Ok();

            host.Services.GetServices<IAssistantConnector>().OfType<TestConnector>().Single(connector => connector.Kind == AssistantConnector.Anthropic).Next("Rien.");
            var capture = await admin.PostAsync("/api/assistant/capture", new { files = new[] { new { name = "tableau.png", data = Convert.ToBase64String(CapturePhotos.Png(800, 600)) } } });
            Assert.Equal(200, capture.Status);
            Assert.Contains("\"type\":\"reply\"", capture.Body, StringComparison.Ordinal);
        }
        finally
        {
            var back = (await admin.GetAsync("/api/me")).Ok();
            (await admin.PatchAsync("/api/me", new { language = before }, back.GetProperty("version").GetInt32())).Ok();
            // The settings of a new installation: no connector, which removes the key, and the internal projects alone.
            (await admin.PutAsync("/api/admin/assistant", new { connector = "none", allowed_classifications = new[] { "internal" } },
                (await admin.GetAsync("/api/admin/assistant")).Ok().GetProperty("version").GetInt32())).Ok();
        }
    }

    /// <summary>
    /// The four routes of « detail from a photo » and the undo, by the requests the page sends (the record shared with
    /// the interface): the photo read for a map, the preview, the writing that deletes the former detail, builds the new
    /// one and keeps the bytes of the photo beside the core, then the undo that brings the former one back.
    /// </summary>
    [Theory]
    [MemberData(nameof(Engines.All), MemberType = typeof(Engines))]
    public async Task A_capture_on_a_map_and_the_filling_of_a_detail_run_under_the_role_of_the_application(EngineKind kind)
    {
        var host = await hosts.OfAsync(kind);
        var project = await ApiProject.CreateAsync(host);
        using var admin = host.As(Logins.Admin);
        using var facilitator = project.Facilitator;
        var step = await StepSheets.StepAsync(project, 0);
        var (former, _) = await StructureCalls.DetailAsync(project, step);
        var photo = CapturePhotos.Jpeg(2048, 1536, before: CapturePhotos.Profile());
        Assert.InRange((await AttachAsync(facilitator, former, CapturePhotos.Png(640, 480))).Status, 200, 201);
        var gesture = new PhotoDetailGesture(project.RootMapId, step, photo, kind == EngineKind.SqlServer);
        (await admin.PutAsync("/api/admin/assistant", new { connector = "anthropic", secret = "sk-ant-test-role-0123456789", allowed_classifications = new[] { "internal" } },
            (await admin.GetAsync("/api/admin/assistant")).Ok().GetProperty("version").GetInt32())).Ok();
        try
        {
            gesture.Served("status", await gesture.SendAsync(facilitator, "status"));
            host.Services.GetServices<IAssistantConnector>().OfType<TestConnector>().Single(connector => connector.Kind == AssistantConnector.Anthropic).Next(PhotoDetailGesture.Answer);
            gesture.Stream(await gesture.SendAsync(facilitator, "reading"));
            // The former detail holds an image: the preview counts it, the writing deletes it with its map.
            var preview = (await gesture.SendAsync(facilitator, "preview")).Ok();
            Assert.Equal((1, 1), (preview.GetProperty("replaced").GetProperty("maps").GetInt32(), preview.GetProperty("replaced").GetProperty("images").GetInt32()));
            gesture["version"] = preview.GetProperty("structure_version").GetInt32().ToString(CultureInfo.InvariantCulture);
            var detail = Assert.Single((await gesture.SendAsync(facilitator, "writing")).Ok().Ids());
            var kept = Assert.Single((await facilitator.GetAsync($"/api/maps/{detail}/attachments")).Ok().EnumerateArray());
            Assert.Equal(photo, (await facilitator.GetAsync($"/api/attachments/{IdOf(kept)}/content")).Bytes);

            gesture.Served("undo", await gesture.SendAsync(facilitator, "undo"));
            Assert.Single((await facilitator.GetAsync($"/api/maps/{former}/attachments")).Ok().EnumerateArray());
            (await facilitator.GetAsync($"/api/maps/{detail}")).Refused(404, "INTROUVABLE");
        }
        finally
        {
            (await admin.PutAsync("/api/admin/assistant", new { connector = "none", allowed_classifications = new[] { "internal" } },
                (await admin.GetAsync("/api/admin/assistant")).Ok().GetProperty("version").GetInt32())).Ok();
        }
    }

    /// <summary>The purge of a project deletes its histories, the retention of the audit deletes its lines: no update of either.</summary>
    [Theory]
    [MemberData(nameof(Engines.All), MemberType = typeof(Engines))]
    public async Task A_project_with_its_histories_is_purged_and_the_audit_is_cut_at_its_retention(EngineKind kind)
    {
        await using var host = await ApiHost.StartInOperationAsync(kind);
        var project = await ApiProject.CreateAsync(host);
        using var admin = host.As(Logins.Admin);
        using (var facilitator = project.Facilitator)
        {
            await ValidateSheetAsync(facilitator, await StepSheets.StepAsync(project, 0, "Mesurer"), "Relever les mesures");
            await SetAsync(project, "Au départ");
            Assert.InRange((await facilitator.DeleteAsync($"/api/notes/{await project.AddNoteAsync(facilitator, "Voir le quai")}", 1)).Status, 200, 204);
        }
        await CoreGestures.PurgeAsync(host, 400);
        (await admin.DeleteAsync($"/api/projects/{project.Id}?confirmation={project.Code}", await project.ProjectVersionAsync())).Ok(204);
        Assert.InRange((await admin.DeleteAsync($"/api/trash/{project.Id}")).Status, 200, 204);

        await using var scope = host.Services.CreateAsyncScope();
        Assert.Null(await scope.ServiceProvider.GetRequiredService<IWorkspaceStore>().LoadAsync(project.Id, WorkspaceContent.All, Token));
        Assert.True(await scope.ServiceProvider.GetRequiredService<IAuditStore>().RemoveBeforeAsync(DateTime.UtcNow.AddDays(1), Token) > 0);
    }
}
