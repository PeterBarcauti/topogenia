// AssistantTranslationsTests.Runs.cs
// The runs by a model of a project held by the host one at a time, whatever their language (lot 13, review L, revised by the independent review of the rights, M-DD-3): a resume while the provider still holds the batch under way at the stop is refused and that batch asked once, a resume under auto after it asks none of its texts again though the page never read them, a second language refused until the first run is over, the texts kept for a resume; and a step deleted during a run (review 662).

using Topogenia.Application.Assistant;
using Topogenia.Application.Tests.Support;
using Topogenia.Domain.Errors;
using Topogenia.Domain.Model;
using Topogenia.Domain.Translations;
using Topogenia.Domain.Values;

namespace Topogenia.Application.Tests.Assistant;

public sealed partial class AssistantTranslationsTests
{
    /// <summary>The texts sent by a model, in the order of its exchanges.</summary>
    private static List<string> SentTo(BatchTranslator model) => [.. model.Prompts.SelectMany(prompt => prompt.TranslationBatch!.Entries).Select(entry => entry.Text)];

    [Fact]
    public async Task A_resume_while_the_provider_still_holds_the_batch_under_way_at_the_stop_is_refused_and_that_batch_is_asked_once()
    {
        var project = new TranslationProject(120);
        var root = project.Project.RootMapId;
        var asked = await AskedAsync(project, "en");
        var model = new BatchTranslator { HoldAt = 1 };
        var translations = project.Translations(model);
        var prepared = await translations.PrepareAsync(root, new TranslationAsk("en", null), Token);
        using var stop = new CancellationTokenSource();
        var told = new Told();
        var first = translations.RunAsync(prepared, told, stop.Token);
        await model.Held.Task.WaitAsync(TimeSpan.FromSeconds(30), Token);

        // The person stops while the provider holds the first batch, and resumes at once: no second run leaves (review L).
        var seen = SavedBy(told);
        await stop.CancelAsync();
        var refusal = await Assert.ThrowsAsync<DomainException>(() => project.Translations(model).PrepareAsync(root, new TranslationAsk("en", null, seen), Token));
        Assert.Equal((AssistantErrors.TranslationUnderWay, RefusalKind.Conflict), (refusal.Code, refusal.Kind));
        Assert.True(await project.Runs.UnderWayAsync(project.Project.ProjectId, Token));
        Assert.Single(model.Prompts);

        model.Release.SetResult();
        await Assert.ThrowsAnyAsync<OperationCanceledException>(() => first);

        // The batch under way ended and was written, no other left; the run over, the resume asks only the other texts.
        Assert.Single(model.Prompts);
        Assert.False(await project.Runs.UnderWayAsync(project.Project.ProjectId, Token));
        var sent = SentTo(model);
        var batch = sent.ToHashSet(StringComparer.Ordinal);
        Assert.All(asked.Where(text => batch.Contains(text.Original)), text => Assert.NotNull(TranslationOf(project, text, "en")));
        var second = new BatchTranslator();
        var result = await RunAsync(project.Translations(second), project, "en", done: seen);
        Assert.Null(result.Failure);
        var resumed = SentTo(second);
        Assert.Equal(asked.Count - sent.Count, resumed.Count);
        Assert.DoesNotContain(resumed, batch.Contains);
    }

