// AttachmentViews.cs
// The header of an image joined to a map as its reader sees it (3.6, lot 13, cadrage 2.10): never a byte of its content; the step and the document it is linked to, and whether its content has a thumbnail (3.7, lot A).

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
    int Version)
{
    /// <summary>
    /// The live step the image is shown under (3.7, lot A, cadrage C1), null for an image of the map. Null too while the
    /// step cited lies in the trash, which only happens to the image of a document of the remainder of an open frame
    /// (cadrage P2): it is shown under no step until its document is filed, and <see cref="DocumentId"/> still names it.
    /// </summary>
    public Guid? StepId { get; init; }

    /// <summary>The document of the sheet the image is the picture of, null for the image of a screen or of a form.</summary>
    public Guid? DocumentId { get; init; }

    /// <summary>
    /// True when the content of the image has a thumbnail (cadrage C8), read by its own route; false, the page shows the
    /// whole image reduced, and the page of a facilitator makes the thumbnail.
    /// </summary>
    public bool HasThumbnail { get; init; }
}

/// <summary>Projects the attachments of a map, for its view and for their own read.</summary>
public static class AttachmentViews
{
    /// <summary>The live attachments of a map, by creation, none told to have a thumbnail (<see cref="Marked"/>).</summary>
    public static IReadOnlyList<AttachmentView> OfMap(ProjectWorkspace workspace, Guid mapId)
    {
        ArgumentNullException.ThrowIfNull(workspace);
        return [.. workspace.AttachmentsOfMap(mapId).Select(attachment => Of(workspace, attachment))];
    }

    /// <summary>
    /// Among the contents of the live attachments of a map, those that have a thumbnail: read beside the core, in the
    /// consistent read or the unit of work of the workspace; no read at all for a map without an image.
    /// </summary>
    public static async Task<IReadOnlySet<string>> ThumbnailsOfMapAsync(ProjectWorkspace workspace, Guid mapId, IAttachmentThumbnailStore thumbnails,
        CancellationToken cancellationToken)
    {
        ArgumentNullException.ThrowIfNull(workspace);
        ArgumentNullException.ThrowIfNull(thumbnails);
        var marks = workspace.AttachmentsOfMap(mapId).Select(attachment => attachment.ContentSha256).Distinct(StringComparer.Ordinal).ToList();
        return marks.Count == 0 ? new HashSet<string>(StringComparer.Ordinal) : await thumbnails.KeptAsync(workspace.ProjectId, marks, cancellationToken);
    }

    /// <summary>The views with <see cref="AttachmentView.HasThumbnail"/> told from the marks of the contents that have one.</summary>
    public static IReadOnlyList<AttachmentView> Marked(IReadOnlyList<AttachmentView> views, ProjectWorkspace workspace, IReadOnlySet<string> thumbnails)
    {
        ArgumentNullException.ThrowIfNull(views);
        ArgumentNullException.ThrowIfNull(workspace);
        ArgumentNullException.ThrowIfNull(thumbnails);
        return thumbnails.Count == 0
            ? views
            : [.. views.Select(view => view with { HasThumbnail = workspace.Attachment(view.Id) is { } attachment && thumbnails.Contains(attachment.ContentSha256) })];
    }

    private static AttachmentView Of(ProjectWorkspace workspace, MapAttachment attachment) =>
        new(attachment.Id, attachment.MapId, attachment.Kind, attachment.Name, Domain.Attachments.AttachmentRules.MediaTypeOf(attachment.MediaType),
            attachment.ContentBytes, attachment.WidthPx, attachment.HeightPx, attachment.CreatedBy, attachment.CreatedAt, attachment.Version)
        {
            // An image is shown under a live step only: the one of a document of a remainder cites a step in the trash.
            StepId = attachment.StepId is { } stepId && workspace.Step(stepId) is { DeletedAt: null } ? stepId : null,
            DocumentId = attachment.DocumentId,
        };
}
