// TranslationRunBudgetTests.cs
// The budget of a run by a model of a translation by batches (3.6, lot 13, independent review of the rights, M-DD-3): the exchanges of a batch that keeps failing, those of the run and its time, each end told, what was written kept, the resume asking the rest.

using Topogenia.Application.Assistant;
using Topogenia.Application.Ports;
using Topogenia.Application.Tests.Support;
using Topogenia.Domain.Model;

namespace Topogenia.Application.Tests.Assistant;

public sealed class TranslationRunBudgetTests
{
    private static CancellationToken Token => TestContext.Current.CancellationToken;

    private sealed class Told : IProgress<TranslationRunProgress>
    {
        public List<TranslationRunProgress> Lines { get; } = [];

        public void Report(TranslationRunProgress value) => Lines.Add(value);

        public List<string> Saved => [.. Lines.SelectMany(line => line.Saved ?? [])];
    }

    private static async Task<TranslationRunResult> RunAsync(TranslationProject project, BatchTranslator model, TranslationRunBudget budget, Told? told = null,
        IReadOnlyList<string>? done = null)
    {
        var translations = project.Translations(model, budget: budget);
        var prepared = await translations.PrepareAsync(project.Project.RootMapId, new TranslationAsk("en", null, done), Token);
        return await translations.RunAsync(prepared, told ?? new Told(), Token);
    }

    private static int Written(TranslationProject project) => project.Project.Database.All<Translation>().Count(line => line.Language == "en");

    [Fact]
    public void The_budget_of_the_application_leaves_a_whole_project_its_exchanges_and_a_first_exchange_always_leaves()
    {
        var budget = TranslationRunBudget.Default;

        Assert.Equal((24, 500, TimeSpan.FromHours(2)), (budget.CallsPerBatch, budget.Calls, budget.Time));
        Assert.Null(budget.Spent(499, TimeSpan.FromMinutes(119)));
        Assert.Equal(TranslationRunBudget.RunCalls, budget.Spent(500, TimeSpan.Zero));
        Assert.Equal(TranslationRunBudget.RunTime, budget.Spent(1, TimeSpan.FromHours(2)));
        Assert.Null(budget.Spent(0, TimeSpan.FromHours(3)));
    }

    [Theory]
    [InlineData(3, 7200, TranslationRunBudget.RunCalls, 3)]
    [InlineData(500, 0, TranslationRunBudget.RunTime, 1)]
    public async Task A_run_that_spent_its_budget_ends_in_order_and_the_resume_asks_the_rest(int calls, int seconds, string detail, int sent)
    {
        var project = new TranslationProject(120);
        var (model, told) = (new BatchTranslator(), new Told());

        var result = await RunAsync(project, model, TranslationRunBudget.Default with { Calls = calls, Time = TimeSpan.FromSeconds(seconds) }, told);

        Assert.Equal((AssistantFailures.Limited, detail), (result.Failure, result.Detail));
        Assert.Equal(sent, model.Prompts.Count);
        Assert.True(result.Batches > sent);
        var entries = model.Prompts.Sum(prompt => prompt.TranslationBatch!.Entries.Count);
        Assert.Equal((entries, entries, 0), (result.Written, told.Saved.Count, result.Failed.Count));
        // The project is free again, and the resume asks each of the other texts once.
        var second = new BatchTranslator();
        var resumed = await RunAsync(project, second, TranslationRunBudget.Default, done: told.Saved);
        Assert.Null(resumed.Failure);
        Assert.Equal(result.Texts, result.Written + resumed.Written);
        Assert.Equal(resumed.Texts, second.Prompts.Sum(prompt => prompt.TranslationBatch!.Entries.Count));
    }

    [Fact]
    public async Task A_batch_that_spent_its_exchanges_gives_its_other_texts_to_the_account_and_the_run_goes_on()
    {
        var project = new TranslationProject(120);
        // Every reply of more than one text is cut: a batch halves itself until its texts are alone.
        var model = new BatchTranslator { TruncatedAbove = 1 };

        var result = await RunAsync(project, model, TranslationRunBudget.Default with { CallsPerBatch = 6 });

        Assert.Null(result.Failure);
        Assert.All(model.Prompts.GroupBy(prompt => prompt.TranslationBatch!.Number), batch => Assert.InRange(batch.Count(), 1, 6));
        Assert.Equal(result.Batches, model.Prompts.Select(prompt => prompt.TranslationBatch!.Number).Distinct().Count());
        Assert.NotEqual(0, result.Written);
        Assert.All(result.Failed, fault => Assert.Equal(BatchFaults.Truncated, fault.Reason));
        Assert.Equal(result.Texts, result.Written + result.Failed.Count);
        Assert.Equal(result.Failed.Count, result.Failed.Select(fault => (fault.Type, fault.Id, fault.Field)).Distinct().Count());
    }

    [Fact]
    public async Task A_reply_unreadable_on_the_last_exchange_of_a_batch_stops_nothing_but_that_batch()
    {
        var project = new TranslationProject(120);
        var model = new BatchTranslator();
        model.MalformedAt.Add(1);

        var result = await RunAsync(project, model, TranslationRunBudget.Default with { CallsPerBatch = 1 });

        Assert.Null(result.Failure);
        Assert.Equal(result.Batches, model.Prompts.Count);
        var first = model.Prompts[0].TranslationBatch!.Entries.Count;
        Assert.Equal((first, result.Texts - first), (result.Failed.Count, result.Written));
        Assert.All(result.Failed, fault => Assert.Equal(BatchFaults.Invalid, fault.Reason));
        Assert.NotEqual(0, Written(project));
    }
}