    [Fact]
    public async Task A_resume_under_auto_once_the_batch_under_way_at_the_stop_is_written_asks_none_of_its_texts_again_though_the_page_never_read_them()
    {
        var project = new TranslationProject(120);
        var root = project.Project.RootMapId;
        await RunAsync(project.Translations(new BatchTranslator()), project, "en");
        var asked = await AskedAsync(project, "en", TranslationScope.Auto);
        var model = new BatchTranslator { HoldAt = 3 };
        var translations = project.Translations(model);
        var prepared = await translations.PrepareAsync(root, new TranslationAsk("en", "auto"), Token);
        using var stop = new CancellationTokenSource();
        var told = new Told();
        var first = translations.RunAsync(prepared, told, stop.Token);
        await model.Held.Task.WaitAsync(TimeSpan.FromSeconds(30), Token);

        // The page leaves the stream as the person stops: it read the texts of the first two batches, never those of the third.
        var seen = SavedBy(told);
        await stop.CancelAsync();
        model.Release.SetResult();
        await Assert.ThrowsAnyAsync<OperationCanceledException>(() => first);
        Assert.False(await project.Runs.UnderWayAsync(project.Project.ProjectId, Token));
        Assert.Equal(3, model.Prompts.Count);
        var sent = SentTo(model);
        var before = sent.ToHashSet(StringComparer.Ordinal);
        Assert.Equal(sent.Count - model.Prompts[2].TranslationBatch!.Entries.Count, seen.Count);
        var second = new BatchTranslator();

        var result = await RunAsync(project.Translations(second), project, "en", "auto", done: seen);

        // The host kept what the run saved: the resume asks the texts after the third batch only, each once.
        Assert.Null(result.Failure);
        var resumed = SentTo(second);
        Assert.Equal(asked.Count - sent.Count, resumed.Count);
        Assert.DoesNotContain(resumed, before.Contains);
    }

    [Fact]
    public async Task A_second_language_of_a_project_waits_for_the_run_under_way_and_each_run_holds_only_its_project()
    {
        var project = new TranslationProject(60);
        var root = project.Project.RootMapId;
        var english = new BatchTranslator { HoldAt = 1 };
        var translations = project.Translations(english);
        var prepared = await translations.PrepareAsync(root, new TranslationAsk("en", null), Token);
        var first = translations.RunAsync(prepared, new Told(), Token);
        await english.Held.Task.WaitAsync(TimeSpan.FromSeconds(30), Token);

        // Japanese is refused while the provider holds the first batch of English (M-DD-3), nothing sent for it.
        var second = new BatchTranslator();
        var refusal = await Assert.ThrowsAsync<DomainException>(() => project.Translations(second).PrepareAsync(root, new TranslationAsk("ja", null), Token));
        Assert.Equal((AssistantErrors.TranslationUnderWay, RefusalKind.Conflict), (refusal.Code, refusal.Kind));
        Assert.Empty(second.Prompts);
        english.Release.SetResult();
        Assert.Null((await first).Failure);
        Assert.Empty(await AskedAsync(project, "en"));
        // The first run over, Japanese runs to its end.
        Assert.Null((await RunAsync(project.Translations(second), project, "ja")).Failure);
        Assert.Empty(await AskedAsync(project, "ja"));
        // Another project apart; the same project once at a time, whatever the language; the question tells the run of the project.
        var runs = new AssistantTranslationRuns { Hold = TimeSpan.Zero };
        Guid one = Guid.NewGuid(), two = Guid.NewGuid();
        using var held = runs.Enter(one, "en");
        Assert.NotNull(held);
        Assert.Null(runs.Enter(one, "en"));
        Assert.Null(runs.Enter(one, "ja"));
        using var otherProject = runs.Enter(two, "en");
        Assert.NotNull(otherProject);
        Assert.True(await runs.UnderWayAsync(one, Token));
        Assert.False(await runs.UnderWayAsync(Guid.NewGuid(), Token));
        held.End();
        Assert.False(await runs.UnderWayAsync(one, Token));
        using var otherLanguage = runs.Enter(one, "ja");
        Assert.NotNull(otherLanguage);
    }

