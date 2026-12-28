// AttachmentErrors.cs
// The codes of refusal of an attachment kept outside the core (3.6, lot 13, ADR 162): the image of a live attachment that the base lost or keeps damaged, an image to join that carries more than its picture (its two revisions).

using Topogenia.Domain.Errors;
using Topogenia.Domain.Model;

namespace Topogenia.Application.Exchange;

/// <summary>
/// The refusal of a live attachment whose image the base no longer reads: PIECE_JOINTE_ILLISIBLE, a conflict, with the
/// attachment named. CONFLIT_INTEGRITE says that the map changed meanwhile and asks to reload it, which changes nothing
/// here: the person has to know which image to remove or to replace. And the refusal of an image to join that carries
/// something else than its picture, PIECE_METADONNEES, with its name: the one of the capture of a whiteboard
/// (IA_PHOTO_METADONNEES) sends back to the dialog of the capture, which does not join an image to a map.
/// </summary>
public static class AttachmentErrors
{
    /// <summary>The image of this attachment cannot be read again; the export and the target state are possible once it is removed or replaced.</summary>
    public const string Unreadable = "PIECE_JOINTE_ILLISIBLE";

    /// <summary>The image to join carries a place, a date, a device, a comment or a part unknown beside its picture: it is not stored.</summary>
    public const string Metadata = "PIECE_METADONNEES";

    /// <summary>PIECE_JOINTE_ILLISIBLE for the attachment, in the details under `attachment` (its identifier) and `name`, which the message gives.</summary>
    public static DomainException UnreadableOf(MapAttachment attachment)
    {
        ArgumentNullException.ThrowIfNull(attachment);
        return DomainException.Conflict(Unreadable, new Dictionary<string, object?> { ["attachment"] = attachment.Id, ["name"] = attachment.Name });
    }
}
