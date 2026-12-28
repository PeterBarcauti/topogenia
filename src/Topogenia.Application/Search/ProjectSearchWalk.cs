// ProjectSearchWalk.cs
// The walk of a search through the project (ADR 110, widened by ADR 132 and by the 3.6): the maps of the tree with their names and summaries, their lanes, steps, flows and notes, and the sheets read as each viewer sees them, each text in the language shown, else in its own.

using Topogenia.Application.Documents;
using Topogenia.Domain.Documents;
using Topogenia.Domain.Model;
using Topogenia.Domain.Sheets;
using Topogenia.Domain.Translations;
using Topogenia.Domain.Values;
using Topogenia.Domain.Workspace;

namespace Topogenia.Application.Search;

/// <summary>A search: the words folded, all found in one text (R9), the language shown (null: the language of origin alone), the map put first (null or unknown: none).</summary>
public sealed record SearchRequest(SearchTerms Terms, string? Language, Guid? MapId);

/// <summary>
/// The walk of a search: the live maps reachable from the root (<see cref="ProjectWorkspace.Subtree"/>), the map asked
/// first then the others in the order of the subtree; in a map its name and its summary, its lanes, then its steps in
/// reading order, and for each step the step itself, its documents in entry order, the actor, the purpose, the tools, the
/// lines of the procedure and the free text of its sheet as the viewer sees it, its pain points by code; then its flows in
/// the reading order of the steps they leave and reach, and its notes in the order of the core. The root map bears besides
/// the description of the project, first, and the pain points raised on no step, last. Every text is searched as it is
/// shown, in the language shown, then in its language of origin (cadrage 3.14). One result per object; <see cref="ProjectSearchQuery.HitsMax"/>
/// results kept, all of them counted, and only those the viewer may read.
/// </summary>
public static class ProjectSearchWalk
{
    /// <summary>
    /// The reply of a search, the sheets read through <paramref name="viewerOf"/> (the rule of the sheets, called, never
    /// rewritten), asked for every step that has a content whatever the words (ADR 132 point 3): the work done never
    /// depends on a text the viewer cannot read. Narrowed, the sheets of the project are read in one pass for each viewer
    /// (<see cref="VisibleSheets"/>); otherwise the rule is called step by step on the whole project: the reference the
    /// one pass is held to by its tests.
    /// </summary>
    public static ProjectSearchView Run(ProjectWorkspace workspace, SearchRequest request, Func<Step, SheetViewer> viewerOf, bool narrowed = true)
    {
        ArgumentNullException.ThrowIfNull(workspace);
        ArgumentNullException.ThrowIfNull(request);
        ArgumentNullException.ThrowIfNull(viewerOf);
        var walk = new Walk(workspace, request, narrowed ? OnePass(workspace, viewerOf, request.Language)
            : StepByStep(workspace, viewerOf, request.Language));
        foreach (var mapId in MapsInOrder(workspace, request.MapId))
            walk.Map(mapId);
        return walk.View();
    }

    /// <summary>
    /// What the viewer of a step sees of its sheet, the sheets of the project read once for each viewer met (a viewer is a
    /// value: four at most). The draft is given only to the one who sees it, and an older version never.
    /// </summary>
    private static Func<Step, SeenSheet> OnePass(ProjectWorkspace workspace, Func<Step, SheetViewer> viewerOf, string? language)
    {
        var byViewer = new Dictionary<SheetViewer, VisibleSheets>();
        return step =>
        {
            var viewer = viewerOf(step);
            if (!byViewer.TryGetValue(viewer, out var sheets))
                byViewer.Add(viewer, sheets = VisibleSheets.Of(workspace, viewer));
            return new SeenSheet(sheets.ContentOf(step.Id), sheets.LanguageOf(step.Id), language is null ? null : sheets.TranslationsOf(step.Id, language));
        };
    }

    /// <summary>The same by the rule of the sheet of one step, called step by step.</summary>
    private static Func<Step, SeenSheet> StepByStep(ProjectWorkspace workspace, Func<Step, SheetViewer> viewerOf, string? language) => step =>
    {
        var viewer = viewerOf(step);
        return new SeenSheet(SheetVisibility.VisibleContent(workspace, step.Id, viewer), SheetVisibility.For(workspace, step.Id, viewer).SourceLanguage,
            language is null ? null : SheetVisibility.TranslationsFor(workspace, step.Id, viewer, language));
    };

