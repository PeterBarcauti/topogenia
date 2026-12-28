// AttachmentViews.cs
// The header of an image joined to a map as its reader sees it (3.6, lot 13, cadrage 2.10): never a byte of its content.

using Topogenia.Domain.Model;
using Topogenia.Domain.Values;
using Topogenia.Domain.Workspace;

namespace Topogenia.Application.Attachments;

/// <summary>A live attachment of a map: its content is read by its own route, one image at a time.</summary>
public sealed record AttachmentView(
    Guid Id,
    Guid MapId,
    AttachmentKind Kind,
    string Name,
    string MediaType,
    long ContentBytes,
    int WidthPx,
    int HeightPx,
    Guid CreatedBy,
    DateTime CreatedAt,
    int Version);

/// <summary>Projects the attachments of a map, for its view and for their own read.</summary>
public static class AttachmentViews
{
    /// <summary>The live attachments of a map, by creation.</summary>
    public static IReadOnlyList<AttachmentView> OfMap(ProjectWorkspace workspace, Guid mapId)
    {
        ArgumentNullException.ThrowIfNull(workspace);
        return [.. workspace.AttachmentsOfMap(mapId).Select(Of)];
    }

    private static AttachmentView Of(MapAttachment attachment) =>
        new(attachment.Id, attachment.MapId, attachment.Kind, attachment.Name, Domain.Attachments.AttachmentRules.MediaTypeOf(attachment.MediaType),
            attachment.ContentBytes, attachment.WidthPx, attachment.HeightPx, attachment.CreatedBy, attachment.CreatedAt, attachment.Version);
}
