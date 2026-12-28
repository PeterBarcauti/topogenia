// AttachmentMetadataRoutesTests.cs
// What an image joined to a map may carry (3.6, lot 13, task 13.22): the picture alone, its colour profile admitted; the place, the date, the device, a comment or anything else is refused when it is joined, when it replaces another and when a package brings it.

using System.Text.Json;
using Microsoft.Extensions.DependencyInjection;
using Topogenia.Application.Milestones;
using Topogenia.Domain.Attachments;
using Topogenia.Host.Tests.Infrastructure;
using Topogenia.Persistence.Tests.Infrastructure;

namespace Topogenia.Host.Tests.Attachments;

public sealed class AttachmentMetadataRoutesTests(ApiHosts hosts) : IClassFixture<ApiHosts>
{
    private const string Metadata = "PIECE_METADONNEES";

    private const string Unreadable = "IA_FICHIER_ILLISIBLE";

    /// <summary>A photo of a phone that says where it was taken, and the same one with that segment gone.</summary>
    private static readonly (byte[] Located, byte[] Cleaned) Photo = (CapturePhotos.Jpeg(640, 480, before: CapturePhotos.Gps()), CapturePhotos.Jpeg(640, 480));

    private static CancellationToken Token => TestContext.Current.CancellationToken;

    private static readonly byte[] Canvas = CapturePhotos.Extended(640, 480);

    /// <summary>An image of each format with each thing it may carry beside the picture.</summary>
    private static readonly (string Carrier, byte[] Content)[] Carriers =
    [
        ("JPEG, place", Photo.Located),
        ("JPEG, EXIF", CapturePhotos.Jpeg(640, 480, before: CapturePhotos.Exif())),
        ("JPEG, XMP", CapturePhotos.Jpeg(640, 480, before: CapturePhotos.Xmp())),
        ("JPEG, IPTC", CapturePhotos.Jpeg(640, 480, before: CapturePhotos.Iptc())),
        ("JPEG, comment", CapturePhotos.Jpeg(640, 480, before: CapturePhotos.Comment())),
        ("JPEG, after its end", CapturePhotos.Jpeg(640, 480, after: [1, 2, 3])),
        ("PNG, place", CapturePhotos.Png(640, 480, chunks: CapturePhotos.Chunk("eXIf", CapturePhotos.GpsDirectory()))),
        ("PNG, date", CapturePhotos.Png(640, 480, chunks: CapturePhotos.Chunk("tIME", 0x07, 0xEA, 12, 24, 10, 0, 0))),
        ("PNG, text", CapturePhotos.Png(640, 480, chunks: CapturePhotos.Chunk("tEXt", [.. "Comment\0Atelier"u8]))),
        ("WebP, place", CapturePhotos.Webp([.. Canvas, .. CapturePhotos.Lossy(640, 480), .. CapturePhotos.Riff("EXIF", CapturePhotos.GpsDirectory())])),
        ("WebP, XMP", CapturePhotos.Webp([.. Canvas, .. CapturePhotos.Lossy(640, 480), .. CapturePhotos.Riff("XMP ", [.. "<x:xmpmeta/>"u8])])),
    ];

    private async Task<ApiProject> ProjectAsync(EngineKind kind) => await ApiProject.CreateAsync(await hosts.OfAsync(kind));

    private static (string Name, string Value) Named(string name) => ("X-File-Name", Uri.EscapeDataString(name));

    private static Task<ApiResponse> AttachAsync(ApiClient caller, ApiProject project, byte[] content, string kind = "photo") =>
        caller.SendAsync(HttpMethod.Post, $"/api/maps/{project.RootMapId}/attachments?kind={kind}", content, null, Named("C:\\photos\\tableau.jpg"));

    private static Task<ApiResponse> ReplaceAsync(ApiClient caller, Guid attachment, byte[] content) =>
        caller.SendAsync(HttpMethod.Put, $"/api/attachments/{attachment}/content", content, 1);

    private static async Task<JsonElement[]> ListAsync(ApiClient caller, Guid mapId) =>
        [.. (await caller.GetAsync($"/api/maps/{mapId}/attachments")).Ok().EnumerateArray()];

    /// <summary>The marks of the contents given that the project keeps beside the core.</summary>
    private static async Task<IEnumerable<string>> KeptAsync(ApiProject project, IEnumerable<byte[]> contents)
    {
        await using var scope = project.Host.Services.CreateAsyncScope();
        return (await scope.ServiceProvider.GetRequiredService<IMilestoneContentStore>().ReadAttachmentsAsync(project.Id, [.. contents.Select(CoreGestures.MarkOf)], Token)).Keys;
    }

