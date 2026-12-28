// PmapCarry.Words.cs
// The words of the map of origin a proposal opened as a new project keeps (3.6, ADR 082, ADR 163 point 3): each lane, step, flow, summary and description it did not rewrite, turned towards the language of the project opened with its translations, its former words among them.

using Topogenia.Domain.Translations;
using Topogenia.Domain.Values;

namespace Topogenia.Interchange.Pmap;

public static partial class PmapCarry
{
    /// <summary>A text of the origin: its words, the language they are written in and its translations.</summary>
    private sealed record Words(string Text, string Language, IReadOnlyDictionary<string, string> Translations);

    /// <summary>
    /// The structure of a proposal with the words of its origin. The assistant answers in the words it read, which are
    /// those written, whatever their language; the project opened has one language, the one the proposal says. A text the
    /// proposal did not rewrite takes its words in that language when it has some, and its own become a translation
    /// (<see cref="PmapOutline.Turned"/>); a text the proposal wrote takes nothing of the origin. Two objects may then bear
    /// the same words: neither a lane, nor a step, nor a flow is known by them.
    /// </summary>
    private sealed partial class WordCarry
    {
        private readonly PmapDocument origin;
        private readonly string file;
        private readonly Dictionary<string, PmapStep> steps = new(StringComparer.Ordinal);
        private readonly Dictionary<string, PmapLane> lanes = new(StringComparer.Ordinal);
        private readonly Dictionary<(string Source, string Target), PmapFlow> flows = [];
        private readonly List<(PmapMap Map, PmapLane Lane)> placed = [];

        /// <summary>The lanes of the origin by their name, then by the name they are known by in the language of the project opened.</summary>
        private readonly ILookup<string, (PmapMap Map, PmapLane Lane)>[] named;

        public WordCarry(PmapDocument proposal, PmapDocument origin)
        {
            (this.origin, file, sheets) = (origin, proposal.Project.Language, new SheetCarry(proposal.Map, origin.Project.Language));
            Index(origin.Map);
            keepsTheLevels = KeepsTheLevels(proposal.Map, origin.Map);
            named =
            [
                placed.ToLookup(found => found.Lane.Name, StringComparer.Ordinal),
                placed.Where(found => Known(Of(found.Lane)) is not null).ToLookup(found => Known(Of(found.Lane))!, StringComparer.Ordinal),
            ];
        }

        private void Index(PmapMap map)
        {
            foreach (var lane in map.Lanes)
            {
                lanes[lane.Id] = lane;
                placed.Add((map, lane));
            }
            foreach (var flow in map.Flows)
                flows[(flow.Source, flow.Target)] = flow;
            foreach (var step in map.Steps)
            {
                steps[step.Id] = step;
                if (step.SubMap is { } sub)
                    Index(sub);
            }
        }

        /// <summary>The root map of the proposal with what it keeps of the root map of the origin, then the uses of its sheets, whose outputs are all known.</summary>
        public PmapMap Carried(PmapMap map) => sheets.Used(Carried(map, origin.Map), steps);

        /// <summary>A map of the proposal, <paramref name="from"/> being the one of the origin it stands for: the root, or the detail of a step kept; null for a new one.</summary>
        private PmapMap Carried(PmapMap map, PmapMap? from) => map with
        {
            Lanes = [.. map.Lanes.Select(lane => Carried(lane, from))],
            Steps = [.. map.Steps.Select(step => Carried(step, map, from))],
            Flows = [.. map.Flows.Select(flow => Carried(flow, map, from))],
            Summary = map.Summary is { } summary && from?.Summary is { } kept ? Carried(summary, kept) : map.Summary,
        };

