// AssistantTranslationsTests.cs
// The translation of a whole project by batches (lot 13, cadrage 6.1): three hundred steps with their sheets translated into each language, a run stopped then resumed without a duplicate nor a loss, under each scope, a reply wrong or partial refused and asked again, the translations typed by hand and the mark « to review » respected, the copy and paste without a model under the keys of the plan, the reply of another batch or of another plan refused, the progress and the account; no call leaves the machine.

using Topogenia.Application.Assistant;
using Topogenia.Application.Audit;
using Topogenia.Application.Ports;
using Topogenia.Application.Presentation;
using Topogenia.Application.Tests.Support;
using Topogenia.Domain.Errors;
using Topogenia.Domain.Model;
using Topogenia.Domain.Translations;
using Topogenia.Domain.Values;

namespace Topogenia.Application.Tests.Assistant;

public sealed partial class AssistantTranslationsTests
{
    private static CancellationToken Token => TestContext.Current.CancellationToken;

    /// <summary>What a run told of its progress, as it told it.</summary>
    private sealed class Told : IProgress<TranslationRunProgress>
    {
        public List<TranslationRunProgress> Lines { get; } = [];

        public void Report(TranslationRunProgress value) => Lines.Add(value);
    }

    private static async Task<IReadOnlyList<BatchText>> AskedAsync(TranslationProject project, string language, TranslationScope scope = TranslationScope.Missing) =>
        (await project.Project.Queries.RunAsync(new TranslationTextsQuery(project.Project.RootMapId, language, scope), Token)).Texts.Asked;

    /// <summary>The translation of a text into a language, wherever it is kept (a comment of presentation beside the core).</summary>
    private static string? TranslationOf(TranslationProject project, BatchText text, string language)
    {
        var database = project.Project.Database;
        if (text.Type == PresentationCommentRules.ObjectType)
            return database.CommentsOf(text.Id).GetValueOrDefault(language)?.Text;
        if (text.Type == FlowPresentationCommentRules.ObjectType)
            return database.FlowCommentsOf(text.Id).GetValueOrDefault(language)?.Text;
        var key = (Codes.Parse<TranslationObject>(text.Type, "type"), text.Id, Codes.Parse<TranslationField>(text.Field, "field"));
        return project.TranslationsInto(language).GetValueOrDefault(key)?.Text;
    }

    private static async Task<TranslationRunResult> RunAsync(AssistantTranslations translations, TranslationProject project, string language,
        string? scope = null, Told? told = null, CancellationToken? token = null, IReadOnlyList<string>? done = null)
    {
        var prepared = await translations.PrepareAsync(project.Project.RootMapId, new TranslationAsk(language, scope, done), Token);
        return await translations.RunAsync(prepared, told ?? new Told(), token ?? Token);
    }

    /// <summary>The texts a run told it saved, as the page keeps them for a resume.</summary>
    private static List<string> SavedBy(Told told) => [.. told.Lines.SelectMany(line => line.Saved ?? [])];

    [Theory]
    [InlineData("fr", "en")]
    [InlineData("fr", "ja")]
    [InlineData("en", "fr")]
    public async Task A_project_of_three_hundred_steps_with_their_sheets_is_translated_every_text_once_in_two_passes(string origin, string language)
    {
        var project = new TranslationProject(300, origin);
        var model = new BatchTranslator();
        var asked = await AskedAsync(project, language);
        var told = new Told();

        var result = await RunAsync(project.Translations(model), project, language, told: told);

        // Every kind of text: the frame, the sheets, their operations, the pain points, the notes, the comments of steps and of flows.
        Assert.Null(result.Failure);
        Assert.Equal(2 + 1 + 2 + 303 + 19 + 30 + 900 + 600 + 30 + 12 + 10 + 19, asked.Count);
        Assert.Equal((asked.Count, asked.Count, 0), (result.Texts, result.Written, result.Failed.Count));
        Assert.All(asked, text => Assert.Equal(BatchTranslator.Translated(language, text.Original), TranslationOf(project, text, language)));
        Assert.All(project.TranslationsInto(language).Values, translation => Assert.Equal(TranslationSource.Auto, translation.Source));
        Assert.All(project.Project.Database.Comments.Values.Where(line => line.Language == language), line => Assert.Equal(CommentSource.Assistant, line.Source));
        // Each text sent once; the frame before the sheets; every batch within its bounds; never a map, a schema, a history nor a file.
        var entries = model.Prompts.SelectMany(prompt => prompt.TranslationBatch!.Entries).ToList();
        Assert.Equal(asked.Count, entries.Count);
        Assert.Equal(result.Batches, model.Prompts.Count);
        var kinds = entries.Select(entry => entry.Kind).ToList();
        Assert.True(kinds.FindLastIndex(kind => kind is "step_label" or "document_name") < kinds.FindIndex(kind => kind.StartsWith("sheet_", StringComparison.Ordinal)));
        Assert.All(model.Prompts, prompt =>
        {
            Assert.InRange(prompt.TranslationBatch!.Entries.Count, 1, BatchBounds.Model.TextsMax);
            Assert.True(prompt.TranslationBatch.Entries.Count == 1 || prompt.TranslationBatch.Entries.Sum(entry => entry.Text.Length) <= BatchBounds.Model.CharactersMax);
            Assert.Equal((null, null, 0, 0), (prompt.OpenMap, prompt.Schema, prompt.History.Count, prompt.Attachments.Count));
            Assert.Equal([AssistantForm.Translations], prompt.Forms);
            Assert.Equal(language, prompt.Languages!.Target);
        });
        // The terms of the frame, translated in the first pass, go with the sheets of their steps.
        var sheets = model.Prompts.Last().TranslationBatch!;
        Assert.Contains(sheets.Terms, term => term.Kind == "step_label" && term.Target == BatchTranslator.Translated(language, term.Source));
        // The progress counts every text, batch after batch, to the last.
        Assert.Equal(Enumerable.Range(1, result.Batches), told.Lines.Select(line => line.Batch).Where(batch => batch > 0).Distinct());
        Assert.Equal((asked.Count, asked.Count), (told.Lines[^1].Done, told.Lines[^1].Texts));
        // Asked again, nothing is left to translate.
        Assert.Empty(await AskedAsync(project, language));
    }

