// AssistantTranslationTexts.cs
// The texts a translation by batches asks into one language (lot 13, cadrage 6.1), in two passes: first the frame of the project that fixes the terms (project, maps, lanes, steps, flows, names of documents), then the sheets in reading order (their sections, operations, pain points, notes, comments of presentation); the scope decides which are asked and which typed by hand are kept.

using Topogenia.Application.Presentation;
using Topogenia.Domain.Errors;
using Topogenia.Domain.Model;
using Topogenia.Domain.Translations;
using Topogenia.Domain.Values;
using Topogenia.Domain.Workspace;

namespace Topogenia.Application.Assistant;

/// <summary>
/// A text of a translation by batches: what it names, as a row of the workbook names it (the code of its type, its object,
/// the code of its field, empty for a comment of presentation); its kind for the model; the words that place it; its
/// language of origin and its original; the longest translation it takes; its pass (1, the frame; 2, the sheets); the
/// step and the map it belongs to, which choose the terms given with it.
/// </summary>
public sealed record BatchText(string Type, Guid Id, string Field, string Kind, string Context, string Language, string Original, int Max, int Pass)
{
    public Guid? StepId { get; init; }

    public Guid? MapId { get; init; }
}

/// <summary>
/// A text of the frame whose translation fixes a term (the name of the project, of a map, of a lane, of a document, the
/// label of a step): its object, its kind, its original, its step and its map, and its translation into the language asked
/// when it has one.
/// </summary>
public sealed record BatchTerm(string Type, Guid Id, string Field, string Kind, string Original, Guid? StepId, Guid? MapId, string? Translation);

/// <summary>
/// What a translation into one language asks (lot 13, cadrage 6.1): the texts asked, in their order, the terms of the
/// frame with what they read in the language today, the glossary of the project, and the texts left as they are because
/// a person typed their translation (kept).
/// </summary>
public sealed record BatchTexts(IReadOnlyList<BatchText> Asked, IReadOnlyList<BatchTerm> Terms, string? Glossary, int Kept);

/// <summary>
/// The texts of a project a translation by batches asks into one language (lot 13, cadrage 6.1). The whole project, from
/// its root map down, every level: the frame first (pass 1), whose translations fix the terms, then the sheets of the steps
/// in reading order (pass 2), each step with its sections, its operations by rank, its pain points, its notes, its comment
/// of presentation; then the notes and comments of the flows of its map, and the notes of the map. A text written in the
/// language already (its language of origin) is never asked. With `missing` a text is asked when it has no translation
/// into the language; with `auto` also when its translation is automatic or a translation typed by hand marked « to
/// review » (cadrage 6.2). A translation typed by hand that the scope protects is kept and counted; `all` is refused: the
/// assistant never writes over a translation typed by hand (ADR 081). A resumed translation leaves out the texts it saved
/// before it stopped, named by <see cref="AssistantTranslationBatching.DoneKeyOf"/>, while their original is the same and their translation still the
/// automatic one: never by a date, which a clock set back or standing still would mix with older translations (review M1).
/// </summary>
public static class AssistantTranslationTexts
{
    /// <summary>The kind of a comment of presentation of a step, and of one of a flow, as the model reads it.</summary>
    public const string StepComment = "step_comment";

    public const string FlowComment = "flow_comment";

    /// <summary>The scope of a translation by batches: `missing` when none is given, `auto`; VALEUR_INVALIDE on `scope` for any other.</summary>
    public static TranslationScope ScopeOf(string? scope)
    {
        var read = TranslationCatalog.ParseScope(scope);
        return read == TranslationScope.All ? throw DomainException.InvalidValue("scope") : read;
    }

    /// <summary>
    /// The texts of the project the scope asks into the language, with the terms of the frame, the glossary and the texts
    /// kept; without a scope, every text written in another language, whatever its translations (a batch to copy names its
    /// texts, which the writing checks again).
    /// </summary>
    public static BatchTexts Of(ProjectWorkspace workspace, IReadOnlyList<PresentationComment> stepLines, IReadOnlyList<FlowPresentationComment> flowLines,
        string language, TranslationScope? scope, IReadOnlySet<string>? done = null)
    {
        ArgumentNullException.ThrowIfNull(workspace);
        ArgumentNullException.ThrowIfNull(stepLines);
        ArgumentNullException.ThrowIfNull(flowLines);
        var walk = new Walk(workspace, stepLines, flowLines, language, scope, done ?? new HashSet<string>());
        walk.Frame();
        walk.Sheets();
        return new BatchTexts([.. walk.Asked.Where(text => text.Pass == 1), .. walk.Asked.Where(text => text.Pass == 2)], walk.Terms,
            string.IsNullOrWhiteSpace(workspace.Project.TranslationGlossary) ? null : workspace.Project.TranslationGlossary.Trim(), walk.Kept);
    }

    /// <summary>True for a text the assistant translates: a pair the translations know, but for the name of a tool, which no batch ever lists.</summary>
    public static bool Translates(TranslationObject type, TranslationField field) => type != TranslationObject.Tool && TranslationRules.Translates(type, field);

