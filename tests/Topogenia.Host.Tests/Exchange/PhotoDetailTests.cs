// PhotoDetailTests.cs
// The detail of a step filled from the answer read on a photo, through the whole host on both databases (3.7, lot B): its preview with the step, the lanes matched and what it replaces, its writing in one operation with the photos joined to the new detail, undone by one undo; its rights, its log, its audit (its refusals are in PhotoDetailTests.Refusals.cs); the replacement by a file left as it was.

using System.Net.Http.Headers;
using System.Text;
using System.Text.Json;
using Topogenia.Application.Audit;
using Topogenia.Host.Tests.Infrastructure;
using Topogenia.Host.Tests.Steps;
using Topogenia.Persistence.Tests.Infrastructure;

namespace Topogenia.Host.Tests.Exchange;

public sealed partial class PhotoDetailTests(ApiHosts hosts) : IClassFixture<ApiHosts>
{
    /// <summary>
    /// What a model reads on a board, as the prompt of the capture asks for it: a lane the map of the step knows under
    /// another case, a lane it does not know, three steps and their two passages, one sheet.
    /// </summary>
    private const string Read = """
        {
          "format": "topogenia",
          "version": "1.7",
          "project": { "name": "Lecture du tableau", "language": "fr" },
          "map": {
            "lanes": [{ "id": "c1", "name": "COMPTA", "color": "#F9DCE6" }, { "id": "c2", "name": "Client" }],
            "steps": [
              { "id": "e1", "lane": "c2", "label": "Déposer le dossier", "column": 0, "sheet": { "purpose": "Donner les pièces" } },
              { "id": "e2", "lane": "c1", "label": "Contrôler les pièces", "column": 1 },
              { "id": "e3", "lane": "c1", "label": "Classer le dossier", "column": 2 }
            ],
            "flows": [{ "source": "e1", "target": "e2" }, { "source": "e2", "target": "e3" }]
          }
        }
        """;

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

    /// <summary>
    /// A file the reader admits and the core refuses while it builds, in a project that already holds a note: as many
    /// notes as a project may hold, on the header of its map. The last one finds no room.
    /// </summary>
    private static readonly string Crowded = $$"""
        { "format": "topogenia", "version": "1.7", "project": { "name": "Notes", "language": "fr" },
          "map": { "lanes": [{ "id": "c1", "name": "Demandeur" }], "steps": [{ "id": "e1", "lane": "c1", "label": "Saisir", "column": 0 }],
                   "notes": [{{string.Join(", ", Enumerable.Range(1, 2000).Select(rank => $$"""{ "text": "Note {{rank}}" }"""))}}] } }
        """;

    private static readonly byte[] Jpeg = CapturePhotos.Jpeg(64, 48, before: CapturePhotos.Profile());

    private static readonly byte[] Png = CapturePhotos.Png(40, 30);

    private static readonly byte[] Webp = CapturePhotos.Webp(CapturePhotos.Lossy(20, 10));

    private static readonly byte[] Gif = [.. "GIF89a"u8, 0x01, 0x00, 0x01, 0x00];

    private static string Fill(Guid stepId) => $"/api/steps/{stepId}/photo-detail";

    private static object Photo(byte[] content) => new { data = Convert.ToBase64String(content) };

    private static string[] Labels(JsonElement map) => [.. map.GetProperty("steps").EnumerateArray().Select(step => step.GetProperty("label").GetString()!).Order()];

    private static Guid? DetailOf(JsonElement map, Guid stepId) =>
        StructureCalls.StepOf(map, stepId).GetProperty("sub_map_id") is { ValueKind: JsonValueKind.String } detail ? detail.GetGuid() : null;

    /// <summary>A project with a lane « Compta » beside its first one and a step on the first: the step to fill.</summary>
    private async Task<(ApiProject Project, Guid Step, Guid Compta)> BenchAsync(EngineKind kind)
    {
        var project = await ApiProject.CreateAsync(await hosts.OfAsync(kind));
        var compta = await project.AddLaneAsync("Compta");
        var step = (await project.AddStepAsync(0, "Vérifier le dossier")).Id;
        return (project, step, compta);
    }

    private static async Task<JsonElement> PreviewAsync(ApiClient caller, Guid stepId, string content = Read) =>
        (await caller.PostAsync($"{Fill(stepId)}/preview", new { content })).Ok();

