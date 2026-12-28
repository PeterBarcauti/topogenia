// PmapOutline.cs
// A project read as a .pmap document: the copy of a reader and the model of a duplication (A-2.17-43 to 49, AR-10, AR-93), with what each copy carries of the business rules (1.6) and of the additions of the 1.7.

using Topogenia.Application.Ports;
using Topogenia.Application.Presentation;
using Topogenia.Domain.Documents;
using Topogenia.Domain.Model;
using Topogenia.Domain.Raci;
using Topogenia.Domain.Sheets;
using Topogenia.Domain.Structure;
using Topogenia.Domain.Summaries;
using Topogenia.Domain.Translations;
using Topogenia.Domain.Values;
using Topogenia.Domain.Workspace;

namespace Topogenia.Interchange.Pmap;

/// <summary>
/// What the outline asks: the sheets or not (AR-93: on option for the copy, never for a duplication, AR-10) and, with
/// them, what the requester sees of the sheet of a step (`SheetRights.ViewerOf`: the draft for the facilitator and the one
/// who fills, the latest validated version for the others); the deepest level written, the 12 of the format for a file
/// (A-2.17-47), the bound of the walks of the domain for a duplication, which writes no file (AR-118).
/// </summary>
/// <summary>
/// What the document of a project holds: the sheets, as a viewer sees them, the depth of its sub-maps, and the routes chosen
/// by the users (ADR 091), left out of the map the assistant rewrites, which never sets them.
/// </summary>
public sealed record PmapOutlineOptions(bool WithSheets, Func<Step, SheetViewer>? ViewerOf = null, int DepthMax = PmapFormat.DepthMax, bool WithRoutes = true)
{
    /// <summary>
    /// What a whole copy carries beside the structure (1.5, ADR 105): given, the comments of presentation of the steps and
    /// the flows written, the glossary of the project and the code and the status of each pain point; null, none of them.
    /// </summary>
    public PmapExtras? Extras { get; init; }

    /// <summary>
    /// The place of each document (a path, an address) written; false for the copy read by the view in BPMN 2.0, which
    /// never writes it (ADR 106; audit of the copy 64, P2-03).
    /// </summary>
    public bool WithLocations { get; init; } = true;

    /// <summary>
    /// The code and the status of each pain point written without the other extras: the copy read by the view in BPMN 2.0
    /// shows them as the map does (a pain point dealt with is not drawn as open), and writes neither comment nor glossary
    /// (audit of the copy 65, NEW-P2-01). Implied by <see cref="Extras"/>.
    /// </summary>
    public bool WithPainPointStates { get; init; }

    /// <summary>
    /// What the document carries of the business rules (1.6, ADR 128): the numbers the sheets cite, and the rule set whole
    /// or the rules cited; none of them by default, as the copies given to the assistant.
    /// </summary>
    public PmapRuleMode Rules { get; init; } = PmapRuleMode.None;

    /// <summary>
    /// The additions of the 1.7 written (3.6, lot 13 cadrage 5.2): the notes of the maps, the steps and the flows with
    /// their translations, the marks « to check », the translations of the description of the project and, with the
    /// sheets, those of their texts, of their documents and pain points and of the names of tools they cite, and the
    /// identifier of each operation of a draft. False by default: the copies given to the assistant carry none.
    /// </summary>
    public bool WithAdditions { get; init; }

    /// <summary>
    /// Without the additions, the step whose sheet is written in its own words even when they are of another language than
    /// the file: the one aimed by the practice `notes` of the assistant, which sorts the notes in their language (ADR 143).
    /// </summary>
    public Guid? AsWritten { get; init; }

    /// <summary>
    /// With the additions, the structure (the lanes, the steps, the flows, the summaries) left in the words it is written
    /// in, whatever the language of the file, each saying that language: the reading a proposal opened as a new project is
    /// compared with, text by text (`PmapCarry`), the assistant having read those words.
    /// </summary>
    public bool StructureAsWritten { get; init; }

    /// <summary>
    /// The own names of the sub-maps that do not bear the label of their step (<see cref="PmapMap.OwnName"/>): for the
    /// model of a duplication, which writes no file.
    /// </summary>
    public bool WithMapNames { get; init; }

