// MilestoneContentStore.cs
// Adapter of the port of the frozen contents of the milestones (3.5, ADR 127): the rows of a milestone read, added after its header in the unit of a request or of an import, erased before it, never updated.

using Microsoft.EntityFrameworkCore;
using Topogenia.Application.Milestones;
using Topogenia.Application.Ports;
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
/// business refusal of its guard, as for a change set.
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

    /// <summary>The rows added in one save of the unit: all or none, after the headers they name.</summary>
    private async Task AddRowsAsync(IReadOnlyList<MilestoneDocument> rows, CancellationToken cancellationToken)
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