    /// <summary>
    /// The content of a sheet its viewer sees, the language of that content and its translations into the language shown,
    /// those of the draft or those of the version he reads: all null without a content.
    /// </summary>
    private readonly record struct SeenSheet(SheetContent? Content, string? Language, SheetTranslations? Translations)
    {
        /// <summary>A text of the content and its translation shown, if it has one.</summary>
        public (string? Text, string? Shown) Of(TranslationField field, string? text, int rank = StepSheetVersionTranslation.NoOperation) =>
            (text, Translations?.Of(field, rank)?.Text);
    }

    private static IReadOnlyList<Guid> MapsInOrder(ProjectWorkspace workspace, Guid? asked)
    {
        var tree = workspace.Subtree(workspace.RootMap.Id);
        return asked is { } first && tree.Contains(first) ? [first, .. tree.Where(id => id != first)] : tree;
    }

    /// <summary>The state of one walk: the indexes built once, the results kept and the total.</summary>
    private sealed class Walk
    {
        private static readonly IReadOnlyDictionary<string, string> NoTranslation = new Dictionary<string, string>(StringComparer.Ordinal);

        private readonly ProjectWorkspace workspace;
        private readonly SearchTerms terms;
        private readonly string? language;
        private readonly Func<Step, SeenSheet> sheetOf;
        private readonly Dictionary<(TranslationObject Type, Guid Id, TranslationField Field), string> translations = [];
        private readonly ILookup<Guid, Document> documents;
        private readonly ILookup<Guid, PainPoint> painPoints;
        private readonly List<SearchMapView> maps = [];
        private int total;
        private int kept;

        public Walk(ProjectWorkspace workspace, SearchRequest request, Func<Step, SeenSheet> sheetOf)
        {
            this.workspace = workspace;
            (terms, language) = (request.Terms, request.Language);
            this.sheetOf = sheetOf;
            foreach (var translation in workspace.All<Translation>())
            {
                // Those of the sheets, of their lines and of their tools are read with the sheet each viewer sees, never here.
                if (translation.Language == language && translation.ObjectType is not (TranslationObject.Sheet or TranslationObject.Operation or TranslationObject.Tool))
                    translations.TryAdd((translation.ObjectType, translation.ObjectId, translation.Field), translation.Text);
            }
            documents = workspace.All<Document>().ToLookup(document => document.StepId);
            painPoints = workspace.All<PainPoint>().Where(point => point.StepId is not null).ToLookup(point => point.StepId!.Value);
        }

        public ProjectSearchView View() => new(total, maps);

        public void Map(Guid mapId)
        {
            if (workspace.Map(mapId) is not { DeletedAt: null } map)
                return;
            var hits = new List<SearchHitView>();
            MapHits(map, hits);
            foreach (var lane in workspace.LanesOf(mapId))
            {
                if (NameMatch(TranslationObject.Lane, lane.Id, lane.Name, lane.SourceLanguage) is { } name)
                    Add(hits, SearchHitView.Of(SearchKind.Lane, null, lane.Id, name.Text, name.Language, name.Marks));
            }
            var order = workspace.ReadingOrder(mapId);
            foreach (var step in order)
                StepHits(step, hits);
            FlowHits(mapId, order, hits);
            foreach (var note in workspace.NotesOfMap(mapId))
                NoteHit(note, hits);
            if (mapId == workspace.RootMap.Id)
            {
                foreach (var point in workspace.All<PainPoint>().Where(point => point.StepId is null).OrderBy(point => point.Code, StringComparer.Ordinal))
                    PainPointHit(point, null, hits);
            }
            if (hits.Count > 0)
                maps.Add(new SearchMapView(map.Id, workspace.Depth(map.Id), Named(TranslationObject.Map, map.Id, map.Name, map.SourceLanguage), hits));
        }

