// MilestoneContentStore.cs
// Adapter of the port of the frozen contents of the milestones (3.5, ADR 127): the rows of a milestone read, added after its header in the unit of a request or of an import, erased before it, never updated; the bytes of the attachments they cite erased, copied to a target state or to a milestone opened, read for a package and added by an import (3.6, lot 13); the thumbnail of a content erased just before it (3.7, lot A).

using System.Security.Cryptography;
using Microsoft.EntityFrameworkCore;
using Topogenia.Application.Milestones;
using Topogenia.Application.Ports;
using Topogenia.Persistence.Attachments;
using Topogenia.Persistence.Errors;
using Topogenia.Persistence.Loading;
using Topogenia.Persistence.Writing;

namespace Topogenia.Persistence.Milestones;

/// <summary>
/// <see cref="IMilestoneContentStore"/> on a <see cref="StoreSession"/>, by LINQ only. A row of `milestone_content` is a
/// record of the persistence beside the core: its key is its milestone and the path of its entry, its text never
/// rewritten. Reads go in one consistent read or in the unit of the request, by packets of identifiers; rows are added
/// and erased only inside a unit of work (all or none with it), never updated: no statement of this store changes a
/// row. A refusal of the database (the foreign key of a missing header, the key of a document written twice) is the
/// business refusal of its guard, as for a change set. A row of `attachment_content` (3.6) is erased or copied the same
/// way, in the unit only; it is written again in place by <see cref="WriteAttachmentsAsync"/> alone (3.7). A row of
/// `attachment_thumbnail` (3.7, lot A cadrage R8) refers to its content by a foreign key without cascade: it is erased
/// just before it, and never copied (a cache, made again by the page).
/// </summary>
public sealed class MilestoneContentStore : IMilestoneContentStore
{
    private readonly StoreSession session;

    public MilestoneContentStore(StoreSession session)
    {
        ArgumentNullException.ThrowIfNull(session);
        this.session = session;
    }

    public async Task<FrozenContent?> ReadAsync(Guid milestoneId, CancellationToken cancellationToken)
    {
        var found = await OfMilestonesAsync([milestoneId], cancellationToken);
        return found.GetValueOrDefault(milestoneId);
    }

    public Task<IReadOnlyDictionary<Guid, FrozenContent>> OfMilestonesAsync(IReadOnlyCollection<Guid> milestoneIds, CancellationToken cancellationToken)
    {
        ArgumentNullException.ThrowIfNull(milestoneIds);
        return ConsistentRead.RunAsync<IReadOnlyDictionary<Guid, FrozenContent>>(session, async context =>
        {
            var rows = new List<MilestoneDocument>();
            foreach (var chunk in Chunks.Of(milestoneIds))
            {
                rows.AddRange(await context.Set<MilestoneDocument>().AsNoTracking()
                    .Where(row => chunk.Contains(row.MilestoneId)).ToListAsync(cancellationToken));
            }
            return rows.GroupBy(row => row.MilestoneId).ToDictionary(group => group.Key, group => MilestoneDocument.ContentOf([.. group])!);
        }, cancellationToken);
    }

    public Task AddAsync(Guid milestoneId, FrozenContent content, CancellationToken cancellationToken) =>
        AddRowsAsync(MilestoneDocument.RowsOf(milestoneId, content), cancellationToken);

    public Task AddAsync(IReadOnlyDictionary<Guid, FrozenContent> contents, CancellationToken cancellationToken)
    {
        ArgumentNullException.ThrowIfNull(contents);
        return AddRowsAsync([.. contents.SelectMany(pair => MilestoneDocument.RowsOf(pair.Key, pair.Value))], cancellationToken);
    }

    public async Task EraseAsync(IReadOnlyCollection<Guid> milestoneIds, CancellationToken cancellationToken)
    {
        ArgumentNullException.ThrowIfNull(milestoneIds);
        var context = UnitContext();
        foreach (var chunk in Chunks.Of(milestoneIds))
            await context.Set<MilestoneDocument>().Where(row => chunk.Contains(row.MilestoneId)).ExecuteDeleteAsync(cancellationToken);
    }

    public async Task EraseAttachmentsAsync(Guid projectId, IReadOnlyCollection<string> marks, CancellationToken cancellationToken)
    {
        ArgumentNullException.ThrowIfNull(marks);
        var context = UnitContext();
        foreach (var chunk in Chunks.Of(marks))
        {
            await context.Set<AttachmentThumbnailRow>().Where(row => row.ProjectId == projectId && chunk.Contains(row.ContentSha256))
                .ExecuteDeleteAsync(cancellationToken);
            await context.Set<AttachmentContentRow>().Where(row => row.ProjectId == projectId && chunk.Contains(row.ContentSha256))
                .ExecuteDeleteAsync(cancellationToken);
        }
    }

