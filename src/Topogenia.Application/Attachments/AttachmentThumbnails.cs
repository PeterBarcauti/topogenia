// AttachmentThumbnails.cs
// The thumbnails of the images joined to a map (3.7, lot A, cadrage C8 and R8): a cache beside the core, one per content of a project; its bounds, its port, the command that writes one, the read that serves one.

using System.Security.Cryptography;
using Topogenia.Application.Assistant;
using Topogenia.Application.Authorization;
using Topogenia.Application.Commands;
using Topogenia.Application.Exchange;
using Topogenia.Application.Ports;
using Topogenia.Application.Presentation;
using Topogenia.Application.Queries;
using Topogenia.Domain.Attachments;
using Topogenia.Domain.Errors;
using Topogenia.Domain.Model;
using Topogenia.Domain.Values;
using Topogenia.Domain.Workspace;

namespace Topogenia.Application.Attachments;

/// <summary>
/// The reduced image of a content of attachment: a JPEG or a WebP (never a PNG, which a browser writes when it knows
/// nothing lighter), <see cref="ContentBytesMax"/> bytes at most, each side <see cref="SideMax"/> pixels at most. The page
/// of a facilitator makes it; nothing compares it with the image it reduces, which the same facilitator chose.
/// </summary>
public sealed record AttachmentThumbnail(AttachmentMediaType MediaType, int WidthPx, int HeightPx, byte[] Content)
{
    /// <summary>The weight of a thumbnail at most, in bytes: 64 KiB.</summary>
    public const int ContentBytesMax = 65_536;

    /// <summary>The longest side of a thumbnail, in pixels.</summary>
    public const int SideMax = 520;

    /// <summary>The field of the refusal of bytes that are neither a JPEG nor a WebP.</summary>
    public const string MediaTypeField = "media_type";

    /// <summary>The fields of the refusal of a side beyond <see cref="SideMax"/>.</summary>
    public const string WidthField = "width_px";

    /// <inheritdoc cref="WidthField"/>
    public const string HeightField = "height_px";

    /// <summary>
    /// The thumbnail the bytes received are, read in the bytes alone as an image joined (<see cref="ImageHeaders"/>).
    /// Refused VALEUR_INVALIDE: on `media_type`, bytes that are no image, a PNG, or more than <see cref="ContentBytesMax"/>
    /// bytes (the route refuses those first); on `width_px` or `height_px`, a side beyond <see cref="SideMax"/>.
    /// </summary>
    public static AttachmentThumbnail Read(byte[] content)
    {
        ArgumentNullException.ThrowIfNull(content);
        if (content.Length is 0 or > ContentBytesMax || ImageHeaders.Read(content) is not { MediaType: AttachmentMediaType.Jpeg or AttachmentMediaType.Webp } header)
            throw DomainException.InvalidValue(MediaTypeField);
        if (header.WidthPx is < 1 or > SideMax)
            throw DomainException.InvalidValue(WidthField);
        if (header.HeightPx is < 1 or > SideMax)
            throw DomainException.InvalidValue(HeightField);
        return new AttachmentThumbnail(header.MediaType, header.WidthPx, header.HeightPx, content);
    }
}

/// <summary>
/// The thumbnails kept beside the core (cadrage C8): one per content of a project, named by the mark of the content it
/// reduces and not by its own, so that a content has one thumbnail however many headers cite it. A cache: no package, no
/// milestone and no target state carries one, and the store of the contents erases it just before its content (R8).
/// </summary>
public interface IAttachmentThumbnailStore
{
    /// <summary>Among the marks named, those of the contents of the project that have a thumbnail; in one consistent read or in the unit of the request.</summary>
    Task<IReadOnlySet<string>> KeptAsync(Guid projectId, IReadOnlyCollection<string> marks, CancellationToken cancellationToken);

    /// <summary>The thumbnail of a content of the project, null when it has none; in one consistent read.</summary>
    Task<AttachmentThumbnail?> ReadAsync(Guid projectId, string mark, CancellationToken cancellationToken);

    /// <summary>
    /// In the unit of work of the request, under the lock of the project: the thumbnail of a content written, in the place
    /// of the one it had. False, and nothing written, when the project keeps no content under this mark: a thumbnail
    /// never outlives nor precedes the content it reduces.
    /// </summary>
    Task<bool> WriteAsync(Guid projectId, string mark, AttachmentThumbnail thumbnail, CancellationToken cancellationToken);
}

/// <summary>The store of an assembly that keeps no thumbnail: none is found, none is written.</summary>
public sealed class NoAttachmentThumbnails : IAttachmentThumbnailStore
{
    public static NoAttachmentThumbnails Instance { get; } = new();

    public Task<IReadOnlySet<string>> KeptAsync(Guid projectId, IReadOnlyCollection<string> marks, CancellationToken cancellationToken) =>
        Task.FromResult<IReadOnlySet<string>>(new HashSet<string>(StringComparer.Ordinal));

