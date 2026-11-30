// SpeechGate.cs
// The bound of a reading aloud by the voices of the computer, one reading at a time (3.5, lot 13): a voice that does not answer in time is a voice unavailable, never a request left waiting.

namespace Topogenia.Host.Speech;

/// <summary>
/// One reading at a time, so that a page that asks every sentence at once does not load the computer with as many
/// syntheses; the wait for the gate and the reading together are held to <see cref="Bound"/> from the request, after
/// which the reading is given up (<see cref="OperationCanceledException"/> while the request itself is not cancelled) and
/// the gate opened again. One gate for the host (a singleton of the desktop mode); a test gives its own bound.
/// </summary>
public sealed class SpeechGate(TimeSpan bound) : IDisposable
{
    /// <summary>The bound of the host: a sentence of 2,000 characters read at half the pace takes Windows some seconds.</summary>
    public static readonly TimeSpan DefaultBound = TimeSpan.FromSeconds(30);

    private readonly SemaphoreSlim one = new(1, 1);

    public TimeSpan Bound { get; } = bound;

    /// <summary>Runs <paramref name="read"/> alone and within the bound; the reading gets the token of the bound.</summary>
    public async Task<T> RunAsync<T>(Func<CancellationToken, Task<T>> read, CancellationToken cancellationToken)
    {
        ArgumentNullException.ThrowIfNull(read);
        using var bounded = CancellationTokenSource.CreateLinkedTokenSource(cancellationToken);
        bounded.CancelAfter(Bound);
        await one.WaitAsync(bounded.Token);
        try
        {
            return await read(bounded.Token).WaitAsync(bounded.Token);
        }
        finally
        {
            one.Release();
        }
    }

    public void Dispose() => one.Dispose();
}