    /// <summary>
    /// The marks the target keeps already are read first; each other content is read from the source and added for the
    /// target one at a time, so that no more than one content of 10 MiB is held in memory. The bytes read for the copy are
    /// held to their mark on the way, without a second read: a damaged content goes to no other project.
    /// </summary>
    public async Task CopyAttachmentsAsync(Guid sourceProjectId, Guid targetProjectId, IReadOnlyCollection<string> marks, CancellationToken cancellationToken)
    {
        ArgumentNullException.ThrowIfNull(marks);
        var context = UnitContext();
        var kept = new HashSet<string>(StringComparer.Ordinal);
        foreach (var chunk in Chunks.Of(marks))
        {
            kept.UnionWith(await context.Set<AttachmentContentRow>().AsNoTracking()
                .Where(row => row.ProjectId == targetProjectId && chunk.Contains(row.ContentSha256)).Select(row => row.ContentSha256).ToListAsync(cancellationToken));
        }
        foreach (var mark in marks.Distinct(StringComparer.Ordinal).Where(mark => !kept.Contains(mark)).Order(StringComparer.Ordinal))
        {
            var source = await context.Set<AttachmentContentRow>().AsNoTracking()
                .SingleOrDefaultAsync(row => row.ProjectId == sourceProjectId && row.ContentSha256 == mark, cancellationToken)
                ?? throw new AttachmentContentMissingException();
            if (!string.Equals(Convert.ToHexStringLower(SHA256.HashData(source.Content)), mark, StringComparison.Ordinal))
                throw new AttachmentContentDamagedException();
            await AddRowsAsync([source with { ProjectId = targetProjectId }], cancellationToken);
        }
    }

    /// <summary>One consistent read, by packets of marks: the rows the project keeps among those named.</summary>
    public Task<IReadOnlyDictionary<string, byte[]>> ReadAttachmentsAsync(Guid projectId, IReadOnlyCollection<string> marks, CancellationToken cancellationToken)
    {
        ArgumentNullException.ThrowIfNull(marks);
        return ConsistentRead.RunAsync<IReadOnlyDictionary<string, byte[]>>(session, async context =>
        {
            var found = new Dictionary<string, byte[]>(StringComparer.Ordinal);
            foreach (var chunk in Chunks.Of(marks.Distinct(StringComparer.Ordinal).ToList()))
            {
                var rows = await context.Set<AttachmentContentRow>().AsNoTracking()
                    .Where(row => row.ProjectId == projectId && chunk.Contains(row.ContentSha256)).ToListAsync(cancellationToken);
                foreach (var row in rows)
                    found[row.ContentSha256] = row.Content;
            }
            return found;
        }, cancellationToken);
    }

    /// <summary>
    /// The marks the project keeps already are read first; each other content is added one at a time, in the order of
    /// the marks, so that a save never holds more than one content of 10 MiB.
    /// </summary>
    public async Task AddAttachmentsAsync(Guid projectId, IReadOnlyDictionary<string, byte[]> contents, CancellationToken cancellationToken)
    {
        ArgumentNullException.ThrowIfNull(contents);
        var context = UnitContext();
        var kept = new HashSet<string>(StringComparer.Ordinal);
        foreach (var chunk in Chunks.Of(contents.Keys.ToList()))
        {
            kept.UnionWith(await context.Set<AttachmentContentRow>().AsNoTracking()
                .Where(row => row.ProjectId == projectId && chunk.Contains(row.ContentSha256)).Select(row => row.ContentSha256).ToListAsync(cancellationToken));
        }
        foreach (var (mark, bytes) in contents.Where(pair => !kept.Contains(pair.Key)).OrderBy(pair => pair.Key, StringComparer.Ordinal))
            await AddRowsAsync([new AttachmentContentRow(projectId, mark, bytes)], cancellationToken);
    }

    /// <summary>
    /// One content at a time, in the order of the marks: the row the project keeps under the mark is given the bytes
    /// received, and a content it does not keep is added. No row is erased, so the thumbnail of a content written again
    /// stays.
    /// </summary>
    public async Task WriteAttachmentsAsync(Guid projectId, IReadOnlyDictionary<string, byte[]> contents, CancellationToken cancellationToken)
    {
        ArgumentNullException.ThrowIfNull(contents);
        var context = UnitContext();
        foreach (var (mark, bytes) in contents.OrderBy(pair => pair.Key, StringComparer.Ordinal))
        {
            var kept = await context.Set<AttachmentContentRow>().Where(row => row.ProjectId == projectId && row.ContentSha256 == mark)
                .ExecuteUpdateAsync(row => row.SetProperty(content => content.Content, bytes), cancellationToken);
            if (kept == 0)
                await AddRowsAsync([new AttachmentContentRow(projectId, mark, bytes)], cancellationToken);
        }
    }

    /// <summary>The rows added in one save of the unit: all or none, after the headers or the project they name.</summary>
    private async Task AddRowsAsync<TRow>(IReadOnlyList<TRow> rows, CancellationToken cancellationToken)
        where TRow : class
    {
        if (rows.Count == 0)
            return;
        var context = UnitContext();
        try
        {
            context.AddRange(rows);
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
    }

    private AppDbContext UnitContext() =>
        session.InUnit ? session.Context : throw new InvalidOperationException("The frozen contents of the milestones are written in a unit of work.");
}
