// PhotoDetailTests.Refusals.cs
// The refusals of the detail of a step filled from a photo (3.7, lot B), each of which writes nothing: the photos too many, unreadable, no image, with metadata or past the bounds of the images; a stale preview; what the preview refuses as the writing does; a rule of the core met while the detail is built.

using System.Text.Json;
using Topogenia.Host.Tests.Api;
using Topogenia.Host.Tests.Infrastructure;
using Topogenia.Host.Tests.Steps;
using Topogenia.Persistence.Tests.Infrastructure;

namespace Topogenia.Host.Tests.Exchange;

public sealed partial class PhotoDetailTests
{
    [Theory]
    [MemberData(nameof(Engines.All), MemberType = typeof(Engines))]
    public async Task Five_photos_a_content_that_is_no_base64_and_bytes_that_are_no_image_are_refused_and_nothing_is_written(EngineKind kind)
    {
        var (project, step, _) = await BenchAsync(kind);
        using var facilitator = project.Facilitator;
        var version = (await PreviewAsync(facilitator, step)).GetProperty("structure_version").GetInt32();
        Task<ApiResponse> With(params object?[] photos) => facilitator.PostAsync(Fill(step), new { content = Read, photos }, version);

        Assert.Equal("photos", (await With(Photo(Jpeg), Photo(Png), Photo(Webp), Photo(Jpeg), Photo(Png))).Refused(400, "VALEUR_INVALIDE").Field());
        // The number is judged before the contents: five photos of which one is unreadable are five photos.
        Assert.Equal("photos", (await With(Photo(Jpeg), Photo(Png), Photo(Webp), Photo(Jpeg), new { data = "pas du base64 !" })).Refused(400, "VALEUR_INVALIDE").Field());
        foreach (var photo in new object[] { new { data = "pas du base64 !" }, new { data = "" }, new { data = "   " }, new { data = (string?)null }, new { } })
            Assert.Equal("photos.data", (await With(Photo(Jpeg), photo)).Refused(400, "VALEUR_INVALIDE").Field());
        // A list of a body holds no null item, here as everywhere: the body itself is refused.
        (await With(Photo(Jpeg), null)).Refused(400, "REQUETE_INVALIDE");
        // The photos are judged before the file: an unreadable photo with a file that is none is refused for the photo.
        Assert.Equal("photos.data", (await facilitator.PostAsync(Fill(step), new { content = "{", photos = new[] { new { data = "" } } }, version)).Refused(400, "VALEUR_INVALIDE").Field());
        // Bytes that are no image the product keeps: refused by the core, once the detail is built, and the detail with them.
        (await With(Photo(Jpeg), Photo(Gif))).Refused(400, "PIECE_FORMAT");
        (await With(Photo([0x4D, 0x5A, 0x90, 0x00]))).Refused(400, "PIECE_FORMAT");

        await AssertUntouchedAsync(project, step, version, null);
        Assert.Empty(await ImagesAsync(project, project.RootMapId));
    }

    [Theory]
    [MemberData(nameof(Engines.All), MemberType = typeof(Engines))]
    public async Task A_photo_with_metadata_refuses_the_whole_operation(EngineKind kind)
    {
        var (project, step, _) = await BenchAsync(kind);
        using var facilitator = project.Facilitator;
        var (former, _) = await FormerAsync(project, facilitator, step);
        var version = (await PreviewAsync(facilitator, step)).GetProperty("structure_version").GetInt32();
        var located = CapturePhotos.Jpeg(64, 48, before: CapturePhotos.Gps());
        var cut = CapturePhotos.Jpeg(64, 48)[..^4];

        (await facilitator.PostAsync(Fill(step), new { content = Read, photos = new[] { Photo(Jpeg), Photo(located) } }, version)).Refused(400, "PIECE_METADONNEES");
        (await facilitator.PostAsync(Fill(step), new { content = Read, photos = new[] { Photo(cut) } }, version)).Refused(400, "IA_FICHIER_ILLISIBLE");
        // Nothing of it stays: the former detail is still the detail, no photo was kept, not even the clean one.
        await AssertUntouchedAsync(project, step, version, former);
        Assert.Empty(await ImagesAsync(project, former));
        Assert.Equal(["Accueillir", "Orienter"], Labels(await project.MapAsync(former)));
    }

