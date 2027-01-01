// AttachmentRoutesTests.cs
// The routes of the images joined to a map (3.6, lot 13, cadrage 2.10, Q14): join a PNG, a JPEG or a WebP, serve it to a member alone with headers that let nothing run, replace it, take it away, their bounds, their undo, and the damaged image healed or taken away as the refusal of the export promises.

using System.Text.Json;
using Microsoft.Extensions.DependencyInjection;
using Topogenia.Application.Milestones;
using Topogenia.Application.Ports;
using Topogenia.Domain.Attachments;
using Topogenia.Domain.Model;
using Topogenia.Host.Tests.Infrastructure;
using Topogenia.Persistence.Tests.Infrastructure;

namespace Topogenia.Host.Tests.Attachments;

public sealed class AttachmentRoutesTests(ApiHosts hosts) : IClassFixture<ApiHosts>
{
    private static readonly byte[] Png = CapturePhotos.Png(40, 30);

    private static readonly byte[] Jpeg = CapturePhotos.Jpeg(64, 48);

    private static readonly byte[] Webp = CapturePhotos.Webp(CapturePhotos.Lossy(20, 10));

    private async Task<ApiProject> ProjectAsync(EngineKind kind) => await ApiProject.CreateAsync(await hosts.OfAsync(kind));

    private static Task<ApiResponse> AttachAsync(ApiClient caller, Guid mapId, byte[] content, string name, string kind = "photo") =>
        caller.SendAsync(HttpMethod.Post, $"/api/maps/{mapId}/attachments?kind={kind}", content, null, Named(name));

    private static Task<ApiResponse> ReplaceAsync(ApiClient caller, Guid attachment, byte[] content, int? version, string? name = null) =>
        caller.SendAsync(HttpMethod.Put, $"/api/attachments/{attachment}/content", content, version, name is null ? [] : [Named(name)]);

    private static (string Name, string Value) Named(string name) => ("X-File-Name", Uri.EscapeDataString(name));

    private static async Task<JsonElement[]> ListAsync(ApiProject project)
    {
        using var reader = project.Reader;
        return [.. (await reader.GetAsync($"/api/maps/{project.RootMapId}/attachments")).Ok().EnumerateArray()];
    }

    /// <summary>The bytes of an image as they are served.</summary>
    private static async Task<byte[]> BytesAsync(ApiClient caller, Guid attachment)
    {
        var served = await caller.GetAsync($"/api/attachments/{attachment}/content");
        Assert.Equal(200, served.Status);
        return served.Bytes;
    }

