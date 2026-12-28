// PmapCarry.Entries.cs
// What a lane, a step, a flow or a sheet kept takes of its origin when the proposal leaves it out or cannot say it (3.6, ADR 082 point 7): a proposal opened as a new project clears no entry, as one applied in place.

using Topogenia.Domain.Values;

namespace Topogenia.Interchange.Pmap;

public static partial class PmapCarry
{
    private static bool HasNoContent(PmapStep step) => StepTypes.HasNoContent(Codes.Parse<StepType>(step.Type, "type"));

    /// <summary>
    /// The sheet of a step kept: what the proposal writes, then what it leaves out as the sheet of origin says it. The
    /// assistant reads a sheet without the translations of its texts, the rules it cites and the status of its pain points:
    /// an answer that copies one never means to take them away. A list the proposal gives (the procedure, the documents, the
    /// uses) is the whole list, each line, document or use of the origin it holds keeping what it does not say; a text
    /// rewritten keeps nothing of the former one, as a label does (ADR 163, point 3).
    /// </summary>
    private sealed class SheetCarry(PmapMap proposal, string read)
    {
        private readonly SheetWords words = new(read);
        private readonly DocumentCarry documents = new(proposal, new(read));

        /// <summary>The sheet of a step kept, its uses still those the proposal gives: they join once every output is known (<see cref="Used"/>).</summary>
        public PmapSheet? Carried(PmapSheet? given, PmapSheet? kept)
        {
            if (kept is null)
                return given;
            if (given is null)
                return kept with { Uses = [], Outputs = documents.Carried([], kept.Outputs) };
            var actor = words.Held(given.Actor, given.ActorTranslations, kept.Actor, kept.ActorTranslations);
            var purpose = words.Held(given.Purpose, given.PurposeTranslations, kept.Purpose, kept.PurposeTranslations);
            var freeText = words.Held(given.FreeText, given.FreeTextTranslations, kept.FreeText, kept.FreeTextTranslations);
            return Timed(given, kept) with
            {
                Actor = actor.Text, ActorTranslations = actor.Translations,
                Purpose = purpose.Text, PurposeTranslations = purpose.Translations,
                FreeText = freeText.Text, FreeTextTranslations = freeText.Translations,
                Tools = given.Tools ?? kept.Tools,
                Frequency = given.Frequency ?? kept.Frequency,
                LeadTime = given.LeadTime ?? kept.LeadTime,
                Procedure = Procedure(given.Procedure, kept.Procedure),
                Outputs = documents.Carried(given.Outputs, kept.Outputs),
                Inputs = documents.Carried(given.Inputs, kept.Inputs),
                Rules = kept.Rules,
            };
        }

        /// <summary>The duration and its bounds, one left out kept while it stays in order with those the proposal gives (<see cref="DurationBounds"/>).</summary>
        private static PmapSheet Timed(PmapSheet given, PmapSheet kept)
        {
            var (min, max) = (given.DurationMinMinutes, given.DurationMaxMinutes);
            var duration = given.DurationMinutes ?? (DurationBounds.AreOrdered(min, kept.DurationMinutes, max) ? kept.DurationMinutes : null);
            min ??= DurationBounds.AreOrdered(kept.DurationMinMinutes, duration, max) ? kept.DurationMinMinutes : null;
            max ??= DurationBounds.AreOrdered(min, duration, kept.DurationMaxMinutes) ? kept.DurationMaxMinutes : null;
            return given with { DurationMinutes = duration, DurationMinMinutes = min, DurationMaxMinutes = max };
        }

        private IReadOnlyList<PmapTask> Procedure(IReadOnlyList<PmapTask> given, IReadOnlyList<PmapTask> kept)
        {
            if (given.Count == 0)
                return kept;
            var lines = Paired(given, kept, (line, from) => words.Same(line.Text, from.Text, from.Translations));
            return [.. given.Select((line, rank) =>
            {
                if (lines[rank] is not { } from)
                    return line;
                var text = words.Held(line.Text, line.Translations, from.Text, from.Translations);
                return line with { Text = text.Text!, Translations = text.Translations, Tool = line.Tool ?? from.Tool, Nature = line.Nature ?? from.Nature };
            })];
        }

        /// <summary>A map of the proposal with the uses of its steps kept, each output known by the identifier the proposal gives it.</summary>
        public PmapMap Used(PmapMap map, IReadOnlyDictionary<string, PmapStep> steps) => map with
        {
            Steps = [.. map.Steps.Select(step => step with
            {
                SubMap = step.SubMap is { } sub ? Used(sub, steps) : null,
                Sheet = step.Sheet is { } sheet && steps.TryGetValue(step.Id, out var kept) && kept.Sheet is { } from ? sheet with { Uses = Uses(sheet.Uses, from.Uses) } : step.Sheet,
            })],
        };