    /// <summary>The preview, then the writing under the version it read.</summary>
    private static async Task<ApiResponse> FillAsync(ApiClient caller, Guid stepId, string content = Read, params object[] photos)
    {
        var version = (await PreviewAsync(caller, stepId, content)).GetProperty("structure_version").GetInt32();
        return await caller.PostAsync(Fill(stepId), new { content, photos }, version);
    }

    /// <summary>The former detail put under the step by the replacement by a file; gives its map and the map under it.</summary>
    private static async Task<(Guid Detail, Guid Below)> FormerAsync(ApiProject project, ApiClient facilitator, Guid stepId)
    {
        var version = (await project.MapAsync()).GetProperty("structure_version").GetInt32();
        var detail = (await facilitator.PostAsync($"/api/steps/{stepId}/replace-pmap", new { content = Former }, version)).Ok().GetProperty("ids")[0].GetGuid();
        var below = (await project.MapAsync(detail)).GetProperty("steps").EnumerateArray().Single(step => step.GetProperty("label").GetString() == "Orienter")
            .GetProperty("sub_map_id").GetGuid();
        return (detail, below);
    }

    private static Task<ApiResponse> AttachAsync(ApiClient caller, Guid mapId, byte[] content, string name = "image.png") =>
        caller.SendAsync(HttpMethod.Post, $"/api/maps/{mapId}/attachments?kind=diagram", content, null, ("X-File-Name", Uri.EscapeDataString(name)));

    private static async Task<JsonElement[]> ImagesAsync(ApiProject project, Guid mapId)
    {
        using var reader = project.Reader;
        return [.. (await reader.GetAsync($"/api/maps/{mapId}/attachments")).Ok().EnumerateArray()];
    }

    private static (int Maps, int Steps, int Notes, int Images) Replaced(JsonElement preview)
    {
        var replaced = preview.GetProperty("replaced");
        Assert.Equal(["images", "maps", "notes", "steps"], replaced.EnumerateObject().Select(property => property.Name).Order(StringComparer.Ordinal));
        return (replaced.GetProperty("maps").GetInt32(), replaced.GetProperty("steps").GetInt32(), replaced.GetProperty("notes").GetInt32(), replaced.GetProperty("images").GetInt32());
    }

    /// <summary>What a refusal must leave: the structure version, and the detail of the step, as they were.</summary>
    private static async Task AssertUntouchedAsync(ApiProject project, Guid stepId, int version, Guid? detail)
    {
        var map = await project.MapAsync();
        Assert.Equal((version, detail), (map.GetProperty("structure_version").GetInt32(), DetailOf(map, stepId)));
    }

    [Theory]
    [MemberData(nameof(Engines.All), MemberType = typeof(Engines))]
    public async Task A_step_without_detail_takes_one_from_the_answer_and_one_undo_takes_it_back(EngineKind kind)
    {
        var (project, step, _) = await BenchAsync(kind);
        using var facilitator = project.Facilitator;
        var preview = await PreviewAsync(facilitator, step);
        Assert.Equal((0, 0, 0, 0), Replaced(preview));

        var reply = (await facilitator.PostAsync(Fill(step), new { content = Read }, preview.GetProperty("structure_version").GetInt32())).Ok();
        Assert.Equal(["code", "history", "id", "ids", "map", "operation_id", "shared_tools", "structure_version", "warnings"],
            reply.EnumerateObject().Select(property => property.Name).Order(StringComparer.Ordinal));
        var code = StructureCalls.StepOf(reply.GetProperty("map"), step).GetProperty("code").GetString();
        Assert.Equal((step, code), (reply.GetProperty("id").GetGuid(), reply.GetProperty("code").GetString()));
        // The map of the reply is the one of the step; the first identifier is the new detailed map, which the page opens.
        Assert.Equal(project.RootMapId, reply.GetProperty("map").GetProperty("id").GetGuid());
        var detail = Assert.Single(reply.Ids());
        Assert.Equal(detail, DetailOf(reply.GetProperty("map"), step));
        Assert.Empty(reply.GetProperty("warnings").EnumerateArray());
        var filled = await project.MapAsync(detail);
        Assert.Equal(["Classer le dossier", "Contrôler les pièces", "Déposer le dossier"], Labels(filled));
        Assert.Equal(2, filled.GetProperty("flows").GetArrayLength());
        // The sheets are always taken: the prompt writes the way of doing in the sheet.
        Assert.Equal("Donner les pièces",
            (await facilitator.GetAsync($"/api/steps/{StepIdOf(filled, "Déposer le dossier")}/sheet")).Ok().GetProperty("content").GetProperty("purpose").GetString());

        (await facilitator.PostAsync($"/api/maps/{project.RootMapId}/undo")).Ok();
        Assert.Null(DetailOf(await project.MapAsync(), step));
        (await facilitator.GetAsync($"/api/maps/{detail}")).Refused(404, "INTROUVABLE");
    }