    /// <summary>
    /// The language the sheets, the documents, the pain points and the notes are turned towards; null for the one of the
    /// project, the language of every file. Another one only with <see cref="StructureAsWritten"/>: a proposal may open a
    /// project of another language than its origin. The project then keeps its own words (its description, its tools) and
    /// says their language, as the structure does.
    /// </summary>
    public string? Language { get; init; }

    /// <summary>
    /// The document is opened again, so each text keeps the bound of an original: a translation beyond it never takes its
    /// place, is not written, and is counted (<see cref="PmapOutlined.TranslationsTooLong"/>). False for what is only shown
    /// or printed (the view, the print, the .bpmn), where each text is in the language of the file as on the screen.
    /// </summary>
    public bool Reopened { get; init; } = true;
}

/// <summary>A project as a document, and whether its sub-maps went deeper than the level asked (12 for a file, A-2.17-47).</summary>
public sealed record PmapOutlined(PmapDocument Document, bool DepthCut)
{
    /// <summary>
    /// The translations written in the document that bear the witness « to review » (3.6, lot 13 cadrage 5.2, additif
    /// point 8): a .pmap carries the text of a translation alone, so an opening takes each as confirmed. The copy says how many.
    /// </summary>
    public int StaleMarks { get; init; }

    /// <summary>Those of <see cref="StaleMarks"/> on the translations only the 1.7 carries: a copy « compatible 3.5 » leaves them out with their translations.</summary>
    public int StaleMarksOfAdditions { get; init; }

    /// <summary>
    /// The translations into the language of the file longer than the original whose place they would take: the opening
    /// would refuse the whole file, so the text stays in its language and they are not written. The copy says how many.
    /// </summary>
    public int TranslationsTooLong { get; init; }
}

/// <summary>
/// The document of a project (the 1.x `ServiceFichiers.Construire`): the root map and its live sub-maps that hold a
/// step, the codes of the application as identifiers, the steps in reading order, the visible RACI only, the
/// translations out of the language of origin (of the steps and flows too, new in 1.1) and, on option, the sheets.
/// </summary>
public static partial class PmapOutline
{
    public static PmapOutlined Of(ProjectWorkspace workspace, PmapOutlineOptions options)
    {
        ArgumentNullException.ThrowIfNull(workspace);
        ArgumentNullException.ThrowIfNull(options);
        var reading = new Reading(workspace, options);
        // The map first: the project names the tools the sheets written cite.
        var map = reading.Map(workspace.RootMap.Id, 1);
        var document = new PmapDocument(reading.Project(), map, []);
        return new PmapOutlined(WithRules(workspace, document, options.Rules), reading.DepthCut)
        {
            StaleMarks = reading.StaleCore + reading.StaleAdded, StaleMarksOfAdditions = reading.StaleAdded, TranslationsTooLong = reading.TooLong,
        };
    }

    /// <summary>
    /// The document of one map under its project (the map open in the panel of the assistant, spec 3.0 section 3.1): the
    /// map as the root of the document, its sub-maps down to the depth of the options; INTROUVABLE for a map deleted or of
    /// another project.
    /// </summary>
    public static PmapOutlined OfMap(ProjectWorkspace workspace, Guid mapId, PmapOutlineOptions options)
    {
        ArgumentNullException.ThrowIfNull(workspace);
        ArgumentNullException.ThrowIfNull(options);
        var map = workspace.LiveMap(mapId);
        var reading = new Reading(workspace, options);
        var root = reading.Map(map.Id, 1);
        var document = new PmapDocument(reading.Project(), root, []);
        return new PmapOutlined(WithRules(workspace, document, options.Rules), reading.DepthCut)
        {
            StaleMarks = reading.StaleCore + reading.StaleAdded, StaleMarksOfAdditions = reading.StaleAdded, TranslationsTooLong = reading.TooLong,
        };
    }

    private sealed partial class Reading(ProjectWorkspace workspace, PmapOutlineOptions options)
    {
        /// <summary>The lines of the comments of the steps, by step, when a whole copy is asked (1.5).</summary>
        private readonly ILookup<Guid, CommentLine> stepLines = (options.Extras?.StepComments ?? []).Select(line => line.AsLine()).ToLookup(line => line.SubjectId);

