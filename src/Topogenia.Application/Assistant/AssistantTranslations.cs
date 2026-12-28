// AssistantTranslations.cs
// A translation of the whole project by the assistant, by batches (lot 13, cadrage 6.1): the checks before anything is sent, the run by a model batch after batch, and the same batches copied into the AI of the person and their replies pasted when no model is configured.

using System.Text.Json;
using Topogenia.Application.Audit;
using Topogenia.Application.Commands;
using Topogenia.Application.Ports;
using Topogenia.Application.Queries;
using Topogenia.Domain.Errors;
using Topogenia.Domain.Translations;
using Topogenia.Domain.Values;

namespace Topogenia.Application.Assistant;

/// <summary>
/// A translation by a model ready to run: its connector and its settings, the project read with its texts, the language
/// and the scope asked, the map of the route, the person and whether they see the cost.
/// </summary>
public sealed record PreparedTranslation(
    IAssistantConnector Connector,
    StoredAssistantSettings Settings,
    TranslationRead Read,
    string Language,
    TranslationScope Scope,
    Guid MapId,
    Guid UserId,
    bool ShowsCost)
{
    /// <summary>
    /// The run of the project, held from the checks to the last writing (review L): no other run of the project leaves
    /// meanwhile, whatever its language; freed at the end of <see cref="AssistantTranslations.RunAsync"/>, or given up by the caller when the
    /// run never starts.
    /// </summary>
    public TranslationRunLease? Lease { get; init; }
}