    [Fact]
    public async Task A_run_stopped_in_the_middle_of_a_batch_ends_that_batch_keeps_the_batches_written_and_the_next_run_resumes_without_duplicate_nor_loss()
    {
        var project = new TranslationProject(120);
        var asked = await AskedAsync(project, "en");
        var first = new BatchTranslator { StopAt = 5 };
        var told = new Told();

        await Assert.ThrowsAnyAsync<OperationCanceledException>(() => RunAsync(project.Translations(first), project, "en", told: told, token: first.Stop.Token));

        // The exchange under way at the stop ends and is written; no other leaves.
        Assert.Equal(5, first.Prompts.Count);
        var written = first.Prompts.SelectMany(prompt => prompt.TranslationBatch!.Entries).Select(entry => entry.Text).ToHashSet(StringComparer.Ordinal);
        Assert.Equal(written.Count, asked.Count(text => TranslationOf(project, text, "en") is not null));
        Assert.Equal(written.Count, SavedBy(told).Count);
        var audit = Assert.Single(project.Project.Database.All<AuditEvent>(), entry => entry.Kind == AuditKinds.AssistantExchanged);
        Assert.Contains("\"failure\":\"cancelled\"", audit.Details, StringComparison.Ordinal);

        var second = new BatchTranslator();
        var result = await RunAsync(project.Translations(second), project, "en");

        Assert.Null(result.Failure);
        var resumed = second.Prompts.SelectMany(prompt => prompt.TranslationBatch!.Entries).ToList();
        Assert.Equal(asked.Count - written.Count, resumed.Count);
        Assert.DoesNotContain(resumed, entry => written.Contains(entry.Text));
        Assert.All(asked, text => Assert.Equal(BatchTranslator.Translated("en", text.Original), TranslationOf(project, text, "en")));
    }

    [Fact]
    public async Task The_application_that_quits_cuts_the_exchange_under_way_at_once_and_keeps_the_batches_written()
    {
        var project = new TranslationProject(60);
        var model = new BatchTranslator { QuitAt = 2 };
        var translations = project.Translations(model);
        var prepared = await translations.PrepareAsync(project.Project.RootMapId, new TranslationAsk("en", null), Token);

        await Assert.ThrowsAnyAsync<OperationCanceledException>(() => translations.RunAsync(prepared, new Told(), Token, model.Quit.Token));

        // The exchange cut is not waited for nor written; the batch before it stays; the audit tells the stop.
        Assert.Equal(2, model.Prompts.Count);
        var first = model.Prompts[0].TranslationBatch!.Entries.Select(entry => entry.Text).ToHashSet(StringComparer.Ordinal);
        var asked = await AskedAsync(project, "en");
        Assert.DoesNotContain(asked, text => first.Contains(text.Original));
        Assert.Contains(asked, text => model.Prompts[1].TranslationBatch!.Entries.Any(entry => entry.Text == text.Original));
        var audit = Assert.Single(project.Project.Database.All<AuditEvent>(), entry => entry.Kind == AuditKinds.AssistantExchanged);
        Assert.Contains("\"failure\":\"cancelled\"", audit.Details, StringComparison.Ordinal);
    }

