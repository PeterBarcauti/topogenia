// LeftOutRoutesTests.cs
// What a package, a .pmap copy and a duplication leave out, told and never silent (3.6, lot 13, Q4, additif point 8): the option « Compatible 3.5 », the exact count by kind before the person confirms and in the headers of the file, the images and the witnesses « to review » a .pmap never carries.

using System.IO.Compression;
using System.Text.Json;
using Topogenia.Application.Audit;
using Topogenia.Host.Api.Exchange;
using Topogenia.Host.Tests.Infrastructure;
using Topogenia.Host.Tests.Sheets;
using Topogenia.Host.Tests.Steps;
using Topogenia.Persistence.Tests.Infrastructure;

namespace Topogenia.Host.Tests.Exchange;

public sealed class LeftOutRoutesTests(ApiHosts hosts) : IClassFixture<ApiHosts>
{
    /// <summary>What the package of <see cref="SceneAsync"/> leaves out for the 3.5: two notes with a translation, three marks, one image, one witness and the translations of two texts.</summary>
    private const string Everything = "translations=3, stale_marks=1, notes=2, attachments=1, review_marks=3, tools=0, milestones=0";

    /// <summary>
    /// A project with something of each kind the 3.6 adds: the notes and the marks of an inserted file, one note translated,
    /// an image, a sheet whose purpose and actor are translated, and a label whose translation is « to review ».
    /// </summary>
    private async Task<ApiProject> SceneAsync(EngineKind kind)
    {
        var project = await ApiProject.CreateAsync(await hosts.OfAsync(kind));
        using var facilitator = project.Facilitator;
        var detail = await project.InsertMarkedAsync();
        var note = (await project.NotesAsync(facilitator, detail))[0];
        await TranslateAsync("note", note.GetProperty("id").GetGuid(), new { translations = new { en = "Read on the door" } }, note.GetProperty("version").GetInt32());
        (await facilitator.SendAsync(HttpMethod.Post, $"/api/maps/{project.RootMapId}/attachments?kind=photo", CapturePhotos.Png(40, 30), null, ("X-File-Name", "photo.png"))).Ok();
        var step = (await project.AddStepAsync(0, "Mesurer")).Id;
        (await facilitator.PutAsync($"/api/steps/{step}/sheet", new { fields = new { actor = new { value = "Équipe du matin" }, purpose = new { value = "Relever la cote" } } }, 0)).Ok();
        var sheet = (await facilitator.GetAsync($"/api/steps/{step}/sheet")).Ok();
        var (sheetId, sheetVersion) = (sheet.GetProperty("sheet_id").GetGuid(), StepSheets.VersionOf(sheet));
        await TranslateAsync("sheet", sheetId, new { field = "purpose", translations = new { en = "Read the dimension" } }, sheetVersion);
        await TranslateAsync("sheet", sheetId, new { field = "actor", translations = new { en = "Morning team" } }, sheetVersion);
        await TranslateAsync("step", step, new { translations = new { en = "Measure" } }, await project.StepVersionAsync(step));
        (await facilitator.PatchAsync($"/api/steps/{step}", new { label = "Mesurer deux fois" }, await project.StepVersionAsync(step))).Ok();
        return project;

        // The version read is the one of what bears the text, which a translation leaves as it is (ADR 045).
        async Task TranslateAsync(string type, Guid id, object body, int version) =>
            (await facilitator.PutAsync($"/api/projects/{project.Id}/translations/{type}/{id}", body, version)).Ok();
    }

    private static string ManifestVersion(byte[] package)
    {
        using var archive = new ZipArchive(new MemoryStream(package), ZipArchiveMode.Read);
        using var manifest = JsonDocument.Parse(archive.GetEntry("manifest.json")!.Open());
        return manifest.RootElement.GetProperty("formatVersion").GetString()!;
    }

    private static async Task<int> ExportEventsAsync(ApiProject project)
    {
        using var admin = project.Admin;
        return (await admin.GetAsync($"/api/admin/audit?project_id={project.Id}&kind={AuditKinds.ProjectExported}&limit=100")).Ok().GetArrayLength();
    }

    /// <summary>The counts of a JSON reply in the form of the headers, without their total.</summary>
    private static string Counts(JsonElement counts) => string.Join(", ", counts.EnumerateObject().Where(count => count.Name != "total").Select(count => $"{count.Name}={count.Value.GetInt32()}"));

