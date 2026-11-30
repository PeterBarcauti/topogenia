// EntityTouches.cs
// Records what a context does with the rows of the model, read on its entities: the state of each entity a save writes and the type of each entity a query reads.

using System.Collections.Concurrent;
using Microsoft.EntityFrameworkCore;
using Microsoft.EntityFrameworkCore.Diagnostics;

namespace Topogenia.Persistence.Tests.Infrastructure;

/// <summary>
/// An interceptor of EF Core that sees a reading or a writing in the terms of the model, never in the text of the
/// statements (no SQL lives outside the providers): before each save, the state of every entity it writes (added,
/// modified, deleted), each one a statement on its table; and the type of every entity that a query materialises. A
/// bulk statement (a deletion or an update by condition) is no save: <see cref="CommandLog"/> tells it by its source.
/// </summary>
public sealed class EntityTouches : SaveChangesInterceptor, IMaterializationInterceptor
{
    private readonly ConcurrentQueue<(Type Type, EntityState State)> saved = new();
    private readonly ConcurrentQueue<Type> read = new();

    /// <summary>The entities written by the saves, by their type and their state, in their order.</summary>
    public IReadOnlyList<(Type Type, EntityState State)> Saved => [.. saved];

    /// <summary>The types of the entities that the queries materialised, one entry per entity.</summary>
    public IReadOnlyList<Type> Read => [.. read];

    /// <summary>How many entities of <typeparamref name="T"/> the saves wrote in this state.</summary>
    public int SavedOf<T>(EntityState state) => Saved.Count(entry => entry.Type == typeof(T) && entry.State == state);

    public override InterceptionResult<int> SavingChanges(DbContextEventData eventData, InterceptionResult<int> result)
    {
        Record(eventData);
        return result;
    }

    public override ValueTask<InterceptionResult<int>> SavingChangesAsync(
        DbContextEventData eventData, InterceptionResult<int> result, CancellationToken cancellationToken = default)
    {
        Record(eventData);
        return ValueTask.FromResult(result);
    }

    public object InitializedInstance(MaterializationInterceptionData materializationData, object entity)
    {
        ArgumentNullException.ThrowIfNull(entity);
        read.Enqueue(entity.GetType());
        return entity;
    }

    private void Record(DbContextEventData eventData)
    {
        ArgumentNullException.ThrowIfNull(eventData);
        foreach (var entry in eventData.Context!.ChangeTracker.Entries())
        {
            if (entry.State is EntityState.Added or EntityState.Modified or EntityState.Deleted)
                saved.Enqueue((entry.Entity.GetType(), entry.State));
        }
    }
}