    private static Guid StepIdOf(JsonElement map, string label) =>
        map.GetProperty("steps").EnumerateArray().Single(step => step.GetProperty("label").GetString() == label).GetProperty("id").GetGuid();

    [Theory]
    [MemberData(nameof(Engines.All), MemberType = typeof(Engines))]
    public async Task A_detail_made_by_Detail_and_left_empty_is_previewed_as_replacing_nothing(EngineKind kind)
    {
        var (project, step, _) = await BenchAsync(kind);
        using var facilitator = project.Facilitator;
        var (empty, _) = await project.DetailAsync(step);
        // The detail is a map of the base, with its lane: it holds nothing, so nothing is said to be replaced.
        Assert.Equal((0, 0, 0, 0), Replaced(await PreviewAsync(facilitator, step)));

        var detail = Assert.Single((await FillAsync(facilitator, step)).Ok().Ids());
        Assert.NotEqual(empty, detail);
        (await facilitator.GetAsync($"/api/maps/{empty}")).Refused(404, "INTROUVABLE");
    }

    [Theory]
    [MemberData(nameof(Engines.All), MemberType = typeof(Engines))]
    public async Task A_detail_that_holds_only_notes_or_images_is_previewed_as_replaced(EngineKind kind)
    {
        var (project, noted, _) = await BenchAsync(kind);
        using var facilitator = project.Facilitator;
        var pictured = (await project.AddStepAsync(1, "Archiver le dossier")).Id;
        var (notes, _) = await project.DetailAsync(noted);
        var (images, _) = await project.DetailAsync(pictured);
        await project.AddNoteAsync(facilitator, "À revoir avec l'atelier.", mapId: notes);
        (await AttachAsync(facilitator, images, Png)).Ok();

        Assert.Equal((1, 0, 1, 0), Replaced(await PreviewAsync(facilitator, noted)));
        Assert.Equal((1, 0, 0, 1), Replaced(await PreviewAsync(facilitator, pictured)));
    }

    [Theory]
    [MemberData(nameof(Engines.All), MemberType = typeof(Engines))]
    public async Task A_full_detail_is_previewed_with_everything_below_it_counted(EngineKind kind)
    {
        var (project, step, _) = await BenchAsync(kind);
        using var facilitator = project.Facilitator;
        var (detail, below) = await FormerAsync(project, facilitator, step);
        Assert.Equal((2, 4, 0, 0), Replaced(await PreviewAsync(facilitator, step)));

        await project.AddNoteAsync(facilitator, "Note du détail.", mapId: detail);
        await project.AddNoteAsync(facilitator, "Note du niveau du dessous.", mapId: below);
        var gone = await project.AddNoteAsync(facilitator, "Note retirée.", mapId: below);
        (await facilitator.DeleteAsync($"/api/notes/{gone}", await project.NoteVersionAsync(gone, below))).Ok();
        (await AttachAsync(facilitator, below, Png)).Ok();
        (await AttachAsync(facilitator, below, Jpeg, "photo.jpg")).Ok();
        // What is elsewhere is not counted: a note and an image of the map of the step.
        await project.AddNoteAsync(facilitator, "Note de la carte de l'étape.");
        (await AttachAsync(facilitator, project.RootMapId, Png)).Ok();
        Assert.Equal((2, 4, 2, 2), Replaced(await PreviewAsync(facilitator, step)));
    }