        /// <summary>
        /// The project of the proposal: the glossary of the origin, which no proposal says; its work time, when the proposal
        /// leaves it out; the description it did not rewrite with its translations.
        /// </summary>
        public PmapProject Carried(PmapProject project)
        {
            var from = origin.Project;
            var carried = project with
            {
                Glossary = from.Glossary, WorkdayHours = project.WorkdayHours ?? from.WorkdayHours, FteHoursPerMonth = project.FteHoursPerMonth ?? from.FteHoursPerMonth,
            };
            if (project.Description is not { } description || from.Description is not { } kept)
                return carried;
            var (text, translations) = Kept(TranslationObject.Project, TranslationField.Description, description, project.DescriptionTranslations,
                new Words(kept, from.Language, from.DescriptionTranslations));
            return carried with { Description = text, DescriptionTranslations = translations };
        }

        private PmapSummary Carried(PmapSummary summary, PmapSummary kept)
        {
            var (text, translations) = Kept(TranslationObject.Summary, TranslationField.Label, summary.Text, summary.Translations,
                new Words(kept.Text, Written(kept.WrittenLanguage), kept.Translations));
            return summary with { Text = text, Translations = translations };
        }

        /// <summary>A lane with its words, its colour, its headcount and its mark « to check »; one renamed is known by its identifier alone, and its name was read again.</summary>
        private PmapLane Carried(PmapLane lane, PmapMap? from)
        {
            if (Former(lane, from) is not { } kept)
                return lane;
            var words = Of(kept);
            var (text, translations) = Kept(TranslationObject.Lane, TranslationField.Name, lane.Name, lane.Translations, words);
            return lane with
            {
                Name = text, Translations = translations, Color = lane.Color ?? kept.Color,
                Headcount = lane.Headcount ?? (lane.Type == Codes.Of(LaneType.System) ? null : kept.Headcount),
                NeedsReview = lane.NeedsReview || (kept.NeedsReview && Says(lane.Name, words)),
            };
        }

        /// <summary>
        /// A step with its words and what the step of origin of its code holds: its sheet, its value class, its volume, its
        /// roles, its comment of presentation and its mark « to check » (while its label is not rewritten, as in place); then
        /// the map below it.
        /// </summary>
        private PmapStep Carried(PmapStep step, PmapMap map, PmapMap? from)
        {
            var kept = steps.GetValueOrDefault(step.Id);
            var sub = step.SubMap is { } detail ? Carried(detail, kept?.SubMap) : kept is null ? null : DetailOf(step, kept);
            if (kept is null)
                return step with { SubMap = sub };
            var words = new Words(kept.Label, Written(kept.WrittenLanguage), kept.Translations);
            var (text, translations) = Kept(TranslationObject.Step, TranslationField.Label, step.Label, step.Translations, words);
            return step with
            {
                Label = text, Translations = translations, SubMap = sub,
                Sheet = HasNoContent(step) ? step.Sheet : sheets.Carried(step.Sheet, kept.Sheet),
                ValueClass = MayBearClass(step, sub) ? step.ValueClass ?? kept.ValueClass : null,
                Volume = step.Volume ?? (step.Type == Codes.Of(StepType.Start) ? kept.Volume : null),
                Raci = Roles(step, kept, map, from),
                Comment = step.Comment ?? kept.Comment,
                NeedsReview = step.NeedsReview || (kept.NeedsReview && Says(step.Label, words)),
            };
        }

        /// <summary>
        /// A flow between the same two steps with its words, its share, its route, its comment of presentation and its mark
        /// « to check »; one whose label the proposal leaves out takes none.
        /// </summary>
        private PmapFlow Carried(PmapFlow flow, PmapMap map, PmapMap? from)
        {
            if (!flows.TryGetValue((flow.Source, flow.Target), out var kept))
                return flow;
            var carried = flow with { Share = ShareOf(flow, kept, map), Route = RouteOf(flow, kept, map, from), Comment = flow.Comment ?? kept.Comment };
            if (flow.Label is not { } label || kept.Label is not { } former)
                return carried with { NeedsReview = flow.NeedsReview || (kept.NeedsReview && flow.Label == kept.Label) };
            var words = new Words(former, Written(kept.WrittenLanguage), kept.Translations);
            var (text, translations) = Kept(TranslationObject.Flow, TranslationField.Label, label, flow.Translations, words);
            return carried with { Label = text, Translations = translations, NeedsReview = flow.NeedsReview || (kept.NeedsReview && Says(label, words)) };
        }