    [Fact]
    public async Task A_run_under_auto_stopped_at_batch_31_resumes_at_batch_32_asking_again_only_a_text_changed_meanwhile()
    {
        var project = new TranslationProject(300);
        await RunAsync(project.Translations(new BatchTranslator()), project, "en");
        var asked = await AskedAsync(project, "en", TranslationScope.Auto);
        var first = new BatchTranslator { StopAt = 31 };
        var told = new Told();

        await Assert.ThrowsAnyAsync<OperationCanceledException>(() =>
            RunAsync(project.Translations(first), project, "en", "auto", told, first.Stop.Token));

        Assert.InRange(told.Lines[^1].Batches, 45, 60);
        Assert.Equal(31, first.Prompts.Count);
        var before = first.Prompts.SelectMany(prompt => prompt.TranslationBatch!.Entries).Select(entry => entry.Text).ToList();
        var saved = SavedBy(told);
        Assert.Equal(before.Count, saved.Count);
        // Meanwhile a text of the third batch changes, its automatic translation left as it was: it is asked again.
        var changed = asked.First(text => text.Type == "step" && first.Prompts[2].TranslationBatch!.Entries.Any(entry => entry.Text == text.Original));
        var database = project.Project.Database;
        database.Add(database.Get<Step>(Step.KeyOf(changed.Id)) with { Label = "Contrôler la commande reprise" });
        var second = new BatchTranslator();

        var result = await RunAsync(project.Translations(second), project, "en", "auto", done: saved);

        Assert.Null(result.Failure);
        var resumed = second.Prompts.SelectMany(prompt => prompt.TranslationBatch!.Entries).Select(entry => entry.Text).ToList();
        Assert.Equal(asked.Count - before.Count + 1, resumed.Count);
        Assert.Contains("Contrôler la commande reprise", resumed);
        Assert.DoesNotContain(resumed, before.Contains);
        Assert.Equal("[en] Contrôler la commande reprise", project.TranslationsInto("en")[(TranslationObject.Step, changed.Id, TranslationField.Label)].Text);
        // Without what it saved, the same scope asks everything again; a name malformed or too many names: refused.
        Assert.Equal(asked.Count, (await AskedAsync(project, "en", TranslationScope.Auto)).Count);
        var refusal = await Assert.ThrowsAsync<DomainException>(() => RunAsync(project.Translations(new BatchTranslator()), project, "en", "auto", done: [""]));
        Assert.Equal((ErrorCodes.InvalidValue, "done"), (refusal.Code, refusal.Details["field"]));
    }

    [Fact]
    public async Task A_reply_that_cannot_be_read_is_asked_again_once_and_a_second_stops_the_run_keeping_the_batches_written()
    {
        var project = new TranslationProject(60);
        var asked = await AskedAsync(project, "ja");
        var once = new BatchTranslator();
        once.MalformedAt.Add(2);
        once.OtherFormAt.Add(4);

        var replayed = await RunAsync(project.Translations(once), project, "ja");

        Assert.Null(replayed.Failure);
        Assert.Equal(replayed.Batches + 2, once.Prompts.Count);
        Assert.Equal(once.Prompts[1].TranslationBatch!.Entries, once.Prompts[2].TranslationBatch!.Entries);
        Assert.All(asked, text => Assert.NotNull(TranslationOf(project, text, "ja")));

        var other = new TranslationProject(60);
        var twice = new BatchTranslator();
        twice.MalformedAt.UnionWith([3, 4]);

        var stopped = await RunAsync(other.Translations(twice), other, "ja");

        Assert.Equal((AssistantFailures.InvalidReply, 4), (stopped.Failure, twice.Prompts.Count));
        var kept = twice.Prompts.Take(2).Sum(prompt => prompt.TranslationBatch!.Entries.Count);
        Assert.Equal(kept, stopped.Written);
        Assert.Equal(asked.Count - kept, (await AskedAsync(other, "ja")).Count);
    }

    [Fact]
    public async Task A_partial_reply_asks_the_missing_texts_again_together_a_wrong_text_alone_with_its_reason_and_never_cuts_one()
    {
        var project = new TranslationProject(12);
        var model = new BatchTranslator();
        model.Dropped.UnionWith(["Vérifier la commande 5", "Vérifier la commande 6"]);
        model.Wrong["Vérifier la commande 1"] = new(["<b>Check</b> order 1"]);
        model.Wrong["Vérifier la commande 2"] = new([new string('x', 151)]);
        model.Wrong["Vérifier la commande 3"] = new(["", "  "]);
        var told = new Told();

        var result = await RunAsync(project.Translations(model), project, "en", told: told);

        Assert.Null(result.Failure);
        // The batch, then the two texts missing together, then each wrong text alone with why.
        var retries = model.Prompts.Skip(1).Take(4).Select(prompt => prompt.TranslationBatch!.Entries.Select(entry => (entry.Text, entry.Retry)).ToList()).ToList();
        Assert.Equal(["Vérifier la commande 5", "Vérifier la commande 6"], retries[0].Select(entry => entry.Text));
        Assert.All(retries[0], entry => Assert.Contains("no translation", entry.Retry, StringComparison.Ordinal));
        Assert.Contains("tag", Assert.Single(retries[1]).Retry, StringComparison.Ordinal);
        Assert.Contains("150", Assert.Single(retries[2]).Retry, StringComparison.Ordinal);
        Assert.Contains("empty", Assert.Single(retries[3]).Retry, StringComparison.Ordinal);
        // Written right when asked again, never cut; a text wrong twice in the account with what opens it.
        var steps = project.TranslationsInto("en");
        Assert.Equal("[en] Vérifier la commande 2", steps[(TranslationObject.Step, project.Steps[2], TranslationField.Label)].Text);
        Assert.Equal("[en] Vérifier la commande 5", steps[(TranslationObject.Step, project.Steps[5], TranslationField.Label)].Text);
        Assert.False(steps.ContainsKey((TranslationObject.Step, project.Steps[3], TranslationField.Label)));
        var failed = Assert.Single(result.Failed);
        Assert.Equal((project.Steps[3], project.Steps[3], project.Project.RootMapId, BatchFaults.Empty), (failed.Id, failed.StepId, failed.MapId, failed.Reason));
        Assert.Equal(1, told.Lines[^1].Failed);
    }

