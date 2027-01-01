// AttachmentThumbnailRoutesTests.cs
// The routes of the thumbnail of an image (3.7, lot A, cadrage C8 and R8): written by a facilitator without a version, read by a member with the mark of its own bytes, told by the views, one per content; what is refused; the thumbnail that follows its content, never the image that takes its place.

using System.Text.Json;
using Microsoft.Extensions.DependencyInjection;
using Topogenia.Application.Attachments;
using Topogenia.Application.Milestones;
using Topogenia.Host.Security;
using Topogenia.Host.Tests.Infrastructure;
using Topogenia.Host.Tests.Milestones;
using Topogenia.Host.Tests.Steps;
using Topogenia.Persistence.Tests.Infrastructure;

namespace Topogenia.Host.Tests.Attachments;

public sealed class AttachmentThumbnailRoutesTests(ApiHosts hosts) : IClassFixture<ApiHosts>
{
    private static readonly byte[] Png = CapturePhotos.Png(1600, 1200);

    private static readonly byte[] Small = CapturePhotos.Webp(CapturePhotos.Lossy(260, 195));

    private static readonly byte[] SmallJpeg = CapturePhotos.Jpeg(520, 390);

    private async Task<ApiProject> ProjectAsync(EngineKind kind) => await ApiProject.CreateAsync(await hosts.OfAsync(kind));

    private static async Task<Guid> AttachAsync(ApiClient caller, ApiProject project, byte[] content) =>
        (await caller.SendAsync(HttpMethod.Post, $"/api/maps/{project.RootMapId}/attachments?kind=photo", content, null, ("X-File-Name", "tableau.png"))).Ok().GetProperty("id").GetGuid();

    private static string Url(Guid image) => $"/api/attachments/{image}/thumbnail";

    /// <summary>
    /// The rule of the cache of a thumbnail and of an image, whole, its directives in the order of their names: kept by
    /// the browser alone, and never used without asking the host again. Nothing more, nothing less.
    /// </summary>
    private static readonly string[] CacheRule = ["no-cache", "private"];

    /// <summary>The directives of the rule of the cache of a reply, in the order of their names: the client of the tests writes them again in an order of its own.</summary>
    private static string[] CacheRuleOf(ApiResponse reply) => [.. reply.Headers["Cache-Control"].Split(',', StringSplitOptions.TrimEntries).Order(StringComparer.Ordinal)];

    /// <summary>The images of the root map that are told to have a thumbnail, as the map and as their own list tell them.</summary>
    private static async Task<List<Guid>> WithThumbnailAsync(ApiProject project)
    {
        using var reader = project.Reader;
        List<Guid> Told(JsonElement images) =>
            [.. images.EnumerateArray().Where(image => image.GetProperty("has_thumbnail").GetBoolean()).Select(image => image.GetProperty("id").GetGuid())];
        var inMap = Told((await reader.GetAsync($"/api/maps/{project.RootMapId}")).Ok().GetProperty("map").GetProperty("attachments"));
        Assert.Equal(inMap, Told((await reader.GetAsync($"/api/maps/{project.RootMapId}/attachments")).Ok()));
        return inMap;
    }

    /// <summary>Whether the base keeps a thumbnail for these bytes in a project: asked beside the views, which tell it image by image.</summary>
    private static async Task<bool> KeepsThumbnailAsync(ApiHost host, Guid projectId, byte[] content)
    {
        var kept = false;
        await CoreGestures.InUnitAsync(host, async (services, token) =>
            kept = (await services.GetRequiredService<IAttachmentThumbnailStore>().KeptAsync(projectId, [CoreGestures.MarkOf(content)], token)).Count == 1);
        return kept;
    }

