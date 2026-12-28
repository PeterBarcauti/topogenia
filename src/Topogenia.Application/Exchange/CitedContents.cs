// CitedContents.cs
// The refusal of the writer of a package for a content of an attachment that the base lost or keeps damaged, told as a conflict of this base: the attachment, or the milestone, it belongs to is named (3.6, lot 13, independent review of the data, M-DD-2).

using Topogenia.Application.Milestones;
using Topogenia.Domain.Errors;
using Topogenia.Domain.Model;
using Topogenia.Domain.Workspace;

namespace Topogenia.Application.Exchange;

/// <summary>
/// The writer refuses to cite a content it was not given, or whose bytes are not those of its mark, with the code of its
/// reader: PAQUET_INVALIDE says that a file received was refused and that nothing was imported, which is false for the
/// export of a project or for its target state. The content of a header that lives is PIECE_JOINTE_ILLISIBLE, a conflict
/// that names the attachment (<see cref="AttachmentErrors"/>); one that a milestone alone cites is JALON_ILLISIBLE on that
/// milestone, as its opening says it, and the package without the milestones can still be written. Any other refusal of
/// the writer goes through as it is.
/// </summary>
internal static class CitedContents
{
    /// <summary>The detail of PAQUET_INVALIDE that names the entry at fault.</summary>
    private const string EntryDetail = "entry";

    /// <summary>What <paramref name="write"/> gives, its refusal of a content of the project named; the milestones are those the package carries.</summary>
    public static T Written<T>(ProjectWorkspace workspace, IEnumerable<Guid>? milestoneIds, Func<T> write)
    {
        ArgumentNullException.ThrowIfNull(workspace);
        ArgumentNullException.ThrowIfNull(write);
        try
        {
            return write();
        }
        catch (DomainException refusal) when (refusal.Code == ErrorCodes.InvalidPackage && RefusalOf(workspace, milestoneIds, refusal) is { } told)
        {
            throw told;
        }
    }

    /// <summary>
    /// CONFLIT_INTEGRITE for a content read whole for the package and gone before its copy: the base changed meanwhile, as
    /// its message says, and the same request made again reads the state after.
    /// </summary>
    public static DomainException ChangedMeanwhile() => DomainException.Conflict(ErrorCodes.IntegrityConflict);

    private static DomainException? RefusalOf(ProjectWorkspace workspace, IEnumerable<Guid>? milestoneIds, DomainException refusal)
    {
        if (refusal.Details.GetValueOrDefault(EntryDetail) is not string entry)
            return null;
        // The entry of a content is named by its mark: no other entry of a package ends with one.
        var attachment = workspace.All<MapAttachment>().Where(header => header.DeletedAt is null && entry.EndsWith(header.ContentSha256, StringComparison.Ordinal))
            .OrderBy(header => header.Id).FirstOrDefault();
        if (attachment is not null)
            return AttachmentErrors.UnreadableOf(attachment);
        var carried = milestoneIds?.ToHashSet() ?? [];
        var link = workspace.All<MilestoneAttachment>().Where(link => carried.Contains(link.MilestoneId) && entry.EndsWith(link.ContentSha256, StringComparison.Ordinal))
            .OrderBy(link => link.MilestoneId).FirstOrDefault();
        return link is null ? null : MilestoneErrors.UnreadableOf(link.MilestoneId);
    }
}