    [Theory]
    [MemberData(nameof(Engines.All), MemberType = typeof(Engines))]
    public async Task The_preview_names_the_step_and_each_lane_with_its_match(EngineKind kind)
    {
        var (project, step, compta) = await BenchAsync(kind);
        using var facilitator = project.Facilitator;
        var root = await project.MapAsync();
        var preview = await PreviewAsync(facilitator, step);

        // Every field of the preview of an insertion under its name, and three more.
        Assert.Equal(["depth", "dropped_languages", "flows", "label", "lane_matches", "lanes", "language", "maps", "project_code", "project_name", "remote_locations",
                "replaced", "room", "shared_tools", "sheets", "step", "steps", "structure_version", "uncertainties"],
            preview.EnumerateObject().Select(property => property.Name).Order(StringComparer.Ordinal));
        Assert.Equal(("Lecture du tableau", "fr", 1, 2, 3, 2, 1, 1, 11), (preview.GetProperty("project_name").GetString(), preview.GetProperty("language").GetString(),
            preview.GetProperty("maps").GetInt32(), preview.GetProperty("lanes").GetInt32(), preview.GetProperty("steps").GetInt32(), preview.GetProperty("flows").GetInt32(),
            preview.GetProperty("sheets").GetInt32(), preview.GetProperty("depth").GetInt32(), preview.GetProperty("room").GetInt32()));
        Assert.Equal(root.GetProperty("structure_version").GetInt32(), preview.GetProperty("structure_version").GetInt32());

        var named = preview.GetProperty("step");
        Assert.Equal(["code", "id", "label"], named.EnumerateObject().Select(property => property.Name).Order(StringComparer.Ordinal));
        Assert.Equal((step, StructureCalls.StepOf(root, step).GetProperty("code").GetString(), "Vérifier le dossier"),
            (named.GetProperty("id").GetGuid(), named.GetProperty("code").GetString(), named.GetProperty("label").GetString()));

        var matches = preview.GetProperty("lane_matches").EnumerateArray().ToList();
        Assert.All(matches, match => Assert.Equal(["lane_id", "matched_name", "name", "needs_review"], match.EnumerateObject().Select(property => property.Name).Order(StringComparer.Ordinal)));
        // In the order of the file: the lane of the map under the name the map gives it, then the lane made as it was read, to check.
        Assert.Equal(("COMPTA", compta, "Compta", false), (matches[0].GetProperty("name").GetString(), matches[0].GetProperty("lane_id").GetGuid(),
            matches[0].GetProperty("matched_name").GetString(), matches[0].GetProperty("needs_review").GetBoolean()));
        Assert.Equal(("Client", JsonValueKind.Null, JsonValueKind.Null, true), (matches[1].GetProperty("name").GetString(), matches[1].GetProperty("lane_id").ValueKind,
            matches[1].GetProperty("matched_name").ValueKind, matches[1].GetProperty("needs_review").GetBoolean()));
        Assert.Equal(2, matches.Count);

        // The writing does what the preview said: the lane matched is the copy of the lane of the map, the other one is made as read and marked.
        var detail = await project.MapAsync(Assert.Single((await FillAsync(facilitator, step)).Ok().Ids()));
        var source = root.GetProperty("lanes").EnumerateArray().Single(lane => lane.GetProperty("id").GetGuid() == compta);
        var lanes = detail.GetProperty("lanes").EnumerateArray().ToList();
        Assert.Equal(new[] { ("Compta", source.GetProperty("color").GetString(), false), ("Client", lanes[1].GetProperty("color").GetString(), true) },
            lanes.Select(lane => (lane.GetProperty("name").GetString()!, lane.GetProperty("color").GetString(), lane.GetProperty("needs_review").GetBoolean())).ToArray());
    }

    [Theory]
    [MemberData(nameof(Engines.All), MemberType = typeof(Engines))]
    public async Task A_lane_read_under_its_translation_in_the_language_of_the_file_is_matched_by_the_preview_and_by_the_writing(EngineKind kind)
    {
        var (project, step, compta) = await BenchAsync(kind);
        using var facilitator = project.Facilitator;
        Assert.True(await ProjectTranslations.TranslateTheMapsAsync(facilitator, project.Id, "en") > 0);
        // A board written in English: the lane under the name its translation gives it, in another case.
        var english = Read.Replace("\"language\": \"fr\"", "\"language\": \"en\"", StringComparison.Ordinal)
            .Replace("\"COMPTA\"", $"\"{ProjectTranslations.Of("en", "Compta").ToUpperInvariant()}\"", StringComparison.Ordinal);
        Assert.NotEqual(Read, english);

        // The preview is a read of the host of its own: it loads the translations, or it would see no lane of that name.
        var match = (await PreviewAsync(facilitator, step, english)).GetProperty("lane_matches")[0];
        Assert.Equal((compta, "Compta", false), (match.GetProperty("lane_id").GetGuid(), match.GetProperty("matched_name").GetString(), match.GetProperty("needs_review").GetBoolean()));
        var detail = await project.MapAsync(Assert.Single((await FillAsync(facilitator, step, english)).Ok().Ids()));
        Assert.Equal(("Compta", false), (detail.GetProperty("lanes")[0].GetProperty("name").GetString(), detail.GetProperty("lanes")[0].GetProperty("needs_review").GetBoolean()));
    }

