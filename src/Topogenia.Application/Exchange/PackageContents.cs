// PackageContents.cs
// The contents of attachments a package of a project carries (format 2.6, lot 13): the marks to read beside the core for the writer of the package.

using Topogenia.Domain.Model;
using Topogenia.Domain.Workspace;

namespace Topogenia.Application.Exchange;

/// <summary>
/// The marks of the contents a package of the project cites: those of its headers of attachments that are not deleted,
/// and those its milestones carried keep (the links <see cref="MilestoneAttachment"/> the core writes when a milestone is
/// set). The writer takes among their bytes those its entries cite, and refuses to cite a content it was not given.
/// </summary>
public static class PackageContents
{
    /// <summary>The marks of the live headers, and of the milestones named (none when no milestone is carried).</summary>
    public static IReadOnlyCollection<string> MarksOf(ProjectWorkspace workspace, IEnumerable<Guid>? milestoneIds)
    {
        ArgumentNullException.ThrowIfNull(workspace);
        var marks = new SortedSet<string>(StringComparer.Ordinal);
        foreach (var attachment in workspace.All<MapAttachment>().Where(attachment => attachment.DeletedAt is null))
            marks.Add(attachment.ContentSha256);
        var carried = milestoneIds?.ToHashSet() ?? [];
        foreach (var link in workspace.All<MilestoneAttachment>().Where(link => carried.Contains(link.MilestoneId)))
            marks.Add(link.ContentSha256);
        return marks;
    }
}