    [Fact]
    public async Task No_translation_typed_by_hand_is_written_over_the_mark_to_review_is_respected_and_fixes_no_term()
    {
        var project = new TranslationProject(8);
        var database = project.Project.Database;
        var facilitator = project.Project.Facilitator.Id;
        Translation Typed(TranslationObject type, Guid id, TranslationField field, string text, TranslationSource source, bool stale = false) =>
            new(type, id, field, "en", text, source, TestProject.Now, facilitator) { Stale = stale };
        database.Add(Typed(TranslationObject.Step, project.Steps[1], TranslationField.Label, "Typed by hand", TranslationSource.Manual));
        database.Add(Typed(TranslationObject.Step, project.Steps[2], TranslationField.Label, "Typed, to review", TranslationSource.Manual, stale: true));
        database.Add(Typed(TranslationObject.Step, project.Steps[3], TranslationField.Label, "Written by a machine", TranslationSource.Auto));
        database.Add(Typed(TranslationObject.Sheet, project.Sheets[4], TranslationField.Actor, "Buyer by hand", TranslationSource.Manual));
        database.AddComment(new PresentationComment(project.Steps[0], "Said by hand.", "en", CommentSource.Manual, 1, TestProject.Now, facilitator));

        var model = new BatchTranslator();
        var missing = await RunAsync(project.Translations(model), project, "en");

        string Label(int step) => project.TranslationsInto("en")[(TranslationObject.Step, project.Steps[step], TranslationField.Label)].Text;
        Assert.Equal(4, missing.Kept);
        // A translation typed by hand fixes a term for the sheets; one « to review » does not (its original changed).
        var terms = model.Prompts.SelectMany(prompt => prompt.TranslationBatch!.Terms).Select(term => term.Target).ToList();
        Assert.Contains("Typed by hand", terms);
        Assert.DoesNotContain("Typed, to review", terms);
        Assert.Equal(("Typed by hand", "Typed, to review", "Written by a machine"), (Label(1), Label(2), Label(3)));
        Assert.Equal("Buyer by hand", project.TranslationsInto("en")[(TranslationObject.Sheet, project.Sheets[4], TranslationField.Actor)].Text);

        var auto = await RunAsync(project.Translations(new BatchTranslator()), project, "en", "auto");

        // `auto` writes again the automatic translations and the manual ones to review, never another typed by hand.
        Assert.Equal(("Typed by hand", "[en] Vérifier la commande 2", "[en] Vérifier la commande 3"), (Label(1), Label(2), Label(3)));
        var reviewed = project.TranslationsInto("en")[(TranslationObject.Step, project.Steps[2], TranslationField.Label)];
        Assert.Equal((TranslationSource.Auto, false), (reviewed.Source, reviewed.Stale));
        Assert.Equal("Buyer by hand", project.TranslationsInto("en")[(TranslationObject.Sheet, project.Sheets[4], TranslationField.Actor)].Text);
        Assert.Equal("Said by hand.", database.CommentsOf(project.Steps[0])["en"].Text);
        Assert.Equal(3, auto.Kept);
        // `all` would write over them: the assistant refuses it.
        var refusal = await Assert.ThrowsAsync<DomainException>(() => RunAsync(project.Translations(new BatchTranslator()), project, "en", "all"));
        Assert.Equal((ErrorCodes.InvalidValue, "scope"), (refusal.Code, refusal.Details["field"]));
    }

    [Fact]
    public async Task A_translation_typed_or_a_text_changed_during_the_run_is_kept_and_left_aside_for_the_next_run()
    {
        var project = new TranslationProject(6);
        var database = project.Project.Database;
        var translations = project.Translations(new BatchTranslator());
        var prepared = await translations.PrepareAsync(project.Project.RootMapId, new TranslationAsk("en", null), Token);
        database.Add(new Translation(TranslationObject.Step, project.Steps[1], TranslationField.Label, "en", "Typed meanwhile", TranslationSource.Manual,
            TestProject.Now, project.Project.Facilitator.Id));
        database.Add(database.Get<Step>(Step.KeyOf(project.Steps[2])) with { Label = "Contrôler la commande 2" });

        var result = await translations.RunAsync(prepared, new Told(), Token);

        Assert.Equal((1, 1), (result.Kept, result.Changed));
        var english = project.TranslationsInto("en");
        Assert.Equal("Typed meanwhile", english[(TranslationObject.Step, project.Steps[1], TranslationField.Label)].Text);
        Assert.False(english.ContainsKey((TranslationObject.Step, project.Steps[2], TranslationField.Label)));
        Assert.Equal(["Contrôler la commande 2"], (await AskedAsync(project, "en")).Select(text => text.Original));
    }