    [Theory]
    [MemberData(nameof(Engines.All), MemberType = typeof(Engines))]
    public async Task An_export_compatible_with_the_3_5_is_counted_before_and_says_what_it_left_out(EngineKind kind)
    {
        var project = await SceneAsync(kind);
        using var facilitator = project.Facilitator;
        var url = $"/api/projects/{project.Id}/export";
        const string Nothing = "translations=0, stale_marks=0, notes=0, attachments=0, review_marks=0, tools=0, milestones=0";

        // Counted first, without any event of export: nothing left the application. The format is the oldest that holds the rest, 2.5 at most.
        var before = (await facilitator.PostAsync($"{url}/left-out", new { without_people = true, compatible_35 = true })).Ok();
        Assert.Equal(("2.1", Everything, 10), (before.GetProperty("format_version").GetString(), Counts(before.GetProperty("left_out")), before.GetProperty("left_out").GetProperty("total").GetInt32()));
        var whole = (await facilitator.PostAsync($"{url}/left-out", new { without_people = true })).Ok();
        Assert.Equal(("2.6", Nothing, 0), (whole.GetProperty("format_version").GetString(), Counts(whole.GetProperty("left_out")), whole.GetProperty("left_out").GetProperty("total").GetInt32()));
        Assert.Equal(0, await ExportEventsAsync(project));

        // The file says the same, in its headers, and opens under the version it names.
        foreach (var (body, version, left) in new (object, string, string)[] { (new { without_people = true, compatible_35 = true }, "2.1", Everything), (new { without_people = true }, "2.6", Nothing) })
        {
            var package = await facilitator.PostAsync(url, body);
            Assert.True(package.Status == 200, package.Body);
            Assert.Equal((version, version, left), (ManifestVersion(package.Bytes), package.Headers[ExchangeApi.FormatVersionHeader], package.Headers[ExchangeApi.LeftOutHeader]));
        }
        Assert.Equal(2, await ExportEventsAsync(project));
    }

    [Theory]
    [MemberData(nameof(Engines.All), MemberType = typeof(Engines))]
    public async Task The_count_of_an_export_belongs_to_whoever_may_export(EngineKind kind)
    {
        var project = await ApiProject.CreateAsync(await hosts.OfAsync(kind));
        using var contributor = project.Contributor;
        using var stranger = project.Stranger;
        using var facilitator = project.Facilitator;
        var url = $"/api/projects/{project.Id}/export/left-out";
        (await contributor.PostAsync(url, new { without_people = true })).Refused(403, "ACCES_REFUSE");
        (await stranger.PostAsync(url, new { without_people = true })).Refused(404, "INTROUVABLE");
        Assert.Equal("without_people", (await facilitator.PostAsync(url, new { compatible_35 = true })).Refused(400, "CHAMP_OBLIGATOIRE").GetProperty("field").GetString());
        (await stranger.GetAsync($"/api/projects/{project.Id}/pmap/left-out")).Refused(404, "INTROUVABLE");
        // Nothing the 3.6 adds: the oldest format that holds the project, and nothing left out either way.
        Assert.Equal(0, (await facilitator.PostAsync(url, new { without_people = true, compatible_35 = true })).Ok().GetProperty("left_out").GetProperty("total").GetInt32());
    }

    [Theory]
    [MemberData(nameof(Engines.All), MemberType = typeof(Engines))]
    public async Task A_pmap_copy_says_the_images_and_the_witnesses_it_never_carries_and_what_the_option_left_out(EngineKind kind)
    {
        var project = await SceneAsync(kind);
        using var facilitator = project.Facilitator;
        var url = $"/api/projects/{project.Id}/pmap";

        foreach (var (query, version, left) in new[]
        {
            ("?with_sheets=true", "\"1.7\"", "attachments=1, stale_marks=1, notes=0, review_marks=0, translations=0"),
            ("?with_sheets=true&compatible_35=true", "\"1.6\"", "attachments=1, stale_marks=1, notes=2, review_marks=3, translations=3"),
        })
        {
            Assert.Equal(left, Counts((await facilitator.GetAsync($"{url}/left-out{query}")).Ok()));
            var copy = await facilitator.GetAsync(url + query);
            Assert.True(copy.Status == 200, copy.Body);
            Assert.Equal(left, copy.Headers[PmapApi.LeftOutHeader]);
            Assert.Equal(version == "\"1.7\"", copy.Body.Contains("\"version\": \"1.7\"", StringComparison.Ordinal));
            Assert.Equal(version == "\"1.7\"", copy.Body.Contains("Lu sur la porte", StringComparison.Ordinal));
        }
        Assert.Equal(2, await ExportEventsAsync(project));
        Assert.Equal("compatible_35", (await facilitator.GetAsync($"{url}?compatible_35=oui")).Refused(400, "VALEUR_INVALIDE").GetProperty("field").GetString());
    }

    [Theory]
    [MemberData(nameof(Engines.All), MemberType = typeof(Engines))]
    public async Task A_reader_counts_nothing_of_the_drafts_he_does_not_read(EngineKind kind)
    {
        var project = await SceneAsync(kind);
        using var reader = project.Reader;
        // The sheet was never validated: neither its texts nor the number of its translations are his, only the one of the note.
        Assert.Equal("attachments=1, stale_marks=1, notes=2, review_marks=3, translations=1",
            Counts((await reader.GetAsync($"/api/projects/{project.Id}/pmap/left-out?with_sheets=true&compatible_35=true")).Ok()));
    }