        /// <summary>The lines of the comments of the flows, by flow, when a whole copy is asked (1.5).</summary>
        private readonly ILookup<Guid, CommentLine> flowLines = (options.Extras?.FlowComments ?? []).Select(line => line.AsLine()).ToLookup(line => line.SubjectId);

        public bool DepthCut { get; private set; }

        /// <summary>The language every text of the file is turned towards.</summary>
        private string FileLanguage => options.Language ?? workspace.Project.SourceLanguage;

        /// <summary>The project of the document; its glossary only in a whole copy (1.5).</summary>
        public PmapProject Project()
        {
            var project = workspace.Project;
            return new PmapProject(project.Code, project.Name, project.SourceLanguage, project.Description, Translations(TranslationObject.Project, project.Id))
            {
                WorkdayHours = project.WorkdayHours,
                FteHoursPerMonth = project.FteHoursPerMonth,
                Glossary = options.Extras is null ? null : project.TranslationGlossary,
                DescriptionTranslations = project.Description is null ? None : Added(TranslationObject.Project, project.Id, TranslationField.Description, project.SourceLanguage),
                ToolTranslations = ToolNames(),
            };
        }

        /// <summary>
        /// The comment of a step or of a flow from its lines (1.5): the line in the language of the file as its text, the
        /// others as its translations, each under its language; null without any line. A file says no language beside a text,
        /// and the opening reads it in the language of the file (`PmapBuild.Lines`): the lines of a subject of another
        /// language, none of them in the one of the file, are all translations, so that none of them changes language.
        /// </summary>
        private PmapComment? CommentOf(IEnumerable<CommentLine> lines)
        {
            var kept = lines.ToList();
            return kept.Count == 0 ? null : new PmapComment(kept.FirstOrDefault(line => line.Language == FileLanguage)?.Text,
                kept.Where(line => line.Language != FileLanguage).ToDictionary(line => line.Language, line => line.Text, StringComparer.Ordinal));
        }

        public PmapMap Map(Guid mapId, int depth)
        {
            var lanes = workspace.LanesOf(mapId);
            var laneCodes = lanes.ToDictionary(lane => lane.Id, lane => lane.Code);
            var order = workspace.ReadingOrder(mapId);
            var rank = order.Select((step, index) => (step.Id, index)).ToDictionary(pair => pair.Id, pair => pair.index);
            var stepCodes = order.ToDictionary(step => step.Id, step => step.Code);
            var raci = RaciRules.VisibleOnMap(workspace, mapId);
            var outputIds = OutputIds(order);
            var steps = order.Select(step => Step(step, laneCodes, raci, depth, outputIds)).ToList();
            var flows = workspace.FlowsOf(mapId)
                .Where(flow => rank.ContainsKey(flow.SourceStepId) && rank.ContainsKey(flow.TargetStepId))
                .OrderBy(flow => rank[flow.SourceStepId]).ThenBy(flow => rank[flow.TargetStepId])
                .Select(flow =>
                {
                    // A flow whose label is empty carries no translation: its manual ones wait « to review » for a new label (lot 13, m4).
                    var label = flow.Label is null ? (Text: null, Translations: None, Written: null) : InFile(TranslationObject.Flow, flow.Id);
                    return new PmapFlow(stepCodes[flow.SourceStepId], stepCodes[flow.TargetStepId], label.Text, label.Translations)
                    {
                        Share = flow.SharePercent,
                        Route = options.WithRoutes ? RouteOf(flow, laneCodes) : null,
                        Comment = CommentOf(flowLines[flow.Id]),
                        NeedsReview = options.WithAdditions && flow.NeedsReview,
                        Notes = NotesOf(NoteAnchor.OnFlow(flow.Id)),
                        WrittenLanguage = label.Written,
                    };
                })
                .ToList();
            return new PmapMap([.. lanes.Select(Lane)], steps, flows)
            {
                // The summary that describes the map as it is (1.4, ADR 094); a stale one would tell another map.
                Summary = workspace.SummaryOf(mapId) is { } summary && summary.Fingerprint == MapFingerprint.Of(workspace, mapId)
                    && InFile(TranslationObject.Summary, mapId) is var sentence
                    ? new PmapSummary(sentence.Text!, sentence.Translations) { WrittenLanguage = sentence.Written } : null,
                Notes = NotesOf(NoteAnchor.Header(mapId)),
                OwnName = options.WithMapNames ? OwnNameOf(workspace.LiveMap(mapId)) : null,
            };
        }