    [Fact]
    public async Task A_long_text_is_cut_by_paragraphs_and_written_whole_and_a_batch_truncated_is_asked_in_halves()
    {
        var project = new TranslationProject(50);
        var database = project.Project.Database;
        var paragraphs = Enumerable.Range(0, 30).Select(index => $"Paragraphe {index} " + new string('a', 700)).ToList();
        var sheet = database.Get<StepSheet>(StepSheet.KeyOf(project.Sheets[7]));
        database.Add(sheet with { FreeText = string.Join("\n\n", paragraphs) });
        var model = new BatchTranslator { TruncatedAbove = 15 };

        var result = await RunAsync(project.Translations(model), project, "en");

        Assert.Null(result.Failure);
        var written = project.TranslationsInto("en")[(TranslationObject.Sheet, sheet.Id, TranslationField.FreeText)].Text;
        Assert.Equal(string.Join("\n\n", paragraphs.Select(paragraph => "[en] " + paragraph)), written);
        var parts = model.Prompts.Select(prompt => prompt.TranslationBatch!.Entries).Where(entries => entries.Any(entry => entry.Part is not null)).ToList();
        Assert.True(parts.Count >= 4);
        Assert.All(parts, entries => Assert.Single(entries));
        Assert.All(model.Prompts.Where(prompt => prompt.TranslationBatch!.Entries.Count > 15), prompt => Assert.Contains(model.Prompts, later =>
            later.TranslationBatch!.Entries.Count <= 15 && later.TranslationBatch.Entries[0] == prompt.TranslationBatch!.Entries[0]));
        Assert.Empty(await AskedAsync(project, "en"));
    }

    [Fact]
    public async Task A_part_failed_twice_leaves_its_whole_text_unwritten_and_a_provider_failure_stops_the_run()
    {
        var project = new TranslationProject(4);
        var database = project.Project.Database;
        var paragraphs = Enumerable.Range(0, 20).Select(index => $"Paragraphe {index} " + new string('b', 700)).ToList();
        var sheet = database.Get<StepSheet>(StepSheet.KeyOf(project.Sheets[1]));
        database.Add(sheet with { FreeText = string.Join("\n\n", paragraphs) });
        var model = new BatchTranslator { AlwaysTruncated = "Paragraphe 13 " };

        var result = await RunAsync(project.Translations(model), project, "en");

        var failed = Assert.Single(result.Failed);
        Assert.Equal((sheet.Id, BatchFaults.Truncated), (failed.Id, failed.Reason));
        Assert.False(project.TranslationsInto("en").ContainsKey((TranslationObject.Sheet, sheet.Id, TranslationField.FreeText)));

        var other = new TranslationProject(60);
        var refused = new BatchTranslator { FailAt = (2, AssistantFailures.Limited) };
        var stopped = await RunAsync(other.Translations(refused), other, "en");
        Assert.Equal((AssistantFailures.Limited, "provider says no"), (stopped.Failure, stopped.Detail));
        Assert.Equal(refused.Prompts[0].TranslationBatch!.Entries.Count, stopped.Written);
    }

    [Fact]
    public async Task Without_a_model_each_batch_is_copied_and_its_reply_pasted_with_the_same_checks_until_the_project_is_translated()
    {
        var project = new TranslationProject(30);
        var translations = project.Translations(new BatchTranslator(), configured: false);
        var root = project.Project.RootMapId;
        var asked = await AskedAsync(project, "ja");

        var unavailable = await Assert.ThrowsAsync<DomainException>(() => translations.PrepareAsync(root, new TranslationAsk("ja", null), Token));
        Assert.Equal(AssistantErrors.Unavailable, unavailable.Code);
        var plan = await translations.PlanAsync(root, new TranslationAsk("ja", null), Token);
        Assert.Equal((asked.Count, plan.Batches.Sum(batch => batch.Items.Count)), (plan.Texts, asked.Count));
        Assert.All(plan.Batches, batch => Assert.InRange(batch.Items.Count, 1, BatchBounds.CopyPaste.TextsMax));

        // The keys of the plan run on from batch to batch, under the mark of the plan.
        Assert.True(plan.Batches.Count >= 2);
        var mark = plan.Batches[0].Items[0].Key.Substring(1, AssistantTranslationBatching.PlanLength);
        Assert.Equal(AssistantTranslationBatching.KeyOf(plan.Batches[0].Items.Count + 1, mark), plan.Batches[1].Items[0].Key);
        string? first = null;
        foreach (var batch in plan.Batches)
        {
            var copied = await translations.CopyAsync(root, new TranslationCopyAsk("ja", batch.Number, plan.Batches.Count,
                [.. batch.Items.Select(item => new BatchSubjectAsk(item.Key, item.Type, item.Id, item.Field))]), Token);
            Assert.StartsWith("BATCH\n", copied.Prompt, StringComparison.Ordinal);
            Assert.Equal(batch.Items.Select(item => item.Key), copied.Items.Select(item => item.Key));
            var reply = Reply(copied.Items.Skip(batch.Number == 1 ? 1 : 0).Select(item => (item.Key, BatchTranslator.Translated("ja", item.Original))));
            if (batch.Number == 2)
            {
                // The block of the first batch pasted again here: refused, never written on the texts of this one.
                var written = project.TranslationsInto("ja").Count;
                Assert.Equal(AssistantTranslations.OtherBatch, (await Paste(copied, first!)).Failure);
                Assert.Equal(written, project.TranslationsInto("ja").Count);
            }
            first ??= reply;
            if (batch.Number == 1)
            {
                // No reply, or another form: nothing written, the same batch pasted again.
                Assert.Equal(AssistantFailures.InvalidReply, (await Paste(copied, "Voici les traductions.")).Failure);
                Assert.Equal(AssistantFailures.FormRefused, (await Paste(copied, """{"form":"answer","message":"m","cited":[]}""")).Failure);
                Assert.Empty(project.TranslationsInto("ja"));
            }
            var pasted = await Paste(copied, reply);
            Assert.Equal((batch.Number == 1 ? 1 : 0, batch.Items.Count - (batch.Number == 1 ? 1 : 0)), (pasted.Faults.Count, pasted.Written));
            if (batch.Number != 1)
                continue;
            // The text missing, copied again alone with its reason, then pasted.
            var fault = Assert.Single(pasted.Faults);
            var again = await translations.CopyAsync(root, new TranslationCopyAsk("ja", 1, 1, [new BatchSubjectAsk(fault.Key, fault.Type, fault.Id, fault.Field, fault.Reason)]), Token);
            Assert.Contains("no translation", again.Prompt, StringComparison.Ordinal);
            Assert.Equal(fault.Key, Assert.Single(again.Items).Key);
            // The block of the whole batch pasted on the text asked again: its translation lands on it, the others are left aside.
            var whole = await Paste(again, Reply(copied.Items.Select(item => (item.Key, BatchTranslator.Translated("ja", item.Original)))));
            Assert.Equal((1, copied.Items.Count - 1), (whole.Written, whole.Unrecognized));
        }

        Assert.All(asked, text => Assert.Equal(BatchTranslator.Translated("ja", text.Original), TranslationOf(project, text, "ja")));
        Assert.Empty((await translations.PlanAsync(root, new TranslationAsk("ja", null), Token)).Batches);
        // A key missing from a copy: refused.
        var keyless = await Assert.ThrowsAsync<DomainException>(() => translations.CopyAsync(root, new TranslationCopyAsk("ja", 1, 1,
            [new BatchSubjectAsk(null, "step", project.Steps[0], "label")]), Token));
        Assert.Equal((ErrorCodes.InvalidValue, "items"), (keyless.Code, keyless.Details["field"]));

        Task<TranslationBatchOutcomeView> Paste(TranslationCopiedView copied, string text) =>
            translations.PasteAsync(root, new TranslationPasteAsk("ja", null, copied.Items, text), Token);
    }

