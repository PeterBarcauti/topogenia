// AssistantTranslationWrites.cs
// The translations of one batch written at once in their own unit of work (lot 13, cadrage 6.1): each against the original it was translated from, never over a translation typed by hand that the scope protects, the texts of the core by the import of the domain, the comments of presentation beside the core with the source of the assistant.

using Topogenia.Application.Authorization;
using Topogenia.Application.Commands;
using Topogenia.Application.Ports;
using Topogenia.Application.Presentation;
using Topogenia.Application.Translations;
using Topogenia.Domain.Translations;
using Topogenia.Domain.Values;
using Topogenia.Domain.Workspace;

namespace Topogenia.Application.Assistant;

/// <summary>A translation to write: what it names (as a row of the workbook), the original it was translated from, its text.</summary>
public sealed record BatchWrite(string Type, Guid Id, string Field, string Original, string Text);

/// <summary>What became of a translation of a batch (data the run counts).</summary>
public static class BatchWriteOutcomes
{
    /// <summary>Written, or written so already.</summary>
    public const string Written = "written";

    public const string Unchanged = "unchanged";

    /// <summary>A translation typed by hand the scope protects is there: it stays.</summary>
    public const string Kept = "kept";

    /// <summary>The original changed since it was sent, or its object is gone: nothing written, the next translation asks it again.</summary>
    public const string Changed = "changed";
}