        /// <summary>
        /// The lane of the origin a lane of the proposal is: the one of its identifier while it has its name; otherwise, the
        /// identifiers being often those of the assistant, the one of its name, on the map it comes from first, then on
        /// every map read (a step brought up or down takes its lane along).
        /// </summary>
        private PmapLane? LaneOf(PmapLane lane, PmapMap? from)
        {
            if (lanes.TryGetValue(lane.Id, out var same) && (same.Name == lane.Name || Known(Of(same)) == lane.Name))
                return same;
            foreach (var near in new[] { true, false })
            {
                foreach (var by in named)
                {
                    var found = by[lane.Name].Where(candidate => !near || ReferenceEquals(candidate.Map, from)).Select(candidate => candidate.Lane).ToList();
                    if (found.Count > 0)
                        return Agreed(found);
                }
            }
            return null;
        }

        /// <summary>What several lanes of one name say alike: the translations, the colour and the headcount none of them disputes, a mark one of them bears; nothing when they are not the same word of the same language.</summary>
        private static PmapLane? Agreed(List<PmapLane> found)
        {
            var first = found[0];
            if (found.Exists(lane => lane.Name != first.Name || lane.WrittenLanguage != first.WrittenLanguage))
                return null;
            return first with
            {
                Translations = found.SelectMany(lane => lane.Translations).GroupBy(pair => pair.Key, pair => pair.Value, StringComparer.Ordinal)
                    .Where(texts => texts.Distinct(StringComparer.Ordinal).Count() == 1).ToDictionary(texts => texts.Key, texts => texts.First(), StringComparer.Ordinal),
                Color = found.TrueForAll(lane => lane.Color == first.Color) ? first.Color : null,
                Headcount = found.TrueForAll(lane => lane.Headcount == first.Headcount) ? first.Headcount : null,
                NeedsReview = found.Exists(lane => lane.NeedsReview),
            };
        }

        /// <summary>The language of a text of the structure of the origin: the one its reading says, the one of its document otherwise.</summary>
        private string Written(string? language) => language ?? origin.Project.Language;

        private Words Of(PmapLane lane) => new(lane.Name, Written(lane.WrittenLanguage), lane.Translations);

        /// <summary>The words a text of another language is known by in the language of the project opened, null without them.</summary>
        private string? Known(Words words) => LocalizedText.TakesTranslationIn(file, words.Language) ? words.Translations.GetValueOrDefault(file) : null;

        /// <summary>Whether a text of the proposal is the one of its origin, in its words or in those it is known by in the language of the project opened.</summary>
        private bool Says(string text, Words kept) => text == kept.Text || text == Known(kept);

        /// <summary>
        /// A text of the proposal and its translations with those of its origin, a language the proposal gives winning. The
        /// text is the one of origin when it has its words, or those the origin is known by in the language of the project
        /// opened: the assistant may have written the translation it read. Any other text is new, and keeps what the
        /// proposal says of it alone.
        /// </summary>
        private (string Text, IReadOnlyDictionary<string, string> Translations) Kept(TranslationObject type, TranslationField field, string text,
            IReadOnlyDictionary<string, string> given, Words kept)
        {
            var asWritten = text == kept.Text;
            if (!Says(text, kept))
                return (text, given);
            var translations = kept.Translations.ToDictionary(pair => pair.Key, pair => pair.Value, StringComparer.Ordinal);
            if (!asWritten)
                translations[kept.Language] = kept.Text;
            foreach (var (language, translation) in given)
                translations[language] = translation;
            if (asWritten)
                return PmapOutline.Turned(kept.Text, kept.Language, translations, file, TranslationRules.OriginalMaxLength(type, field));
            translations.Remove(file);
            return (text, translations);
        }
    }
}