    [Theory]
    [MemberData(nameof(Engines.All), MemberType = typeof(Engines))]
    public async Task An_image_that_carries_more_than_the_picture_is_joined_by_no_route_and_the_same_one_cleaned_is(EngineKind kind)
    {
        var project = await ProjectAsync(kind);
        using var facilitator = project.Facilitator;
        foreach (var (carrier, content) in Carriers)
        {
            var refused = await AttachAsync(facilitator, project, content);
            Assert.True(refused.Status == 400, $"{carrier}: {refused.Status} {refused.Body}");
            // The file is named as the core cleans a name, never with its folder.
            Assert.Equal("tableau.jpg", refused.Refused(400, Metadata).GetProperty("name").GetString());
            // The sentence sends back to the map, never to the dialog of the capture, which joins no image to a map.
            Assert.EndsWith("joignez-le depuis la carte, qui ne garde que l'image.", refused.Json.GetProperty("message").GetString(), StringComparison.Ordinal);
        }
        Assert.Empty(await ListAsync(facilitator, project.RootMapId));

        var joined = (await AttachAsync(facilitator, project, Photo.Cleaned)).Ok().GetProperty("id").GetGuid();
        foreach (var (carrier, content) in Carriers)
        {
            var refused = await ReplaceAsync(facilitator, joined, content);
            Assert.True(refused.Status == 400, $"{carrier}: {refused.Status} {refused.Body}");
            Assert.Equal("tableau.jpg", refused.Refused(400, Metadata).GetProperty("name").GetString());
        }
        // Nothing of a refusal stays: the image is the one joined, and no content refused is kept beside the core.
        Assert.Equal((joined, 1), Assert.Single((await ListAsync(facilitator, project.RootMapId)).Select(found => (found.GetProperty("id").GetGuid(), found.GetProperty("version").GetInt32()))));
        Assert.Equal([CoreGestures.MarkOf(Photo.Cleaned)], await KeptAsync(project, [Photo.Cleaned, .. Carriers.Select(found => found.Content)]));

        var replaced = (await ReplaceAsync(facilitator, joined, CapturePhotos.Png(640, 480))).Ok().GetProperty("id").GetGuid();
        (await ReplaceAsync(facilitator, replaced, Photo.Cleaned)).Ok();
    }

    [Theory]
    [MemberData(nameof(Engines.All), MemberType = typeof(Engines))]
    public async Task A_colour_profile_and_the_bounds_of_an_image_joined_stay_admitted_and_one_cut_is_not(EngineKind kind)
    {
        var project = await ProjectAsync(kind);
        using var facilitator = project.Facilitator;
        using var contributor = project.Contributor;
        // The profile a canvas writes; a drawing longer than a photo of the capture may be, within the bounds of the attachments.
        var profiled = (await AttachAsync(facilitator, project, CapturePhotos.Jpeg(640, 480, before: CapturePhotos.Profile()))).Ok().GetProperty("id").GetGuid();
        (await AttachAsync(facilitator, project, CapturePhotos.Png(20_000, 300), "diagram")).Ok();
        (await ReplaceAsync(facilitator, profiled, CapturePhotos.Webp([.. Canvas, .. CapturePhotos.Riff("ICCP", 1, 2, 3, 4), .. CapturePhotos.Lossy(640, 480)]))).Ok();

        // An image cut before its end cannot be read to its end: what it carries is not known, it does not pass.
        var held = (await ListAsync(facilitator, project.RootMapId)).Select(found => found.GetProperty("id").GetGuid()).ToList();
        (await AttachAsync(facilitator, project, Photo.Cleaned[..^4])).Refused(400, Unreadable);
        (await ReplaceAsync(facilitator, held[0], CapturePhotos.Png(640, 480)[..^12])).Refused(400, Unreadable);
        // The right first: who may join nothing learns nothing of his file.
        (await AttachAsync(contributor, project, Photo.Located)).Refused(403, "ACCES_REFUSE");
        Assert.Equal(held, (await ListAsync(facilitator, project.RootMapId)).Select(found => found.GetProperty("id").GetGuid()));
    }

    /// <summary>
    /// The door of a package is held to the same rule: the image a project of the application holds comes back byte for byte,
    /// and one that says a place, put in the base by hand as no route does, is refused at the import of its package. A
    /// `.pmap` file carries no image, and says how many it leaves.
    /// </summary>
    [Theory]
    [MemberData(nameof(Engines.All), MemberType = typeof(Engines))]
    public async Task A_package_brings_a_picture_alone_and_no_other_and_a_pmap_file_brings_none(EngineKind kind)
    {
        var project = await ProjectAsync(kind);
        using var admin = project.Admin;
        async Task<ApiResponse> ImportedAsync(ApiProject source)
        {
            var package = await admin.PostAsync($"/api/projects/{source.Id}/export", new { without_people = true });
            Assert.Equal(200, package.Status);
            return await admin.SendAsync(HttpMethod.Post, $"/api/projects/import?code={ApiProject.NewCode()}&with_members=false", package.Bytes, null);
        }
        (await AttachAsync(admin, project, Photo.Cleaned)).Ok();
        var imported = (await ImportedAsync(project)).Ok(201);
        var image = Assert.Single(await ListAsync(admin, imported.GetProperty("root_map_id").GetGuid())).GetProperty("id").GetGuid();
        Assert.Equal(Photo.Cleaned, (await admin.GetAsync($"/api/attachments/{image}/content")).Bytes);

        var marked = await ProjectAsync(kind);
        await CoreGestures.RunAsync(marked, (workspace, context) => AttachmentOperations.Attach(workspace, context,
            new AttachRequest(marked.RootMapId, "photo", "tableau.jpg", "image/jpeg", CoreGestures.MarkOf(Photo.Located), Photo.Located.Length, 640, 480)).Id, Photo.Located);
        var refused = (await ImportedAsync(marked)).Refused(400, "PAQUET_INVALIDE");
        Assert.Equal(("metadata", $"attachments/{CoreGestures.MarkOf(Photo.Located)}"), (refused.GetProperty("reason").GetString(), refused.GetProperty("entry").GetString()));

        var copy = await admin.GetAsync($"/api/projects/{project.Id}/pmap");
        Assert.Contains("attachments=1", copy.Headers["X-Pmap-Left-Out"], StringComparison.Ordinal);
        var opened = (await admin.PostAsync("/api/projects/import-pmap", new { content = copy.Body, code = ApiProject.NewCode() })).Ok(201);
        Assert.Empty(await ListAsync(admin, opened.GetProperty("root_map_id").GetGuid()));
    }
}