    [Theory]
    [MemberData(nameof(Engines.All), MemberType = typeof(Engines))]
    public async Task The_comment_of_presentation_the_answer_carries_is_kept_with_the_new_detail_beside_its_photos(EngineKind kind)
    {
        var (project, step, _) = await BenchAsync(kind);
        using var facilitator = project.Facilitator;
        var commented = Read.Replace("\"label\": \"Contrôler les pièces\"", "\"label\": \"Contrôler les pièces\", \"comment\": { \"text\": \"Le comptable contrôle chaque pièce.\" }", StringComparison.Ordinal);
        Assert.NotEqual(Read, commented);

        var detail = Assert.Single((await FillAsync(facilitator, step, commented, Photo(Jpeg))).Ok().Ids());
        // Kept beside the core in the unit of the writing, as the bytes of the photo are: both are there, or neither.
        var comment = Assert.Single((await facilitator.GetAsync($"/api/maps/{detail}/presentation-comments")).Ok().EnumerateArray());
        Assert.Equal((StepIdOf(await project.MapAsync(detail), "Contrôler les pièces"), "Le comptable contrôle chaque pièce."),
            (comment.GetProperty("step_id").GetGuid(), comment.GetProperty("text").GetString()));
        Assert.Single(await ImagesAsync(project, detail));
    }

    [Theory]
    [MemberData(nameof(Engines.All), MemberType = typeof(Engines))]
    public async Task One_undo_gives_back_the_former_detail_and_takes_the_photos_and_the_new_lanes_away(EngineKind kind)
    {
        var (project, step, _) = await BenchAsync(kind);
        using var facilitator = project.Facilitator;
        using var reader = project.Reader;
        var (former, below) = await FormerAsync(project, facilitator, step);
        (await AttachAsync(facilitator, former, Png, "schéma.png")).Ok();

        var detail = Assert.Single((await FillAsync(facilitator, step, Read, Photo(Jpeg))).Ok().Ids());
        var photo = Assert.Single(await ImagesAsync(project, detail)).GetProperty("id").GetGuid();
        (await facilitator.GetAsync($"/api/maps/{former}")).Refused(404, "INTROUVABLE");
        (await facilitator.GetAsync($"/api/maps/{below}")).Refused(404, "INTROUVABLE");

        // One undo, from the map of the step: the former detail with its level and its image, the new one gone with its lanes and its photo.
        (await facilitator.PostAsync($"/api/maps/{project.RootMapId}/undo")).Ok();
        Assert.Equal(former, DetailOf(await project.MapAsync(), step));
        Assert.Equal(["Accueillir", "Orienter"], Labels(await project.MapAsync(former)));
        Assert.Equal(["Diriger", "Écouter"], Labels(await project.MapAsync(below)));
        Assert.Equal("schéma.png", Assert.Single(await ImagesAsync(project, former)).GetProperty("name").GetString());
        (await facilitator.GetAsync($"/api/maps/{detail}")).Refused(404, "INTROUVABLE");
        (await reader.GetAsync($"/api/attachments/{photo}/content")).Refused(404, "INTROUVABLE");

        // The redo fills the detail again, its photo served in its bytes.
        (await facilitator.PostAsync($"/api/maps/{project.RootMapId}/redo")).Ok();
        Assert.Equal(detail, DetailOf(await project.MapAsync(), step));
        Assert.Equal(["Classer le dossier", "Contrôler les pièces", "Déposer le dossier"], Labels(await project.MapAsync(detail)));
        Assert.Equal(photo, Assert.Single(await ImagesAsync(project, detail)).GetProperty("id").GetGuid());
        Assert.Equal(Jpeg, (await reader.GetAsync($"/api/attachments/{photo}/content")).Bytes);
        (await facilitator.GetAsync($"/api/maps/{former}")).Refused(404, "INTROUVABLE");
    }

