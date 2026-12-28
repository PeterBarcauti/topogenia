// AssistantTranslationRun.cs
// The run of a translation by a model, batch after batch (lot 13, cadrage 6.1): each batch asked, its reply read and replayed once when it cannot be read, cut in two when it is truncated, its right translations written at once, its texts at fault asked again once, the progress told with the texts saved, the person free to stop: the exchange under way ends and is written, no other leaves; the exchanges of a batch, those of the run and its time bounded.

using System.Diagnostics;
using Topogenia.Application.Ports;
using Topogenia.Domain.Errors;
using Topogenia.Domain.Translations;
using Topogenia.Domain.Values;

namespace Topogenia.Application.Assistant;

public sealed partial class AssistantTranslations
{
    /// <summary>
    /// Runs a translation prepared, batch after batch, telling where it is. A batch is asked; a reply that cannot be read,
    /// or in another form, is asked again once (`correcting`), and a second one stops the run (`invalid_reply`,
    /// `form_refused`); a reply truncated cuts the batch in two (a text alone truncated fails); a failure of the provider
    /// stops the run with its code. The right translations of each reply are written at once, in their own unit of work,
    /// before the next batch leaves, and the line of progress that follows names them (<see cref="TranslationRunProgress.Saved"/>):
    /// a run stopped keeps them, and the same translation resumed with them asks only the others. The texts missing from a
    /// reply are asked again together, once; a text at fault (empty, too long, with a tag) is asked again alone, once, with
    /// the reason; a second fault puts it in the account with a link, never the batch failed for it. A text cut into parts
    /// is written when its parts are all translated, never one part alone. The person stops by cancelling, whatever the way
    /// (the button, the panel closed, the project left, the page closed): the exchange under way is never cut, its reply is
    /// read and written (a reply paid for is kept; the bound of time of the connector holds it), then no other exchange
    /// leaves, a text asked again included; what was written stays, the audit tells it. The application that quits
    /// (`stopping`) cuts the exchange under way at once (review of the reprise, m1): nothing then holds its end. One event
    /// of the audit for the run, never a text in it. The project is freed once all is written and told
    /// (<see cref="PreparedTranslation.Lease"/>, review L), the texts saved kept for a resume. The exchanges of a batch, those
    /// of the run and its time are bounded (<see cref="TranslationRunBudget"/>, M-DD-3). The right of the person taken away,
    /// or the project put in the trash, while the run goes on is no fault of the server: the writing that finds it refused
    /// ends the run in order (`cancelled`, the detail the code of the refusal), its account and its audit written (E-DD-5).
    /// </summary>
    public async Task<TranslationRunResult> RunAsync(PreparedTranslation prepared, IProgress<TranslationRunProgress> progress, CancellationToken cancellationToken,
        CancellationToken stopping = default)
    {
        ArgumentNullException.ThrowIfNull(prepared);
        ArgumentNullException.ThrowIfNull(progress);
        var run = new Run(this, prepared, budget, progress, cancellationToken, stopping);
        prepared.Lease?.Begin();
        var left = false;
        try
        {
            var connection = ConnectionOf(prepared.Settings, out var refused);
            if (connection is null)
                return await run.FinishAsync(refused, null);
            left = true;
            return await run.ExecuteAsync(connection);
        }
        catch (OperationCanceledException) when (cancellationToken.IsCancellationRequested || stopping.IsCancellationRequested)
        {
            await run.FinishAsync(AssistantFailures.Cancelled, null);
            throw;
        }
        catch (DomainException refusal) when (left && refusal.Kind is RefusalKind.Forbidden or RefusalKind.NotFound)
        {
            return await run.FinishAsync(AssistantFailures.Cancelled, refusal.Code);
        }
        catch (Exception) when (left)
        {
            // A run that left is in the audit whatever failed after it (a fault of the code of a connector); the fault is then thrown as it is.
            await run.FinishAsync(AssistantFailures.Other, null);
            throw;
        }
        finally
        {
            prepared.Lease?.End();
        }
    }

    /// <summary>The connection to the provider, with its key when the connector takes one; null with the reason when the key is missing or unreadable.</summary>
    private AssistantConnection? ConnectionOf(StoredAssistantSettings stored, out string? refused)
    {
        refused = null;
        var settings = stored.Settings;
        if (!AssistantConnectors.TakesKey(settings.Connector))
            return new AssistantConnection(settings, null);
        if (stored.ProtectedSecret is not { } kept)
        {
            refused = AssistantFailures.KeyMissing;
            return null;
        }
        var secret = ports.Protector.Unprotect(kept);
        if (string.IsNullOrEmpty(secret))
        {
            refused = AssistantFailures.KeyUnreadable;
            return null;
        }
        return new AssistantConnection(settings, secret);
    }