        /// <summary>The name of a sub-map that no longer bears the label of its step, in the language of the file (`Turned`); null for the others and for the root map.</summary>
        private PmapMapName? OwnNameOf(ProcessMap map)
        {
            if (map.ParentStepId is not { } parent || workspace.Step(parent) is not { } step || TranslationRules.BearsText(map, step.Label))
                return null;
            var name = InFile(TranslationObject.Map, map.Id);
            return new PmapMapName(name.Text!, name.Translations);
        }

        private PmapLane Lane(Lane lane)
        {
            var name = InFile(TranslationObject.Lane, lane.Id);
            return new PmapLane(lane.Code, name.Text!, Codes.Of(lane.LaneType), lane.Color, name.Translations)
            {
                Headcount = lane.Headcount,
                NeedsReview = options.WithAdditions && lane.NeedsReview,
                WrittenLanguage = name.Written,
            };
        }

        /// <summary>The route chosen by the user (1.3, ADR 091), the lane of a band by its code in the file; null without any part.</summary>
        private static PmapRoute? RouteOf(Flow flow, Dictionary<Guid, string> laneCodes)
        {
            var via = flow.ViaAisle is { } aisle ? new PmapPassage(aisle, null, null, null)
                : flow.ViaColumn is { } column ? new PmapPassage(null, null, null, null) { Column = column }
                : flow.ViaLaneId is { } lane && laneCodes.TryGetValue(lane, out var code) && flow.ViaRow is { } row
                    ? new PmapPassage(null, code, row, flow.ViaEdge is { } edge ? Codes.Of(edge) : null) : null;
            var from = flow.SourceSide is { } source ? Codes.Of(source) : null;
            var to = flow.TargetSide is { } target ? Codes.Of(target) : null;
            return from is null && to is null && via is null ? null : new PmapRoute(from, to, via);
        }

        private PmapStep Step(Step step, Dictionary<Guid, string> laneCodes, IReadOnlyDictionary<Guid, VisibleRaci> raci, int depth,
            Dictionary<Guid, string> outputIds)
        {
            var roles = raci.TryGetValue(step.Id, out var visible)
                ? visible.Roles.Where(role => laneCodes.ContainsKey(role.LaneId)).ToDictionary(role => laneCodes[role.LaneId], role => Codes.Of(role.Role), StringComparer.Ordinal)
                : new Dictionary<string, string>(StringComparer.Ordinal);
            var label = InFile(TranslationObject.Step, step.Id);
            return new PmapStep(step.Code, laneCodes[step.LaneId], label.Text!, Codes.Of(step.StepType), step.Column, step.Row, Codes.Of(step.AutomationStatus),
                roles, SubMap(step, depth), label.Translations, Sheet(step, outputIds))
            {
                Volume = step.VolumeQuantity is { } quantity && step.VolumePeriod is { } period ? new PmapVolume(quantity, Codes.Of(period)) : null,
                // The class of a step whose detail has steps sleeps: never written, so that a copy or the context of the AI
                // carries none on it (ADR 095 point 9, audit 3.1 V2 4.5.3).
                ValueClass = step.ValueClass is { } value && !workspace.IsMacro(step.Id) ? Codes.Of(value) : null,
                Comment = CommentOf(stepLines[step.Id]),
                NeedsReview = options.WithAdditions && step.NeedsReview,
                Notes = NotesOf(NoteAnchor.OnStep(step.Id)),
                WrittenLanguage = label.Written,
            };
        }