    [Theory]
    [MemberData(nameof(Engines.All), MemberType = typeof(Engines))]
    public async Task A_thumbnail_is_written_without_a_version_served_with_the_mark_of_its_bytes_and_told_by_the_views(EngineKind kind)
    {
        var project = await ProjectAsync(kind);
        using var facilitator = project.Facilitator;
        using var reader = project.Reader;
        using var stranger = project.Stranger;
        var image = await AttachAsync(facilitator, project, Png);
        var other = await AttachAsync(facilitator, project, CapturePhotos.Png(800, 600));
        (await reader.GetAsync(Url(image))).Refused(404, "INTROUVABLE");
        Assert.Empty(await WithThumbnailAsync(project));
        var version = (await project.MapAsync()).GetProperty("structure_version").GetInt32();

        // No If-Match, in server mode either: a cache, written in the place of the former. The reply carries no map.
        var reply = (await facilitator.PutAsync(Url(image), Small)).Ok();
        Assert.Equal((image, JsonValueKind.Null), (reply.GetProperty("id").GetGuid(), reply.GetProperty("map").ValueKind));
        Assert.Equal([image], reply.GetProperty("ids").EnumerateArray().Select(id => id.GetGuid()));
        Assert.Equal(JsonValueKind.Null, reply.GetProperty("operation_id").ValueKind);
        // A cache beside the core: the structure version of the project stays, and the reply gives it as it is.
        Assert.Equal(version, reply.GetProperty("structure_version").GetInt32());
        Assert.Equal(version, (await project.MapAsync()).GetProperty("structure_version").GetInt32());
        Assert.Equal([image], await WithThumbnailAsync(project));
        // Nothing to undo: the journal of the map was not written.
        Assert.Equal("joindre_image", (await facilitator.GetAsync($"/api/maps/{project.RootMapId}/history")).Ok().GetProperty("undo")[0].GetProperty("kind").GetString());

        var served = await reader.GetAsync(Url(image));
        Assert.Equal((200, "image/webp", "nosniff"), (served.Status, served.Headers["Content-Type"], served.Headers["X-Content-Type-Options"]));
        Assert.Equal(Small, served.Bytes);
        Assert.Equal($"\"{CoreGestures.MarkOf(Small)}\"", served.Headers["ETag"]);
        // The whole rule, to the letter (ADR 167, point 5): kept by the browser alone, and asked again before each use.
        Assert.Equal(CacheRule, CacheRuleOf(served));
        Assert.StartsWith("inline", served.Headers["Content-Disposition"], StringComparison.Ordinal);
        var unchanged = await reader.SendAsync(HttpMethod.Get, Url(image), null, null, ("If-None-Match", $"\"{CoreGestures.MarkOf(Small)}\""));
        Assert.Equal((304, 0), (unchanged.Status, unchanged.Bytes.Length));
        Assert.Equal(CacheRule, CacheRuleOf(unchanged));
        // The mark of the image is not the one of its thumbnail: it spares nothing.
        Assert.Equal(200, (await reader.SendAsync(HttpMethod.Get, Url(image), null, null, ("If-None-Match", $"\"{CoreGestures.MarkOf(Png)}\""))).Status);
        (await stranger.GetAsync(Url(image))).Refused(404, "INTROUVABLE");
        (await reader.GetAsync(Url(other))).Refused(404, "INTROUVABLE");

        // Made again, as a JPEG: the former is replaced, its mark with it.
        (await facilitator.PutAsync(Url(image), SmallJpeg)).Ok();
        var again = await reader.GetAsync(Url(image));
        Assert.Equal(("image/jpeg", $"\"{CoreGestures.MarkOf(SmallJpeg)}\""), (again.Headers["Content-Type"], again.Headers["ETag"]));
        Assert.Equal(SmallJpeg, again.Bytes);
    }