/// <summary>
/// A translation of the whole project by the assistant, by batches (lot 13, cadrage 6.1), the facilitator's as every
/// translation by the assistant. The texts are listed in two passes (<see cref="AssistantTranslationTexts"/>), cut into
/// batches (<see cref="AssistantTranslationBatching"/>), and each batch asked in the form `translations`, its texts named
/// by opaque keys; each reply is checked entry by entry and its right translations written at once
/// (<see cref="WriteTranslationBatchCommand"/>). With a model the host drives the batches (<see cref="RunAsync"/>); without
/// one the person copies each batch into the AI of their choice and pastes its reply, with the same checks
/// (<see cref="PlanAsync"/>, <see cref="CopyAsync"/>, <see cref="PasteAsync"/>), each text keeping its key of the plan to the
/// end. The context sent never carries an image nor a file. A cut keeps every batch written; the same translation resumed
/// with the texts it saved (<see cref="TranslationAsk.Done"/>) asks only the others, whatever its scope. One run by a model
/// of a project at a time, whatever its language (<see cref="AssistantTranslationRuns"/>, review L and M-DD-3): a batch is
/// never asked twice, and a project never spends more than one budget (<see cref="TranslationRunBudget"/>) at once. The
/// right is checked first on every route, before a word of what was asked is judged (E-DD-4).
/// </summary>
public sealed partial class AssistantTranslations(
    QueryRunner queries,
    CommandRunner commands,
    AssistantPorts ports,
    IAuditStore audit,
    IClock clock,
    ICurrentUser currentUser,
    IAssistantInstructions instructions,
    LanguageSettings languages,
    AssistantTranslationRuns runs,
    TranslationRunBudget budget)
{
    /// <summary>The most texts a batch to copy names, and a reply pasted gives back: those of the largest batch, and a margin.</summary>
    public const int ItemsMax = 200;

    /// <summary>The fixed request of a batch, read by the model with the batch block: the application writes it, never the person.</summary>
    public const string Request = "Translate every entry of the batch into the target language and give the form translations.";

    /// <summary>
    /// The reason a reply pasted is refused when none of its translations names a text of the batch: the reply of another
    /// batch (review M2), or of another plan, whose keys carry another mark (<see cref="AssistantTranslationBatching.PlanOf"/>).
    /// </summary>
    public const string OtherBatch = "other_batch";

    /// <summary>The most texts a resumed translation names as saved, and the longest name (<see cref="AssistantTranslationBatching.DoneKeyOf"/>): beyond, VALEUR_INVALIDE on `done`.</summary>
    public const int DoneMax = 20_000;

    private const int DoneKeyMax = 120;

    /// <summary>The longest words that place a text a page may give back with a reply pasted: beyond, VALEUR_INVALIDE on `items`.</summary>
    private const int ContextMax = 1000;

    /// <summary>
    /// The checks before a run by a model: the person a member who may write the structure (ACCES_REFUSE otherwise), the
    /// language one of the instance, no run of the same project under way, whatever its language (IA_TRADUCTION_EN_COURS,
    /// review L and M-DD-3: its batch at the provider or its writing not finished, the batch a stop lets end included), the
    /// language not the one of origin of the project, the scope `missing` or `auto`, the classification of the project allowed
    /// (IA_CLASSIFICATION_REFUSEE), a model configured (IA_INDISPONIBLE). The run is held from here (<see cref="PreparedTranslation.Lease"/>),
    /// before the texts are read: a run that ends meanwhile has written all it wrote. Reads the texts the scope asks; a resume
    /// (<see cref="TranslationAsk.Done"/> given) leaves out, besides the texts the page names, those the last run of the same
    /// project in the same language saved, which the page that left its stream never read.
    /// </summary>
    public async Task<PreparedTranslation> PrepareAsync(Guid mapId, TranslationAsk ask, CancellationToken cancellationToken)
    {
        ArgumentNullException.ThrowIfNull(ask);
        User();
        var project = await queries.RunAsync(new TranslationRunQuery(mapId), cancellationToken);
        var language = languages.Require(ask.Language, "language");
        var lease = runs.Enter(project.ProjectId, language) ?? throw DomainException.Conflict(AssistantErrors.TranslationUnderWay);
        try
        {
            var resumed = ask.Done is not null && lease.Left.Count > 0;
            var (user, _, scope, stored, read) = await CheckedAsync(mapId, ask, cancellationToken, left: resumed ? lease.Left : null);
            var connector = AssistantConnectors.CallsModel(stored.Settings.Connector) && ports.Of(stored.Settings.Connector) is { } found
                ? found
                : throw new DomainException(AssistantErrors.Unavailable, RefusalKind.Invalid);
            if (resumed)
                lease.Resumes();
            return new PreparedTranslation(connector, stored, read, language, scope, mapId, user.Id, user.IsAdmin) { Lease = lease };
        }
        catch
        {
            lease.Dispose();
            throw;
        }
    }

    /// <summary>
    /// Whether a run by a model of the project of the map is still under way (`GET .../translations/run`), the
    /// facilitator's: whatever the language asked, since the run of any language refuses the next one. The answer waits a
    /// while for its end (<see cref="AssistantTranslationRuns.Hold"/>), so that the page offers « Resume », or starts the
    /// next language, as soon as the batch a stop let end is written.
    /// </summary>
    public async Task<TranslationRunStateView> StateAsync(Guid mapId, string? language, CancellationToken cancellationToken)
    {
        User();
        var project = await queries.RunAsync(new TranslationRunQuery(mapId), cancellationToken);
        languages.Require(language, "language");
        return new TranslationRunStateView(await runs.UnderWayAsync(project.ProjectId, cancellationToken));
    }

    /// <summary>
    /// The batches of a translation to copy and paste, after the same checks as a run by a model (a model need not be
    /// configured). Their keys carry the mark of this plan: the reply of a plan of other texts, of another language or of
    /// another scope names none of them, and is refused when it is pasted (<see cref="OtherBatch"/>).
    /// </summary>
    public async Task<TranslationPlanView> PlanAsync(Guid mapId, TranslationAsk ask, CancellationToken cancellationToken)
    {
        await DemandAsync(mapId, cancellationToken);
        var (_, language, scope, _, read) = await CheckedAsync(mapId, ask, cancellationToken);
        var mark = AssistantTranslationBatching.PlanOf(read.ProjectId, language, Codes.Of(scope), read.Texts.Asked);
        var batches = AssistantTranslationBatching.Batches(read.Texts.Asked, BatchBounds.CopyPaste, mark);
        return new TranslationPlanView(language, Codes.Of(scope), read.Texts.Asked.Count, read.Texts.Kept,
            [.. batches.Select(batch => new TranslationBatchView(batch.Number, batch.Pass,
                [.. batch.Items.Select(item => new BatchSubjectView(item.Key, item.Text.Type, item.Text.Id, item.Text.Field))]))]);
    }

    /// <summary>
    /// The prompt of a batch to copy, its texts read again as they are now (a text gone, or now written in the language
    /// asked, is left out and counted), with the terms the translations written so far fixed: the same instruction, the
    /// same form as a batch sent to a model, each text under its key of the plan, the same when it is asked again (a key
    /// missing, malformed or given twice: VALEUR_INVALIDE on `items`).
    /// </summary>
    public async Task<TranslationCopiedView> CopyAsync(Guid mapId, TranslationCopyAsk ask, CancellationToken cancellationToken)
    {
        ArgumentNullException.ThrowIfNull(ask);
        await DemandAsync(mapId, cancellationToken);
        if (ask.Items is not { Count: > 0 } subjects || subjects.Count > ItemsMax || subjects.Any(subject => !AssistantTranslationBatching.IsPlanKey(subject.Key))
            || subjects.Select(subject => subject.Key).Distinct(StringComparer.Ordinal).Count() != subjects.Count)
            throw DomainException.InvalidValue("items");
        var (_, language, _, _, read) = await CheckedAsync(mapId, new TranslationAsk(ask.Language, null), cancellationToken, everyText: true);
        var texts = read.Texts.Asked.ToDictionary(text => (text.Type, text.Id, text.Field));
        var items = new List<BatchItem>();
        var retries = new Dictionary<string, string>(StringComparer.Ordinal);
        foreach (var subject in subjects)
        {
            if (!texts.TryGetValue((subject.Type ?? string.Empty, subject.Id, subject.Field ?? string.Empty), out var text)
                || items.Any(item => item.Text == text))
                continue;
            var key = subject.Key!;
            items.Add(new BatchItem(key, text, 1, 1, text.Original));
            if (subject.Retry is { } reason)
                retries[key] = BatchFaults.RetryOf(reason, text.Max);
        }
        if (items.Count == 0)
            return new TranslationCopiedView(string.Empty, [], subjects.Count);
        var prompt = PromptOf(read, language, items, retries, Math.Max(1, ask.Number), Math.Max(1, ask.Count), AssistantSettings.Default.MaxOutputTokens);
        return new TranslationCopiedView(instructions.Render(prompt), [.. items.Select(KeyView)], subjects.Count - items.Count);
    }

    /// <summary>
    /// The reply pasted for a batch, after the same checks as the copy (review m4: right, language, scope,
    /// classification), its project read once with its texts, by the writing alone (E-DD-2): read as a reply of a model is (`invalid_reply` when it is no reply, `form_refused` when its form is
    /// another one, `other_batch` when none of its translations names a text of the batch: nothing written then), checked
    /// entry by entry against the texts of the batch as they were copied, its right translations written at once by the
    /// scope given, its texts at fault given back to copy again, a translation that names no text of the batch counted and
    /// left aside. A reply that names some texts of the batch and others elsewhere is not refused whole: the whole reply of
    /// a batch pasted on its one text copied again is the ordinary case. A key of the batch names the text of this plan
    /// and no other (the mark of the plan), so its translation is written; the others never are, and their count is told
    /// on the screen. A text longer than the bound of a reply pasted: TEXTE_TROP_LONG on `reply`; a key or a text named
    /// twice, or a text the assistant never gives to translate (<see cref="ItemOf"/>): VALEUR_INVALIDE on `items`.
    /// </summary>
    public async Task<TranslationBatchOutcomeView> PasteAsync(Guid mapId, TranslationPasteAsk ask, CancellationToken cancellationToken)
    {
        ArgumentNullException.ThrowIfNull(ask);
        User();
        var project = await queries.RunAsync(new TranslationRunQuery(mapId), cancellationToken);
        if (ask.Reply is { Length: > AssistantBounds.PastedMax })
            throw DomainException.Invalid(ErrorCodes.TextTooLong, "reply", AssistantBounds.PastedMax);
        if (ask.Items is not { Count: > 0 } copied || copied.Count > ItemsMax)
            throw DomainException.InvalidValue("items");
        var items = copied.Select(ItemOf).ToList();
        if (items.Select(item => item.Key).Distinct(StringComparer.Ordinal).Count() != items.Count
            || items.Select(item => (item.Text.Type, item.Text.Id, item.Text.Field)).Distinct().Count() != items.Count)
            throw DomainException.InvalidValue("items");
        var (language, scope) = (languages.Require(ask.Language, "language"), AssistantTranslationTexts.ScopeOf(ask.Scope));
        await AllowedAsync(language, project.ProjectLanguage, project.Classification, cancellationToken);
        var reply = AssistantReplyReader.Read(ask.Reply, out var reason);
        if (reply is null)
            return TranslationBatchOutcomeView.Refused(AssistantFailures.InvalidReply, reason);
        if (reply.Form != AssistantForm.Translations)
            return TranslationBatchOutcomeView.Refused(AssistantFailures.FormRefused, Codes.Of(reply.Form));
        var check = AssistantTranslationReplies.Check(items, reply.Translations ?? []);
        if (check.Unrecognized > 0 && check.Faults.Count(fault => fault.Reason == BatchFaults.Missing) == items.Count)
            return TranslationBatchOutcomeView.Refused(OtherBatch, null);
        var writes = check.Right.Select(right => WriteOf(right.Item, right.Text)).ToList();
        var outcomes = writes.Count == 0 ? [] : await WriteAsync(mapId, language, scope, writes, cancellationToken);
        return new TranslationBatchOutcomeView(null, null, Count(outcomes, BatchWriteOutcomes.Written), Count(outcomes, BatchWriteOutcomes.Unchanged),
            Count(outcomes, BatchWriteOutcomes.Kept), Count(outcomes, BatchWriteOutcomes.Changed),
            [.. check.Faults.Select(fault => FaultView(fault.Item, fault.Reason))], check.Unrecognized);
    }

    /// <summary>
    /// The checks common to the run, the plan and the copy, and the texts read (every text of another language for
    /// a copy); a resume leaves out the texts the page names and those the host kept of the last run (<paramref name="left"/>).
    /// </summary>
    private async Task<(CurrentUser User, string Language, TranslationScope Scope, StoredAssistantSettings Stored, TranslationRead Read)> CheckedAsync(
        Guid mapId, TranslationAsk ask, CancellationToken cancellationToken, bool everyText = false, IReadOnlySet<string>? left = null)
    {
        ArgumentNullException.ThrowIfNull(ask);
        var user = User();
        var language = languages.Require(ask.Language, "language");
        var scope = AssistantTranslationTexts.ScopeOf(ask.Scope);
        if (ask.Done is { } saved && (saved.Count > DoneMax || saved.Any(key => key is not { Length: > 0 and <= DoneKeyMax })))
            throw DomainException.InvalidValue("done");
        var done = ask.Done is null ? null : new HashSet<string>(ask.Done, StringComparer.Ordinal);
        if (done is not null && left is not null)
            done.UnionWith(left);
        var read = await queries.RunAsync(new TranslationTextsQuery(mapId, language, everyText ? null : scope, done), cancellationToken);
        return (user, language, scope, await AllowedAsync(language, read.ProjectLanguage, read.Classification, cancellationToken), read);
    }

    /// <summary>The right to translate the project by the assistant, checked before anything of what is asked is judged (E-DD-4); each reading checks it again.</summary>
    private Task DemandAsync(Guid mapId, CancellationToken cancellationToken)
    {
        User();
        return queries.DemandAsync(typeof(TranslationTextsQuery), AccessTarget.Map(mapId), cancellationToken);
    }

    /// <summary>The settings of the assistant, once the language is not the one of origin of the project and its classification is one they allow.</summary>
    private async Task<StoredAssistantSettings> AllowedAsync(string language, string origin, Classification classification, CancellationToken cancellationToken)
    {
        if (language == origin)
            throw DomainException.InvalidValue("language");
        var stored = await ports.Settings.ReadAsync(cancellationToken) ?? new StoredAssistantSettings(AssistantSettings.Default, null);
        if (!stored.Settings.AllowedClassifications.Contains(classification))
            throw new DomainException(AssistantErrors.ClassificationRefused, RefusalKind.Forbidden,
                new Dictionary<string, object?> { ["classification"] = Codes.Of(classification) });
        return stored;
    }

    /// <summary>
    /// The prompt of a batch: the practice translate, the one form `translations`, the batch block alone (no map, no schema,
    /// no history, no file), the language of origin and the language asked, the terms fixed so far and the glossary.
    /// </summary>
    internal AssistantPrompt PromptOf(TranslationRead read, string language, IReadOnlyList<BatchItem> items, IReadOnlyDictionary<string, string> retries,
        int number, int count, int maxOutputTokens, IReadOnlyList<AssistantTerm>? terms = null) =>
        new(AssistantIntent.Translate, AssistantScope.Project, [AssistantForm.Translations], null, AssistantSchemaFormat.None, [], read.MapName, null, [],
            Request, maxOutputTokens)
        {
            Languages = new AssistantLanguages(read.ProjectLanguage, languages.Languages) { Target = language },
            TranslationBatch = new AssistantTranslationBatch(number, count, language, read.Texts.Glossary, terms ?? TermsOf(read.Texts.Terms, items),
                [.. items.Select(item => EntryOf(item, retries.GetValueOrDefault(item.Key)))]),
        };

    /// <summary>
    /// The terms given with a batch: those of the frame already translated into the language, those of the maps and the
    /// steps of its texts first, then the others, sixty at most; a term whose original is long (a description) is left out.
    /// </summary>
    internal static IReadOnlyList<AssistantTerm> TermsOf(IEnumerable<BatchTerm> terms, IReadOnlyList<BatchItem> items)
    {
        var steps = items.Select(item => item.Text.StepId).OfType<Guid>().ToHashSet();
        var maps = items.Select(item => item.Text.MapId).OfType<Guid>().ToHashSet();
        return [.. terms.Where(term => term.Translation is not null && term.Original.Length <= TermMax)
            .OrderBy(term => term.StepId is { } step && steps.Contains(step) ? 0 : term.MapId is { } map && maps.Contains(map) ? 1 : 2)
            .Take(TermsMax).Select(term => new AssistantTerm(term.Kind, term.Original, term.Translation!))];
    }

    private const int TermsMax = 60;

    private const int TermMax = 200;

    private static AssistantBatchEntry EntryOf(BatchItem item, string? retry) =>
        new(item.Key, item.Text.Kind, item.Text.Context, item.Text.Language, item.Max, item.Source, retry)
        {
            Part = item.Parts == 1 ? null : $"{item.Part}/{item.Parts}",
        };

    private static BatchKeyView KeyView(BatchItem item) =>
        new(item.Key, item.Text.Type, item.Text.Id, item.Text.Field, item.Text.Original, item.Text.Context, item.Text.StepId, item.Text.MapId);

    internal static BatchFaultView FaultView(BatchItem item, string reason) =>
        new(item.TextKey, item.Text.Type, item.Text.Id, item.Text.Field, reason, item.Text.Context, item.Text.StepId, item.Text.MapId);

    internal static BatchWrite WriteOf(BatchItem item, string text) => new(item.Text.Type, item.Text.Id, item.Text.Field, item.Text.Original, text);

    /// <summary>
    /// A text of a batch as the page gave it back: its bound read from its type and its field, never from the page; a type
    /// or a field the assistant does not translate (the name of a tool among them), a comment with a field, a key that is
    /// not one of a plan, an original or a place longer than any the host gives, is VALEUR_INVALIDE on `items` (E-DD-1).
    /// </summary>
    private static BatchItem ItemOf(BatchKeyView view)
    {
        int max;
        string kind;
        if (view.Type == Presentation.PresentationCommentRules.ObjectType || view.Type == Presentation.FlowPresentationCommentRules.ObjectType)
        {
            if (!string.IsNullOrEmpty(view.Field))
                throw DomainException.InvalidValue("items");
            max = Presentation.PresentationCommentRules.TextMax;
            kind = view.Type == Presentation.PresentationCommentRules.ObjectType ? AssistantTranslationTexts.StepComment : AssistantTranslationTexts.FlowComment;
        }
        else if (Codes.TryParse<TranslationObject>(view.Type, out var type) && Codes.TryParse<TranslationField>(view.Field, out var field)
            && AssistantTranslationTexts.Translates(type, field))
        {
            max = TranslationRules.MaxLength(type, field);
            kind = AssistantTranslationTexts.KindOf(type, field);
        }
        else
        {
            throw DomainException.InvalidValue("items");
        }
        if (!AssistantTranslationBatching.IsPlanKey(view.Key) || view.Original is { Length: > AssistantTranslationReplies.TextReadMax } || view.Context is { Length: > ContextMax })
            throw DomainException.InvalidValue("items");
        var text = new BatchText(view.Type, view.Id, view.Field ?? string.Empty, kind, view.Context ?? string.Empty, string.Empty, view.Original ?? string.Empty, max, 0)
        {
            StepId = view.StepId, MapId = view.MapId,
        };
        return new BatchItem(view.Key, text, 1, 1, text.Original);
    }

    private static int Count(IReadOnlyList<string> outcomes, string outcome) => outcomes.Count(entry => entry == outcome);

    private CurrentUser User() => currentUser.User ?? throw new DomainException(ErrorCodes.NotAuthenticated, RefusalKind.Forbidden);

    /// <summary>The event of a run in the audit, written alone even when the person stopped it: what was sent, never a text.</summary>
    private async Task AuditAsync(PreparedTranslation prepared, TranslationRunResult result, AssistantUsage usage, int calls)
    {
        var settings = prepared.Settings.Settings;
        var details = JsonSerializer.Serialize(new
        {
            connector = Codes.Of(settings.Connector), model = settings.Model, scope = Codes.Of(AssistantScope.Project), intent = Codes.Of(AssistantIntent.Translate),
            form = Codes.Of(AssistantForm.Translations), succeeded = result.Failure is null, failure = result.Failure, corrected = false,
            duration_ms = result.DurationMilliseconds, input_tokens = usage.InputTokens, cache_read_tokens = usage.CacheReadTokens,
            cache_write_tokens = usage.CacheWriteTokens, output_tokens = usage.OutputTokens, files = 0, file_kinds = Array.Empty<string>(),
            language = prepared.Language, translation_scope = Codes.Of(prepared.Scope), batches = result.Batches, calls, texts = result.Texts,
            written = result.Written, kept = result.Kept, failed = result.Failed.Count,
        });
        await audit.AppendAsync(AuditTrail.OfAssistantExchange(clock.UtcNow, prepared.UserId, prepared.Read.ProjectId, details), CancellationToken.None);
    }
}
