// ReadRaces.cs
// What another person writes between two reads of a request, let through at a chosen moment, and the isolation of SQL Server inside a unit of work played on SQLite (3.6, lot 13, E-1).

using System.Data.Common;
using System.Globalization;
using Microsoft.EntityFrameworkCore;
using Microsoft.EntityFrameworkCore.Diagnostics;
using Microsoft.EntityFrameworkCore.Metadata;
using Microsoft.EntityFrameworkCore.Storage;
using Microsoft.Extensions.DependencyInjection;
using Microsoft.Extensions.DependencyInjection.Extensions;
using Topogenia.Persistence;
using Topogenia.Persistence.Errors;
using Topogenia.Persistence.Schema;
using Topogenia.Persistence.Writing;

namespace Topogenia.Host.Tests.Infrastructure;

/// <summary>
/// The race of one request: once it has read the rows of <paramref name="table"/> whole (those of the query that names
/// <paramref name="about"/>, when given), it waits until <paramref name="meanwhile"/> is written by another person, on the
/// host itself, then goes on to its next reading. The table is known by the columns of the reading, which are those of its
/// record in the model: no statement is read. The wait ends with that writing, never after a delay chosen to be long
/// enough: <see cref="Patience"/> only bounds the case where the request holds a lock the writing waits for, which
/// <see cref="AssertMetAsync"/> then tells.
/// </summary>
public sealed class ReadRace(string table, Guid? about, Func<Task> meanwhile) : DbCommandInterceptor
{
    /// <summary>
    /// How long a writing kept waiting is given: far longer than any writing takes on a loaded machine, and longer than
    /// one statement of the test bases may take (two minutes), so that it never ends before a statement it waits for.
    /// </summary>
    public static readonly TimeSpan Patience = TimeSpan.FromMinutes(3);

    private DbDataReader? reading;
    private int met;
    private Task? written;
    private bool committed;

    public override ValueTask<DbDataReader> ReaderExecutedAsync(
        DbCommand command, CommandExecutedEventData eventData, DbDataReader result, CancellationToken cancellationToken = default)
    {
        ArgumentNullException.ThrowIfNull(command);
        ArgumentNullException.ThrowIfNull(eventData);
        ArgumentNullException.ThrowIfNull(result);
        if (reading is null && Names(command) && ReadsTheTable(eventData.Context!.Model, result))
            reading = result;
        return ValueTask.FromResult(result);
    }

    public override async ValueTask<InterceptionResult> DataReaderClosingAsync(DbCommand command, DataReaderClosingEventData eventData, InterceptionResult result)
    {
        ArgumentNullException.ThrowIfNull(eventData);
        if (ReferenceEquals(eventData.DataReader, reading) && Interlocked.Exchange(ref met, 1) == 0)
        {
            written = meanwhile();
            await Task.WhenAny(written, Task.Delay(Patience, TestContext.Current.CancellationToken));
            committed = written.IsCompletedSuccessfully;
        }
        return result;
    }

    private bool Names(DbCommand command) =>
        about is not { } id || command.Parameters.Cast<DbParameter>().Any(parameter => string.Equals(
            Convert.ToString(parameter.Value, CultureInfo.InvariantCulture), id.ToString(), StringComparison.OrdinalIgnoreCase));

    private bool ReadsTheTable(IModel model, DbDataReader rows)
    {
        var columns = model.GetEntityTypes().Single(entity => entity.GetTableName() == table).GetProperties().Select(property => property.GetColumnName());
        return columns.ToHashSet(StringComparer.Ordinal).SetEquals(Enumerable.Range(0, rows.FieldCount).Select(rows.GetName));
    }

    /// <summary>Fails unless the other person wrote while the request was between its two reads.</summary>
    public async Task AssertMetAsync()
    {
        Assert.True(written is not null, $"The request never read the table {table} of {about}: nothing was written meanwhile, the test proves nothing.");
        Assert.True(committed, $"What another person writes waited {Patience.TotalSeconds} s for the request that was reading the table {table}, or was refused: {written.Exception?.InnerException?.Message}");
        await written;
    }

    /// <summary>
    /// Puts the race on the sessions of a variant of the host. With <paramref name="statementByStatement"/>, a unit of work
    /// of SQLite reads as one of SQL Server does (<see cref="StatementDialect"/>).
    /// </summary>
    public void On(IServiceCollection services, bool statementByStatement = false)
    {
        services.RemoveAll<StoreSession>();
        services.AddScoped(provider =>
        {
            var dialect = provider.GetRequiredService<EngineDialect>();
            return new StoreSession(provider.GetRequiredService<DatabaseEngine>(), statementByStatement ? new StatementDialect(dialect) : dialect, null, this);
        });
    }
}

/// <summary>
/// A unit of work whose every statement sees the last state committed when it begins: what SQL Server gives a unit (READ
/// COMMITTED under READ_COMMITTED_SNAPSHOT), and what SQLite never shows, its write transaction keeping every other
/// writing out. The unit opens no transaction, so each of its statements is one of its own; a read outside a unit keeps
/// the consistent transaction of the engine. Only the isolation of the reads is played: a unit that fails keeps what it
/// wrote before, so a test plays it on a request that succeeds, or that is refused before it writes.
/// </summary>
public sealed class StatementDialect(EngineDialect engine) : EngineDialect
{
    public override Task<StoreTransaction> BeginWriteAsync(AppDbContext context, CancellationToken cancellationToken) =>
        Task.FromResult(new StoreTransaction(new NoTransaction()));

    public override Task<StoreTransaction> BeginReadAsync(AppDbContext context, CancellationToken cancellationToken) => engine.BeginReadAsync(context, cancellationToken);

    protected override StoreError? ClassifyOwn(Exception exception, IModel model) => engine.Classify(exception, model);

    private sealed class NoTransaction : IDbContextTransaction
    {
        public Guid TransactionId { get; } = Guid.NewGuid();

        public void Commit()
        {
        }

        public Task CommitAsync(CancellationToken cancellationToken = default) => Task.CompletedTask;

        public void Rollback()
        {
        }

        public Task RollbackAsync(CancellationToken cancellationToken = default) => Task.CompletedTask;

        public void Dispose()
        {
        }

        public ValueTask DisposeAsync() => ValueTask.CompletedTask;
    }
}