    /// <summary>
    /// A thumbnail is a cache no file carries (review of A.5 and A.6, M1): the page of a facilitator writes up to sixty of
    /// them when a project opens, and the project must not look changed for it. One write, then sixty, leave the structure
    /// version, the journal and the version of the image; the mark served stays the one of the bytes kept; a true
    /// operation then moves the structure version by one.
    /// </summary>
    [Theory]
    [MemberData(nameof(Engines.All), MemberType = typeof(Engines))]
    public async Task Writing_a_thumbnail_once_then_sixty_times_leaves_the_structure_version_and_a_true_operation_moves_it_by_one(EngineKind kind)
    {
        var project = await ProjectAsync(kind);
        using var facilitator = project.Facilitator;
        using var reader = project.Reader;
        var image = await AttachAsync(facilitator, project, Png);
        var other = await AttachAsync(facilitator, project, CapturePhotos.Png(800, 600));
        async Task<int> VersionAsync() => (await project.MapAsync()).GetProperty("structure_version").GetInt32();
        var version = await VersionAsync();

        var first = (await facilitator.PutAsync(Url(image), Small)).Ok();
        Assert.Equal((version, version), (first.GetProperty("structure_version").GetInt32(), await VersionAsync()));
        var mark = (await reader.GetAsync(Url(image))).Headers["ETag"];
        Assert.Equal($"\"{CoreGestures.MarkOf(Small)}\"", mark);

        // Sixty more: the same one again for the first image, two in turn for the other.
        for (var rank = 0; rank < 60; rank++)
        {
            var reply = (await facilitator.PutAsync(Url(rank % 2 == 0 ? other : image), rank % 4 == 0 ? SmallJpeg : Small)).Ok();
            Assert.Equal(version, reply.GetProperty("structure_version").GetInt32());
        }
        Assert.Equal(version, await VersionAsync());
        Assert.Equal(mark, (await reader.GetAsync(Url(image))).Headers["ETag"]);
        Assert.Equal([image, other], await WithThumbnailAsync(project));
        var undo = (await facilitator.GetAsync($"/api/maps/{project.RootMapId}/history")).Ok().GetProperty("undo");
        Assert.Equal(["joindre_image", "joindre_image"], undo.EnumerateArray().Select(entry => entry.GetProperty("kind").GetString()));

        // The version of the image read before the thumbnails is still the one its link checks.
        var step = (await project.AddStepAsync(0, "Commander")).Id;
        Assert.Equal(version + 1, await VersionAsync());
        var linked = (await facilitator.PutAsync($"/api/attachments/{image}/link", new { step_id = step, document_id = (Guid?)null }, 1)).Ok();
        Assert.Equal(version + 2, linked.GetProperty("structure_version").GetInt32());
    }

    [Theory]
    [MemberData(nameof(Engines.All), MemberType = typeof(Engines))]
    public async Task A_thumbnail_that_is_no_small_JPEG_or_WebP_is_refused_and_so_is_a_member_without_the_right(EngineKind kind)
    {
        var project = await ProjectAsync(kind);
        using var facilitator = project.Facilitator;
        using var contributor = project.Contributor;
        using var reader = project.Reader;
        var image = await AttachAsync(facilitator, project, Png);
        async Task<string?> FieldAsync(byte[] content) => (await facilitator.PutAsync(Url(image), content)).Refused(400, "VALEUR_INVALIDE").GetProperty("field").GetString();

        // The type is read in the bytes: a PNG, a program, nothing.
        Assert.Equal("media_type", await FieldAsync(CapturePhotos.Png(260, 195)));
        Assert.Equal("media_type", await FieldAsync([0x4D, 0x5A, 0x90, 0x00, .. new byte[64]]));
        Assert.Equal("media_type", await FieldAsync([]));
        Assert.Equal("width_px", await FieldAsync(CapturePhotos.Webp(CapturePhotos.Lossy(521, 100))));
        Assert.Equal("height_px", await FieldAsync(CapturePhotos.Jpeg(100, 521)));
        // What an image joined may not carry, a thumbnail may not either.
        (await facilitator.PutAsync(Url(image), CapturePhotos.Jpeg(260, 195, before: CapturePhotos.Gps()))).Refused(400, "PIECE_METADONNEES");
        (await contributor.PutAsync(Url(image), Small)).Refused(403, "ACCES_REFUSE");
        (await reader.PutAsync(Url(image), Small)).Refused(403, "ACCES_REFUSE");
        (await facilitator.PutAsync(Url(Guid.NewGuid()), Small)).Refused(404, "INTROUVABLE");
        Assert.Empty(await WithThumbnailAsync(project));
        (await reader.GetAsync(Url(image))).Refused(404, "INTROUVABLE");

        // The sides at their bound are kept.
        (await facilitator.PutAsync(Url(image), CapturePhotos.Jpeg(520, 520))).Ok();
        // An image taken away has no thumbnail to write nor to read.
        (await facilitator.DeleteAsync($"/api/attachments/{image}", 1)).Ok();
        (await facilitator.PutAsync(Url(image), Small)).Refused(404, "INTROUVABLE");
        (await reader.GetAsync(Url(image))).Refused(404, "INTROUVABLE");
    }