    /// <summary>The first batch of a plan made now, copied, with the reply the AI of the person would give to it.</summary>
    private static async Task<(TranslationCopiedView Copied, string Reply)> FirstBatchAsync(AssistantTranslations translations, Guid root, string language,
        string? scope = null)
    {
        var plan = await translations.PlanAsync(root, new TranslationAsk(language, scope), Token);
        var copied = await translations.CopyAsync(root, new TranslationCopyAsk(language, 1, plan.Batches.Count,
            [.. plan.Batches[0].Items.Select(item => new BatchSubjectAsk(item.Key, item.Type, item.Id, item.Field))]), Token);
        return (copied, Reply(copied.Items.Select(item => (item.Key, BatchTranslator.Translated(language, item.Original)))));
    }

    [Fact]
    public async Task The_reply_of_a_plan_made_before_a_batch_was_written_is_refused_by_the_plan_made_after_and_only_the_keys_of_a_batch_are_ever_written()
    {
        var project = new TranslationProject(30);
        var translations = project.Translations(new BatchTranslator(), configured: false);
        var root = project.Project.RootMapId;
        Task<TranslationBatchOutcomeView> Paste(TranslationCopiedView copied, string text) =>
            translations.PasteAsync(root, new TranslationPasteAsk("ja", null, copied.Items, text), Token);
        var (before, reply) = await FirstBatchAsync(translations, root, "ja");
        Assert.Equal(before.Items.Count, (await Paste(before, reply)).Written);
        var written = project.TranslationsInto("ja").Count;

        // The dialog opened again: a new plan, of the texts left. The former reply, still in the chat of the person, is pasted on its first batch.
        var (after, _) = await FirstBatchAsync(translations, root, "ja");
        var refused = await Paste(after, reply);

        Assert.Equal(AssistantTranslations.OtherBatch, refused.Failure);
        Assert.Equal(written, project.TranslationsInto("ja").Count);
        // A reply that names two texts of the batch and the whole former batch: the two are written, the others counted and left aside.
        var mixed = Reply(after.Items.Take(2).Select(item => (item.Key, BatchTranslator.Translated("ja", item.Original)))
            .Concat(before.Items.Select(item => (item.Key, "Elsewhere"))));
        var partial = await Paste(after, mixed);
        Assert.Equal((null, 2, before.Items.Count, after.Items.Count - 2), (partial.Failure, partial.Written, partial.Unrecognized, partial.Faults.Count));
        Assert.All(partial.Faults, fault => Assert.Equal(BatchFaults.Missing, fault.Reason));
        Assert.Equal(written + 2, project.TranslationsInto("ja").Count);
        Assert.DoesNotContain(project.TranslationsInto("ja").Values, translation => translation.Text == "Elsewhere");
    }