    /// <summary>Joins images to a map until the project holds <paramref name="count"/> more.</summary>
    private static async Task JoinAsync(ApiClient facilitator, Guid mapId, int count)
    {
        for (var index = 0; index < count; index++)
            (await AttachAsync(facilitator, mapId, Png, $"image-{index + 1}.png")).Ok();
    }

    [Theory]
    [MemberData(nameof(Engines.All), MemberType = typeof(Engines))]
    public async Task The_sixty_first_image_refuses_the_whole_operation_and_the_same_answer_without_photo_is_written(EngineKind kind)
    {
        var (project, step, _) = await BenchAsync(kind);
        using var facilitator = project.Facilitator;
        await JoinAsync(facilitator, project.RootMapId, 59);
        var version = (await PreviewAsync(facilitator, step)).GetProperty("structure_version").GetInt32();

        // Two photos for one place left: the whole operation is refused, the first photo with it.
        (await facilitator.PostAsync(Fill(step), new { content = Read, photos = new[] { Photo(Jpeg), Photo(Webp) } }, version)).Refused(409, "PIECES_LIMITE");
        await AssertUntouchedAsync(project, step, version, null);
        Assert.Equal(59, (await ImagesAsync(project, project.RootMapId)).Length);

        // The same answer, the box unticked: written.
        var detail = Assert.Single((await facilitator.PostAsync(Fill(step), new { content = Read }, version)).Ok().Ids());
        Assert.Equal(3, (await project.MapAsync(detail)).GetProperty("steps").GetArrayLength());
        Assert.Empty(await ImagesAsync(project, detail));
    }

    [Theory]
    [MemberData(nameof(Engines.All), MemberType = typeof(Engines))]
    public async Task The_images_of_the_former_detail_leave_room_for_the_photos(EngineKind kind)
    {
        var (project, step, _) = await BenchAsync(kind);
        using var facilitator = project.Facilitator;
        var (former, below) = await FormerAsync(project, facilitator, step);
        // Sixty live images, the bound of a project: fifty-seven on the map of the step, three under the former detail.
        await JoinAsync(facilitator, project.RootMapId, 57);
        await JoinAsync(facilitator, former, 1);
        await JoinAsync(facilitator, below, 2);
        (await AttachAsync(facilitator, project.RootMapId, Png)).Refused(409, "PIECES_LIMITE");
        Assert.Equal((2, 4, 0, 3), Replaced(await PreviewAsync(facilitator, step)));

        // The former detail goes first, its three images with it: three photos find their place, a fourth would not.
        var version = (await PreviewAsync(facilitator, step)).GetProperty("structure_version").GetInt32();
        (await facilitator.PostAsync(Fill(step), new { content = Read, photos = new[] { Photo(Jpeg), Photo(Png), Photo(Webp), Photo(Jpeg) } }, version)).Refused(409, "PIECES_LIMITE");
        await AssertUntouchedAsync(project, step, version, former);
        var detail = Assert.Single((await facilitator.PostAsync(Fill(step), new { content = Read, photos = new[] { Photo(Jpeg), Photo(Png), Photo(Webp) } }, version)).Ok().Ids());
        Assert.Equal(3, (await ImagesAsync(project, detail)).Length);
        (await AttachAsync(facilitator, project.RootMapId, Png)).Refused(409, "PIECES_LIMITE");
    }

    [Theory]
    [MemberData(nameof(Engines.All), MemberType = typeof(Engines))]
    public async Task A_stale_preview_is_refused_and_nothing_is_written(EngineKind kind)
    {
        var (project, step, _) = await BenchAsync(kind);
        using var facilitator = project.Facilitator;
        var read = (await PreviewAsync(facilitator, step)).GetProperty("structure_version").GetInt32();
        // The project changes between the preview and the writing.
        await project.AddStepAsync(1, "Archiver le dossier");
        var version = (await project.MapAsync()).GetProperty("structure_version").GetInt32();
        Assert.NotEqual(read, version);

        var refused = (await facilitator.PostAsync(Fill(step), new { content = Read, photos = new[] { Photo(Jpeg) } }, read)).Refused(409, "CONFLIT_VERSION");
        Assert.Equal("map", refused.GetProperty("object").GetString());
        await AssertUntouchedAsync(project, step, version, null);
        // A new preview reads the new version, which is written.
        Assert.Equal(version, (await PreviewAsync(facilitator, step)).GetProperty("structure_version").GetInt32());
        (await facilitator.PostAsync(Fill(step), new { content = Read, photos = new[] { Photo(Jpeg) } }, version)).Ok();
    }