    [Theory]
    [MemberData(nameof(Engines.All), MemberType = typeof(Engines))]
    public async Task An_image_joined_is_read_in_its_bytes_and_served_to_a_member_shown_never_run(EngineKind kind)
    {
        var project = await ProjectAsync(kind);
        using var facilitator = project.Facilitator;
        using var reader = project.Reader;
        using var stranger = project.Stranger;

        // A folder in the name is dropped; the type and the size are those of the bytes, whatever the name says.
        var reply = (await AttachAsync(facilitator, project.RootMapId, Png, "C:\\dossier\\tableau relevé.jpg")).Ok();
        var png = reply.GetProperty("id").GetGuid();
        Assert.Equal([png], reply.GetProperty("map").GetProperty("attachments").EnumerateArray().Select(found => found.GetProperty("id").GetGuid()));
        var jpeg = (await AttachAsync(facilitator, project.RootMapId, Jpeg, "photo.jpg")).Ok().GetProperty("id").GetGuid();
        var webp = (await AttachAsync(facilitator, project.RootMapId, Webp, "organisation.webp", "diagram")).Ok().GetProperty("id").GetGuid();

        var list = await ListAsync(project);
        Assert.Equal([png, jpeg, webp], list.Select(found => found.GetProperty("id").GetGuid()));
        Assert.Equal(["image/png", "image/jpeg", "image/webp"], list.Select(found => found.GetProperty("media_type").GetString()));
        Assert.Equal(["photo", "photo", "diagram"], list.Select(found => found.GetProperty("kind").GetString()));
        Assert.Equal([(40, 30), (64, 48), (20, 10)], list.Select(found => (found.GetProperty("width_px").GetInt32(), found.GetProperty("height_px").GetInt32())));
        Assert.Equal("tableau relevé.jpg", list[0].GetProperty("name").GetString());

        foreach (var (id, content, type) in new[] { (png, Png, "image/png"), (jpeg, Jpeg, "image/jpeg"), (webp, Webp, "image/webp") })
        {
            var served = await reader.GetAsync($"/api/attachments/{id}/content");
            Assert.Equal((200, type, "nosniff"), (served.Status, served.Headers["Content-Type"], served.Headers["X-Content-Type-Options"]));
            Assert.Equal(content, served.Bytes);
            Assert.Contains("object-src 'none'", served.Headers["Content-Security-Policy"], StringComparison.Ordinal);
            Assert.StartsWith("inline", served.Headers["Content-Disposition"], StringComparison.Ordinal);
            // The whole rule, to the letter: kept by the browser alone, and asked again before each use (a right taken away is seen at once).
            Assert.Equal(["no-cache", "private"], served.Headers["Cache-Control"].Split(',', StringSplitOptions.TrimEntries).Order(StringComparer.Ordinal));
            Assert.Equal($"\"{CoreGestures.MarkOf(content)}\"", served.Headers["ETag"]);
        }
        Assert.Contains("filename*=UTF-8''tableau%20relev%C3%A9.jpg", (await reader.GetAsync($"/api/attachments/{png}/content")).Headers["Content-Disposition"], StringComparison.Ordinal);
        // Asked again with its mark: nothing sent; asked by a stranger, nothing told, not even that it exists.
        var unchanged = await reader.SendAsync(HttpMethod.Get, $"/api/attachments/{png}/content", null, null, ("If-None-Match", $"\"{CoreGestures.MarkOf(Png)}\""));
        Assert.Equal((304, 0), (unchanged.Status, unchanged.Bytes.Length));
        (await stranger.GetAsync($"/api/attachments/{png}/content")).Refused(404, "INTROUVABLE");
        (await stranger.GetAsync($"/api/maps/{project.RootMapId}/attachments")).Refused(404, "INTROUVABLE");
    }

    [Theory]
    [MemberData(nameof(Engines.All), MemberType = typeof(Engines))]
    public async Task A_program_renamed_a_kind_unknown_a_file_too_large_and_a_member_without_the_right_are_refused(EngineKind kind)
    {
        var project = await ProjectAsync(kind);
        using var facilitator = project.Facilitator;
        using var contributor = project.Contributor;
        byte[] program = [0x4D, 0x5A, 0x90, 0x00, .. new byte[256]];
        (await AttachAsync(facilitator, project.RootMapId, program, "photo.png")).Refused(400, "PIECE_FORMAT");
        (await AttachAsync(facilitator, project.RootMapId, [], "vide.png")).Refused(400, "PIECE_FORMAT");
        (await AttachAsync(facilitator, project.RootMapId, "<svg xmlns=\"http://www.w3.org/2000/svg\"/>"u8.ToArray(), "dessin.svg")).Refused(400, "PIECE_FORMAT");
        Assert.Equal("kind", (await AttachAsync(facilitator, project.RootMapId, Png, "a.png", "film")).Refused(400, "VALEUR_INVALIDE").GetProperty("field").GetString());
        (await facilitator.SendAsync(HttpMethod.Post, $"/api/maps/{project.RootMapId}/attachments?kind=photo", Png, null)).Refused(400, "CHAMP_OBLIGATOIRE");
        // One byte above the bound of an image: the refusal of the core with that bound; above the limit of the route: unread.
        var large = Png.Concat(new byte[AttachmentRules.ContentBytesMax + 1 - Png.Length]).ToArray();
        Assert.Equal(AttachmentRules.ContentBytesMax, (await AttachAsync(facilitator, project.RootMapId, large, "grande.png")).Refused(409, "PIECE_TROP_GROSSE").GetProperty("max").GetInt64());
        Assert.Equal(11, (await AttachAsync(facilitator, project.RootMapId, new byte[11 * 1024 * 1024 + 1], "masse.png")).Refused(413, "REQUETE_TROP_GROSSE").GetProperty("max").GetInt32());

        (await AttachAsync(contributor, project.RootMapId, Png, "a.png")).Refused(403, "ACCES_REFUSE");
        var attached = (await AttachAsync(facilitator, project.RootMapId, Png, "a.png")).Ok().GetProperty("id").GetGuid();
        (await ReplaceAsync(contributor, attached, Jpeg, 1)).Refused(403, "ACCES_REFUSE");
        (await contributor.DeleteAsync($"/api/attachments/{attached}", 1)).Refused(403, "ACCES_REFUSE");
        Assert.Single(await ListAsync(project));
    }