        private IReadOnlyList<PmapUse> Uses(IReadOnlyList<PmapUse> given, IReadOnlyList<PmapUse> kept)
        {
            var known = kept.Select(use => use with { Document = documents.NameOf(use.Document) }).DistinctBy(use => use.Document, StringComparer.Ordinal).ToList();
            return given.Count == 0 ? known : [.. given.Select(use => known.Find(from => from.Document == use.Document) is { } from ? Carried(use, from) : use)];
        }

        /// <summary>
        /// A use of an output the step used already. Its pain point is the one of origin while the proposal does not write
        /// another description: it then keeps its status, its plan and its translations. Another description is another pain
        /// point, reported, which takes nothing of the former one.
        /// </summary>
        private PmapUse Carried(PmapUse use, PmapUse from)
        {
            var timed = use with { WaitHours = use.WaitHours ?? from.WaitHours, PercentCompleteAccurate = use.PercentCompleteAccurate ?? from.PercentCompleteAccurate };
            if (from.PainPoint is null || (use.PainPoint is { } written && !words.Same(written, from.PainPoint, from.PainPointTranslations)))
                return timed;
            var painPoint = words.Held(use.PainPoint, use.PainPointTranslations, from.PainPoint, from.PainPointTranslations);
            var action = words.Held(use.Action, use.ActionTranslations, from.Action, from.ActionTranslations);
            return timed with
            {
                PainPoint = painPoint.Text, PainPointTranslations = painPoint.Translations,
                Action = action.Text, ActionTranslations = action.Translations,
                LostHoursPerMonth = use.LostHoursPerMonth ?? from.LostHoursPerMonth,
                Owner = use.Owner ?? from.Owner,
                DueDate = use.DueDate ?? from.DueDate,
                PainPointCode = from.PainPointCode, PainPointStatus = from.PainPointStatus,
            };
        }
    }

    /// <summary>
    /// The texts of the sheets of the origin, read in the language of the project opened with their translations beside
    /// them (`PmapOutlineOptions.Language`). The words the assistant read are those of the language of the project of
    /// origin, <paramref name="read"/>: the text itself, or its translation when the proposal opens a project of another one.
    /// </summary>
    private sealed class SheetWords(string read)
    {
        /// <summary>Whether a text of the proposal is the one of origin, not rewritten.</summary>
        public bool Same(string given, string kept, IReadOnlyDictionary<string, string> translations) => given == kept || given == translations.GetValueOrDefault(read);

        /// <summary>A text and its translations: those of origin while the proposal leaves the text out or as it was, a language it gives winning; its own otherwise.</summary>
        public (string? Text, IReadOnlyDictionary<string, string> Translations) Held(string? given, IReadOnlyDictionary<string, string> translations, string? kept,
            IReadOnlyDictionary<string, string> known)
        {
            if (kept is null || (given is not null && !Same(given, kept, known)))
                return (given, translations);
            return (kept, translations.Count == 0 ? known : known.Where(pair => !translations.ContainsKey(pair.Key)).Concat(translations).ToDictionary(StringComparer.Ordinal));
        }
    }

    /// <summary>For each item given, the one of origin it is, taken once: by the first way of knowing it for every item, then by the next one.</summary>
    private static T?[] Paired<T>(IReadOnlyList<T> given, IReadOnlyList<T> kept, params Func<T, T, bool>[] ways)
        where T : class
    {
        var found = new T?[given.Count];
        var left = kept.ToList();
        foreach (var same in ways)
        {
            for (var rank = 0; rank < given.Count; rank++)
            {
                if (found[rank] is null && left.Find(from => same(given[rank], from)) is { } from)
                {
                    found[rank] = from;
                    left.Remove(from);
                }
            }
        }
        return found;
    }

    private sealed partial class WordCarry
    {
        private static readonly PmapMap NoMap = new([], [], []);

        private readonly SheetCarry sheets;

        private readonly bool keepsTheLevels;

        /// <summary>
        /// Whether every step of origin named by the proposal is on its map still, or under a new step of it: what an
        /// application in place would take (ADR 082, points 3 and 4).
        /// </summary>
        private bool KeepsTheLevels(PmapMap map, PmapMap from) => map.Steps.All(step => steps.TryGetValue(step.Id, out var kept)
            ? from.Steps.Any(found => found.Id == step.Id) && (step.SubMap is not { } detail || KeepsTheLevels(detail, kept.SubMap ?? NoMap))
            : step.SubMap is not { } added || KeepsTheLevels(added, from));