    /// <summary>The kind of a text of the core for the model: its type, then its field (`step_label`, `sheet_free_text`, `operation_text`).</summary>
    public static string KindOf(TranslationObject type, TranslationField field) => $"{Codes.Of(type)}_{Codes.Of(field)}";

    /// <summary>The walk of the project in reading order, which lists the texts as it meets them.</summary>
    private sealed class Walk(ProjectWorkspace workspace, IReadOnlyList<PresentationComment> stepLines, IReadOnlyList<FlowPresentationComment> flowLines,
        string language, TranslationScope? scope, IReadOnlySet<string> done)
    {
        private readonly ILookup<(TranslationObject, Guid, TranslationField), Translation> translations =
            workspace.All<Translation>().ToLookup(translation => (translation.ObjectType, translation.ObjectId, translation.Field));

        private readonly ILookup<Guid, CommentLine> stepComments = stepLines.ToLookup(line => line.StepId, line => line.AsLine());

        private readonly ILookup<Guid, CommentLine> flowComments = flowLines.ToLookup(line => line.FlowId, line => line.AsLine());

        private readonly IReadOnlyList<Guid> maps = workspace.Subtree(workspace.RootMap.Id);

        public List<BatchText> Asked { get; } = [];

        public List<BatchTerm> Terms { get; } = [];

        public int Kept { get; private set; }

        /// <summary>Pass 1: the project, then map by map its name when it was renamed, its summary, its lanes, its steps, its labelled flows; then the names of the documents, step by step.</summary>
        public void Frame()
        {
            var project = workspace.Project;
            Core(TranslationObject.Project, project.Id, TranslationField.Name, project.Code, 1, null, null, term: true);
            Core(TranslationObject.Project, project.Id, TranslationField.Description, project.Code, 1, null, null);
            foreach (var mapId in maps)
            {
                var map = workspace.LiveMap(mapId);
                var name = map.Name;
                if (map.ParentStepId is { } parent && workspace.Step(parent) is { } detailed && !TranslationRules.BearsText(map, detailed.Label))
                    Core(TranslationObject.Map, mapId, TranslationField.Name, name, 1, null, mapId, term: true);
                if (workspace.SummaryOf(mapId) is not null)
                    Core(TranslationObject.Summary, mapId, TranslationField.Label, name, 1, null, mapId);
                foreach (var lane in workspace.LanesOf(mapId))
                    Core(TranslationObject.Lane, lane.Id, TranslationField.Name, $"{name} / {lane.Code}", 1, null, mapId, term: true);
                var steps = workspace.ReadingOrder(mapId);
                foreach (var step in steps)
                    Core(TranslationObject.Step, step.Id, TranslationField.Label, $"{name} / {step.Code}", 1, step.Id, mapId, term: true);
                foreach (var flow in Flows(mapId).Where(flow => flow.Flow.Label is not null))
                    Core(TranslationObject.Flow, flow.Id, TranslationField.Label, $"{name} / {flow.Source.Code} > {flow.Target.Code}", 1, flow.Source.Id, mapId);
            }
            var documents = workspace.All<Document>().ToLookup(document => document.StepId);
            foreach (var mapId in maps)
            {
                foreach (var step in workspace.ReadingOrder(mapId))
                {
                    foreach (var document in documents[step.Id].OrderBy(document => document.Direction).ThenBy(document => document.Name, StringComparer.Ordinal).ThenBy(document => document.Id))
                        Core(TranslationObject.Document, document.Id, TranslationField.Name, $"{Place(mapId, step)} / {Codes.Of(document.Direction)}", 1, step.Id, mapId, term: true);
                }
            }
        }

        /// <summary>Pass 2: map by map, each step in reading order with its sheet, its operations, its pain points, its notes, its comment; the flows of the map; its notes; the pain points of the project raised on no step.</summary>
        public void Sheets()
        {
            var sheets = workspace.All<StepSheet>().ToDictionary(sheet => sheet.StepId);
            var operations = workspace.All<SheetOperation>().ToLookup(operation => operation.SheetId);
            var points = workspace.All<PainPoint>().ToLookup(point => point.StepId);
            foreach (var mapId in maps)
            {
                foreach (var step in workspace.ReadingOrder(mapId))
                {
                    var place = Place(mapId, step);
                    if (sheets.TryGetValue(step.Id, out var sheet))
                    {
                        // An actor that bears the name of its lane follows the translation of the lane: it is no text of its own (13.12).
                        var follows = TranslationRules.FollowsLane(workspace, sheet);
                        foreach (var field in (TranslationField[])[TranslationField.Actor, TranslationField.Purpose, TranslationField.FreeText])
                        {
                            if (field != TranslationField.Actor || !follows)
                                Core(TranslationObject.Sheet, sheet.Id, field, place, 2, step.Id, mapId);
                        }
                        // An operation without its identifier yet (read from a base before the migration of the lot 13) takes no translation (fil A).
                        foreach (var operation in operations[sheet.Id].Where(operation => operation.Id != Guid.Empty).OrderBy(operation => operation.Position))
                            Core(TranslationObject.Operation, operation.Id, TranslationField.Text, $"{place} / {operation.Position}", 2, step.Id, mapId);
                    }
                    foreach (var point in points[step.Id].OrderBy(point => point.Code, StringComparer.Ordinal))
                    {
                        Core(TranslationObject.PainPoint, point.Id, TranslationField.Description, $"{place} / {point.Code}", 2, step.Id, mapId);
                        Core(TranslationObject.PainPoint, point.Id, TranslationField.Action, $"{place} / {point.Code}", 2, step.Id, mapId);
                    }
                    foreach (var note in workspace.NotesOfStep(step.Id))
                        Core(TranslationObject.Note, note.Id, TranslationField.Text, place, 2, step.Id, mapId);
                    Comment(CommentSubject.Of(step), stepComments[step.Id], PresentationCommentRules.ObjectType, StepComment, place, step.Id, mapId);
                }
                var name = workspace.LiveMap(mapId).Name;
                foreach (var flow in Flows(mapId))
                {
                    var place = $"{name} / {flow.Source.Code} > {flow.Target.Code}";
                    foreach (var note in workspace.NotesOfFlow(flow.Id))
                        Core(TranslationObject.Note, note.Id, TranslationField.Text, place, 2, flow.Source.Id, mapId);
                    Comment(flow.Subject, flowComments[flow.Id], FlowPresentationCommentRules.ObjectType, FlowComment, place, flow.Source.Id, mapId);
                }
                foreach (var note in workspace.NotesOfMap(mapId).Where(note => note.StepId is null && note.FlowId is null))
                    Core(TranslationObject.Note, note.Id, TranslationField.Text, name, 2, null, mapId);
            }
            foreach (var point in points[null].OrderBy(point => point.Code, StringComparer.Ordinal))
            {
                Core(TranslationObject.PainPoint, point.Id, TranslationField.Description, point.Code, 2, null, null);
                Core(TranslationObject.PainPoint, point.Id, TranslationField.Action, point.Code, 2, null, null);
            }
        }

        /// <summary>The words that place a step: its map and its code.</summary>
        private string Place(Guid mapId, Step step) => $"{workspace.LiveMap(mapId).Name} / {step.Code}";

        /// <summary>The live flows of a map, in the reading order of their ends.</summary>
        private IReadOnlyList<FlowEnds> Flows(Guid mapId) => FlowPresentationCommentRules.TreeFlows(workspace, mapId).Where(flow => flow.Flow.MapId == mapId).ToList();

        /// <summary>
        /// A text of the core: its live original (none for an empty field), asked or kept as the scope says; a text of the
        /// frame that fixes a term is listed among the terms whatever the scope.
        /// </summary>
        private void Core(TranslationObject type, Guid id, TranslationField field, string context, int pass, Guid? stepId, Guid? mapId, bool term = false)
        {
            var original = TranslationRules.Original(workspace, type, id, field);
            if (string.IsNullOrWhiteSpace(original.Text))
                return;
            var current = translations[(type, id, field)].FirstOrDefault(translation => translation.Language == language);
            // A translation « to review » fixes no term: its original changed since it was written (review m6).
            if (term)
                Terms.Add(new BatchTerm(Codes.Of(type), id, Codes.Of(field), KindOf(type, field), original.Text, stepId, mapId, current is { Stale: false } ? current.Text : null));
            if (!LocalizedText.TakesTranslationIn(original.Language, language))
                return;
            if (scope is { } protecting && current is { Source: TranslationSource.Manual } && (protecting == TranslationScope.Missing || !current.Stale))
            {
                Kept++;
                return;
            }
            if (current is not null && scope == TranslationScope.Missing)
                return;
            if (current is { Source: TranslationSource.Auto, Stale: false } && done.Contains(AssistantTranslationBatching.DoneKeyOf(Codes.Of(type), id, Codes.Of(field), original.Text)))
                return;
            Asked.Add(new BatchText(Codes.Of(type), id, Codes.Of(field), KindOf(type, field), context, original.Language, original.Text,
                TranslationRules.MaxLength(type, field), pass) { StepId = stepId, MapId = mapId });
        }

        /// <summary>A comment of presentation that has an original: asked or kept as the scope says (a translation typed by hand is never written over).</summary>
        private void Comment(CommentSubject subject, IEnumerable<CommentLine> lines, string type, string kind, string context, Guid stepId, Guid mapId)
        {
            var all = lines.ToList();
            if (CommentLineRules.Original(subject, all) is not { } original || !LocalizedText.TakesTranslationIn(subject.SourceLanguage, language))
                return;
            var current = all.FirstOrDefault(line => line.Language == language);
            if (scope is not null && current is { Source: CommentSource.Manual })
            {
                Kept++;
                return;
            }
            if (current is not null && scope == TranslationScope.Missing)
                return;
            if (current is not null && done.Contains(AssistantTranslationBatching.DoneKeyOf(type, subject.Id, string.Empty, original.Text)))
                return;
            Asked.Add(new BatchText(type, subject.Id, string.Empty, kind, context, subject.SourceLanguage, original.Text, PresentationCommentRules.TextMax, 2)
            {
                StepId = stepId, MapId = mapId,
            });
        }
    }
}
