// AssistantTranslationViews.cs
// What a translation by batches asks and shows (lot 13, cadrage 6.1): the language and the scope asked, the batches planned for the copy and paste, the batch copied with its keys, the reply pasted read and written, the progress and the account of a run by a model; and the reading of the texts of the project for it.

using Topogenia.Application.Authorization;
using Topogenia.Application.Ports;
using Topogenia.Application.Presentation;
using Topogenia.Application.Queries;
using Topogenia.Domain.Translations;
using Topogenia.Domain.Values;
using Topogenia.Domain.Workspace;

namespace Topogenia.Application.Assistant;

/// <summary>
/// A translation by batches asked: the language (a configured one, not the language of origin), the scope (`missing` by
/// default, or `auto`), and, when the same translation is resumed, the texts it saved before it stopped, named as its
/// progress gave them (`saved`): a text saved so, its original unchanged and its translation still the automatic one, is
/// not asked again (review M1: under `auto`, a resume would ask everything). `done` given, even empty, says a resume: the
/// host then adds the texts the last run of the project in the language saved, which the page that left it never read
/// (review L); left out, the translation is a new one.
/// </summary>
public sealed record TranslationAsk(string? Language, string? Scope, IReadOnlyList<string>? Done = null);

/// <summary>
/// What a text of a batch names, as a row of the workbook names it: its key in the whole translation (`TK7Q2M4-0061`, with the mark of the plan), kept from
/// batch to batch and when it is asked again, the code of its type, its object, the code of its field (empty for a comment
/// of presentation).
/// </summary>
public sealed record BatchSubjectView(string Key, string Type, Guid Id, string Field);

/// <summary>A batch planned for the copy and paste: its number, its pass, the texts it names, in their order.</summary>
public sealed record TranslationBatchView(int Number, int Pass, IReadOnlyList<BatchSubjectView> Items);

/// <summary>
/// The batches of a translation planned for the copy and paste, kept by the page: the language and the scope, the texts
/// asked, the translations typed by hand kept, the batches.
/// </summary>
public sealed record TranslationPlanView(string Language, string Scope, int Texts, int Kept, IReadOnlyList<TranslationBatchView> Batches);

/// <summary>
/// A text the page asks in a batch to copy: its key of the plan, the same when it is asked again (a reply of another batch
/// then names no text of this one), what it names, and why it is asked again when an earlier reply gave it wrong
/// (<see cref="BatchFaults"/>).
/// </summary>
public sealed record BatchSubjectAsk(string? Key, string? Type, Guid Id, string? Field, string? Retry = null);

/// <summary>The batch to copy: the language, its number among the batches and their count, the texts it names.</summary>
public sealed record TranslationCopyAsk(string? Language, int Number, int Count, IReadOnlyList<BatchSubjectAsk>? Items);

/// <summary>
/// A text of a batch copied, given back with the reply pasted: its key, what it names, its original as it was sent, the
/// words that place it, and the step and the map it belongs to, which a text at fault opens.
/// </summary>
public sealed record BatchKeyView(string Key, string Type, Guid Id, string Field, string Original, string Context, Guid? StepId, Guid? MapId);

/// <summary>The prompt of a batch to copy into the AI of the person, its texts with their keys, and the number of texts asked that are no longer to translate (gone, or written in the language already).</summary>
public sealed record TranslationCopiedView(string Prompt, IReadOnlyList<BatchKeyView> Items, int Left);

/// <summary>The reply pasted for a batch: the language and the scope of the translation, the texts of the batch as copied, the text pasted.</summary>
public sealed record TranslationPasteAsk(string? Language, string? Scope, IReadOnlyList<BatchKeyView>? Items, string? Reply);

/// <summary>A text whose translation is at fault, or failed when asked again: its key, what it names, why, the words that place it, its step and its map.</summary>
public sealed record BatchFaultView(string Key, string Type, Guid Id, string Field, string Reason, string Context, Guid? StepId, Guid? MapId);

/// <summary>
/// A batch read and written: the reason its reply could not be read (`invalid_reply`, `form_refused`, with a detail;
/// nothing written then), the translations written, written so already, kept (typed by hand), left aside (their
/// original changed), the texts at fault, to ask again, and the translations that named no text of the batch.
/// </summary>
public sealed record TranslationBatchOutcomeView(string? Failure, string? Detail, int Written, int Unchanged, int Kept, int Changed,
    IReadOnlyList<BatchFaultView> Faults, int Unrecognized)
{
    public static TranslationBatchOutcomeView Refused(string failure, string? detail) => new(failure, detail, 0, 0, 0, 0, [], 0);
}

