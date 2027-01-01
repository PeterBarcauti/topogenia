// AttachmentThumbnailDoubles.cs
// The double of the store of the thumbnails of the attachments (3.7, lot A): kept by project and by mark of the content reduced, written only beside a content the test says kept.

using Topogenia.Application.Attachments;

namespace Topogenia.Application.Tests.Support;

/// <summary>
/// <see cref="IAttachmentThumbnailStore"/> in memory, as the persistence keeps the rows: one thumbnail per content of a
/// project, written in the place of the former, and only while the project keeps the content (<see cref="Contents"/>).
/// </summary>
public sealed class InMemoryAttachmentThumbnailStore : IAttachmentThumbnailStore
{
    /// <summary>The contents the projects keep, by project and by mark: a test puts those of its project here.</summary>
    public HashSet<(Guid ProjectId, string Mark)> Contents { get; } = [];

    public Dictionary<(Guid ProjectId, string Mark), AttachmentThumbnail> Kept { get; } = [];

    /// <summary>The number of reads of the marks kept (one per call).</summary>
    public int MarkReads { get; private set; }

    public Task<IReadOnlySet<string>> KeptAsync(Guid projectId, IReadOnlyCollection<string> marks, CancellationToken cancellationToken)
    {
        MarkReads++;
        return Task.FromResult<IReadOnlySet<string>>(marks.Where(mark => Kept.ContainsKey((projectId, mark))).ToHashSet(StringComparer.Ordinal));
    }

    public Task<AttachmentThumbnail?> ReadAsync(Guid projectId, string mark, CancellationToken cancellationToken) =>
        Task.FromResult(Kept.GetValueOrDefault((projectId, mark)));

    public Task<bool> WriteAsync(Guid projectId, string mark, AttachmentThumbnail thumbnail, CancellationToken cancellationToken)
    {
        if (!Contents.Contains((projectId, mark)))
            return Task.FromResult(false);
        Kept[(projectId, mark)] = thumbnail;
        return Task.FromResult(true);
    }
}