    /// <summary>
    /// A thumbnail belongs to a content: every header that shows the content has it, the image that takes the place of
    /// another starts without one, and the former finds its own again when the replacement is undone.
    /// </summary>
    [Theory]
    [MemberData(nameof(Engines.All), MemberType = typeof(Engines))]
    public async Task A_thumbnail_follows_its_content_under_every_header_and_not_the_image_that_replaces_it(EngineKind kind)
    {
        var project = await ProjectAsync(kind);
        using var facilitator = project.Facilitator;
        var step = (await project.AddStepAsync(0, "Commander")).Id;
        var image = await AttachAsync(facilitator, project, Png);
        var also = (await facilitator.PostAsync($"/api/attachments/{image}/also", new { step_id = step })).Ok().GetProperty("id").GetGuid();

        var reply = (await facilitator.PutAsync(Url(also), Small)).Ok();
        Assert.Equal([image, also], reply.GetProperty("ids").EnumerateArray().Select(id => id.GetGuid()));
        Assert.Equal([image, also], await WithThumbnailAsync(project));
        Assert.Equal(Small, (await facilitator.GetAsync(Url(image))).Bytes);

        var replaced = (await facilitator.SendAsync(HttpMethod.Put, $"/api/attachments/{image}/content", CapturePhotos.Jpeg(640, 480), 1)).Ok().GetProperty("id").GetGuid();
        Assert.Equal([also], await WithThumbnailAsync(project));
        (await facilitator.GetAsync(Url(replaced))).Refused(404, "INTROUVABLE");
        (await facilitator.PostAsync($"/api/maps/{project.RootMapId}/undo")).Ok();
        Assert.Equal([image, also], await WithThumbnailAsync(project));
    }

    /// <summary>
    /// The content an image cites may be gone from the base (a hand, a damaged file): no thumbnail is written beside
    /// nothing, and the refusal is the one of the image that cannot be read. Erasing a content erases its thumbnail.
    /// </summary>
    [Theory]
    [MemberData(nameof(Engines.All), MemberType = typeof(Engines))]
    public async Task A_thumbnail_is_not_written_for_a_content_the_project_no_longer_keeps_and_goes_with_its_content(EngineKind kind)
    {
        var project = await ProjectAsync(kind);
        using var facilitator = project.Facilitator;
        var image = await AttachAsync(facilitator, project, Png);
        (await facilitator.PutAsync(Url(image), Small)).Ok();

        await CoreGestures.InUnitAsync(project.Host, (services, token) =>
            services.GetRequiredService<IMilestoneContentStore>().EraseAttachmentsAsync(project.Id, [CoreGestures.MarkOf(Png)], token));
        Assert.Empty(await WithThumbnailAsync(project));
        (await facilitator.GetAsync(Url(image))).Refused(404, "INTROUVABLE");
        Assert.Equal(image, (await facilitator.PutAsync(Url(image), Small)).Refused(409, "PIECE_JOINTE_ILLISIBLE").GetProperty("attachment").GetGuid());
        Assert.Empty(await WithThumbnailAsync(project));
    }