        /// <summary>
        /// The live sub-map of a step when it holds a step, or a note on its header in a copy that carries the notes (1.7);
        /// beyond the deepest level asked it is not written and the cut is reported.
        /// </summary>
        private PmapMap? SubMap(Step step, int depth)
        {
            if (workspace.SubMapOf(step.Id) is not { } subMap)
                return null;
            if (workspace.IsEmptyMap(subMap.Id) && (!options.WithAdditions || NoteAnchors.NotesOf(workspace, NoteAnchor.Header(subMap.Id)).Count == 0))
                return null;
            if (depth >= options.DepthMax)
            {
                DepthCut = true;
                return null;
            }
            return Map(subMap.Id, depth + 1);
        }

        /// <summary>
        /// The identifier of each output of the steps of a map, the code of the step followed by `-S` and its rank in the entry order of its
        /// documents, by which the uses name it.
        /// </summary>
        private Dictionary<Guid, string> OutputIds(IReadOnlyList<Step> steps)
        {
            var ids = new Dictionary<Guid, string>();
            if (!options.WithSheets)
                return ids;
            foreach (var step in steps)
            {
                var n = 0;
                foreach (var output in Documents(step.Id, DocumentDirection.Output))
                    ids[output.Id] = $"{step.Code}-S{++n}";
            }
            return ids;
        }

        private IEnumerable<Document> Documents(Guid stepId, DocumentDirection direction) =>
            DocumentRules.InEntryOrder(workspace.All<Document>().Where(document => document.StepId == stepId && document.Direction == direction));

        /// <summary>The sheet of a step as the requester sees it, its documents and its uses of outputs of the same map; null without the option.</summary>
        /// <summary>The medium of a document as its code (1.4, Makigami M3), null when not given.</summary>
        private static string? MediumOf(Document document) => document.Medium is { } medium ? Codes.Of(medium) : null;

        /// <summary>The place of a document, unless the options leave the places out.</summary>
        private string? LocationOf(Document document) => options.WithLocations ? document.Location : null;

        private PmapSheet? Sheet(Step step, Dictionary<Guid, string> outputIds)
        {
            if (!options.WithSheets || StepTypes.HasNoContent(step.StepType))
                return null;
            var viewer = options.ViewerOf?.Invoke(step) ?? new SheetViewer(false, false);
            var content = Visible(viewer).ContentOf(step.Id) ?? SheetContent.Empty;
            var outputs = Documents(step.Id, DocumentDirection.Output).Select(document => Entry(document, outputIds[document.Id], null)).ToList();
            var inputs = Documents(step.Id, DocumentDirection.Input).Select(document => Entry(document, null, document.WaitHours)).ToList();
            var uses = workspace.All<DocumentUse>()
                .Where(use => use.StepId == step.Id && outputIds.ContainsKey(use.DocumentId))
                .OrderBy(use => outputIds[use.DocumentId], StringComparer.Ordinal)
                .Select(use => Use(use, outputIds[use.DocumentId])).ToList();
            var translated = TextsOf(step, viewer);
            // Each text in the language of the file, the content seen in another language as its translation (`Turned`).
            var file = FileLanguage;
            var actor = translated.InFile(TranslationField.Actor, content.Actor, file);
            var purpose = translated.InFile(TranslationField.Purpose, content.Purpose, file);
            var freeText = translated.InFile(TranslationField.FreeText, content.FreeText, file);
            // The names of tools have their translations under the project: their text alone is turned here, towards the project that names them.
            var named = workspace.Project.SourceLanguage;
            var tools = translated.InFile(TranslationField.Tools, content.Tools, named).Text;
            var procedure = content.Procedure.Select((task, line) =>
            {
                var text = translated.InFile(TranslationField.Text, task.Text, file, line);
                var tool = translated.InFile(TranslationField.Tool, task.Tool, named, line).Text;
                return new PmapTask(text.Text!, tool, task.Nature is { } nature ? Codes.Of(nature) : null) { Id = OperationId(task), Translations = text.Translations };
            }).ToList();
            TooLong += translated.TooLong;
            Cite(tools, procedure.Select(task => task.Tool));
            var sheet = new PmapSheet(actor.Text, purpose.Text, tools, content.Frequency is { } often ? Codes.Of(often) : null,
                content.DurationMinutes, procedure, freeText.Text, outputs, inputs, uses)
            {
                ActorTranslations = actor.Translations,
                PurposeTranslations = purpose.Translations,
                FreeTextTranslations = freeText.Translations,
                LeadTime = content.LeadTime is { } lead ? new PmapLeadTime(lead.Value, Codes.Of(lead.Unit)) : null,
                DurationMinMinutes = content.DurationMinMinutes,
                DurationMaxMinutes = content.DurationMaxMinutes,
                // The numbers as the viewer sees them (the draft or the latest validated version), never read from the sheet itself.
                Rules = options.Rules == PmapRuleMode.None ? [] : content.RuleIds,
            };
            return sheet.IsEmpty ? null : sheet;
        }