    /// <summary>Translations of a batch written in their own unit of work, what became of each in their order.</summary>
    private async Task<IReadOnlyList<string>> WriteAsync(Guid mapId, string language, TranslationScope scope, IReadOnlyList<BatchWrite> writes,
        CancellationToken cancellationToken) =>
        (await commands.RunAsync(new WriteTranslationBatchCommand(mapId, language, scope, writes, languages), cancellationToken)).Result;

    /// <summary>What a batch, or a part of it, left to do: the texts at fault to ask again; or the failure that stops the run.</summary>
    private sealed record Step(IReadOnlyList<BatchFault> Faults, string? Failure = null, string? Detail = null)
    {
        public static Step Stop(string failure, string? detail) => new([], failure, detail);
    }

    /// <summary>The phases of a run, as its stream tells them.</summary>
    private static class Phases
    {
        public const string Sending = "sending";
        public const string Thinking = "thinking";
        public const string Writing = "writing";
        public const string Correcting = "correcting";
        public const string Saving = "saving";
    }

    /// <summary>A relay of the progress of a connector, told as the progress of the run.</summary>
    private sealed class Relay(Action<AssistantProgress> report) : IProgress<AssistantProgress>
    {
        public void Report(AssistantProgress value) => report(value);
    }

    /// <summary>The state of one run: its batches, the terms fixed so far, the parts of the long texts, the counts.</summary>
    private sealed class Run(AssistantTranslations owner, PreparedTranslation prepared, TranslationRunBudget budget, IProgress<TranslationRunProgress> progress,
        CancellationToken cancellationToken, CancellationToken stopping)
    {
        private readonly Stopwatch watch = Stopwatch.StartNew();
        private readonly IReadOnlyList<TranslationBatch> batches = AssistantTranslationBatching.Batches(prepared.Read.Texts.Asked, BatchBounds.Model);
        private readonly List<BatchTerm> terms = [.. prepared.Read.Texts.Terms];
        private readonly Dictionary<string, string?[]> parts = new(StringComparer.Ordinal);
        private readonly HashSet<string> failedTexts = new(StringComparer.Ordinal);
        private readonly List<BatchFaultView> failed = [];
        private AssistantConnection? connection;
        private AssistantUsage usage = AssistantUsage.None;
        private string? model;
        private int calls;
        private int batchCalls;
        private int batch;
        private int done;
        private int written;
        private int unchanged;
        private int kept = prepared.Read.Texts.Kept;
        private int changed;

        /// <summary>The batches in their order; the run ends at the last, or at the first failure that stops it.</summary>
        public async Task<TranslationRunResult> ExecuteAsync(AssistantConnection open)
        {
            connection = open;
            Report(Phases.Sending);
            foreach (var next in batches)
            {
                cancellationToken.ThrowIfCancellationRequested();
                (batch, batchCalls) = (next.Number, 0);
                var step = await BatchAsync(next);
                if (step.Failure is not null)
                    return await FinishAsync(step.Failure, step.Detail);
            }
            return await FinishAsync(null, null);
        }

        /// <summary>The account of the run, written in the audit; the run is over.</summary>
        public async Task<TranslationRunResult> FinishAsync(string? failure, string? detail)
        {
            var duration = (int)Math.Min(int.MaxValue, watch.ElapsedMilliseconds);
            var result = new TranslationRunResult(failure, detail, batches.Count, prepared.Read.Texts.Asked.Count, written, unchanged, kept, changed,
                [.. failed], Cost(), duration);
            await owner.AuditAsync(prepared, result, usage, calls);
            return result;
        }

        /// <summary>True once the batch has spent its exchanges: its texts not yet right go to the account, and the run goes on.</summary>
        private bool BatchSpent => batchCalls >= budget.CallsPerBatch;

        /// <summary>A batch: asked; its texts missing asked again together, its texts at fault each alone, once, with the reason, as long as the batch has exchanges left.</summary>
        private async Task<Step> BatchAsync(TranslationBatch next)
        {
            var step = await AskAsync(next.Items, new Dictionary<string, string>(StringComparer.Ordinal));
            if (step.Failure is not null || step.Faults.Count == 0)
                return step;
            var missing = step.Faults.Where(fault => fault.Reason == BatchFaults.Missing).ToList();
            List<List<BatchFault>> again = missing.Count > 0 ? [missing] : [];
            foreach (var fault in step.Faults.Where(fault => fault.Reason != BatchFaults.Missing))
            {
                if (fault.Reason == BatchFaults.Truncated)
                    Fail(fault.Item, fault.Reason);
                else
                    again.Add([fault]);
            }
            foreach (var group in again)
            {
                cancellationToken.ThrowIfCancellationRequested();
                if (BatchSpent)
                {
                    foreach (var fault in group)
                        Fail(fault.Item, fault.Reason);
                    continue;
                }
                var retries = group.ToDictionary(fault => fault.Item.Key, fault => BatchFaults.RetryOf(fault.Reason, fault.Item.Max), StringComparer.Ordinal);
                var second = await AskAsync([.. group.Select(fault => fault.Item)], retries);
                if (second.Failure is not null)
                    return second;
                foreach (var fault in second.Faults)
                    Fail(fault.Item, fault.Reason);
            }
            return new Step([]);
        }

        /// <summary>
        /// Texts asked in one exchange: the reply read, asked again once when it cannot be read or is in another form, cut
        /// in two when truncated; its right translations written at once; its texts at fault given back. An unreadable reply
        /// that took the last exchange of the batch gives its texts back `invalid`; a run that spent its budget stops here.
        /// </summary>
        private async Task<Step> AskAsync(IReadOnlyList<BatchItem> items, IReadOnlyDictionary<string, string> retries)
        {
            AssistantReply? reply = null;
            var failure = AssistantFailures.InvalidReply;
            string? reason = null;
            for (var attempt = 0; attempt < 2 && reply is null; attempt++)
            {
                if (attempt > 0)
                {
                    cancellationToken.ThrowIfCancellationRequested();
                    if (BatchSpent)
                        return new Step([.. items.Select(item => new BatchFault(item, BatchFaults.Invalid))]);
                    Report(Phases.Correcting);
                }
                if (budget.Spent(calls, watch.Elapsed) is { } spent)
                    return Step.Stop(AssistantFailures.Limited, spent);
                var prompt = owner.PromptOf(prepared.Read, prepared.Language, items, retries, batch, batches.Count, prepared.Settings.Settings.MaxOutputTokens,
                    TermsOf(terms, items));
                // Never cut by a stop of the person: the reply under way is read and written, then the run stops before the next
                // exchange; only the application that quits cuts it.
                var exchange = await prepared.Connector.ExchangeAsync(connection!, prompt, new Relay(Relayed), stopping);
                calls++;
                batchCalls++;
                usage = usage.Plus(exchange.Usage);
                model ??= exchange.Model ?? prepared.Settings.Settings.Model;
                if (!exchange.Succeeded)
                {
                    if (exchange.Failure != AssistantFailures.Truncated)
                        return Step.Stop(exchange.Failure ?? AssistantFailures.Other, ProviderMessages.Relayed(exchange.Detail, connection!.Secret));
                    if (items.Count == 1 || BatchSpent)
                        return new Step([.. items.Select(item => new BatchFault(item, BatchFaults.Truncated))]);
                    cancellationToken.ThrowIfCancellationRequested();
                    return await HalvesAsync(items, retries);
                }
                reply = AssistantReplyReader.Read(exchange.Text, out reason);
                if (reply is not null && reply.Form != AssistantForm.Translations)
                {
                    (failure, reason, reply) = (AssistantFailures.FormRefused, Codes.Of(reply.Form), null);
                    continue;
                }
                failure = AssistantFailures.InvalidReply;
            }
            if (reply is null)
                return Step.Stop(failure, reason);
            var check = AssistantTranslationReplies.Check(items, reply.Translations ?? []);
            await WriteAsync(check.Right);
            return new Step(check.Faults);
        }

        /// <summary>A batch whose reply was truncated, asked in two halves; a failure of the first stops before the second.</summary>
        private async Task<Step> HalvesAsync(IReadOnlyList<BatchItem> items, IReadOnlyDictionary<string, string> retries)
        {
            var half = items.Count / 2;
            var first = await AskAsync([.. items.Take(half)], retries);
            if (first.Failure is not null)
                return first;
            cancellationToken.ThrowIfCancellationRequested();
            if (BatchSpent)
                return new Step([.. first.Faults, .. items.Skip(half).Select(item => new BatchFault(item, BatchFaults.Truncated))]);
            var second = await AskAsync([.. items.Skip(half)], retries);
            return second.Failure is not null ? second : new Step([.. first.Faults, .. second.Faults]);
        }

        /// <summary>
        /// The right translations written in one unit of work: a whole text as it is; the parts of a long text kept until
        /// they are all there, then put together, checked again against the bound of the field, and written.
        /// </summary>
        private async Task WriteAsync(IReadOnlyList<CheckedTranslation> right)
        {
            var writes = new List<BatchWrite>();
            foreach (var entry in right)
            {
                var item = entry.Item;
                if (item.Parts == 1)
                {
                    writes.Add(WriteOf(item, entry.Text));
                    continue;
                }
                if (failedTexts.Contains(item.TextKey))
                    continue;
                if (!parts.TryGetValue(item.TextKey, out var pieces))
                    parts[item.TextKey] = pieces = new string?[item.Parts];
                pieces[item.Part - 1] = item.Before + entry.Text;
                if (pieces.Any(piece => piece is null))
                    continue;
                parts.Remove(item.TextKey);
                if (AssistantTranslationReplies.ReasonOf(item with { PartMax = null }, string.Concat(pieces), out var whole) is { } reason)
                    Fail(item, reason);
                else
                    writes.Add(WriteOf(item, whole!));
            }
            if (writes.Count == 0)
                return;
            Report(Phases.Saving);
            // Written whatever the person does meanwhile: a reply received is kept; the run stops before the next exchange.
            var outcomes = await owner.WriteAsync(prepared.MapId, prepared.Language, prepared.Scope, writes, CancellationToken.None);
            var saved = new List<string>();
            for (var index = 0; index < writes.Count; index++)
            {
                if (Count(writes[index], outcomes[index]))
                    saved.Add(AssistantTranslationBatching.DoneKeyOf(writes[index].Type, writes[index].Id, writes[index].Field, writes[index].Original));
            }
            done += writes.Count;
            // Kept by the host too: the page that stopped the run never reads this line (review L).
            prepared.Lease?.Saved(saved);
            Report(Phases.Sending, saved);
        }

        /// <summary>
        /// What became of one translation written; a term of the frame takes it for the batches after. True when the
        /// translation is saved as the assistant gave it (written, or so already): a resume leaves it out.
        /// </summary>
        private bool Count(BatchWrite write, string outcome)
        {
            switch (outcome)
            {
                case BatchWriteOutcomes.Written:
                    written++;
                    break;
                case BatchWriteOutcomes.Unchanged:
                    unchanged++;
                    break;
                case BatchWriteOutcomes.Kept:
                    kept++;
                    return false;
                default:
                    changed++;
                    return false;
            }
            var index = terms.FindIndex(term => term.Type == write.Type && term.Id == write.Id && term.Field == write.Field);
            if (index >= 0)
                terms[index] = terms[index] with { Translation = write.Text };
            return true;
        }

        /// <summary>A text failed for good: in the account with its link, once, whatever its parts.</summary>
        private void Fail(BatchItem item, string reason)
        {
            if (item.Parts > 1 && !failedTexts.Add(item.TextKey))
                return;
            parts.Remove(item.TextKey);
            failed.Add(FaultView(item, reason));
            done++;
        }

        private void Relayed(AssistantProgress value) => Report(value.Phase switch
        {
            AssistantPhase.Thinking => Phases.Thinking,
            AssistantPhase.Writing => Phases.Writing,
            AssistantPhase.Correcting => Phases.Correcting,
            _ => Phases.Sending,
        });

        private void Report(string phase, IReadOnlyList<string>? saved = null) =>
            progress.Report(new TranslationRunProgress(phase, batch, batches.Count, done, prepared.Read.Texts.Asked.Count, written, kept, failed.Count)
            {
                Saved = saved,
            });

        private AssistantCostView? Cost()
        {
            if (!prepared.ShowsCost || model is null)
                return null;
            var dollars = prepared.Settings.Settings.Connector is AssistantConnector.Anthropic or AssistantConnector.Bedrock ? AssistantPrices.Estimate(model, usage) : null;
            return new AssistantCostView(model, usage.InputTokens, usage.CacheReadTokens, usage.CacheWriteTokens, usage.OutputTokens, dollars);
        }
    }
}