    /// <summary>
    /// The rule of the cache is what keeps a thumbnail from outliving a right (ADR 167, point 5; review of the tests of
    /// the 3.7, G5): the browser asks again before each use, and the host judges the right before it compares the mark. A
    /// member taken out of the project gets nothing more, with the mark of the copy his browser keeps either, and the
    /// refusal itself is kept by no cache.
    /// </summary>
    [Theory]
    [MemberData(nameof(Engines.All), MemberType = typeof(Engines))]
    public async Task A_member_taken_out_of_the_project_reads_neither_the_thumbnail_nor_the_image_his_browser_kept(EngineKind kind)
    {
        var project = await ProjectAsync(kind);
        using var facilitator = project.Facilitator;
        using var reader = project.Reader;
        var image = await AttachAsync(facilitator, project, Png);
        (await facilitator.PutAsync(Url(image), Small)).Ok();
        (string Url, string Mark)[] kept = [(Url(image), $"\"{CoreGestures.MarkOf(Small)}\""), ($"/api/attachments/{image}/content", $"\"{CoreGestures.MarkOf(Png)}\"")];
        foreach (var (url, mark) in kept)
        {
            var served = await reader.GetAsync(url);
            Assert.Equal((200, mark), (served.Status, served.Headers["ETag"]));
            Assert.Equal(CacheRule, CacheRuleOf(served));
            var unchanged = await reader.SendAsync(HttpMethod.Get, url, null, null, ("If-None-Match", mark));
            Assert.Equal(304, unchanged.Status);
            Assert.Equal(CacheRule, CacheRuleOf(unchanged));
        }

        var version = (await facilitator.GetAsync($"/api/projects/{project.Id}")).Ok().GetProperty("version").GetInt32();
        (await facilitator.PutAsync($"/api/projects/{project.Id}/members", new object[] { new { login = Logins.Facilitator, role = "facilitator", is_sponsor = true } }, version)).Ok();

        foreach (var (url, mark) in kept)
        {
            (await reader.GetAsync(url)).Refused(404, "INTROUVABLE");
            var asked = await reader.SendAsync(HttpMethod.Get, url, null, null, ("If-None-Match", mark));
            asked.Refused(404, "INTROUVABLE");
            Assert.Equal(SecurityHeaders.NoStore, asked.Headers["Cache-Control"]);
        }
    }

    /// <summary>
    /// The bytes of an image joined again are written again under their mark, which heals a content lost or damaged; the
    /// content is the same one, and its thumbnail with it: joining a file a second time does not take the thumbnail of
    /// the first image away (review of the tests of the 3.7, M3).
    /// </summary>
    [Theory]
    [MemberData(nameof(Engines.All), MemberType = typeof(Engines))]
    public async Task The_same_bytes_joined_again_keep_the_thumbnail_of_their_content(EngineKind kind)
    {
        var project = await ProjectAsync(kind);
        using var facilitator = project.Facilitator;
        var image = await AttachAsync(facilitator, project, Png);
        (await facilitator.PutAsync(Url(image), Small)).Ok();

        var again = await AttachAsync(facilitator, project, Png);

        Assert.True(await KeepsThumbnailAsync(project.Host, project.Id, Png));
        Assert.Equal(new[] { image, again }.Order(), (await WithThumbnailAsync(project)).Order());
        Assert.Equal(Small, (await facilitator.GetAsync(Url(again))).Bytes);
        Assert.Equal(Png, (await facilitator.GetAsync($"/api/attachments/{again}/content")).Bytes);
    }

    /// <summary>
    /// No milestone carries a thumbnail (ADR 167, point 3): the project opened from a milestone has the image of that
    /// state, read in its bytes, and no thumbnail of it, in its views as in the base; the source keeps its own.
    /// </summary>
    [Theory]
    [MemberData(nameof(Engines.All), MemberType = typeof(Engines))]
    public async Task A_milestone_opened_carries_the_image_of_its_state_and_no_thumbnail(EngineKind kind)
    {
        var project = await ProjectAsync(kind);
        using var facilitator = project.Facilitator;
        using var admin = project.Admin;
        var image = await AttachAsync(facilitator, project, Png);
        (await facilitator.PutAsync(Url(image), Small)).Ok();
        var milestone = (await MilestoneCalls.SetAsync(project, "Avant l\u2019atelier")).GetProperty("id").GetGuid();

        var opened = (await admin.PostAsync(MilestoneCalls.Open(project.Id, milestone), new { code = ApiProject.NewCode(), name = "Avant l\u2019atelier" })).Ok(201);
        var images = (await admin.GetAsync($"/api/maps/{opened.GetProperty("root_map_id").GetGuid()}/attachments")).Ok().EnumerateArray().ToList();

        var copied = Assert.Single(images);
        var header = copied.GetProperty("id").GetGuid();
        Assert.False(copied.GetProperty("has_thumbnail").GetBoolean());
        (await admin.GetAsync(Url(header))).Refused(404, "INTROUVABLE");
        Assert.Equal(Png, (await admin.GetAsync($"/api/attachments/{header}/content")).Bytes);
        Assert.False(await KeepsThumbnailAsync(project.Host, opened.GetProperty("id").GetGuid(), Png));
        Assert.True(await KeepsThumbnailAsync(project.Host, project.Id, Png));
        Assert.Equal([image], await WithThumbnailAsync(project));
    }