    /// <summary>A file of <paramref name="levels"/> levels, one step a level, each but the last detailed by the next.</summary>
    private static string Nested(int levels, int level = 1) => level >= levels
        ? $$"""{ "lanes": [{ "id": "l{{level}}", "name": "X" }], "steps": [{ "id": "s{{level}}", "lane": "l{{level}}", "label": "Niveau {{level}}" }] }"""
        : $$"""{ "lanes": [{ "id": "l{{level}}", "name": "X" }], "steps": [{ "id": "s{{level}}", "lane": "l{{level}}", "label": "Niveau {{level}}", "sub_map": {{Nested(levels, level + 1)}} }] }""";

    private static string Levels(int levels) => $$"""{ "format": "topogenia", "version": "1.1", "project": { "name": "Profond" }, "map": {{Nested(levels)}} }""";

    /// <summary>The levels left that the message of a fault of depth says: its only number.</summary>
    private static int LevelsLeft(JsonElement fault) =>
        int.Parse(string.Concat(fault.GetProperty("message").GetString()!.Where(char.IsAsciiDigit)), System.Globalization.CultureInfo.InvariantCulture);

    /// <summary>The preview and the writing of the same answer, which must refuse alike.</summary>
    private static async Task<JsonElement> RefusedTwiceAsync(ApiProject project, ApiClient facilitator, Guid stepId, string content, int status, string code)
    {
        var version = (await project.MapAsync()).GetProperty("structure_version").GetInt32();
        var preview = (await facilitator.PostAsync($"{Fill(stepId)}/preview", new { content })).Refused(status, code);
        var written = (await facilitator.PostAsync(Fill(stepId), new { content, photos = new[] { Photo(Jpeg) } }, version)).Refused(status, code);
        Assert.Equal(preview.GetRawText(), written.GetRawText());
        Assert.Equal(version, (await project.MapAsync()).GetProperty("structure_version").GetInt32());
        return preview;
    }

