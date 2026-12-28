// SpeechGate.cs
// The bound of a reading aloud by the voices of the computer, one reading at a time (3.5, lot 13): a voice that does not answer in time is a voice unavailable, never a request left waiting; a gate held by another reading is told apart from a voice that fails; the bound grows with the length of the text, up to a ceiling (3.6, lot 12), by a rule of its own for the voices of the video alone (VOICEVOX Nemo), several times slower.

namespace Topogenia.Host.Speech;

/// <summary>The bound of a request passed while it still waited for the gate: another reading holds it, the voice itself did not fail.</summary>
public sealed class SpeechGateBusyException : Exception
{
    public SpeechGateBusyException()
        : base("Another reading holds the gate.")
    {
    }

    public SpeechGateBusyException(string message)
        : base(message)
    {
    }

    public SpeechGateBusyException(string message, Exception innerException)
        : base(message, innerException)
    {
    }
}

/// <summary>
/// One reading at a time, so that a page that asks every sentence at once does not load the computer with as many
/// syntheses. The bound of a text is <see cref="BoundFor(int)"/>: <see cref="Bound"/> for the shortest, more for each
/// character, never beyond <see cref="Ceiling"/>; a local voice computes a long text for longer than a sentence (2,000
/// Japanese characters are five minutes of sound). The wait for the gate is held to that bound from the request: a
/// bound passed while the request waits is <see cref="SpeechGateBusyException"/>, nothing was read. The reading is then
/// held to the same bound from the moment it has the gate, so that a sentence that waited a moment behind the end of
/// another one (a sentence asked ahead, a reading given up that still stops its engine) keeps the whole of its time. A
/// bound passed during the reading gives the reading up (<see cref="OperationCanceledException"/> while the request
/// itself is not cancelled): the request is answered at once, and the gate opens again only when the reading given up
/// has ended, its engine stopped and its files released, or after <see cref="Cleanup"/> for a reading that never ends;
/// the next reading never starts beside the end of the one before. The voices of the video alone (VOICEVOX Nemo) have
/// their own rule (<see cref="VideoBound"/>, <see cref="VideoPerCharacter"/>, <see cref="VideoCeiling"/>): the video is
/// made with a progress shown and no clock of the page, and these voices compute several times slower than the local
/// voices of the presentation; every other voice keeps the rule above. One gate for the host (a singleton of the desktop
/// mode); a test gives its own bounds.
/// </summary>
public sealed class SpeechGate(TimeSpan bound, TimeSpan cleanup, TimeSpan perCharacter, TimeSpan ceiling) : IDisposable
{
    /// <summary>The bound of the shortest text: a first sentence waits for the engine to start and to load its model.</summary>
    public static readonly TimeSpan DefaultBound = TimeSpan.FromSeconds(30);

    /// <summary>The time left to a reading given up to end: an engine is stopped within five seconds.</summary>
    public static readonly TimeSpan DefaultCleanup = TimeSpan.FromSeconds(10);

    /// <summary>
    /// What each character of the text adds to the bound. The longest text (2,000 characters) then has the ceiling;
    /// the Japanese voice computed it in 27 to 49 seconds on the computer of the measures, and 800 characters in 15.
    /// The page holds its clock by the same rule (`useSentenceAloud.ts`).
    /// </summary>
    public static readonly TimeSpan DefaultPerCharacter = TimeSpan.FromMilliseconds(45);

    /// <summary>The bound of the longest text: no request waits for a voice beyond this.</summary>
    public static readonly TimeSpan DefaultCeiling = TimeSpan.FromSeconds(120);

    /// <summary>
    /// The bound of the shortest text read by a voice of the video alone: before its first sentence, the library of
    /// VOICEVOX and the model load in 7 to 11 seconds on the computer of the measures (lot 12), the first sentence with
    /// them in some 10 seconds; 45 seconds leave a slower computer room.
    /// </summary>
    public static readonly TimeSpan DefaultVideoBound = TimeSpan.FromSeconds(45);

    /// <summary>
    /// What each character adds to the bound of a voice of the video alone. Measured on the computer of the measures,
    /// with 8 threads (lot 12): a sentence of 23 characters in 3.3 to 3.6 seconds at the pace 1, 4.5 at the pace 0.75; a
    /// text of 276 characters in 12 sentences in 37 seconds, some 134 milliseconds a character; one sentence of 404
    /// characters with no full stop, at the pace 0.75 and from cold, in 113 seconds, some 250 milliseconds a character
    /// once loaded, a long sentence costing more for each of its characters. A computer of four logical processors reads
    /// with 2 threads (half the processors, from 2 to 8): 700 milliseconds leave it some 2.8 times the slowest measure. A
    /// sentence of 400 characters then has 325 seconds, where the rule of the other voices gives 48.
    /// </summary>
    public static readonly TimeSpan DefaultVideoPerCharacter = TimeSpan.FromMilliseconds(700);