    [Theory]
    [MemberData(nameof(Engines.All), MemberType = typeof(Engines))]
    public async Task The_photos_are_joined_to_the_new_detail_as_photos_named_by_their_bytes(EngineKind kind)
    {
        var (project, step, _) = await BenchAsync(kind);
        using var facilitator = project.Facilitator;
        using var reader = project.Reader;
        // The same picture twice among them: two images of the detail, one content kept.
        var detail = Assert.Single((await FillAsync(facilitator, step, Read, Photo(Jpeg), Photo(Png), Photo(Webp), Photo(Png))).Ok().Ids());

        // Their names say the order of the reading; the list of a map has its own order.
        var images = (await ImagesAsync(project, detail)).OrderBy(image => image.GetProperty("name").GetString(), StringComparer.Ordinal).ToArray();
        Assert.Equal(new[] { ("photo-1.jpg", "image/jpeg", "photo"), ("photo-2.png", "image/png", "photo"), ("photo-3.webp", "image/webp", "photo"), ("photo-4.png", "image/png", "photo") },
            images.Select(image => (image.GetProperty("name").GetString()!, image.GetProperty("media_type").GetString()!, image.GetProperty("kind").GetString()!)).ToArray());
        // Images of the map: under no step, the picture of no document.
        Assert.All(images, image => Assert.Equal((detail, JsonValueKind.Null, JsonValueKind.Null),
            (image.GetProperty("map_id").GetGuid(), image.GetProperty("step_id").ValueKind, image.GetProperty("document_id").ValueKind)));
        foreach (var (image, content) in images.Zip([Jpeg, Png, Webp, Png]))
            Assert.Equal(content, (await reader.GetAsync($"/api/attachments/{image.GetProperty("id").GetGuid()}/content")).Bytes);
        Assert.Empty(await ImagesAsync(project, project.RootMapId));
    }

    /// <summary>
    /// A photo whose bytes the project already keeps under another image is the same content, kept once by mark: filling
    /// a detail with it leaves the thumbnail that content has, for the image that had it and for the photo joined
    /// (review of the tests of the 3.7, M3).
    /// </summary>
    [Theory]
    [MemberData(nameof(Engines.All), MemberType = typeof(Engines))]
    public async Task A_photo_the_project_already_keeps_as_an_image_leaves_the_thumbnail_of_that_content(EngineKind kind)
    {
        var (project, step, _) = await BenchAsync(kind);
        using var facilitator = project.Facilitator;
        var image = (await AttachAsync(facilitator, project.RootMapId, Jpeg, "tableau.jpg")).Ok().GetProperty("id").GetGuid();
        var small = CapturePhotos.Webp(CapturePhotos.Lossy(260, 195));
        (await facilitator.PutAsync($"/api/attachments/{image}/thumbnail", small)).Ok();

        var detail = Assert.Single((await FillAsync(facilitator, step, Read, Photo(Jpeg))).Ok().Ids());

        Assert.True(Assert.Single(await ImagesAsync(project, project.RootMapId)).GetProperty("has_thumbnail").GetBoolean());
        Assert.True(Assert.Single(await ImagesAsync(project, detail)).GetProperty("has_thumbnail").GetBoolean());
        Assert.Equal(small, (await facilitator.GetAsync($"/api/attachments/{image}/thumbnail")).Bytes);
    }

    [Theory]
    [MemberData(nameof(Engines.All), MemberType = typeof(Engines))]
    public async Task Without_photos_nothing_is_joined(EngineKind kind)
    {
        var (project, step, _) = await BenchAsync(kind);
        using var facilitator = project.Facilitator;
        foreach (var body in new object[] { new { content = Read }, new { content = Read, photos = (object[]?)null }, new { content = Read, photos = Array.Empty<object>() } })
        {
            var version = (await PreviewAsync(facilitator, step)).GetProperty("structure_version").GetInt32();
            var detail = Assert.Single((await facilitator.PostAsync(Fill(step), body, version)).Ok().Ids());
            Assert.Empty(await ImagesAsync(project, detail));
            Assert.Empty((await project.MapAsync(detail)).GetProperty("attachments").EnumerateArray());
        }
    }

    /// <summary>A body that is no JSON, announced as JSON: whoever may not write is refused before it is read.</summary>
    private static async Task<ApiResponse> UnreadableAsync(ApiClient caller, string url)
    {
        using var content = new StringContent("{ \"content\": pas du JSON", Encoding.UTF8);
        content.Headers.ContentType = new MediaTypeHeaderValue("application/json");
        return await caller.SendContentAsync(HttpMethod.Post, url, content, 1);
    }