    [Theory]
    [MemberData(nameof(Engines.All), MemberType = typeof(Engines))]
    public async Task What_the_writing_would_refuse_the_preview_refuses(EngineKind kind)
    {
        var host = await hosts.OfAsync(kind);
        var (project, step, _) = await BenchAsync(kind);
        using var facilitator = project.Facilitator;
        var end = (await project.AddStepAsync(1, "Fin", type: "end")).Id;
        var gone = (await project.AddStepAsync(2, "Abandonné")).Id;
        (await facilitator.DeleteAsync($"/api/steps/{gone}", await project.StepVersionAsync(gone))).Ok();

        await RefusedTwiceAsync(project, facilitator, gone, Read, 404, "INTROUVABLE");
        await RefusedTwiceAsync(project, facilitator, Guid.NewGuid(), Read, 404, "INTROUVABLE");
        await RefusedTwiceAsync(project, facilitator, end, Read, 400, "ETAPE_NON_DETAILLABLE");

        // The depth is judged on the map of the step. A step of the root map leaves eleven levels: twelve are one too many.
        var fault = Assert.Single((await RefusedTwiceAsync(project, facilitator, step, Levels(12), 400, "FICHIER_INVALIDE")).GetProperty("errors").EnumerateArray());
        Assert.Equal(("map", "PMAP_PROFONDEUR", 11), (fault.GetProperty("path").GetString(), fault.GetProperty("code").GetString(), LevelsLeft(fault)));
        // Eleven fit, and make the twelfth level of the project. The step that the twelfth level details is on the eleventh:
        // its map leaves one level, whatever its detail holds, and none for two.
        (await FillAsync(facilitator, step, Levels(11))).Ok();
        var parent = step;
        var map = project.RootMapId;
        for (var level = 2; level <= 11; level++)
        {
            map = DetailOf(await project.MapAsync(map), parent)!.Value;
            parent = (await project.MapAsync(map)).GetProperty("steps")[0].GetProperty("id").GetGuid();
        }
        Assert.Equal(11, (await project.MapAsync(map)).GetProperty("depth").GetInt32());
        var last = DetailOf(await project.MapAsync(map), parent)!.Value;
        var onTheLast = (await project.MapAsync(last)).GetProperty("steps")[0].GetProperty("id").GetGuid();
        Assert.Equal((1, 1), ((await PreviewAsync(facilitator, parent)).GetProperty("room").GetInt32(), Replaced(await PreviewAsync(facilitator, parent)).Maps));
        Assert.Equal(1, LevelsLeft((await RefusedTwiceAsync(project, facilitator, parent, Levels(2), 400, "FICHIER_INVALIDE")).GetProperty("errors")[0]));
        Assert.Equal(0, LevelsLeft((await RefusedTwiceAsync(project, facilitator, onTheLast, Read, 400, "FICHIER_INVALIDE")).GetProperty("errors")[0]));

        // A frame of a detail being brought up, open under the former detail: the deletion of that detail would refuse.
        var framed = (await project.AddStepAsync(3, "Recevoir")).Id;
        var (former, _) = await FormerAsync(project, facilitator, framed);
        var macro = (await project.MapAsync(former)).GetProperty("steps").EnumerateArray().Single(found => found.GetProperty("label").GetString() == "Orienter");
        (await facilitator.PostAsync($"/api/steps/{macro.GetProperty("id").GetGuid()}/dissolve", null, macro.GetProperty("version").GetInt32())).Ok();
        await RefusedTwiceAsync(project, facilitator, framed, Read, 409, "REMONTEE_EN_COURS_DESSOUS");

        // A file that names a project of the base stricter than this one.
        var stricter = await ApiProject.CreateAsync(host);
        using (var owner = stricter.Facilitator)
            (await owner.PutAsync($"/api/projects/{stricter.Id}/classification", new { classification = "confidential" }, await stricter.ProjectVersionAsync())).Ok();
        var named = Read.Replace("\"project\": { ", $"\"project\": {{ \"code\": \"{stricter.Code}\", ", StringComparison.Ordinal);
        Assert.Equal(stricter.Code, (await RefusedTwiceAsync(project, facilitator, step, named, 403, "INSERTION_PROJET_PLUS_STRICT")).GetProperty("project_code").GetString());

        // A file the reader refuses, and one past the bound of a file, are refused by both before anything is read of the project.
        await RefusedTwiceAsync(project, facilitator, step, "{ \"format\": \"topogenia\" }", 400, "FICHIER_INVALIDE");
        await RefusedTwiceAsync(project, facilitator, step, new string(' ', (8 * 1024 * 1024) + 1), 400, "FICHIER_TROP_GROS");
    }

    [Theory]
    [MemberData(nameof(Engines.All), MemberType = typeof(Engines))]
    public async Task A_rule_of_the_core_that_refuses_while_the_detail_is_built_writes_nothing_not_even_a_photo(EngineKind kind)
    {
        var (project, step, _) = await BenchAsync(kind);
        using var facilitator = project.Facilitator;
        var (former, _) = await FormerAsync(project, facilitator, step);
        var kept = await project.AddNoteAsync(facilitator, "Note de la carte de l'étape.");
        // The preview reads the file without building it: it shows it. The writing meets the rule of the core at the last
        // note, once the former detail is deleted and the new one nearly built.
        var version = (await PreviewAsync(facilitator, step, Crowded)).GetProperty("structure_version").GetInt32();

        var refused = (await facilitator.PostAsync(Fill(step), new { content = Crowded, photos = new[] { Photo(Jpeg) } }, version)).Refused(400, "FICHIER_INVALIDE");
        var fault = Assert.Single(refused.GetProperty("errors").EnumerateArray());
        Assert.Equal(("map.notes[1999]", "NOTES_PROJET_LIMITE"), (fault.GetProperty("path").GetString(), fault.GetProperty("code").GetString()));
        Assert.Equal(kept, Assert.Single(await project.NotesAsync(facilitator)).GetProperty("id").GetGuid());
        await AssertUntouchedAsync(project, step, version, former);
        Assert.Equal(["Accueillir", "Orienter"], Labels(await project.MapAsync(former)));
        Assert.Empty(await ImagesAsync(project, former));
        Assert.Empty(await ImagesAsync(project, project.RootMapId));
        Assert.DoesNotContain((await facilitator.GetAsync($"/api/maps/{project.RootMapId}/history")).Ok().GetProperty("undo").EnumerateArray(),
            entry => entry.GetProperty("kind").GetString() == "detailler_photo");
    }
}