        /// <summary>A document of a step as the file carries it, its name in the language of the file (`Turned`).</summary>
        private PmapDocumentEntry Entry(Document document, string? id, decimal? waitHours)
        {
            var (name, translations) = InFile(TranslationObject.Document, document.Id, TranslationField.Name, document.Name, document.SourceLanguage);
            return new PmapDocumentEntry(id, name, LocationOf(document), document.ShareConfirmed, waitHours) { Medium = MediumOf(document), Translations = translations };
        }

        private PmapUse Use(DocumentUse use, string document)
        {
            var painPoint = use.PainPointId is { } id ? workspace.Find<PainPoint>(PainPoint.KeyOf(id)) : null;
            var whole = options.Extras is not null || options.WithPainPointStates;
            var description = painPoint is null ? (Text: (string?)null, Translations: None)
                : InFileOrNone(TranslationObject.PainPoint, painPoint.Id, TranslationField.Description, painPoint.Description, painPoint.SourceLanguage);
            var action = painPoint is null ? (Text: (string?)null, Translations: None)
                : InFileOrNone(TranslationObject.PainPoint, painPoint.Id, TranslationField.Action, painPoint.Action, painPoint.SourceLanguage);
            return new PmapUse(document, use.WaitHours, use.PercentCompleteAccurate, description.Text, painPoint?.LostHoursPerMonth)
            {
                Action = action.Text,
                Owner = painPoint?.Owner,
                DueDate = painPoint?.DueDate,
                // Its code and its status in a whole copy and in the view (1.5): an opening does not raise again a pain point
                // dealt with, the view does not draw it as open.
                PainPointCode = whole ? painPoint?.Code : null,
                PainPointStatus = whole && painPoint is not null ? Codes.Of(painPoint.Status) : null,
                PainPointTranslations = description.Translations,
                ActionTranslations = action.Translations,
            };
        }

        /// <summary>The texts of an object in the languages other than its language of origin, by language.</summary>
        public Dictionary<string, string> Translations(TranslationObject type, Guid id)
        {
            var original = TranslationRules.Original(workspace, type, id);
            var kept = TranslationRules.Of(workspace, type, id).Where(pair => pair.Key != original.Language).ToList();
            StaleCore += kept.Count(pair => pair.Value.Stale);
            return kept.ToDictionary(pair => pair.Key, pair => pair.Value.Text, StringComparer.Ordinal);
        }

        /// <summary>
        /// The text of a lane, a step, a flow or a summary with its translations, as a file of the language of its project
        /// carries them (`Turned`). A copy without the additions, given to the assistant, keeps the words written: a
        /// proposal made of it is compared with them (`ProposalPlan`), and a label only turned would be taken as rewritten.
        /// The reading asked as written gives them with their language, the only one that says it.
        /// </summary>
        private (string? Text, IReadOnlyDictionary<string, string> Translations, string? Written) InFile(TranslationObject type, Guid id)
        {
            var original = TranslationRules.Original(workspace, type, id);
            var translations = Translations(type, id);
            if (original.Text is not { } text || !options.WithAdditions)
                return (original.Text, translations, null);
            if (options.StructureAsWritten)
                return (text, translations, original.Language);
            var (turned, beside) = Turned(type, TranslationRules.FieldOf(type), text, original.Language, translations);
            return (turned, beside, null);
        }
    }
}