    public Task<AttachmentThumbnail?> ReadAsync(Guid projectId, string mark, CancellationToken cancellationToken) => Task.FromResult<AttachmentThumbnail?>(null);

    public Task<bool> WriteAsync(Guid projectId, string mark, AttachmentThumbnail thumbnail, CancellationToken cancellationToken) => Task.FromResult(false);
}

/// <summary>
/// `PUT /api/attachments/{id}/thumbnail` (new in 3.7, Facilitator, no If-Match): the thumbnail of the content of a live
/// attachment (INTROUVABLE otherwise), written in the place of the one it had, so that writing the same one twice is no
/// conflict. The bytes are held to the bounds of a thumbnail (<see cref="AttachmentThumbnail.Read"/>) and to the parts of
/// an image joined (PIECE_METADONNEES); a content the project no longer keeps is PIECE_JOINTE_ILLISIBLE. The core is not
/// touched: no record changes, nothing enters the operation log, and the reply carries no map (the page catches up to
/// sixty thumbnails when a project opens). The structure version of the project does not move either, under the same
/// lock as a structure operation (<see cref="MovesStructureVersion"/>): a thumbnail is in no file, and a project whose
/// thumbnails are made again is not a project changed. The result is every live attachment of the project that shows
/// this content.
/// </summary>
[RequiresRole(MemberRole.Facilitator)]
public sealed class WriteThumbnailCommand(Guid attachmentId, byte[] content) : ProjectCommand<IReadOnlyList<Guid>>(AccessTarget.Attachment(attachmentId))
{
    private MapAttachment? reduced;
    private AttachmentThumbnail? thumbnail;

    public override bool ReadsMapView => false;

    public override bool MovesStructureVersion => false;

    public override Guid? MapOf(ProjectWorkspace workspace) => null;

    public override IReadOnlyList<Guid> Execute(ProjectWorkspace workspace, OperationContext context)
    {
        ArgumentNullException.ThrowIfNull(workspace);
        var attachment = workspace.LiveAttachment(Target.Id);
        workspace.LiveMap(attachment.MapId);
        thumbnail = AttachmentThumbnail.Read(content);
        CapturePhotoRules.EnsurePictureAlone(attachment.Name, AttachmentRules.MediaTypeOf(thumbnail.MediaType), content);
        reduced = attachment;
        return [.. workspace.All<MapAttachment>().Where(other => other.DeletedAt is null && string.Equals(other.ContentSha256, attachment.ContentSha256, StringComparison.Ordinal))
            .OrderBy(other => other.CreatedAt).ThenBy(other => other.Id).Select(other => other.Id)];
    }

    public override async Task WriteBesideAsync(BesidePorts beside, CancellationToken cancellationToken)
    {
        ArgumentNullException.ThrowIfNull(beside);
        if (!await beside.Thumbnails.WriteAsync(reduced!.ProjectId, reduced.ContentSha256, thumbnail!, cancellationToken))
            throw AttachmentErrors.UnreadableOf(reduced);
    }
}

/// <summary>A thumbnail to serve: its media type as its own bytes said it, the mark of its own bytes, and its bytes.</summary>
public sealed record ThumbnailContent(string MediaType, string Sha256, byte[] Bytes);

/// <summary>
/// `GET /api/attachments/{id}/thumbnail` (new in 3.7, Reader): the thumbnail of the content of a live attachment on a live
/// map; INTROUVABLE for an attachment in the trash, and for a content that has no thumbnail yet (the page then shows the
/// whole image, reduced). The mark served is the one of the bytes of the thumbnail, not of the image: a thumbnail made
/// again changes it.
/// </summary>
[RequiresRole(MemberRole.Reader)]
public sealed class ReadThumbnailQuery(Guid attachmentId) : ProjectQuery<ThumbnailContent>(AccessTarget.Attachment(attachmentId))
{
    private AttachmentThumbnail? kept;

    public override async Task ReadBesideAsync(ProjectWorkspace workspace, BesidePorts beside, CancellationToken cancellationToken)
    {
        ArgumentNullException.ThrowIfNull(workspace);
        ArgumentNullException.ThrowIfNull(beside);
        kept = await beside.Thumbnails.ReadAsync(workspace.ProjectId, workspace.LiveAttachment(Target.Id).ContentSha256, cancellationToken);
    }

    public override ThumbnailContent Read(ProjectWorkspace workspace, QueryContext context)
    {
        ArgumentNullException.ThrowIfNull(workspace);
        workspace.LiveMap(workspace.LiveAttachment(Target.Id).MapId);
        if (kept is null)
            throw DomainException.NotFound();
        return new ThumbnailContent(AttachmentRules.MediaTypeOf(kept.MediaType), Convert.ToHexStringLower(SHA256.HashData(kept.Content)), kept.Content);
    }
}
