// CheckConstraintTests.Links.cs
// The CHECK constraints of the link of an image and of the thumbnails on both engines: a document without its step refused, the kind `document` accepted, a thumbnail in PNG, of no byte, of more than 64 KiB or of a side beyond 520 pixels refused, its bounds accepted (3.7, lot A, task A.2).

using Topogenia.Domain.Values;
using Topogenia.Persistence.Attachments;
using Topogenia.Persistence.Tests.Infrastructure;

namespace Topogenia.Persistence.Tests.Model;

public sealed partial class CheckConstraintTests
{
    /// <summary>A content of the project of the graph under a mark of its own, for a thumbnail to hold.</summary>
    private static AttachmentContentRow OtherContent(ProjectGraph graph, char mark) => new(graph.Project.Id, new string(mark, 64), [0x89, 0x50, 0x4E, 0x47]);

    /// <summary>The thumbnail of <see cref="OtherContent"/>, valid but for what a case breaks.</summary>
    private static AttachmentThumbnailRow OtherThumbnail(ProjectGraph graph, char mark) => graph.Thumbnail with { ContentSha256 = new string(mark, 64) };

    private static Dictionary<string, Func<ProjectGraph, object[]>> LinkViolations() => new()
    {
        ["CK_map_attachment_link"] = graph => [OtherAttachment(graph) with { StepId = null, DocumentId = graph.Documents[0].Id }],
        ["CK_attachment_thumbnail_content_bytes"] = graph => [OtherContent(graph, 'c'), OtherThumbnail(graph, 'c') with { ContentBytes = 0 }],
        ["CK_attachment_thumbnail_height_px"] = graph => [OtherContent(graph, 'c'), OtherThumbnail(graph, 'c') with { HeightPx = 0 }],
        ["CK_attachment_thumbnail_media_type"] = graph => [OtherContent(graph, 'c'), OtherThumbnail(graph, 'c') with { MediaType = AttachmentMediaType.Png }],
        ["CK_attachment_thumbnail_width_px"] = graph => [OtherContent(graph, 'c'), OtherThumbnail(graph, 'c') with { WidthPx = 0 }],
    };

    /// <summary>
    /// Cadrage C1 and C2: an image without link, under a step, under a step with a document that step holds; of each kind,
    /// `document` included, whatever its link. Only a document without its step is refused, whatever the kind.
    /// </summary>
    [Theory]
    [MemberData(nameof(Engines.All), MemberType = typeof(Engines))]
    public async Task An_image_of_each_kind_is_accepted_with_or_without_its_link_and_a_document_without_its_step_is_refused(EngineKind kind)
    {
        var (database, graph) = await WrittenAsync(kind);
        var (step, document) = (graph.Documents[0].StepId, graph.Documents[0].Id);
        foreach (var shown in Enum.GetValues<AttachmentKind>())
        {
            await Refusals.SaveAsync(database, OtherAttachment(graph) with { Kind = shown }, OtherAttachment(graph) with { Kind = shown, StepId = step },
                OtherAttachment(graph) with { Kind = shown, StepId = step, DocumentId = document });
            await Refusals.AssertRefusedAsync(database, GuardKind.Check, "CK_map_attachment_link",
                OtherAttachment(graph) with { Kind = shown, DocumentId = document });
        }
        Assert.Contains(AttachmentKind.Document, Enum.GetValues<AttachmentKind>());
    }

    /// <summary>Cadrage R8: a JPEG or a WebP of 1 byte to 64 KiB, each side of 1 to 520 pixels; one byte, one pixel more, or a PNG, refused.</summary>
    [Theory]
    [MemberData(nameof(Engines.All), MemberType = typeof(Engines))]
    public async Task A_thumbnail_on_its_bounds_is_accepted_and_one_beyond_or_in_png_is_refused(EngineKind kind)
    {
        var (database, graph) = await WrittenAsync(kind);
        await Refusals.SaveAsync(database, OtherContent(graph, 'd'), OtherContent(graph, 'e'), OtherContent(graph, 'f'));
        await Refusals.SaveAsync(database,
            OtherThumbnail(graph, 'd') with { MediaType = AttachmentMediaType.Jpeg, ContentBytes = 1, WidthPx = 1, HeightPx = 1 },
            OtherThumbnail(graph, 'e') with { MediaType = AttachmentMediaType.Webp, ContentBytes = AttachmentThumbnailRow.ContentBytesMax,
                WidthPx = AttachmentThumbnailRow.SideMax, HeightPx = AttachmentThumbnailRow.SideMax });
        Assert.Equal((65_536, 520), (AttachmentThumbnailRow.ContentBytesMax, AttachmentThumbnailRow.SideMax));
        await Refusals.AssertRefusedAsync(database, GuardKind.Check, "CK_attachment_thumbnail_content_bytes",
            OtherThumbnail(graph, 'f') with { ContentBytes = AttachmentThumbnailRow.ContentBytesMax + 1 });
        await Refusals.AssertRefusedAsync(database, GuardKind.Check, "CK_attachment_thumbnail_width_px",
            OtherThumbnail(graph, 'f') with { WidthPx = AttachmentThumbnailRow.SideMax + 1 });
        await Refusals.AssertRefusedAsync(database, GuardKind.Check, "CK_attachment_thumbnail_height_px",
            OtherThumbnail(graph, 'f') with { HeightPx = AttachmentThumbnailRow.SideMax + 1 });
        await Refusals.AssertRefusedAsync(database, GuardKind.Check, "CK_attachment_thumbnail_media_type",
            OtherThumbnail(graph, 'f') with { MediaType = AttachmentMediaType.Png });
        await Refusals.AssertRefusedAsync(database, GuardKind.Check, "CK_attachment_thumbnail_media_type",
            OtherThumbnail(graph, 'f') with { MediaType = Unknown<AttachmentMediaType>() });
    }
}
