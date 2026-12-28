// ReadSnapshot.cs
// Several reads of the stores of a request in the one read transaction of its session (spec 3.4, ADR 031).

using Topogenia.Application.Ports;
using Topogenia.Persistence.Writing;

namespace Topogenia.Persistence.Loading;

/// <summary>
/// <see cref="IReadSnapshot"/> on the session of the request: the read transaction of the dialect is opened once, and every
/// store that reads through <see cref="ConsistentRead"/> meanwhile reads in it, as it reads in the transaction of a unit.
/// </summary>
public sealed class ReadSnapshot(StoreSession session) : IReadSnapshot
{
    public Task<T> RunAsync<T>(Func<CancellationToken, Task<T>> read, CancellationToken cancellationToken)
    {
        ArgumentNullException.ThrowIfNull(read);
        return ConsistentRead.RunAsync(session, _ => read(cancellationToken), cancellationToken);
    }
}