    [Theory]
    [MemberData(nameof(Engines.All), MemberType = typeof(Engines))]
    public async Task A_facilitator_who_is_not_an_administrator_fills_a_detail_and_a_contributor_a_reader_and_a_stranger_do_not(EngineKind kind)
    {
        var (project, step, _) = await BenchAsync(kind);
        using var facilitator = project.Facilitator;
        using var contributor = project.Contributor;
        using var reader = project.Reader;
        using var stranger = project.Stranger;
        var version = (await project.MapAsync()).GetProperty("structure_version").GetInt32();
        var body = new { content = Read, photos = new[] { Photo(Jpeg) } };

        foreach (var route in new[] { $"{Fill(step)}/preview", Fill(step) })
        {
            (await contributor.PostAsync(route, body, version)).Refused(403, "ACCES_REFUSE");
            (await reader.PostAsync(route, body, version)).Refused(403, "ACCES_REFUSE");
            (await stranger.PostAsync(route, body, version)).Refused(404, "INTROUVABLE");
            // The right comes before the body: a body nobody can read is refused for its sender first.
            (await UnreadableAsync(contributor, route)).Refused(403, "ACCES_REFUSE");
            (await UnreadableAsync(reader, route)).Refused(403, "ACCES_REFUSE");
            (await UnreadableAsync(stranger, route)).Refused(404, "INTROUVABLE");
            (await UnreadableAsync(facilitator, route)).Refused(400, "REQUETE_INVALIDE");
        }
        await AssertUntouchedAsync(project, step, version, null);

        Assert.False((await facilitator.GetAsync("/api/me")).Ok().GetProperty("is_admin").GetBoolean());
        var detail = Assert.Single((await FillAsync(facilitator, step, Read, Photo(Jpeg))).Ok().Ids());
        Assert.Single(await ImagesAsync(project, detail));
    }

    [Theory]
    [MemberData(nameof(Engines.All), MemberType = typeof(Engines))]
    public async Task The_operation_is_logged_as_a_detail_from_a_photo_and_audited_with_its_mode_and_its_photos(EngineKind kind)
    {
        var (project, step, _) = await BenchAsync(kind);
        using var facilitator = project.Facilitator;
        using var admin = project.Admin;
        var reply = (await FillAsync(facilitator, step, Read, Photo(Jpeg), Photo(Png))).Ok();
        var detail = Assert.Single(reply.Ids());

        // One entry of the log of the map of the step, under its own kind: the undo names a detail filled from a photo.
        var undo = reply.GetProperty("history").GetProperty("undo");
        Assert.Equal(("detailler_photo", reply.GetProperty("operation_id").GetGuid()), (undo[0].GetProperty("kind").GetString(), undo[0].GetProperty("operation_id").GetGuid()));
        Assert.Single(undo.EnumerateArray(), entry => entry.GetProperty("kind").GetString() == "detailler_photo");

        // One event of the audit, as a file inserted: identifiers and counts only.
        var audited = Assert.Single((await admin.GetAsync($"/api/admin/audit?project_id={project.Id}&kind={AuditKinds.FileInserted}")).Ok().EnumerateArray());
        var details = JsonDocument.Parse(audited.GetProperty("details").GetString()!).RootElement;
        Assert.Equal(["map", "maps", "mode", "photos", "sheets", "step", "steps"], details.EnumerateObject().Select(property => property.Name).Order(StringComparer.Ordinal));
        Assert.Equal(("photo", step, detail, 1, 3, 1, 2), (details.GetProperty("mode").GetString(), details.GetProperty("step").GetGuid(), details.GetProperty("map").GetGuid(),
            details.GetProperty("maps").GetInt32(), details.GetProperty("steps").GetInt32(), details.GetProperty("sheets").GetInt32(), details.GetProperty("photos").GetInt32()));

        // Without photo the event says so.
        (await FillAsync(facilitator, step)).Ok();
        var events = (await admin.GetAsync($"/api/admin/audit?project_id={project.Id}&kind={AuditKinds.FileInserted}")).Ok().EnumerateArray()
            .Select(found => JsonDocument.Parse(found.GetProperty("details").GetString()!).RootElement.GetProperty("photos").GetInt32()).Order().ToList();
        Assert.Equal([0, 2], events);
    }