    /// <summary>
    /// A thumbnail is a cache of its project (cadrage R8): a project born of another one carries none. Its duplicate
    /// carries no image at all (it is written through the format of a map, which holds no attachment), so it has nothing
    /// a thumbnail could follow.
    /// </summary>
    [Theory]
    [MemberData(nameof(Engines.All), MemberType = typeof(Engines))]
    public async Task A_project_duplicated_carries_no_thumbnail(EngineKind kind)
    {
        var project = await ProjectAsync(kind);
        using var facilitator = project.Facilitator;
        using var admin = project.Admin;
        var image = await AttachAsync(facilitator, project, Png);
        (await facilitator.PutAsync(Url(image), Small)).Ok();

        var copy = (await admin.PostAsync($"/api/projects/{project.Id}/duplicate", new { code = ApiProject.NewCode() })).Ok(201);
        var images = (await admin.GetAsync($"/api/maps/{copy.GetProperty("root_map_id").GetGuid()}/attachments")).Ok().EnumerateArray().ToList();
        Assert.Empty(images);
        // In the base as in the views: the thumbnail is the one of the source, and of the source alone.
        Assert.False(await KeepsThumbnailAsync(project.Host, copy.GetProperty("id").GetGuid(), Png));
        Assert.True(await KeepsThumbnailAsync(project.Host, project.Id, Png));
        Assert.Equal([image], await WithThumbnailAsync(project));
    }

    /// <summary>
    /// The project born of another one that does carry its images, a target state (review of A.3, m3): the image is
    /// copied, under a header of its own, and its thumbnail is not; the page of a facilitator makes it again.
    /// </summary>
    [Theory]
    [MemberData(nameof(Engines.All), MemberType = typeof(Engines))]
    public async Task A_target_state_carries_the_image_of_its_source_and_no_thumbnail(EngineKind kind)
    {
        var project = await ProjectAsync(kind);
        using var facilitator = project.Facilitator;
        using var admin = project.Admin;
        var image = await AttachAsync(facilitator, project, Png);
        (await facilitator.PutAsync(Url(image), Small)).Ok();

        var target = (await admin.PostAsync($"/api/projects/{project.Id}/target", new { code = ApiProject.NewCode(), name = "État cible", label = "État actuel" })).Ok(201);
        var images = (await admin.GetAsync($"/api/maps/{target.GetProperty("root_map_id").GetGuid()}/attachments")).Ok().EnumerateArray().ToList();

        var copied = Assert.Single(images);
        var header = copied.GetProperty("id").GetGuid();
        Assert.NotEqual(image, header);
        Assert.False(copied.GetProperty("has_thumbnail").GetBoolean());
        (await admin.GetAsync(Url(header))).Refused(404, "INTROUVABLE");
        Assert.Equal(200, (await admin.GetAsync($"/api/attachments/{header}/content")).Status);
        Assert.False(await KeepsThumbnailAsync(project.Host, target.GetProperty("id").GetGuid(), Png));
        Assert.True(await KeepsThumbnailAsync(project.Host, project.Id, Png));
        Assert.Equal([image], await WithThumbnailAsync(project));
    }
}
