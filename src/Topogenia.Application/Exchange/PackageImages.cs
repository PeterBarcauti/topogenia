// PackageImages.cs
// What the images of a received package may carry (3.6, lot 13, ADR 162, second revision): the picture alone, as an image joined to a map; a package with one that says a place, a date or a device, or that hides something after its end, is refused whole, at its preview as at its import.

using Topogenia.Application.Assistant;
using Topogenia.Application.Ports;
using Topogenia.Domain.Attachments;
using Topogenia.Domain.Errors;

namespace Topogenia.Application.Exchange;

/// <summary>
/// The last door by which an image enters the base. The reader of a package checks the name, the size and the header of each
/// one, but not what lies beside the picture nor after its end; every image a project of the application holds is a picture
/// alone, so that a package with another one was made or changed elsewhere. It is refused, never cleaned: the mark of a
/// content is cited by the manifest, by the headers and by the frozen milestones, which stay as they are. Read on the
/// contents the package carries, those of its milestones among them.
/// </summary>
internal static class PackageImages
{
    /// <summary>The reason of PAQUET_INVALIDE for an image that carries more than its picture.</summary>
    public const string MetadataReason = "metadata";

    /// <summary>The reason of PAQUET_INVALIDE for a content that is not an image read to its end, the one of the reader of a package.</summary>
    public const string ImageReason = "image";

    /// <summary>The package itself, once each of its images is a picture alone; else PAQUET_INVALIDE, with the reason and the entry of the first one at fault.</summary>
    public static IReadPackage Checked(IReadPackage package)
    {
        ArgumentNullException.ThrowIfNull(package);
        foreach (var (mark, content) in package.AttachmentContents.OrderBy(pair => pair.Key, StringComparer.Ordinal))
        {
            if (ReasonOf(mark, content) is { } reason)
                throw new DomainException(ErrorCodes.InvalidPackage, RefusalKind.Invalid,
                    new Dictionary<string, object?> { ["reason"] = reason, ["entry"] = $"attachments/{mark}" });
        }
        return package;
    }

    /// <summary>Why the content is refused, null for a picture alone: judged by the rule of an image joined to a map, in the format its first bytes say.</summary>
    private static string? ReasonOf(string mark, byte[] content)
    {
        if (ImageHeaders.Read(content) is not { } header)
            return ImageReason;
        try
        {
            CapturePhotoRules.EnsurePictureAlone(mark, AttachmentRules.MediaTypeOf(header.MediaType), content);
            return null;
        }
        catch (DomainException refusal) when (refusal.Code is AttachmentErrors.Metadata or AssistantErrors.UnreadableFile)
        {
            return refusal.Code == AttachmentErrors.Metadata ? MetadataReason : ImageReason;
        }
    }
}