        /// <summary>
        /// The detail of a step kept that the proposal does not speak of: the assistant reads the map open alone, and in place
        /// the detail stays. A proposal that changes the levels says itself what becomes of them, and its preview names the
        /// steps it leaves out: nothing is added to it. The notes come after, with those of every other map (`NoteCarry`).
        /// </summary>
        private PmapMap? DetailOf(PmapStep step, PmapStep kept) =>
            keepsTheLevels && kept.SubMap is { Steps.Count: > 0 } detail && !HasNoContent(step) ? Carried(WithoutNotes(detail), detail) : null;

        /// <summary>A map of origin and its levels without their notes; a level without a step, which holds its notes alone, is not one.</summary>
        private static PmapMap WithoutNotes(PmapMap map) => map with
        {
            Notes = [],
            Steps = [.. map.Steps.Select(step => step with { Notes = [], SubMap = step.SubMap is { Steps.Count: > 0 } sub ? WithoutNotes(sub) : null })],
            Flows = [.. map.Flows.Select(flow => flow with { Notes = [] })],
        };

        /// <summary>
        /// The lane of the origin a lane of the proposal is: the one of its name (<see cref="LaneOf"/>), else, renamed, the one
        /// of its identifier on the map it stands for, as in place. A code of another map is not a renaming: the assistant did
        /// not read that map, and may give the code to a lane it adds.
        /// </summary>
        private PmapLane? Former(PmapLane lane, PmapMap? from) => LaneOf(lane, from) ?? from?.Lanes.FirstOrDefault(found => found.Id == lane.Id);

        /// <summary>
        /// The lane of a map of the proposal that stands for a lane of the origin: the one of its identifier, unless its name
        /// says it is another one, else the one of its name (a step brought up or down finds its lanes on its new map).
        /// </summary>
        private string? LaneFor(string code, PmapMap map, PmapMap? from)
        {
            if (!lanes.TryGetValue(code, out var lane))
                return null;
            var known = Known(Of(lane));
            return (map.Lanes.FirstOrDefault(found => found.Id == code && Former(found, from) is { } former && former.Name == lane.Name)
                ?? map.Lanes.FirstOrDefault(found => found.Name == lane.Name || found.Name == known))?.Id;
        }

        /// <summary>
        /// The roles of a step kept: those the proposal gives, then those of origin on the lanes it says nothing of, as in
        /// place (« a proposal never clears a role »). A lane it moved the step to holds its R, and its approver, when it
        /// names one, takes the place of the former.
        /// </summary>
        private IReadOnlyDictionary<string, string> Roles(PmapStep step, PmapStep kept, PmapMap map, PmapMap? from)
        {
            if (kept.Raci.Count == 0 || HasNoContent(step))
                return step.Raci;
            var roles = new Dictionary<string, string>(step.Raci, StringComparer.Ordinal);
            foreach (var (code, role) in kept.Raci)
            {
                if (LaneFor(code, map, from) is { } lane && lane != step.Lane && !(role == Codes.Of(RaciRole.A) && roles.ContainsValue(role)))
                    roles.TryAdd(lane, role);
            }
            return roles;
        }

        /// <summary>The share of the cases a flow kept had, while its step still shares them.</summary>
        private static decimal? ShareOf(PmapFlow flow, PmapFlow kept, PmapMap map) =>
            flow.Share ?? (map.Steps.First(step => step.Id == flow.Source) is var source && StepTypes.SharesItsCases(Codes.Parse<StepType>(source.Type, "type")) ? kept.Share : null);

        /// <summary>
        /// The route a person drew for a flow kept, which the assistant never reads: its sides follow its steps; its passage
        /// is let go once one of them left its cell or its map (ADR 091, point 5).
        /// </summary>
        private PmapRoute? RouteOf(PmapFlow flow, PmapFlow kept, PmapMap map, PmapMap? from)
        {
            if (kept.Route is not { } route)
                return flow.Route;
            var via = route.Via is { } passage && InItsCell(flow.Source, map, from) && InItsCell(flow.Target, map, from) ? passage : null;
            if (via?.Lane is { } code)
                via = LaneFor(code, map, from) is { } lane ? via with { Lane = lane } : null;
            return route.From is null && route.To is null && via is null ? null : route with { Via = via };
        }

        /// <summary>Whether a step is on its map of origin still, in the same cell.</summary>
        private bool InItsCell(string id, PmapMap map, PmapMap? from) =>
            map.Steps.FirstOrDefault(step => step.Id == id) is { } here && from?.Steps.FirstOrDefault(step => step.Id == id) is { } there
            && here.Column == there.Column && here.Row == there.Row && here.Lane == LaneFor(there.Lane, map, from);
    }
}