    [Theory]
    [MemberData(nameof(Engines.All), MemberType = typeof(Engines))]
    public async Task An_image_is_replaced_or_taken_away_and_one_undo_gives_it_back_with_its_bytes(EngineKind kind)
    {
        var project = await ProjectAsync(kind);
        using var facilitator = project.Facilitator;
        var undo = $"/api/maps/{project.RootMapId}/undo";
        var first = (await AttachAsync(facilitator, project.RootMapId, Png, "tableau.png")).Ok().GetProperty("id").GetGuid();

        var second = (await ReplaceAsync(facilitator, first, Jpeg, 1)).Ok().GetProperty("id").GetGuid();
        Assert.NotEqual(first, second);
        var held = Assert.Single(await ListAsync(project));
        Assert.Equal((second, "tableau.png", "image/jpeg", "photo"), (held.GetProperty("id").GetGuid(), held.GetProperty("name").GetString(),
            held.GetProperty("media_type").GetString(), held.GetProperty("kind").GetString()));
        (await facilitator.GetAsync($"/api/attachments/{first}/content")).Refused(404, "INTROUVABLE");
        // A refused file replaces nothing.
        (await ReplaceAsync(facilitator, second, [1, 2, 3], 1)).Refused(400, "PIECE_FORMAT");
        Assert.Equal(second, Assert.Single(await ListAsync(project)).GetProperty("id").GetGuid());

        Assert.Equal("remplacer_image", (await facilitator.PostAsync(undo)).Ok().GetProperty("code").GetString());
        Assert.Equal(first, Assert.Single(await ListAsync(project)).GetProperty("id").GetGuid());
        Assert.Equal(Png, await BytesAsync(facilitator, first));
        (await facilitator.PostAsync($"/api/maps/{project.RootMapId}/redo")).Ok();
        Assert.Equal(Jpeg, await BytesAsync(facilitator, second));

        var version = Assert.Single(await ListAsync(project)).GetProperty("version").GetInt32();
        (await facilitator.DeleteAsync($"/api/attachments/{second}", version)).Ok();
        Assert.Empty(await ListAsync(project));
        Assert.Equal("retirer_image", (await facilitator.PostAsync(undo)).Ok().GetProperty("code").GetString());
        Assert.Equal(second, Assert.Single(await ListAsync(project)).GetProperty("id").GetGuid());
        (await facilitator.PostAsync(undo)).Ok();
        Assert.Equal("joindre_image", (await facilitator.PostAsync(undo)).Ok().GetProperty("code").GetString());
        Assert.Empty(await ListAsync(project));
        (await facilitator.PostAsync($"/api/maps/{project.RootMapId}/redo")).Ok();
        Assert.Equal(Png, await BytesAsync(facilitator, first));
    }

    /// <summary>
    /// The undo of an image joined puts it in the trash, as every record created (`ProjectWorkspace.ApplyInverse`): once another
    /// operation has emptied the redo, it still counts in the volume of the project, and the purge takes it with its bytes.
    /// </summary>
    [Theory]
    [MemberData(nameof(Engines.All), MemberType = typeof(Engines))]
    public async Task An_image_joined_then_undone_stays_in_the_trash_and_in_the_volume_until_the_purge_though_nothing_can_be_redone(EngineKind kind)
    {
        var project = await ProjectAsync(kind);
        using var facilitator = project.Facilitator;
        var map = $"/api/maps/{project.RootMapId}";
        var joined = (await AttachAsync(facilitator, project.RootMapId, Png, "tableau.png")).Ok().GetProperty("id").GetGuid();
        (await facilitator.PostAsync($"{map}/undo")).Ok();
        (await facilitator.PostAsync($"{map}/lanes", new { name = "Visites" })).Ok();
        Assert.Empty((await facilitator.GetAsync($"{map}/history")).Ok().GetProperty("redo").EnumerateArray());
        Assert.Empty(await ListAsync(project));

        await CoreGestures.InUnitAsync(project.Host, async (services, token) =>
        {
            var workspace = await services.GetRequiredService<IWorkspaceStore>().LoadAsync(project.Id, WorkspaceContent.All, token);
            Assert.NotNull(workspace);
            var kept = Assert.Single(workspace.All<MapAttachment>());
            Assert.Equal((joined, true, true), (kept.Id, kept.DeletedAt is not null, kept.DeletionBatchId is not null));
            Assert.Equal(Png.LongLength, AttachmentContents.VolumeOf(workspace));
        });
        Assert.Single(await KeptBytesAsync(project, Png));

        await CoreGestures.PurgeAsync(project.Host, 31);
        Assert.Empty(await KeptBytesAsync(project, Png));
    }

