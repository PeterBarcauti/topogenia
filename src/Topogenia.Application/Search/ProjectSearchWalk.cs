// ProjectSearchWalk.cs
// The walk of a search through the project (ADR 110, widened by ADR 132): the maps of the tree with their names and summaries, their lanes, steps and flows, and the sheets read as each viewer sees them.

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
/// reading order, and for each step the step itself, its documents in entry order, the purpose, the tools, the lines of
/// the procedure and the free text of its sheet as the viewer sees it, its pain points by code; then its flows in the
/// reading order of the steps they leave and reach. One result per object; <see cref="ProjectSearchQuery.HitsMax"/>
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
        var walk = new Walk(workspace, request, narrowed ? OnePass(workspace, viewerOf) : step => SheetVisibility.VisibleContent(workspace, step.Id, viewerOf(step)));
        foreach (var mapId in MapsInOrder(workspace, request.MapId))
            walk.Map(mapId);
        return walk.View();
    }

    /// <summary>
    /// The content of the sheet of a step as its viewer sees it, the sheets of the project read once for each viewer met
    /// (a viewer is a value: four at most). The draft is given only to the one who sees it, and an older version never.
    /// </summary>
    private static Func<Step, SheetContent?> OnePass(ProjectWorkspace workspace, Func<Step, SheetViewer> viewerOf)
    {
        var byViewer = new Dictionary<SheetViewer, VisibleSheets>();
        return step =>
        {
            var viewer = viewerOf(step);
            if (!byViewer.TryGetValue(viewer, out var sheets))
                byViewer.Add(viewer, sheets = VisibleSheets.Of(workspace, viewer));
            return sheets.ContentOf(step.Id);
        };
    }

    /// <summary>The tools of a content: the field « Outils », then the tool of each line of the procedure.</summary>
    private static IEnumerable<string?> ToolsOf(SheetContent content)
    {
        ArgumentNullException.ThrowIfNull(content);
        return content.Procedure.Select(task => task.Tool).Prepend(content.Tools);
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
        private readonly Func<Step, SheetContent?> contentOf;
        private readonly Dictionary<(TranslationObject Type, Guid Id), string> translations = [];
        private readonly ILookup<Guid, Document> documents;
        private readonly ILookup<Guid, PainPoint> painPoints;
        private readonly ILookup<Guid, StepSheet> sheets;
        private readonly List<SearchMapView> maps = [];
        private int total;
        private int kept;

        public Walk(ProjectWorkspace workspace, SearchRequest request, Func<Step, SheetContent?> contentOf)
        {
            this.workspace = workspace;
            (terms, language) = (request.Terms, request.Language);
            this.contentOf = contentOf;
            foreach (var translation in workspace.All<Translation>())
            {
                if (translation.Language == language && translation.Field == TranslationRules.FieldOf(translation.ObjectType))
                    translations.TryAdd((translation.ObjectType, translation.ObjectId), translation.Text);
            }
            documents = workspace.All<Document>().ToLookup(document => document.StepId);
            painPoints = workspace.All<PainPoint>().Where(point => point.StepId is not null).ToLookup(point => point.StepId!.Value);
            sheets = workspace.All<StepSheet>().ToLookup(sheet => sheet.StepId);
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
            if (hits.Count > 0)
                maps.Add(new SearchMapView(map.Id, workspace.Depth(map.Id), Named(TranslationObject.Map, map.Id, map.Name, map.SourceLanguage), hits));
        }

        /// <summary>The name of the map, then its summary (ADR 132), each in the language shown, else in its language of origin.</summary>
        private void MapHits(ProcessMap map, List<SearchHitView> hits)
        {
            if (NameMatch(TranslationObject.Map, map.Id, map.Name, map.SourceLanguage) is { } name)
                Add(hits, SearchHitView.Of(SearchKind.Map, null, null, name.Text, name.Language, name.Marks));
            if (workspace.SummaryOf(map.Id) is { } summary && NameMatch(TranslationObject.Summary, map.Id, summary.Text, summary.SourceLanguage) is { } said)
                Add(hits, SearchHitView.Of(SearchKind.Summary, null, null, said.Text, said.Language, said.Marks));
        }

        /// <summary>
        /// The labelled flows of the map in the reading order of the step they leave, then of the one they reach; a flow's
        /// language of origin is the one <see cref="TranslationRules.Original"/> gives it (the one of the step it leaves).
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

        private void StepHits(Step step, List<SearchHitView> hits)
        {
            if (NameMatch(TranslationObject.Step, step.Id, step.Label, step.SourceLanguage) is { } name)
                Add(hits, SearchHitView.Of(SearchKind.Step, step.Id, null, name.Text, name.Language, name.Marks));
            else if (terms.Marks(step.Code) is { } code)
                Add(hits, SearchHitView.Of(SearchKind.Step, step.Id, null, step.Code, null, code));
            foreach (var document in DocumentRules.InEntryOrder(documents[step.Id]))
            {
                if (terms.Marks(document.Name) is { } match)
                    Add(hits, OfStep(SearchKind.Document, step, document.Name, document.SourceLanguage, match));
            }
            SheetHits(step, hits);
            foreach (var point in painPoints[step.Id].OrderBy(point => point.Code, StringComparer.Ordinal))
                PainPointHit(point, step, hits);
        }

        /// <summary>
        /// The texts of the content the rule of the sheets lets the viewer see, asked for every step that may have one,
        /// whatever the words: its purpose, its tools, the lines of its procedure (a text met twice found once, as a tool),
        /// its free text. A step without content has none.
        /// </summary>
        private void SheetHits(Step step, List<SearchHitView> hits)
        {
            if (StepTypes.HasNoContent(step.StepType) || contentOf(step) is not { } content)
                return;
            var sheetLanguage = sheets[step.Id].FirstOrDefault()?.SourceLanguage ?? step.SourceLanguage;
            TextHits(SearchKind.Purpose, step, [content.Purpose], sheetLanguage, hits);
            TextHits(SearchKind.Tool, step, ToolsOf(content), sheetLanguage, hits);
            TextHits(SearchKind.Procedure, step, content.Procedure.Select(task => task.Text), sheetLanguage, hits);
            TextHits(SearchKind.FreeText, step, [content.FreeText], sheetLanguage, hits);
        }

        private void TextHits(SearchKind kind, Step step, IEnumerable<string?> texts, string textLanguage, List<SearchHitView> hits)
        {
            var seen = new HashSet<string>(StringComparer.Ordinal);
            foreach (var text in texts)
            {
                if (text is not null && seen.Add(text) && terms.Marks(text) is { } match)
                    Add(hits, OfStep(kind, step, text, textLanguage, match));
            }
        }

        /// <summary>A pain point by its description, else its code, else its action; its owner, a name of person, is not searched.</summary>
        private void PainPointHit(PainPoint point, Step step, List<SearchHitView> hits)
        {
            var hit = terms.Marks(point.Description) is { } described ? OfStep(SearchKind.PainPoint, step, point.Description, point.SourceLanguage, described)
                : terms.Marks(point.Code) is { } coded ? OfStep(SearchKind.PainPoint, step, point.Code, null, coded)
                : terms.Marks(point.Action) is { } acted ? OfStep(SearchKind.Action, step, point.Action!, point.SourceLanguage, acted)
                : null;
            if (hit is not null)
                Add(hits, hit with { Status = point.Status });
        }

        private SearchHitView OfStep(SearchKind kind, Step step, string text, string? textLanguage, IReadOnlyList<TextMatch> marks) =>
            SearchHitView.Of(kind, step.Id, null, text, textLanguage, marks) with
            {
                StepCode = step.Code,
                Step = Named(TranslationObject.Step, step.Id, step.Label, step.SourceLanguage),
            };

        /// <summary>A name in the language shown when it is translated into it (as the interface shows it), else in its language of origin.</summary>
        private (string Text, string? Language, IReadOnlyList<TextMatch> Marks)? NameMatch(TranslationObject type, Guid id, string original, string sourceLanguage)
        {
            if (language is not null && language != sourceLanguage && translations.TryGetValue((type, id), out var shown) && terms.Marks(shown) is { } inShown)
                return (shown, language, inShown);
            return terms.Marks(original) is { } inOriginal ? (original, sourceLanguage, inOriginal) : null;
        }

        /// <summary>A name with its translations reduced to the language shown.</summary>
        private NamedText Named(TranslationObject type, Guid id, string text, string sourceLanguage) =>
            new(text, sourceLanguage, language is not null && translations.TryGetValue((type, id), out var translated)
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