/// <summary>
/// Where a run by a model is (a line of its stream): its phase (`sending` a batch, `thinking`, `writing` its reply,
/// `correcting` a reply that could not be read, `saving`), the batch and their count, the texts done and asked, the
/// translations written, kept, and the texts failed so far.
/// </summary>
public sealed record TranslationRunProgress(string Phase, int Batch, int Batches, int Done, int Texts, int Written, int Kept, int Failed)
{
    /// <summary>
    /// The texts saved by the writing this line follows, each named by its type, its object, its field and a fingerprint of
    /// its original: the page keeps them and gives them back when it resumes the same translation; null on the other lines.
    /// </summary>
    public IReadOnlyList<string>? Saved { get; init; }
}

/// <summary>
/// The account of a run by a model: the failure that stopped it with its detail (none when it went to its end), the
/// batches and the texts asked, the translations written, written so already, kept (typed by hand, those of the plan
/// included), left aside (their original changed during the run), the texts failed each with a link, the cost for the
/// administrator, the time.
/// </summary>
public sealed record TranslationRunResult(string? Failure, string? Detail, int Batches, int Texts, int Written, int Unchanged, int Kept, int Changed,
    IReadOnlyList<BatchFaultView> Failed, AssistantCostView? Cost, int DurationMilliseconds);

/// <summary>
/// Whether a run by a model of the project is still under way in the host (lot 13, review L), in the language asked or in
/// another: a batch at the provider, or its writing not finished, the batch that a stop lets end included. The page offers
/// « Resume », or starts the next language, once it is not; meanwhile the host refuses a second run of the same project,
/// whatever its language (IA_TRADUCTION_EN_COURS).
/// </summary>
public sealed record TranslationRunStateView(bool UnderWay);

/// <summary>What the checks of a translation by batches read of its project, its texts apart: its language of origin and its classification.</summary>
public sealed record TranslationRunProject(Guid ProjectId, string ProjectLanguage, Classification Classification);

/// <summary>
/// The project of a map, for the checks of a translation by batches that need none of its texts: the run by a model held,
/// the question whether one is under way, the reply pasted, whose batch names its texts; the facilitator's, as every
/// translation by the assistant. Only its structure is read, never its sheets nor its translations.
/// </summary>
[RequiresRole(MemberRole.Facilitator)]
public sealed class TranslationRunQuery(Guid mapId) : ProjectQuery<TranslationRunProject>(AccessTarget.Map(mapId))
{
    public override TranslationRunProject Read(ProjectWorkspace workspace, QueryContext context)
    {
        ArgumentNullException.ThrowIfNull(workspace);
        workspace.LiveMap(mapId);
        return new TranslationRunProject(workspace.Project.Id, workspace.Project.SourceLanguage, workspace.Project.Classification);
    }
}

/// <summary>
/// The project read for a translation by batches, with its texts: its classification and its language of origin, the
/// name of its root map, the texts asked (or every text of another language than the one asked, for a batch to copy).
/// </summary>
public sealed record TranslationRead(Guid ProjectId, string ProjectLanguage, Classification Classification, string MapName, BatchTexts Texts);

/// <summary>
/// The texts of a project for a translation by batches into a language (lot 13, cadrage 6.1), the facilitator's as every
/// translation by the assistant: those the scope asks, or every text when no scope is given (the batch to copy, whose
/// texts the page names); the comments of presentation of every step and every flow read beside the workspace. The texts
/// a resumed translation saved before it stopped are left out (<see cref="TranslationAsk.Done"/>).
/// </summary>
[RequiresRole(MemberRole.Facilitator)]
public sealed class TranslationTextsQuery(Guid mapId, string language, TranslationScope? scope, IReadOnlySet<string>? done = null)
    : ProjectQuery<TranslationRead>(AccessTarget.Map(mapId))
{
    private IReadOnlyList<PresentationComment> stepLines = [];
    private IReadOnlyList<FlowPresentationComment> flowLines = [];

    public override WorkspaceContent Content => WorkspaceContent.Sheets | WorkspaceContent.Documents | WorkspaceContent.Translations;

    public override async Task ReadBesideAsync(ProjectWorkspace workspace, BesidePorts beside, CancellationToken cancellationToken)
    {
        ArgumentNullException.ThrowIfNull(workspace);
        ArgumentNullException.ThrowIfNull(beside);
        var root = workspace.RootMap.Id;
        var steps = PresentationCommentRules.TreeSteps(workspace, root);
        var flows = FlowPresentationCommentRules.TreeFlows(workspace, root);
        stepLines = steps.Count == 0 ? [] : await beside.Comments.OfStepsAsync([.. steps.Select(step => step.Id)], cancellationToken);
        flowLines = flows.Count == 0 ? [] : await beside.FlowComments.OfFlowsAsync([.. flows.Select(flow => flow.Id)], cancellationToken);
    }

    public override TranslationRead Read(ProjectWorkspace workspace, QueryContext context)
    {
        ArgumentNullException.ThrowIfNull(workspace);
        workspace.LiveMap(mapId);
        var project = workspace.Project;
        return new TranslationRead(project.Id, project.SourceLanguage, project.Classification, workspace.RootMap.Name,
            AssistantTranslationTexts.Of(workspace, stepLines, flowLines, language, scope, done));
    }
}