    [Fact]
    public async Task The_reply_of_the_plan_of_a_language_or_of_a_scope_is_refused_by_the_plan_of_another_of_the_same_project()
    {
        var project = new TranslationProject(30);
        var translations = project.Translations(new BatchTranslator(), configured: false);
        var root = project.Project.RootMapId;
        var (japanese, intoJapanese) = await FirstBatchAsync(translations, root, "ja");
        var (english, intoEnglish) = await FirstBatchAsync(translations, root, "en");
        var (redone, _) = await FirstBatchAsync(translations, root, "en", "auto");

        // The same texts, in the same order: only the language, or the scope, tells the plans apart.
        Assert.Equal(japanese.Items.Select(item => (item.Type, item.Id, item.Field)), english.Items.Select(item => (item.Type, item.Id, item.Field)));
        Assert.Equal(english.Items.Select(item => (item.Type, item.Id, item.Field)), redone.Items.Select(item => (item.Type, item.Id, item.Field)));
        var refused = await translations.PasteAsync(root, new TranslationPasteAsk("en", null, english.Items, intoJapanese), Token);
        Assert.Equal(AssistantTranslations.OtherBatch, refused.Failure);
        Assert.Equal(AssistantTranslations.OtherBatch, (await translations.PasteAsync(root, new TranslationPasteAsk("en", "auto", redone.Items, intoEnglish), Token)).Failure);
        Assert.Empty(project.TranslationsInto("en"));
        Assert.Empty(project.TranslationsInto("ja"));
        // Its own reply is written.
        Assert.Equal(english.Items.Count, (await translations.PasteAsync(root, new TranslationPasteAsk("en", null, english.Items, intoEnglish), Token)).Written);
    }

    [Fact]
    public async Task Two_plans_of_the_same_texts_bear_the_same_keys_marked_by_their_plan_and_the_reply_of_one_is_written_by_the_other()
    {
        var project = new TranslationProject(30);
        var translations = project.Translations(new BatchTranslator(), configured: false);
        var root = project.Project.RootMapId;
        var (first, reply) = await FirstBatchAsync(translations, root, "ja");
        var (second, _) = await FirstBatchAsync(translations, root, "ja");

        // The mark is read from the texts, never drawn: the plan made again (the page read again, « Resume ») keeps its keys.
        Assert.Equal(first.Items.Select(item => item.Key), second.Items.Select(item => item.Key));
        Assert.All(first.Items, item => Assert.Matches("^T[0-9A-HJKMNP-TV-Z]{6}-[0-9]{4}$", item.Key));
        Assert.Single(first.Items.Select(item => item.Key[..8]).Distinct(StringComparer.Ordinal));
        var pasted = await translations.PasteAsync(root, new TranslationPasteAsk("ja", null, second.Items, reply), Token);
        Assert.Equal((null, second.Items.Count, 0, 0), (pasted.Failure, pasted.Written, pasted.Faults.Count, pasted.Unrecognized));
        // A key without the mark of a plan is no key of a copy nor of a paste.
        var bare = second.Items[0] with { Key = "T0001" };
        var refusal = await Assert.ThrowsAsync<DomainException>(() => translations.PasteAsync(root, new TranslationPasteAsk("ja", null, [bare], reply), Token));
        Assert.Equal((ErrorCodes.InvalidValue, "items"), (refusal.Code, refusal.Details["field"]));
        // A run by a model keeps its short keys: its plan and its replies never leave the request.
        var other = new TranslationProject(4);
        var model = new BatchTranslator();
        await RunAsync(other.Translations(model), other, "ja");
        Assert.All(model.Prompts.SelectMany(prompt => prompt.TranslationBatch!.Entries), entry => Assert.Matches("^T[0-9]{4}$", entry.Key));
    }

    private static string Reply(IEnumerable<(string Key, string Text)> entries) =>
        System.Text.Json.JsonSerializer.Serialize(new { form = "translations", message = "", cited = Array.Empty<string>(),
            translations = entries.Select(entry => new { key = entry.Key, text = entry.Text }) });

    [Fact]
    public async Task Only_a_facilitator_translates_into_a_configured_language_other_than_the_origin_of_a_project_whose_classification_is_allowed()
    {
        var project = new TranslationProject(2);
        var translations = project.Translations(new BatchTranslator());
        var root = project.Project.RootMapId;
        BatchKeyView[] items = [new("TK7Q2M4-0001", "step", project.Steps[0], "label", "Vérifier la commande 0", "c", project.Steps[0], root)];
        var reply = Reply([("TK7Q2M4-0001", "Check order 0")]);
        async Task<string> Refused(string? language) =>
            (await Assert.ThrowsAsync<DomainException>(() => translations.PrepareAsync(root, new TranslationAsk(language, null), Token))).Code;
        // The paste checked as the run is (review m4): nothing written when it is refused.
        async Task<string> PasteRefused(string? language) =>
            (await Assert.ThrowsAsync<DomainException>(() => translations.PasteAsync(root, new TranslationPasteAsk(language, null, items, reply), Token))).Code;

        Assert.Equal((ErrorCodes.InvalidValue, ErrorCodes.InvalidValue), (await Refused("fr"), await PasteRefused("fr")));
        Assert.Equal((ErrorCodes.InvalidLanguage, ErrorCodes.InvalidLanguage), (await Refused("de"), await PasteRefused("de")));
        project.Project.ActingAs(project.Project.Contributor);
        Assert.Equal((ErrorCodes.AccessDenied, ErrorCodes.AccessDenied), (await Refused("en"), await PasteRefused("en")));
        project.Project.ActingAs(project.Project.Facilitator);
        project.Project.Database.Add(project.Project.Project with { Classification = Classification.Confidential });
        Assert.Equal((AssistantErrors.ClassificationRefused, AssistantErrors.ClassificationRefused), (await Refused("en"), await PasteRefused("en")));
        Assert.Empty(project.TranslationsInto("en"));
    }

