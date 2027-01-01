// AttachmentQueries.cs
// The reads of the images joined to a map (3.6, lot 13, cadrage 2.10): their headers, and the content of one, its bytes checked against its mark before they leave.

using System.Security.Cryptography;
using Topogenia.Application.Authorization;
using Topogenia.Application.Exchange;
using Topogenia.Application.Milestones;
using Topogenia.Application.Ports;
using Topogenia.Application.Queries;
using Topogenia.Domain.Attachments;
using Topogenia.Domain.Values;
using Topogenia.Domain.Workspace;

namespace Topogenia.Application.Attachments;

/// <summary>`GET /api/maps/{id}/attachments` (new in 3.6, Reader): the headers of the live attachments of a live map.</summary>
[RequiresRole(MemberRole.Reader)]
public sealed class GetMapAttachmentsQuery(Guid mapId) : ProjectQuery<IReadOnlyList<AttachmentView>>(AccessTarget.Map(mapId))
{
    private IReadOnlySet<string> thumbnails = new HashSet<string>(StringComparer.Ordinal);

    /// <summary>The step of an image is told only while it is live, and its document as the header names it: nothing of the documents is read.</summary>
    public override async Task ReadBesideAsync(ProjectWorkspace workspace, Presentation.BesidePorts beside, CancellationToken cancellationToken)
    {
        ArgumentNullException.ThrowIfNull(beside);
        thumbnails = await AttachmentViews.ThumbnailsOfMapAsync(workspace, Target.Id, beside.Thumbnails, cancellationToken);
    }

    public override IReadOnlyList<AttachmentView> Read(ProjectWorkspace workspace, QueryContext context)
    {
        ArgumentNullException.ThrowIfNull(workspace);
        return AttachmentViews.Marked(AttachmentViews.OfMap(workspace, workspace.LiveMap(Target.Id).Id), workspace, thumbnails);
    }
}

/// <summary>An image to serve: its name, its media type as its own bytes said it, its mark and its bytes.</summary>
public sealed record AttachmentContent(string Name, string MediaType, string Sha256, byte[] Bytes);

/// <summary>
/// `GET /api/attachments/{id}/content` (new in 3.6, Reader): INTROUVABLE for an attachment in the trash or on a map that is
/// not live. Only the content of this attachment is read, never the others of the project. A content the project no longer
/// keeps, or whose bytes are no longer those of its mark, is PIECE_JOINTE_ILLISIBLE: nothing is served that was not checked.
/// </summary>
[RequiresRole(MemberRole.Reader)]
public sealed class ReadAttachmentQuery(IMilestoneContentStore contents, Guid attachmentId) : ProjectQuery<AttachmentContent>(AccessTarget.Attachment(attachmentId))
{
    private byte[]? kept;

    public override async Task ReadBesideAsync(ProjectWorkspace workspace, Presentation.BesidePorts beside, CancellationToken cancellationToken)
    {
        ArgumentNullException.ThrowIfNull(workspace);
        var mark = workspace.LiveAttachment(Target.Id).ContentSha256;
        kept = (await contents.ReadAttachmentsAsync(workspace.ProjectId, [mark], cancellationToken)).GetValueOrDefault(mark);
    }

    public override AttachmentContent Read(ProjectWorkspace workspace, QueryContext context)
    {
        ArgumentNullException.ThrowIfNull(workspace);
        var attachment = workspace.LiveAttachment(Target.Id);
        workspace.LiveMap(attachment.MapId);
        if (kept is null || !string.Equals(Convert.ToHexStringLower(SHA256.HashData(kept)), attachment.ContentSha256, StringComparison.Ordinal))
            throw AttachmentErrors.UnreadableOf(attachment);
        return new AttachmentContent(attachment.Name, AttachmentRules.MediaTypeOf(attachment.MediaType), attachment.ContentSha256, kept);
    }
}
