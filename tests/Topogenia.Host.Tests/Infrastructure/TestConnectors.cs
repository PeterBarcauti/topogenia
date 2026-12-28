// TestConnectors.cs
// The connectors of the assistant in the test hosts: they answer at once and keep what they were given, so that no test of the host reaches a real model (spec 3.0 section 8).

using Topogenia.Application.Assistant;
using Topogenia.Application.Ports;

namespace Topogenia.Host.Tests.Infrastructure;

/// <summary>
/// A connector of the test hosts, in the place of the real one of its kind: the model `refused-model` is refused as a key
/// would be, any other answers with the model it was given; the connections are kept for the tests to read.
/// </summary>
public sealed class TestConnector(AssistantConnector kind) : IAssistantConnector
{
    /// <summary>The model a test names to be refused by the provider.</summary>
    public const string RefusedModel = "refused-model";

    private readonly List<AssistantConnection> connections = [];

    public AssistantConnector Kind => kind;

    public IReadOnlyList<AssistantConnection> Connections
    {
        get
        {
            lock (connections)
                return [.. connections];
        }
    }

    public Task<AssistantTestOutcome> TestAsync(AssistantConnection connection, CancellationToken cancellationToken)
    {
        ArgumentNullException.ThrowIfNull(connection);
        lock (connections)
            connections.Add(connection);
        return Task.FromResult(connection.Settings.Model == RefusedModel
            ? AssistantTestOutcome.Failed(AssistantFailures.Refused, 5, "invalid x-api-key")
            : new AssistantTestOutcome(true, connection.Settings.Model, 5, 20, 3, null, null));
    }

    private readonly Queue<string> replies = new();

    private readonly List<AssistantPrompt> prompts = [];

    /// <summary>The prompts of the exchanges, in order.</summary>
    public IReadOnlyList<AssistantPrompt> Prompts
    {
        get
        {
            lock (prompts)
                return [.. prompts];
        }
    }

    /// <summary>The time the next exchanges wait before their reply (to see the heartbeats of the stream, or to stop one).</summary>
    public TimeSpan Delay { get; set; } = TimeSpan.Zero;

    /// <summary>The time an exchange stopped takes to give up, as a call over the network does (the request of the person is gone meanwhile).</summary>
    public TimeSpan CancelDelay { get; set; } = TimeSpan.Zero;

    /// <summary>Gives the text of the next reply of the model.</summary>
    public void Next(string reply)
    {
        lock (replies)
            replies.Enqueue(reply);
    }

    private readonly Lock holding = new();
    private TaskCompletionSource? gate;
    private TaskCompletionSource entered = new(TaskCreationOptions.RunContinuationsAsynchronously);

    /// <summary>
    /// Holds the next exchanges until <see cref="Open"/>, as a slow provider holds a batch that no stop of the person cuts
    /// (3.6, lot 13, review L); gives what is done once an exchange waits.
    /// </summary>
    public Task Hold()
    {
        lock (holding)
        {
            gate = new TaskCompletionSource(TaskCreationOptions.RunContinuationsAsynchronously);
            entered = new TaskCompletionSource(TaskCreationOptions.RunContinuationsAsynchronously);
            return entered.Task;
        }
    }

    /// <summary>Lets the exchanges held reply, and the next ones reply at once.</summary>
    public void Open()
    {
        TaskCompletionSource? held;
        lock (holding)
        {
            held = gate;
            gate = null;
        }
        held?.TrySetResult();
    }

    /// <summary>The reply to a batch of a translation by batches (3.6, lot 13) when none is told: each entry translated as `[target] text`.</summary>
    public static string Translated(AssistantTranslationBatch batch)
    {
        ArgumentNullException.ThrowIfNull(batch);
        return System.Text.Json.JsonSerializer.Serialize(new
        {
            form = "translations", message = "", cited = Array.Empty<string>(),
            translations = batch.Entries.Select(entry => new { key = entry.Key, text = $"[{batch.Target}] {entry.Text}" }),
        });
    }

    public async Task<AssistantExchangeOutcome> ExchangeAsync(AssistantConnection connection, AssistantPrompt prompt, IProgress<AssistantProgress> progress,
        CancellationToken cancellationToken)
    {
        ArgumentNullException.ThrowIfNull(connection);
        ArgumentNullException.ThrowIfNull(prompt);
        ArgumentNullException.ThrowIfNull(progress);
        lock (connections)
            connections.Add(connection);
        lock (prompts)
            prompts.Add(prompt);
        progress.Report(new AssistantProgress(AssistantPhase.Thinking, "Je lis la carte.", 0));
        TaskCompletionSource? held;
        lock (holding)
        {
            held = gate;
            if (held is not null)
                entered.TrySetResult();
        }
        if (held is not null)
            await held.Task;
        if (Delay > TimeSpan.Zero)
        {
            try
            {
                await Task.Delay(Delay, cancellationToken);
            }
            catch (OperationCanceledException) when (CancelDelay > TimeSpan.Zero)
            {
                await Task.Delay(CancelDelay, CancellationToken.None);
                throw;
            }
        }
        if (connection.Settings.Model == RefusedModel)
            return AssistantExchangeOutcome.Failed(AssistantFailures.Refused, 5, null, "invalid x-api-key");
        string text;
        lock (replies)
            text = replies.Count > 0 ? replies.Dequeue() : prompt.TranslationBatch is { } batch ? Translated(batch)
                : """{"form":"answer","message":"OK","cited":[],"questions":[],"findings":[],"pmap":null}""";
        return new AssistantExchangeOutcome(true, connection.Settings.Model, text, new AssistantUsage(1000, 0, 80000, 500), 5, null, null);
    }
}