    [Fact]
    public void A_run_keeps_the_texts_it_saved_for_the_next_resume_and_a_run_given_up_before_it_began_keeps_those_of_the_last()
    {
        var runs = new AssistantTranslationRuns();
        var project = Guid.NewGuid();
        var first = runs.Enter(project, "en")!;
        first.Begin();
        first.Saved(["step|a|label|1"]);
        first.End();
        // A run refused by its checks, given up before it began: the texts of the last run wait for the next.
        var refused = runs.Enter(project, "en")!;
        Assert.Equal(["step|a|label|1"], refused.Left.Order(StringComparer.Ordinal));
        refused.Dispose();
        var resumed = runs.Enter(project, "en")!;
        Assert.Equal(["step|a|label|1"], resumed.Left.Order(StringComparer.Ordinal));
        // A resume gives them on with its own; a new translation, not a resume, keeps only its own.
        resumed.Resumes();
        resumed.Begin();
        resumed.Saved(["step|b|label|2"]);
        resumed.End();
        var fresh = runs.Enter(project, "en")!;
        Assert.Equal(["step|a|label|1", "step|b|label|2"], fresh.Left.Order(StringComparer.Ordinal));
        fresh.Begin();
        fresh.Saved(["step|c|label|3"]);
        fresh.End();
        Assert.Equal(["step|c|label|3"], runs.Enter(project, "en")!.Left.Order(StringComparer.Ordinal));
    }

    [Fact]
    public async Task A_step_deleted_during_the_run_writes_nothing_for_its_texts_which_are_counted_as_left_aside_and_never_asked_again()
    {
        var project = new TranslationProject(6);
        var database = project.Project.Database;
        var translations = project.Translations(new BatchTranslator());
        var prepared = await translations.PrepareAsync(project.Project.RootMapId, new TranslationAsk("en", null), Token);
        var gone = project.Steps[3];
        database.Add(database.Get<Step>(Step.KeyOf(gone)) with { DeletedAt = TestProject.Now, DeletionBatchId = project.Project.NextId() });

        var result = await translations.RunAsync(prepared, new Told(), Token);

        // Its label and the texts of its sheet are no longer live: each left aside, as a text changed (review 662, § 3).
        Assert.Null(result.Failure);
        Assert.InRange(result.Changed, 1, int.MaxValue);
        Assert.False(project.TranslationsInto("en").ContainsKey((TranslationObject.Step, gone, TranslationField.Label)));
        // Nor for its sheet, live only while its step is.
        Assert.DoesNotContain(project.TranslationsInto("en").Keys, key => key.Item2 == project.Sheets[3]);
        Assert.DoesNotContain(await AskedAsync(project, "en"), text => text.Id == gone);
    }

    [Fact]
    public async Task An_actor_that_bears_the_name_of_its_lane_is_not_asked_and_every_other_text_of_a_sheet_is_written_through_the_catalogue()
    {
        var project = new TranslationProject(4);
        var database = project.Project.Database;
        var follower = database.All<StepSheet>().Single(sheet => sheet.Id == project.Sheets[0]);
        database.Add(follower with { Actor = "Acheteur" });
        var actor = Codes.Of(TranslationField.Actor);

        var asked = await AskedAsync(project, "en");
        var result = await RunAsync(project.Translations(new BatchTranslator()), project, "en");

        // The actor follows the translation of its lane (13.12): it is no text of its own; the actor of another sheet is one.
        Assert.DoesNotContain(asked, text => text.Id == follower.Id && text.Field == actor);
        Assert.Contains(asked, text => text.Id == project.Sheets[1] && text.Field == actor);
        Assert.Contains(asked, text => text.Id == follower.Id && text.Field == Codes.Of(TranslationField.Purpose));
        // Nothing is written beside the catalogue of the core any more: every text asked is found by it and written.
        Assert.Null(result.Failure);
        Assert.Equal((asked.Count, asked.Count, 0, 0), (result.Texts, result.Written, result.Changed, result.Failed.Count));
        var written = project.TranslationsInto("en");
        Assert.Equal(BatchTranslator.Translated("en", follower.Purpose!), written[(TranslationObject.Sheet, follower.Id, TranslationField.Purpose)].Text);
        Assert.All(project.Operations, operation => Assert.True(written.ContainsKey((TranslationObject.Operation, operation, TranslationField.Text))));
        Assert.All(project.Notes, note => Assert.True(written.ContainsKey((TranslationObject.Note, note, TranslationField.Text))));
        Assert.All(project.PainPoints, point => Assert.True(written.ContainsKey((TranslationObject.PainPoint, point, TranslationField.Action))));
    }
}