/// <summary>
/// `POST /api/maps/{id}/assistant/translations` and `.../translations/replies` (3.6, lot 13, cadrage 6.1): the right
/// translations of one batch, written in one unit of work as soon as the batch is read, so that a run cut at a batch keeps
/// every batch before it. A text is written only while its original is the one translated; a translation typed by hand
/// stays under `missing`, and under `auto` unless it is marked « to review ». The texts the import of the domain knows
/// (<see cref="TranslationImport"/>, with the maps that follow) go through it; a text of the 3.6 it does not list yet (the
/// catalogue of the core lists the six types of the 3.5 until the convergence of the lot 13) is written by the same rules
/// with <see cref="TranslationRules.WriteAutomatic(ProjectWorkspace, OperationContext, TranslationObject, Guid, TranslationField, string, string)"/>.
/// The comments of presentation are written beside the core with the source of the assistant. Not undoable, like every
/// translation (annex B 2.6-43); it names no map.
/// </summary>
[RequiresRole(MemberRole.Facilitator)]
public sealed class WriteTranslationBatchCommand(Guid mapId, string language, TranslationScope scope, IReadOnlyList<BatchWrite> writes, LanguageSettings languages)
    : ProjectCommand<IReadOnlyList<string>>(AccessTarget.Map(mapId))
{
    private IReadOnlyList<PresentationComment> stepLines = [];
    private IReadOnlyList<FlowPresentationComment> flowLines = [];
    private IReadOnlyList<CommentWrite> stepWrites = [];
    private IReadOnlyList<FlowCommentWrite> flowWrites = [];

    public override WorkspaceContent Content => WorkspaceContent.Sheets | WorkspaceContent.Documents | WorkspaceContent.Translations;

    public override Guid? MapOf(ProjectWorkspace workspace) => null;

    public override async Task ReadBesideAsync(ProjectWorkspace workspace, BesidePorts beside, CancellationToken cancellationToken)
    {
        ArgumentNullException.ThrowIfNull(beside);
        (stepWrites, flowWrites) = ([], []);
        var steps = writes.Where(write => write.Type == PresentationCommentRules.ObjectType).Select(write => write.Id).Distinct().ToList();
        var flows = writes.Where(write => write.Type == FlowPresentationCommentRules.ObjectType).Select(write => write.Id).Distinct().ToList();
        stepLines = steps.Count == 0 ? [] : await beside.Comments.OfStepsAsync(steps, cancellationToken);
        flowLines = flows.Count == 0 ? [] : await beside.FlowComments.OfFlowsAsync(flows, cancellationToken);
    }

    public override async Task WriteBesideAsync(BesidePorts beside, CancellationToken cancellationToken)
    {
        ArgumentNullException.ThrowIfNull(beside);
        if (stepWrites.Count > 0)
            await beside.Comments.WriteAsync(stepWrites, cancellationToken);
        if (flowWrites.Count > 0)
            await beside.FlowComments.WriteAsync(flowWrites, cancellationToken);
    }

    public override IReadOnlyList<string> Execute(ProjectWorkspace workspace, OperationContext context)
    {
        ArgumentNullException.ThrowIfNull(workspace);
        languages.Require(language, "language");
        var outcomes = new string[writes.Count];
        WriteCore(workspace, context, outcomes);
        WriteComments(workspace, context, outcomes);
        return outcomes;
    }

    /// <summary>
    /// The texts of the core: through the import of the domain, one row each, its line the rank of the write. Every text
    /// of a sheet, of an operation, of a pain point and of a note is listed by the catalogue of the core (13.12): a row
    /// the import does not find changed since it was read. A translation typed by hand said again as it is stays typed by
    /// hand, one « to review » confirmed (<see cref="HandTypedTranslations"/>), as when a workbook brings it back.
    /// </summary>
    private void WriteCore(ProjectWorkspace workspace, OperationContext context, string[] outcomes)
    {
        var core = writes.Select((write, index) => (Write: write, Index: index)).Where(entry => !AssistantTranslationReplies.IsComment(entry.Write.Type)).ToList();
        if (core.Count == 0)
            return;
        var before = core.ToDictionary(entry => entry.Index, entry => Current(workspace, entry.Write));
        var rows = core.Select(entry => new TranslationRow(entry.Index + 1, entry.Write.Type, entry.Write.Id, entry.Write.Original,
            new Dictionary<string, string?>(StringComparer.Ordinal) { [language] = entry.Write.Text }) { Field = entry.Write.Field }).ToList();
        var typed = HandTypedTranslations.Read(workspace, rows);
        var ignored = TranslationImport.Import(workspace, context, scope, rows, languages).Ignored.ToDictionary(row => row.Line - 1, row => row.Reason);
        typed.PutBack(context, languages);
        foreach (var (write, index) in core)
        {
            outcomes[index] = ignored.TryGetValue(index, out var reason)
                ? reason switch
                {
                    IgnoredRowReasons.ManualTranslation => BatchWriteOutcomes.Kept,
                    IgnoredRowReasons.NoTranslation => BatchWriteOutcomes.Unchanged,
                    _ => BatchWriteOutcomes.Changed,
                }
                : Same(before[index], write.Text) ? BatchWriteOutcomes.Unchanged : BatchWriteOutcomes.Written;
        }
    }

    /// <summary>
    /// The comments of presentation, of the steps then of the flows of the project: planned by the rules of a translation by
    /// the assistant (a translation typed by hand kept, an entry whose original changed left aside), written beside the core
    /// with the source of the assistant.
    /// </summary>
    private void WriteComments(ProjectWorkspace workspace, OperationContext context, string[] outcomes)
    {
        var root = workspace.RootMap.Id;
        var steps = Indexed(PresentationCommentRules.ObjectType);
        if (steps.Count > 0)
        {
            var planned = PresentationCommentRules.Planned(workspace, root, stepLines,
                [.. steps.Select(entry => new CommentTranslation(entry.Write.Id, entry.Write.Original, entry.Write.Text))], language);
            stepWrites = PresentationCommentRules.Translated(planned, language, context);
            Count(steps, planned.ToDictionary(plan => plan.Step.Id, plan => plan.Kept), stepWrites.Select(write => write.StepId).ToHashSet(), outcomes);
        }
        var flows = Indexed(FlowPresentationCommentRules.ObjectType);
        if (flows.Count > 0)
        {
            var planned = FlowPresentationCommentRules.Planned(workspace, root, flowLines,
                [.. flows.Select(entry => new FlowCommentTranslation(entry.Write.Id, entry.Write.Original, entry.Write.Text))], language);
            flowWrites = FlowPresentationCommentRules.Translated(planned, language, context);
            Count(flows, planned.ToDictionary(plan => plan.Flow.Id, plan => plan.Kept), flowWrites.Select(write => write.FlowId).ToHashSet(), outcomes);
        }
    }

    private List<(BatchWrite Write, int Index)> Indexed(string type) =>
        [.. writes.Select((write, index) => (Write: write, Index: index)).Where(entry => entry.Write.Type == type)];

    /// <summary>What became of each comment: left aside (its original changed), kept, written, or written so already.</summary>
    private static void Count(List<(BatchWrite Write, int Index)> entries, Dictionary<Guid, bool> planned, HashSet<Guid> written, string[] outcomes)
    {
        foreach (var (write, index) in entries)
        {
            outcomes[index] = !planned.TryGetValue(write.Id, out var kept) ? BatchWriteOutcomes.Changed
                : kept ? BatchWriteOutcomes.Kept
                : written.Contains(write.Id) ? BatchWriteOutcomes.Written : BatchWriteOutcomes.Unchanged;
        }
    }

    /// <summary>The automatic translation into the language a write would replace, if any (a translation typed by hand never reads as the same).</summary>
    private string? Current(ProjectWorkspace workspace, BatchWrite write) =>
        Codes.TryParse<TranslationObject>(write.Type, out var type) && Codes.TryParse<TranslationField>(write.Field, out var field) && TranslationRules.Translates(type, field)
            && TranslationRules.Of(workspace, type, write.Id, field).GetValueOrDefault(language) is { Source: TranslationSource.Auto } current
            ? current.Text
            : null;

    private static bool Same(string? before, string text) => before is not null && string.Equals(before.Trim(), text.Trim(), StringComparison.Ordinal);
}