    /// <summary>The bound of the longest text of a voice of the video alone: ten minutes, reached from 793 characters on; the export can be cancelled at any time.</summary>
    public static readonly TimeSpan DefaultVideoCeiling = TimeSpan.FromSeconds(600);

    private readonly SemaphoreSlim one = new(1, 1);

    public SpeechGate(TimeSpan bound)
        : this(bound, DefaultCleanup)
    {
    }

    public SpeechGate(TimeSpan bound, TimeSpan cleanup)
        : this(bound, cleanup, DefaultPerCharacter, DefaultCeiling)
    {
    }

    public TimeSpan Bound { get; } = bound;

    public TimeSpan Cleanup { get; } = cleanup;

    public TimeSpan PerCharacter { get; } = perCharacter;

    public TimeSpan Ceiling { get; } = ceiling;

    /// <summary>The bound of the shortest text read by a voice of the video alone.</summary>
    public TimeSpan VideoBound { get; init; } = DefaultVideoBound;

    /// <summary>What each character adds to the bound of a voice of the video alone.</summary>
    public TimeSpan VideoPerCharacter { get; init; } = DefaultVideoPerCharacter;

    /// <summary>The bound of the longest text of a voice of the video alone.</summary>
    public TimeSpan VideoCeiling { get; init; } = DefaultVideoCeiling;

    /// <summary>The bound of a text of <paramref name="characters"/> characters: the bound of the shortest, more for each character, within the ceiling and never under the bound of the shortest.</summary>
    public TimeSpan BoundFor(int characters) => Within(Bound, PerCharacter, Ceiling, characters);

    /// <summary>The bound of a text by a voice of the video alone (<paramref name="video"/>), else by any other voice: each by its rule.</summary>
    public TimeSpan BoundFor(int characters, bool video) => video ? Within(VideoBound, VideoPerCharacter, VideoCeiling, characters) : BoundFor(characters);

    private static TimeSpan Within(TimeSpan bound, TimeSpan perCharacter, TimeSpan ceiling, int characters)
    {
        var grown = bound + (perCharacter * Math.Max(0, characters));
        var held = grown < ceiling ? grown : ceiling;
        return held > bound ? held : bound;
    }

    /// <summary>Runs <paramref name="read"/> alone and within the bound of the shortest text; the reading gets the token of the bound.</summary>
    public Task<T> RunAsync<T>(Func<CancellationToken, Task<T>> read, CancellationToken cancellationToken) => RunAsync(read, 0, cancellationToken);

    /// <summary>Runs <paramref name="read"/> alone and within the bound of a text of <paramref name="characters"/> characters; the reading gets the token of the bound.</summary>
    public Task<T> RunAsync<T>(Func<CancellationToken, Task<T>> read, int characters, CancellationToken cancellationToken) => RunAsync(read, characters, false, cancellationToken);

    /// <summary>Runs <paramref name="read"/> alone and within the bound of a text of <paramref name="characters"/> characters read by a voice of the video alone (<paramref name="video"/>) or by another; the reading gets the token of the bound.</summary>
    public async Task<T> RunAsync<T>(Func<CancellationToken, Task<T>> read, int characters, bool video, CancellationToken cancellationToken)
    {
        ArgumentNullException.ThrowIfNull(read);
        var held = BoundFor(characters, video);
        using var bounded = CancellationTokenSource.CreateLinkedTokenSource(cancellationToken);
        bounded.CancelAfter(held);
        try
        {
            await one.WaitAsync(bounded.Token);
        }
        catch (OperationCanceledException) when (!cancellationToken.IsCancellationRequested)
        {
            throw new SpeechGateBusyException();
        }
        // The gate is obtained: the time of the reading starts now, the wait is not taken from it.
        if (!bounded.IsCancellationRequested)
            bounded.CancelAfter(held);
        Task<T> reading;
        try
        {
            reading = read(bounded.Token);
        }
        catch
        {
            one.Release();
            throw;
        }
        try
        {
            return await reading.WaitAsync(bounded.Token);
        }
        finally
        {
            if (reading.IsCompleted)
                one.Release();
            else
                _ = OpenOnceEndedAsync(reading);
        }
    }

    /// <summary>The gate opened when the reading given up has ended, or after the time left to it; what it ends with is nobody's answer any more.</summary>
    private async Task OpenOnceEndedAsync(Task reading)
    {
        // Its failure, now or later, is looked at so that it is not reported as one nobody saw.
        _ = reading.ContinueWith(static ended => ended.Exception, CancellationToken.None, TaskContinuationOptions.OnlyOnFaulted, TaskScheduler.Default);
        await Task.WhenAny(reading, Task.Delay(Cleanup));
        try
        {
            one.Release();
        }
        catch (ObjectDisposedException)
        {
            // The host stopped meanwhile: no gate left to open.
        }
    }

    public void Dispose() => one.Dispose();
}
