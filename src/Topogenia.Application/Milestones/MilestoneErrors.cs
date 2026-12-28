// MilestoneErrors.cs
// The code of refusal of the milestones kept outside the core (3.5, ADR 127, point 7): a kept content that no longer reads, the other milestones staying usable.

using Topogenia.Application.Exchange;
using Topogenia.Domain.Errors;

namespace Topogenia.Application.Milestones;

/// <summary>
/// The refusal of a milestone whose kept content the formats no longer read (damaged, forged, or written by a version of
/// the format this one refuses), or, at its opening, cites a photo whose bytes its project no longer keeps (3.6):
/// JALON_ILLISIBLE, a conflict, with the milestone named. The message of PAQUET_INVALIDE speaks of a file received and of
/// nothing imported, which is false for a comparison or a view of a state.
/// </summary>
public static class MilestoneErrors
{
    /// <summary>The kept content of this milestone cannot be read again; the other milestones remain usable.</summary>
    public const string Unreadable = "JALON_ILLISIBLE";

    /// <summary>
    /// JALON_ILLISIBLE for the milestone named, in the details under `milestone`; with the documents whose address its
    /// content keeps and the formats refuse, when the refusal <paramref name="cause"/> named them (audit CYB-02, lot 14 K5).
    /// </summary>
    public static DomainException UnreadableOf(Guid milestoneId, Exception? cause = null) =>
        DomainException.Conflict(Unreadable, RefusedDocuments.Carried(cause, new Dictionary<string, object?> { ["milestone"] = milestoneId }));

    /// <summary>
    /// A reading of the kept content of a milestone, from its thawing by the formats (<see cref="Ports.IFrozenContents"/>)
    /// to the workspace it gives, read whole: every failure (a refusal of the formats, a JSON or a text that does not read,
    /// any other fault of the reading) becomes JALON_ILLISIBLE on that milestone, never an internal error. The content is
    /// the only input of the reading: none of its failures is a matter of rights. Only the cancellation of the request goes
    /// through as it is: the reading reads no database (the content is read before it, by the persistence).
    /// </summary>
    public static T Readable<T>(Guid milestoneId, Func<T> read)
    {
        ArgumentNullException.ThrowIfNull(read);
        try
        {
            return read();
        }
        catch (Exception failure) when (failure is not OperationCanceledException)
        {
            throw UnreadableOf(milestoneId, failure);
        }
    }
}