    [Fact]
    public void The_batches_hold_one_pass_within_their_bounds_a_long_text_alone_and_a_very_long_one_in_parts_that_give_it_back()
    {
        BatchText Text(int length, int pass = 1, string? original = null) =>
            new("step", Guid.NewGuid(), "label", "step_label", "c", "fr", original ?? new string('a', length), 30_000, pass);
        var texts = new List<BatchText>();
        texts.AddRange(Enumerable.Range(0, 45).Select(_ => Text(10)));
        texts.Add(Text(4500));
        texts.Add(Text(100, pass: 2));
        texts.AddRange(Enumerable.Range(0, 3).Select(_ => Text(2500, pass: 2)));
        var long_ = string.Join("\n\n", Enumerable.Range(0, 12).Select(index => $"P{index} " + new string('z', 1000)));
        texts.Add(Text(0, 2, long_));

        var batches = AssistantTranslationBatching.Batches(texts, BatchBounds.Model);

        Assert.Equal([40, 5, 1, 3, 1, 1, 1, 1], batches.Select(batch => batch.Items.Count));
        Assert.Equal([1, 1, 1, 2, 2, 2, 2, 2], batches.Select(batch => batch.Pass));
        Assert.Equal(["T0001", "T0041", "T0046", "T0047"], batches.Take(4).Select(batch => batch.Items[0].Key));
        var parts = batches.SelectMany(batch => batch.Items).Where(item => item.Parts > 1).ToList();
        Assert.All(parts, item => Assert.InRange(item.Source.Length, 1, BatchBounds.Model.PartMax));
        // Each part takes its share of the field: put together with their separators, never beyond it (review m5).
        Assert.True(parts.Sum(item => item.Max + item.Before.Length) <= 30_000);
        Assert.All(parts, item => Assert.InRange(item.Max, item.Source.Length, 29_999));
        Assert.Equal([4, 4], AssistantTranslationBatching.SharesOf([("aaaa", string.Empty), ("bbbb", "\n\n")], 10));
        Assert.Equal(long_, string.Concat(parts.Select(item => item.Before + item.Source)));
        Assert.Equal(["T0051.1", "T0051.2", "T0051.3"], parts.Select(item => item.Key));
        Assert.All(parts, item => Assert.Equal("T0051", item.TextKey));
        // The copy and paste never cuts a text: a long one goes whole, alone.
        Assert.Single(AssistantTranslationBatching.Batches([Text(0, 1, long_)], BatchBounds.CopyPaste).Single().Items);
    }

    [Fact]
    public void A_reply_is_checked_entry_by_entry_a_key_twice_with_two_texts_a_tag_a_text_too_long_or_empty_at_fault_an_unknown_key_counted()
    {
        BatchItem Item(string key, int max = 150) => new(key, new BatchText("step", Guid.NewGuid(), "label", "step_label", "c", "fr", "Saisir", max, 1), 1, 1, "Saisir");
        BatchItem[] items = [Item("T1"), Item("T2"), Item("T3"), Item("T4"), Item("T5"), Item("T6"), Item("T7")];
        AssistantKeyedText[] reply =
        [
            new("T1", "  Enter  "), new("T1", "  Enter  "), new("T2", "Enter"), new("T2", "Type"), new("T3", "<i>Enter</i>"), new("T4", new string('e', 151)),
            new("T5", " \n "), new("T9", "Unknown"), new("T7", "Line\u0007"),
        ];

        var check = AssistantTranslationReplies.Check(items, reply);

        Assert.Equal([("T1", "Enter")], check.Right.Select(right => (right.Item.Key, right.Text)));
        Assert.Equal([("T2", BatchFaults.Twice), ("T3", BatchFaults.Markup), ("T4", BatchFaults.TooLong), ("T5", BatchFaults.Empty), ("T6", BatchFaults.Missing),
            ("T7", BatchFaults.Invalid)], check.Faults.Select(fault => (fault.Item.Key, fault.Reason)));
        Assert.Equal(1, check.Unrecognized);
        var read = AssistantReplyReader.Read("""{"form":"translations","message":"","cited":[],"translations":[{"key":"T1","text":"Enter"},{"key":"T2"},{"text":"x"}]}""", out _);
        Assert.Equal([new AssistantKeyedText("T1", "Enter")], read!.Translations);
        Assert.Null(AssistantReplyReader.Read("""{"form":"translations","message":"","cited":[],"translations":[]}""", out var reason));
        Assert.Equal("translations without translation", reason);
    }
}