    [Theory]
    [MemberData(nameof(Engines.All), MemberType = typeof(Engines))]
    public async Task The_copy_of_a_map_and_a_duplication_announce_the_images_they_leave(EngineKind kind)
    {
        var project = await SceneAsync(kind);
        using var facilitator = project.Facilitator;
        using var admin = project.Admin;
        var url = $"/api/maps/{project.RootMapId}/pmap";

        Assert.Equal("attachments=1, stale_marks=1, notes=0, review_marks=0, translations=0", (await facilitator.GetAsync(url)).Headers[PmapApi.LeftOutHeader]);
        var compatible = await facilitator.GetAsync($"{url}?purpose=copy&compatible_35=true");
        Assert.Equal("attachments=1, stale_marks=1, notes=2, review_marks=3, translations=3", compatible.Headers[PmapApi.LeftOutHeader]);
        Assert.DoesNotContain("Lu sur la porte", compatible.Body, StringComparison.Ordinal);
        Assert.Equal("compatible_35", (await facilitator.GetAsync($"{url}?purpose=pdf&compatible_35=true")).Refused(400, "VALEUR_INVALIDE").GetProperty("field").GetString());
        // A text shown or printed is not kept: it announces nothing.
        Assert.False((await facilitator.GetAsync($"{url}?purpose=view")).Headers.ContainsKey(PmapApi.LeftOutHeader));

        var duplicated = await admin.PostAsync($"/api/projects/{project.Id}/duplicate", new { code = ApiProject.NewCode() });
        var copy = duplicated.Ok(201);
        Assert.Equal("attachments=1, stale_marks=1, notes=0, review_marks=0, translations=0", duplicated.Headers[PmapApi.LeftOutHeader]);
        Assert.Equal(0, (await admin.GetAsync($"/api/maps/{copy.GetProperty("root_map_id").GetGuid()}/attachments")).Ok().GetArrayLength());
    }

    /// <summary>
    /// A file has one language, and its opening refuses an original beyond its bound, which a translation may pass by half:
    /// a text of another language whose translation is too long to take its place stays as it was written. That translation
    /// is not in the file, and the copy says it: before it is confirmed, with the file, and after a duplication.
    /// </summary>
    [Theory]
    [MemberData(nameof(Engines.All), MemberType = typeof(Engines))]
    public async Task A_translation_too_long_for_the_file_is_counted_among_what_it_leaves_out(EngineKind kind)
    {
        var project = await ApiProject.CreateAsync(await hosts.OfAsync(kind));
        using var facilitator = project.Facilitator;
        using var admin = project.Admin;
        var french = new string('é', 2500);
        var content = JsonSerializer.Serialize(new
        {
            format = "topogenia", version = "1.7", project = new { name = "Letters", language = "en" },
            map = new
            {
                lanes = new[] { new { id = "l1", name = "Post room" } }, flows = Array.Empty<object>(),
                steps = new[] { new { id = "s1", lane = "l1", label = "Weigh the letter", notes = new[] { new { text = "Too heavy", translations = new { fr = french } } } } },
            },
        });
        var insert = $"/api/maps/{project.RootMapId}/insert-pmap";
        var version = (await facilitator.PostAsync($"{insert}/preview", new { content })).Ok().GetProperty("structure_version").GetInt32();
        (await facilitator.PostAsync(insert, new { content, lane_id = project.FirstLaneId, column = 8, row = 0, with_sheets = true }, version)).Ok();
        const string One = "attachments=0, stale_marks=0, notes=0, review_marks=0, translations=1";

        foreach (var (query, left) in new[] { ("?with_sheets=true", One), ("?with_sheets=true&compatible_35=true", "attachments=0, stale_marks=0, notes=1, review_marks=0, translations=1") })
        {
            Assert.Equal(left, Counts((await facilitator.GetAsync($"/api/projects/{project.Id}/pmap/left-out{query}")).Ok()));
            var copy = await facilitator.GetAsync($"/api/projects/{project.Id}/pmap{query}");
            Assert.Equal((left, false), (copy.Headers[PmapApi.LeftOutHeader], copy.Body.Contains(french, StringComparison.Ordinal)));
        }
        var map = $"/api/maps/{project.RootMapId}/pmap";
        Assert.Equal(One, (await facilitator.GetAsync(map)).Headers[PmapApi.LeftOutHeader]);
        Assert.Equal(One, (await admin.PostAsync($"/api/projects/{project.Id}/duplicate", new { code = ApiProject.NewCode() })).Headers[PmapApi.LeftOutHeader]);
        // What nobody opens again has no such bound: the document made of it reads as the screen.
        foreach (var purpose in new[] { "pdf", "bpmn" })
            Assert.Contains(french, (await facilitator.GetAsync($"{map}?purpose={purpose}")).Body, StringComparison.Ordinal);
    }
}
