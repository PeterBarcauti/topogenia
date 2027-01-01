// AttachmentThumbnailRow.cs
// A row of `attachment_thumbnail`: the thumbnail of a content of attachment, a cache beside the core, one per content and per project at most (3.7, lot A cadrage C8, R8).

using Topogenia.Application.Attachments;
using Topogenia.Domain.Errors;
using Topogenia.Domain.Values;

namespace Topogenia.Persistence.Attachments;

/// <summary>
/// A row of `attachment_thumbnail`, a record of the persistence like <see cref="AttachmentContentRow"/> (the closed core
/// knows no thumbnail): the reduced image of the content of an attachment of a project, named by the SHA-256 of that
/// content, not by its own, so that a content has one thumbnail however many headers cite it. A cache: made by the page
/// of a facilitator, made again when it is missing, carried by no package, milestone nor target state. A JPEG or a WebP
/// (never a PNG), <see cref="ContentBytesMax"/> bytes at most, each side <see cref="SideMax"/> pixels at most (guards).
/// Erased just before the content it reduces, wherever that content is erased.
/// </summary>
public sealed record AttachmentThumbnailRow(Guid ProjectId, string ContentSha256, AttachmentMediaType MediaType, int ContentBytes, int WidthPx, int HeightPx, byte[] Content)
{
    /// <summary>The weight of a thumbnail at most, in bytes: 64 KiB, the bound the application holds the bytes received to.</summary>
    public const int ContentBytesMax = AttachmentThumbnail.ContentBytesMax;

    /// <summary>The longest side of a thumbnail, in pixels: the bound of the application too.</summary>
    public const int SideMax = AttachmentThumbnail.SideMax;

    /// <summary>
    /// The row of a thumbnail to write, the only place where the store makes one: its weight is the length of its bytes,
    /// counted here and never received beside them (the guard of the base bounds the column `content_bytes`, not the
    /// bytes). Bytes outside 1..<see cref="ContentBytesMax"/> are refused VALEUR_INVALIDE on `media_type`, as the
    /// application refuses them (<see cref="AttachmentThumbnail.Read"/>): no row is made of them.
    /// </summary>
    public static AttachmentThumbnailRow Of(Guid projectId, string contentSha256, AttachmentThumbnail thumbnail)
    {
        ArgumentNullException.ThrowIfNull(thumbnail);
        if (thumbnail.Content is not { Length: >= 1 and <= ContentBytesMax } content)
            throw DomainException.InvalidValue(AttachmentThumbnail.MediaTypeField);
        return new AttachmentThumbnailRow(projectId, contentSha256, thumbnail.MediaType, content.Length, thumbnail.WidthPx, thumbnail.HeightPx, content);
    }
}