        /// <summary>
        /// The description of the project on its root map (3.6), the name of the map, then its summary (ADR 132), each in the
        /// language shown, else in its language of origin.
        /// </summary>
        private void MapHits(ProcessMap map, List<SearchHitView> hits)
        {
            var project = workspace.Project;
            if (map.Id == workspace.RootMap.Id && project.Description is { } text
                && Match(text, project.SourceLanguage, ShownOf(TranslationObject.Project, project.Id, TranslationField.Description)) is { } described)
                Add(hits, SearchHitView.Of(SearchKind.Description, null, null, described.Text, described.Language, described.Marks));
            if (NameMatch(TranslationObject.Map, map.Id, map.Name, map.SourceLanguage) is { } name)
                Add(hits, SearchHitView.Of(SearchKind.Map, null, null, name.Text, name.Language, name.Marks));
            if (workspace.SummaryOf(map.Id) is { } summary && NameMatch(TranslationObject.Summary, map.Id, summary.Text, summary.SourceLanguage) is { } said)
                Add(hits, SearchHitView.Of(SearchKind.Summary, null, null, said.Text, said.Language, said.Marks));
        }

        /// <summary>
        /// The labelled flows of the map in the reading order of the step they leave, then of the one they reach; a flow's
        /// language of origin is the one <see cref="TranslationRules.Original(ProjectWorkspace, TranslationObject, Guid)"/> gives it (the one of the step it leaves).
        /// </summary>
        private void FlowHits(Guid mapId, IReadOnlyList<Step> order, List<SearchHitView> hits)
        {
            var ranks = new Dictionary<Guid, int>();
            foreach (var step in order)
                ranks.TryAdd(step.Id, ranks.Count);
            int RankOf(Guid stepId) => ranks.TryGetValue(stepId, out var rank) ? rank : int.MaxValue;
            foreach (var flow in workspace.FlowsOf(mapId).OrderBy(flow => RankOf(flow.SourceStepId)).ThenBy(flow => RankOf(flow.TargetStepId)).ThenBy(flow => flow.Id))
            {
                if (string.IsNullOrWhiteSpace(flow.Label))
                    continue;
                var origin = TranslationRules.Original(workspace, TranslationObject.Flow, flow.Id).Language;
                if (NameMatch(TranslationObject.Flow, flow.Id, flow.Label, origin) is { } label)
                    Add(hits, SearchHitView.Of(SearchKind.Flow, null, null, label.Text, label.Language, label.Marks) with { FlowId = flow.Id });
            }
        }

        /// <summary>A note (3.6), with the step or the flow that bears it; one of the header leads to its map.</summary>
        private void NoteHit(MapNote note, List<SearchHitView> hits)
        {
            if (NameMatch(TranslationObject.Note, note.Id, note.Text, note.SourceLanguage) is not { } found)
                return;
            var hit = note.StepId is { } stepId && workspace.Step(stepId) is { } step ? OfStep(SearchKind.Note, step, found)
                : SearchHitView.Of(SearchKind.Note, null, null, found.Text, found.Language, found.Marks) with { FlowId = note.FlowId };
            Add(hits, hit with { NoteId = note.Id });
        }

        private void StepHits(Step step, List<SearchHitView> hits)
        {
            if (NameMatch(TranslationObject.Step, step.Id, step.Label, step.SourceLanguage) is { } name)
                Add(hits, SearchHitView.Of(SearchKind.Step, step.Id, null, name.Text, name.Language, name.Marks));
            else if (terms.Marks(step.Code) is { } code)
                Add(hits, SearchHitView.Of(SearchKind.Step, step.Id, null, step.Code, null, code));
            foreach (var document in DocumentRules.InEntryOrder(documents[step.Id]))
            {
                if (NameMatch(TranslationObject.Document, document.Id, document.Name, document.SourceLanguage) is { } match)
                    Add(hits, OfStep(SearchKind.Document, step, match));
            }
            SheetHits(step, hits);
            foreach (var point in painPoints[step.Id].OrderBy(point => point.Code, StringComparer.Ordinal))
                PainPointHit(point, step, hits);
        }