    /// <summary>The bytes the project keeps under the mark of a content, none once they are erased.</summary>
    private static async Task<IReadOnlyDictionary<string, byte[]>> KeptBytesAsync(ApiProject project, byte[] content)
    {
        IReadOnlyDictionary<string, byte[]> kept = new Dictionary<string, byte[]>();
        await CoreGestures.InUnitAsync(project.Host, async (services, token) =>
            kept = await services.GetRequiredService<IMilestoneContentStore>().ReadAttachmentsAsync(project.Id, [CoreGestures.MarkOf(content)], token));
        return kept;
    }

    [Theory]
    [MemberData(nameof(Engines.All), MemberType = typeof(Engines))]
    public async Task The_image_beyond_the_bound_of_a_project_is_refused_and_one_taken_away_leaves_room(EngineKind kind)
    {
        var project = await ProjectAsync(kind);
        using var facilitator = project.Facilitator;
        Guid last = default;
        for (var rank = 0; rank < AttachmentRules.MaxPerProject; rank++)
            last = (await AttachAsync(facilitator, project.RootMapId, Png, $"tableau {rank}.png")).Ok().GetProperty("id").GetGuid();
        Assert.Equal(60, (await AttachAsync(facilitator, project.RootMapId, Png, "de trop.png")).Refused(409, "PIECES_LIMITE").GetProperty("max").GetInt32());
        // Replacing one of them is possible: the one replaced leaves its place first.
        last = (await ReplaceAsync(facilitator, last, Webp, 1)).Ok().GetProperty("id").GetGuid();
        (await facilitator.DeleteAsync($"/api/attachments/{last}", 1)).Ok();
        (await AttachAsync(facilitator, project.RootMapId, Png, "à sa place.png")).Ok();
    }

    [Theory]
    [MemberData(nameof(Engines.All), MemberType = typeof(Engines))]
    public async Task A_damaged_image_blocks_the_export_until_it_is_replaced_or_taken_away_as_the_refusal_says(EngineKind kind)
    {
        var project = await ProjectAsync(kind);
        using var facilitator = project.Facilitator;
        var damaged = (await AttachAsync(facilitator, project.RootMapId, Png, "tableau.png")).Ok().GetProperty("id").GetGuid();
        await DamageAsync(project, Png);
        async Task<ApiResponse> ExportAsync() => await facilitator.PostAsync($"/api/projects/{project.Id}/export", new { without_people = true });

        Assert.Equal(damaged, (await facilitator.GetAsync($"/api/attachments/{damaged}/content")).Refused(409, "PIECE_JOINTE_ILLISIBLE").GetProperty("attachment").GetGuid());
        (await ExportAsync()).Refused(409, "PIECE_JOINTE_ILLISIBLE");
        // The same file put back in its place heals the content the project kept damaged.
        var healed = (await ReplaceAsync(facilitator, damaged, Png, 1)).Ok().GetProperty("id").GetGuid();
        Assert.Equal(Png, await BytesAsync(facilitator, healed));
        Assert.Equal(200, (await ExportAsync()).Status);

        await DamageAsync(project, Png);
        (await ExportAsync()).Refused(409, "PIECE_JOINTE_ILLISIBLE");
        (await facilitator.DeleteAsync($"/api/attachments/{healed}", 1)).Ok();
        Assert.Equal(200, (await ExportAsync()).Status);
    }

    /// <summary>The bytes kept under the mark of the image changed by a hand on the base.</summary>
    private static Task DamageAsync(ApiProject project, byte[] content) => CoreGestures.InUnitAsync(project.Host, async (services, token) =>
    {
        var mark = CoreGestures.MarkOf(content);
        var store = services.GetRequiredService<IMilestoneContentStore>();
        await store.EraseAttachmentsAsync(project.Id, [mark], token);
        await store.AddAttachmentsAsync(project.Id, new Dictionary<string, byte[]> { [mark] = [.. content[..^1], (byte)(content[^1] ^ 1)] }, token);
    });
}
