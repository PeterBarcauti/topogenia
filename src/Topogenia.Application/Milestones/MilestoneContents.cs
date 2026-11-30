// MilestoneContents.cs
// The frozen contents of the milestones beside the core (3.5, ADR 120, 127 and 128): one row per document, the store that keeps them, the ports of the milestones and the view of a milestone.

using Topogenia.Application.Ports;
using Topogenia.Application.Presentation;
using Topogenia.Domain.Model;
using Topogenia.Domain.Sheets;
using Topogenia.Domain.Values;

namespace Topogenia.Application.Milestones;

/// <summary>
/// One document of the frozen content of a milestone, as it is kept (ADR 127, point 1): its milestone and the path of its
/// entry (`maps.json`), which are its key; the version of the format it was written in, the same on every row of a
/// milestone; and the exact canonical text of the entry, final line feed included, never rewritten. The sum of the UTF-8
/// lengths of the rows of a milestone is its `ContentBytes`.
/// </summary>
public sealed record MilestoneDocument(Guid MilestoneId, string Entry, string FormatVersion, string Content)
{
    /// <summary>The rows that keep a frozen content for a milestone, one per document, in the order of the content.</summary>
    public static IReadOnlyList<MilestoneDocument> RowsOf(Guid milestoneId, FrozenContent content)
    {
        ArgumentNullException.ThrowIfNull(content);
        if (content.Documents.Count == 0)
            throw new ArgumentException("A frozen content holds at least one document.", nameof(content));
        return [.. content.Documents.Select(document => new MilestoneDocument(milestoneId, document.Path, content.FormatVersion, document.Content))];
    }

    /// <summary>
    /// The frozen content kept by the rows of one milestone, in the order the rows come (the formats order them, ADR 128);
    /// null for no row. Rows of two milestones, or of two versions of the format, are a fault: the stores never write them.
    /// </summary>
    public static FrozenContent? ContentOf(IReadOnlyCollection<MilestoneDocument> rows)
    {
        ArgumentNullException.ThrowIfNull(rows);
        if (rows.Count == 0)
            return null;
        if (rows.Select(row => row.MilestoneId).Distinct().Count() > 1)
            throw new InvalidOperationException("The rows of a frozen content belong to one milestone.");
        var versions = rows.Select(row => row.FormatVersion).Distinct(StringComparer.Ordinal).ToList();
        if (versions.Count > 1)
            throw new InvalidOperationException("The rows of a frozen content are written in one version of the format.");
        return new FrozenContent(versions[0], [.. rows.Select(row => new PackageText(row.Entry, row.Content))]);
    }
}

/// <summary>
/// The frozen contents of the milestones, kept beside the core (ADR 127, point 1): never loaded with the workspace, read
/// for a milestone named or for the export of a project, written and erased in the unit of work of a request, never
/// updated. The rows of a milestone go after its header and before its removal (the foreign key has no cascade).
/// </summary>
public interface IMilestoneContentStore
{
    /// <summary>The frozen content of a milestone, its documents in whatever order the store gives them; null when it keeps no row of it.</summary>
    Task<FrozenContent?> ReadAsync(Guid milestoneId, CancellationToken cancellationToken);

    /// <summary>The frozen contents of the milestones named, by identifier: only those that have rows.</summary>
    Task<IReadOnlyDictionary<Guid, FrozenContent>> OfMilestonesAsync(IReadOnlyCollection<Guid> milestoneIds, CancellationToken cancellationToken);

    /// <summary>In the unit of work of the request, after the header: one row per document of the content.</summary>
    Task AddAsync(Guid milestoneId, FrozenContent content, CancellationToken cancellationToken);

    /// <summary>In the unit of work of an import, after the headers: the rows of every content, by the identifier of its header.</summary>
    Task AddAsync(IReadOnlyDictionary<Guid, FrozenContent> contents, CancellationToken cancellationToken);

    /// <summary>In the unit of work of the request, before the headers go: every row of the milestones named; none is an error.</summary>
    Task EraseAsync(IReadOnlyCollection<Guid> milestoneIds, CancellationToken cancellationToken);
}

/// <summary>
/// The ports the commands and the reads of the milestones need besides their template (ADR 127, point 2): the formats of
/// a frozen content, the store of the contents, the voices of the project a content freezes, the clock and the settings
/// of a content thawed.
/// </summary>
public sealed record MilestonePorts(IFrozenContents Format, IMilestoneContentStore Contents, IPresentationVoiceStore Voices, IClock Clock, AppSettings Settings);

/// <summary>
/// A milestone as the API gives it (contract D, 1.1): its header without its mark, the size of its content kept; the
/// authors by identifier, which the screen names from the members. No text but its name and its note. The content
/// freezes the drafts of the sheets: its size is given only to a role that reads the drafts (<see cref="SheetRights.ByRole"/>),
/// null to any other, so that two milestones that differ by a draft alone tell a reader nothing (contract D, section 8).
/// </summary>
public sealed record MilestoneView(
    Guid Id,
    string Name,
    string? Note,
    MilestoneKind Kind,
    DateTime CreatedAt,
    Guid CreatedBy,
    DateTime? UpdatedAt,
    Guid? UpdatedBy,
    int Version,
    long? ContentBytes)
{
    /// <summary>The milestone as a role that reads the drafts sees it, its size included.</summary>
    public static MilestoneView Of(Milestone milestone)
    {
        ArgumentNullException.ThrowIfNull(milestone);
        return new(milestone.Id, milestone.Name, milestone.Note, milestone.Kind, milestone.CreatedAt, milestone.CreatedBy, milestone.UpdatedAt,
            milestone.UpdatedBy, milestone.Version, milestone.ContentBytes);
    }

    /// <summary>The milestone as <paramref name="role"/> sees it: its size only for a role that reads the drafts.</summary>
    public static MilestoneView Of(Milestone milestone, MemberRole role) => WeighedFor(role) ? Of(milestone) : Of(milestone) with { ContentBytes = null };

    /// <summary>Whether a role is given the sizes of the frozen contents: the one that reads the drafts they hold.</summary>
    public static bool WeighedFor(MemberRole role) => SheetRights.ByRole(role).SeesDraft;
}
