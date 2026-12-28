// AssistantTranslationRuns.cs
// The runs by a model of a translation by batches under way in the host, one per project whatever its language (lot 13, review L, revised after the independent review of the rights, M-DD-3): a second run of the same project is refused while the first one still has a batch at the provider or a writing not finished, so that a batch is never asked, nor paid, twice; the texts the last run saved are given to the resume that continues it, the page that left its stream having missed the last of them.

namespace Topogenia.Application.Assistant;

/// <summary>
/// The runs by a model under way, one per project, kept by the host for its life. A run is taken before its stream starts
/// (<see cref="Enter"/>: null while another run of the same project is under way, whatever its language: eighteen runs of a
/// project at once would spend eighteen times its budget at the provider, and each of their writings waits for the same
/// lock) and freed once its last writing is done (<see cref="TranslationRunLease.End"/>), the batch that a stop of the
/// person lets end included. The texts a run saved are kept for the next run of the same project in the same language, which uses them
/// when it is a resume (<see cref="TranslationAsk.Done"/> given): the page that stops a run closes its stream, so it never
/// reads the texts of the batch ended after it, and a resume under `auto` would ask that batch again. The page asks whether
/// a run is still under way (<see cref="UnderWayAsync"/>), each question waiting a while for its end. Limit: kept in
/// memory, the runs of another instance of the host behind a load balancer are not seen.
/// </summary>
public sealed class AssistantTranslationRuns
{
    /// <summary>The most projects and languages whose last run keeps its saved texts for a resume; beyond, the oldest is forgotten.</summary>
    public const int KeptMax = 64;

    private readonly Lock gate = new();
    private readonly Dictionary<Guid, TranslationRunLease> under = [];
    private readonly Dictionary<(Guid Project, string Language), (long Order, IReadOnlySet<string> Saved)> kept = [];
    private long order;

    /// <summary>The longest time a question of the page waits for the end of a run under way before it is told the run goes on.</summary>
    public TimeSpan Hold { get; init; } = TimeSpan.FromSeconds(15);

    /// <summary>
    /// The run of a project in a language taken, with the texts the last run of the same project in the same language saved;
    /// null while a run of the project is under way, in whatever language.
    /// </summary>
    public TranslationRunLease? Enter(Guid projectId, string language)
    {
        ArgumentNullException.ThrowIfNull(language);
        var key = (projectId, language);
        lock (gate)
        {
            if (under.ContainsKey(projectId))
                return null;
            var left = kept.Remove(key, out var last) ? last.Saved : new HashSet<string>(StringComparer.Ordinal);
            var lease = new TranslationRunLease(this, key, left);
            under[projectId] = lease;
            return lease;
        }
    }

    /// <summary>Whether a run of the project is under way, whatever its language, after waiting at most <see cref="Hold"/> for its end.</summary>
    public async Task<bool> UnderWayAsync(Guid projectId, CancellationToken cancellationToken)
    {
        Task ended;
        lock (gate)
        {
            if (!under.TryGetValue(projectId, out var lease))
                return false;
            ended = lease.Ended;
        }
        using var timer = CancellationTokenSource.CreateLinkedTokenSource(cancellationToken);
        var delay = Task.Delay(Hold, timer.Token);
        await Task.WhenAny(ended, delay);
        await timer.CancelAsync();
        cancellationToken.ThrowIfCancellationRequested();
        return !ended.IsCompleted;
    }

    /// <summary>A run over: its project free, the texts it saved kept for a resume in its language.</summary>
    internal void End(TranslationRunLease lease, IReadOnlySet<string> saved)
    {
        lock (gate)
        {
            if (under.TryGetValue(lease.Key.Project, out var current) && ReferenceEquals(current, lease))
                under.Remove(lease.Key.Project);
            if (saved.Count == 0)
                return;
            kept[lease.Key] = (++order, saved);
            if (kept.Count > KeptMax)
                kept.Remove(kept.MinBy(entry => entry.Value.Order).Key);
        }
    }
}

/// <summary>
/// A run of a project in a language held by the host, from its checks to its last writing: the texts its batches saved,
/// added as they are written. At its end the project is free again, and the texts the run saved (with
/// those of the run it resumed, which the page never read) are kept for the next resume. A lease given up before its run
/// began keeps the texts of the last run for the next one.
/// </summary>
public sealed class TranslationRunLease : IDisposable
{
    private readonly AssistantTranslationRuns owner;
    private readonly TaskCompletionSource ended = new(TaskCreationOptions.RunContinuationsAsynchronously);
    private readonly Lock guard = new();
    private readonly HashSet<string> saved = new(StringComparer.Ordinal);
    private int began;
    private int over;

    internal TranslationRunLease(AssistantTranslationRuns owner, (Guid Project, string Language) key, IReadOnlySet<string> left)
    {
        this.owner = owner;
        Key = key;
        Left = left;
    }

    internal (Guid Project, string Language) Key { get; }

    internal Task Ended => ended.Task;

    /// <summary>The texts the last run of the same project in the same language saved: a resume does not ask them again.</summary>
    public IReadOnlySet<string> Left { get; }

    /// <summary>The run resumes the last one: the texts it left are those of this run too, to give to the next resume.</summary>
    public void Resumes()
    {
        lock (guard)
            saved.UnionWith(Left);
    }

    /// <summary>The run began: from now on, given up or ended, it keeps only what it saved.</summary>
    public void Begin() => Interlocked.Exchange(ref began, 1);

    /// <summary>Texts saved by a batch written, named as the progress names them.</summary>
    public void Saved(IEnumerable<string> names)
    {
        ArgumentNullException.ThrowIfNull(names);
        lock (guard)
            saved.UnionWith(names);
    }

    /// <summary>The run over, its last writing done: the project free, the texts it saved kept for a resume. Once.</summary>
    public void End()
    {
        if (Interlocked.Exchange(ref over, 1) != 0)
            return;
        HashSet<string> kept;
        lock (guard)
            kept = Volatile.Read(ref began) == 0 && saved.Count == 0 ? new HashSet<string>(Left, StringComparer.Ordinal) : new HashSet<string>(saved, StringComparer.Ordinal);
        owner.End(this, kept);
        ended.TrySetResult();
    }

    /// <summary>The lease given up: as <see cref="End"/>, the texts of the last run kept when this one never began.</summary>
    public void Dispose() => End();
}
