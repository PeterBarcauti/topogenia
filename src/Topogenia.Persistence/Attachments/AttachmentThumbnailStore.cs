// AttachmentThumbnailStore.cs
// Adapter of the port of the thumbnails of the attachments (3.7, lot A, cadrage C8 and R8): the contents of a project that have one, one read to be served, one written in the unit of the request in the place of the former, only beside the content it reduces.

using Microsoft.EntityFrameworkCore;
using Topogenia.Application.Attachments;
using Topogenia.Persistence.Errors;
using Topogenia.Persistence.Loading;
using Topogenia.Persistence.Writing;

namespace Topogenia.Persistence.Attachments;

/// <summary>
/// <see cref="IAttachmentThumbnailStore"/> on a <see cref="StoreSession"/>, by LINQ only. A row of `attachment_thumbnail`
/// is a record of the persistence beside the core, its key its project and the mark of the content it reduces. Reads go
/// in one consistent read or in the unit of the request; a row is written only inside a unit of work, under the lock of
/// its project, and only while the project keeps the content (the foreign key has no cascade, and this store asks
/// first, so that the answer is a refusal of the application and not a fault of the base). Writing is erasing the
/// former row then adding the new one: the same thumbnail written twice is no conflict. The rows are erased with their
/// contents by the stores that erase those (<see cref="Milestones.MilestoneContentStore"/>, the purge).
/// </summary>
public sealed class AttachmentThumbnailStore : IAttachmentThumbnailStore
{
    private readonly StoreSession session;

    public AttachmentThumbnailStore(StoreSession session)
    {
        ArgumentNullException.ThrowIfNull(session);
        this.session = session;
    }

    public Task<IReadOnlySet<string>> KeptAsync(Guid projectId, IReadOnlyCollection<string> marks, CancellationToken cancellationToken)
    {
        ArgumentNullException.ThrowIfNull(marks);
        return ConsistentRead.RunAsync<IReadOnlySet<string>>(session, async context =>
        {
            var kept = new HashSet<string>(StringComparer.Ordinal);
            foreach (var chunk in Chunks.Of(marks.Distinct(StringComparer.Ordinal).ToList()))
            {
                kept.UnionWith(await context.Set<AttachmentThumbnailRow>().AsNoTracking()
                    .Where(row => row.ProjectId == projectId && chunk.Contains(row.ContentSha256)).Select(row => row.ContentSha256).ToListAsync(cancellationToken));
            }
            return kept;
        }, cancellationToken);
    }

    public Task<AttachmentThumbnail?> ReadAsync(Guid projectId, string mark, CancellationToken cancellationToken) =>
        ConsistentRead.RunAsync(session, async context =>
        {
            var row = await context.Set<AttachmentThumbnailRow>().AsNoTracking()
                .SingleOrDefaultAsync(row => row.ProjectId == projectId && row.ContentSha256 == mark, cancellationToken);
            return row is null ? null : new AttachmentThumbnail(row.MediaType, row.WidthPx, row.HeightPx, row.Content);
        }, cancellationToken);

    public async Task<bool> WriteAsync(Guid projectId, string mark, AttachmentThumbnail thumbnail, CancellationToken cancellationToken)
    {
        ArgumentNullException.ThrowIfNull(thumbnail);
        // The weight of the row is counted from its bytes, in one place; bytes out of bounds are refused before anything is asked or erased.
        var written = AttachmentThumbnailRow.Of(projectId, mark, thumbnail);
        var context = session.InUnit ? session.Context : throw new InvalidOperationException("A thumbnail is written in a unit of work.");
        if (!await context.Set<AttachmentContentRow>().AsNoTracking().AnyAsync(row => row.ProjectId == projectId && row.ContentSha256 == mark, cancellationToken))
            return false;
        await context.Set<AttachmentThumbnailRow>().Where(row => row.ProjectId == projectId && row.ContentSha256 == mark).ExecuteDeleteAsync(cancellationToken);
        try
        {
            context.Add(written);
            await context.SaveChangesAsync(cancellationToken);
        }
        catch (DbUpdateException failure) when (session.Classify(failure) is { } error && StoreRefusals.Of(error) is { } refusal)
        {
            throw refusal;
        }
        finally
        {
            context.ChangeTracker.Clear();
        }
        return true;
    }
}