    [Theory]
    [MemberData(nameof(Engines.All), MemberType = typeof(Engines))]
    public async Task A_detail_deeper_than_advised_is_filled_with_its_warning(EngineKind kind)
    {
        var (project, step, _) = await BenchAsync(kind);
        using var facilitator = project.Facilitator;
        // Three levels under the step: their last step is on the fourth level of the project, the depth advised.
        Assert.Empty((await FillAsync(facilitator, step, Levels(3))).Ok().GetProperty("warnings").EnumerateArray());
        var parent = step;
        var map = project.RootMapId;
        for (var level = 2; level <= 4; level++)
        {
            map = DetailOf(await project.MapAsync(map), parent)!.Value;
            parent = (await project.MapAsync(map)).GetProperty("steps")[0].GetProperty("id").GetGuid();
        }
        var shown = await project.MapAsync(map);
        Assert.Equal((4, 4), (shown.GetProperty("depth").GetInt32(), shown.GetProperty("recommended_depth").GetInt32()));

        // Its detail is the fifth: filled, and said deeper than advised.
        var reply = (await FillAsync(facilitator, parent, Read, Photo(Jpeg))).Ok();
        Assert.Equal(["PROFONDEUR_DEPASSEE"], reply.GetProperty("warnings").EnumerateArray().Select(warning => warning.GetString()));
        Assert.Equal(5, (await project.MapAsync(Assert.Single(reply.Ids()))).GetProperty("depth").GetInt32());
    }

    [Theory]
    [MemberData(nameof(Engines.All), MemberType = typeof(Engines))]
    public async Task Replacing_a_detail_by_a_file_is_unchanged(EngineKind kind)
    {
        var (project, step, _) = await BenchAsync(kind);
        using var facilitator = project.Facilitator;
        var version = (await project.MapAsync()).GetProperty("structure_version").GetInt32();
        var reply = (await facilitator.PostAsync($"/api/steps/{step}/replace-pmap", new { content = Read, with_sheets = true }, version)).Ok();

        // The lanes of the file as the file writes them: no match with the lanes of the map, no mark.
        var lanes = (await project.MapAsync(Assert.Single(reply.Ids()))).GetProperty("lanes").EnumerateArray().ToList();
        Assert.Equal(new[] { ("COMPTA", "#F9DCE6", false), ("Client", lanes[1].GetProperty("color").GetString(), false) },
            lanes.Select(lane => (lane.GetProperty("name").GetString()!, lane.GetProperty("color").GetString(), lane.GetProperty("needs_review").GetBoolean())).ToArray());
        // Its kind in the log, its mode in the audit, without a count of photos.
        Assert.Equal("inserer_fichier", reply.GetProperty("history").GetProperty("undo")[0].GetProperty("kind").GetString());
        using (var admin = project.Admin)
        {
            var audited = Assert.Single((await admin.GetAsync($"/api/admin/audit?project_id={project.Id}&kind={AuditKinds.FileInserted}")).Ok().EnumerateArray());
            var details = JsonDocument.Parse(audited.GetProperty("details").GetString()!).RootElement;
            Assert.Equal(["map", "maps", "mode", "sheets", "step", "steps"], details.EnumerateObject().Select(property => property.Name).Order(StringComparer.Ordinal));
            Assert.Equal("replace", details.GetProperty("mode").GetString());
        }
        // Its body takes no photo, and keeps the bound of a file opened: one byte past 10 MiB is refused before it is read.
        var current = (await project.MapAsync()).GetProperty("structure_version").GetInt32();
        (await facilitator.PostAsync($"/api/steps/{step}/replace-pmap", new { content = Read, photos = new[] { Photo(Jpeg) } }, current)).Ok();
        Assert.Empty(await ImagesAsync(project, DetailOf(await project.MapAsync(), step)!.Value));
        using var heavy = new ByteArrayContent(new byte[(10 * 1024 * 1024) + 1]);
        heavy.Headers.ContentType = new MediaTypeHeaderValue("application/json");
        var over = (await facilitator.SendContentAsync(HttpMethod.Post, $"/api/steps/{step}/replace-pmap", heavy, current)).Refused(413, "REQUETE_TROP_GROSSE");
        Assert.Equal((10, "MB"), (over.GetProperty("max").GetInt32(), over.GetProperty("unit").GetString()));
    }
}