        /// <summary>
        /// The texts of the content the rule of the sheets lets the viewer see, asked for every step that may have one,
        /// whatever the words: its actor, its purpose, its tools, the lines of its procedure (a text met twice found once, as
        /// a tool), its free text, in the language shown, else in the one of that content: a validated version keeps its own,
        /// and its own translations (lot 13, cadrage 2.6). An actor that is the name of the lane of the step is found by the
        /// lane, once, and not on each of its steps. A step without content has none.
        /// </summary>
        private void SheetHits(Step step, List<SearchHitView> hits)
        {
            if (StepTypes.HasNoContent(step.StepType) || sheetOf(step) is not { Content: { } content } seen)
                return;
            var sheetLanguage = seen.Language ?? step.SourceLanguage;
            if (content.Actor != workspace.Lane(step.LaneId)?.Name)
                TextHits(SearchKind.Actor, step, [seen.Of(TranslationField.Actor, content.Actor)], sheetLanguage, hits);
            TextHits(SearchKind.Purpose, step, [seen.Of(TranslationField.Purpose, content.Purpose)], sheetLanguage, hits);
            TextHits(SearchKind.Tool, step, content.Procedure.Select((task, rank) => seen.Of(TranslationField.Tool, task.Tool, rank))
                .Prepend(seen.Of(TranslationField.Tools, content.Tools)), sheetLanguage, hits);
            TextHits(SearchKind.Procedure, step, content.Procedure.Select((task, rank) => seen.Of(TranslationField.Text, task.Text, rank)), sheetLanguage, hits);
            TextHits(SearchKind.FreeText, step, [seen.Of(TranslationField.FreeText, content.FreeText)], sheetLanguage, hits);
        }

        private void TextHits(SearchKind kind, Step step, IEnumerable<(string? Text, string? Shown)> texts, string textLanguage, List<SearchHitView> hits)
        {
            var seen = new HashSet<string>(StringComparer.Ordinal);
            foreach (var (text, shown) in texts)
            {
                if (text is not null && Match(text, textLanguage, shown) is { } match && seen.Add(match.Text))
                    Add(hits, OfStep(kind, step, match));
            }
        }

        /// <summary>A pain point by its description, else its code, else its action; its owner, a name of person, is not searched.</summary>
        private void PainPointHit(PainPoint point, Step? step, List<SearchHitView> hits)
        {
            Found? In(TranslationField field, string text) => Match(text, point.SourceLanguage, ShownOf(TranslationObject.PainPoint, point.Id, field));
            var (kind, found) = In(TranslationField.Description, point.Description) is { } described ? (SearchKind.PainPoint, described)
                : terms.Marks(point.Code) is { } coded ? (SearchKind.PainPoint, new Found(point.Code, null, coded))
                : point.Action is { } action && In(TranslationField.Action, action) is { } acted ? (SearchKind.Action, acted)
                : (SearchKind.PainPoint, (Found?)null);
            if (found is { } hit)
                Add(hits, OfStep(kind, step, hit) with { Status = point.Status });
        }

        /// <summary>A result that carries the code and the name of its step; none for a pain point raised on no step.</summary>
        private SearchHitView OfStep(SearchKind kind, Step? step, Found found) =>
            SearchHitView.Of(kind, step?.Id, null, found.Text, found.Language, found.Marks) with
            {
                StepCode = step?.Code,
                Step = step is null ? null : Named(TranslationObject.Step, step.Id, step.Label, step.SourceLanguage),
            };

        /// <summary>The text the words were found in, the language of that text (null for a code), and their marks.</summary>
        private readonly record struct Found(string Text, string? Language, IReadOnlyList<TextMatch> Marks);

        /// <summary>A name in the language shown when it is translated into it (as the interface shows it), else in its language of origin.</summary>
        private Found? NameMatch(TranslationObject type, Guid id, string original, string sourceLanguage) =>
            Match(original, sourceLanguage, ShownOf(type, id, TranslationRules.FieldOf(type)));

        /// <summary>The one rule of every text: the words in its translation into the language shown, else in the text itself.</summary>
        private Found? Match(string original, string sourceLanguage, string? shown)
        {
            if (shown is not null && language != sourceLanguage && terms.Marks(shown) is { } inShown)
                return new Found(shown, language, inShown);
            return terms.Marks(original) is { } inOriginal ? new Found(original, sourceLanguage, inOriginal) : null;
        }

        /// <summary>The translation into the language shown of a text every member reads, or null.</summary>
        private string? ShownOf(TranslationObject type, Guid id, TranslationField field) => translations.GetValueOrDefault((type, id, field));

        /// <summary>A name with its translations reduced to the language shown.</summary>
        private NamedText Named(TranslationObject type, Guid id, string text, string sourceLanguage) =>
            new(text, sourceLanguage, language is not null && ShownOf(type, id, TranslationRules.FieldOf(type)) is { } translated
                ? new Dictionary<string, string>(StringComparer.Ordinal) { [language] = translated }
                : NoTranslation);

        private void Add(List<SearchHitView> hits, SearchHitView hit)
        {
            total++;
            if (kept >= ProjectSearchQuery.HitsMax)
                return;
            hits.Add(hit);
            kept++;
        }
    }
}
