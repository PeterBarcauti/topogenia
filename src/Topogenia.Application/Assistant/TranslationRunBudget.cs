// TranslationRunBudget.cs
// What one run by a model of a translation by batches may take of a shared server and of the account of the assistant: the exchanges of a batch, those of the run, its time (independent review of the rights, M-DD-3).

namespace Topogenia.Application.Assistant;

/// <summary>
/// The bounds of one run by a model, checked between two exchanges: an exchange that left is never cut by them, its reply
/// is written. A batch that spent its exchanges gives its texts not yet right to the account, each with its reason and its
/// link, and the run goes on with the next batch. A run that spent its exchanges or its time ends in order, every batch
/// written kept, with the failure `limited` and one of the details below; the same translation resumed asks the others.
/// </summary>
/// <param name="CallsPerBatch">
/// The most exchanges of one batch: itself, its halves when a reply is truncated, its texts at fault asked again alone.
/// Without it a batch of forty texts always truncated took 79 exchanges, and one whose texts are all at fault 41.
/// </param>
/// <param name="Calls">The most exchanges of the run: 500 batches of forty texts are twenty thousand texts, the most a resume names.</param>
/// <param name="Time">The longest a run goes on before it sends no other exchange.</param>
public sealed record TranslationRunBudget(int CallsPerBatch, int Calls, TimeSpan Time)
{
    /// <summary>The detail of a run that spent its exchanges.</summary>
    public const string RunCalls = "run_calls";

    /// <summary>The detail of a run that spent its time.</summary>
    public const string RunTime = "run_time";

    /// <summary>The budget of the application.</summary>
    public static TranslationRunBudget Default { get; } = new(24, 500, TimeSpan.FromHours(2));

    /// <summary>What a run has spent, the detail to tell, or null while an exchange may still leave. The first one always may.</summary>
    public string? Spent(int calls, TimeSpan elapsed) => calls >= Calls ? RunCalls : calls > 0 && elapsed >= Time ? RunTime : null;
}
