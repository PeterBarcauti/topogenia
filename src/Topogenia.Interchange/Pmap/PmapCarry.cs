// PmapCarry.cs
// A proposal opened as a new project with what the steps of its map of origin hold (ADR 082): their sheets, their entries, their translations and their notes carried by their codes, every text in the language of the project opened (ADR 163), the uses left without their output dropped, no note of the origin lost (1.7).

using Topogenia.Domain.Sheets;

namespace Topogenia.Interchange.Pmap;

/// <summary>
/// The content of a map of origin carried into a proposal of the assistant opened as a new project (ADR 082, decision of
/// the owner of the product: a process brought back to one level always opens as a new project). The model writes the
/// structure with the codes of the steps of origin; the application carries, for each step whose identifier is one of
/// them, what the proposal leaves out or cannot say (`PmapCarry.Entries`): its sheet, field by field; its value class, when
/// the step may bear one (a proposal never takes a class away, ADR 095 point 11, audit 3.1 V2 4.6.2); its roles, its volume,
/// its comment of presentation, its mark « to check »; its translations of the languages the proposal does not give, while
/// its label is the one of origin, as for a lane, a flow, a summary and the description of the project (`PmapCarry.Words`).
/// A lane keeps its colour and its headcount, a flow its share and its route, the project its glossary and its work time.
/// Then, on each map, a use whose output is not on the same map is dropped, as a use asks.
/// The notes of the origin follow (3.6, lot 13 cadrage 2.9 and 3.9, « no note lost »): those of a step kept go before the
/// ones the proposal gives it, those of a flow kept between the same two steps likewise, those of the header of the map
/// of origin to the header of the map proposed; a note whose step, flow or map the proposal did not keep goes to the
/// header of the map proposed, marked « to check », without its offset. The sheets carried keep the translations of their
/// texts, and the names of tools of the origin go with them.
/// </summary>
public static partial class PmapCarry
{
    /// <summary>
    /// The proposal with what it keeps of its origin, whose structure and project are in the words the assistant read
    /// (`PmapOutlineOptions.StructureAsWritten`) and whose sheets and notes are in the language of the proposal already.
    /// </summary>
    public static PmapDocument Of(PmapDocument proposal, PmapDocument origin)
    {
        ArgumentNullException.ThrowIfNull(proposal);
        ArgumentNullException.ThrowIfNull(origin);
        var words = new WordCarry(proposal, origin);
        var notes = new NoteCarry(origin.Map);
        var map = notes.Carried(Settled(words.Carried(proposal.Map)), origin.Map);
        return WithTools(proposal with { Map = map with { Notes = [.. map.Notes, .. notes.Left()] }, Project = words.Carried(proposal.Project) }, origin);
    }

    /// <summary>
    /// The document with the names of tools of the origin and of the proposal. The sheets carried cite the tools in the
    /// language of the project of origin: opened in another one, each takes its name in it, as a tool of a file inserted
    /// does (<see cref="PmapBuild"/>), two tools translated alike staying two. A tool the proposal cites by its new name is
    /// that one; by the name the assistant read, it is turned with the others.
    /// </summary>
    private static PmapDocument WithTools(PmapDocument carried, PmapDocument origin)
    {
        var proposed = carried.Project.ToolTranslations;
        var known = PmapBuild.CitedIn(origin.Map).ToHashSet(ProjectTools.Comparer);
        var turned = PmapBuild.WithToolsIn(carried with { Project = carried.Project with { ToolTranslations = Tools([.. origin.Project.ToolTranslations, .. proposed]) } },
            origin.Project.Language, carried.Project.Language, known.Contains, name => name);
        return turned with { Project = turned.Project with { ToolTranslations = Tools([.. turned.Project.ToolTranslations, .. proposed]) } };
    }

    /// <summary>
    /// The names of tools given, one entry for a name whatever its case: in its first spelling, a language given again
    /// taking its last text. The origin comes first, then the proposal, whose translations win.
    /// </summary>
    private static List<PmapToolName> Tools(IReadOnlyList<PmapToolName> tools)
    {
        var merged = new List<PmapToolName>();
        var places = new Dictionary<string, int>(ProjectTools.Comparer);
        foreach (var tool in tools)
        {
            if (places.TryAdd(tool.Name, merged.Count))
            {
                merged.Add(tool);
                continue;
            }
            var at = places[tool.Name];
            var translations = merged[at].Translations.ToDictionary(pair => pair.Key, pair => pair.Value, StringComparer.Ordinal);
            foreach (var (language, text) in tool.Translations)
                translations[language] = text;
            merged[at] = merged[at] with { Translations = translations };
        }
        return merged;
    }

    /// <summary>
    /// The notes of a map of origin and of every level below it, each given once to the proposal: to the step of the same
    /// identifier, to the flow between the same two steps, to the header of the map that stands for its own (the root, or the
    /// detail of a step kept with a detail); the ones no anchor took are <see cref="Left"/>.
    /// </summary>
    private sealed class NoteCarry
    {
        private readonly Dictionary<string, IReadOnlyList<PmapNote>> ofSteps = new(StringComparer.Ordinal);
        private readonly Dictionary<(string Source, string Target), IReadOnlyList<PmapNote>> ofFlows = [];
        private readonly Dictionary<string, IReadOnlyList<PmapNote>> ofDetails = new(StringComparer.Ordinal);
        private readonly List<IReadOnlyList<PmapNote>> order = [];
        private readonly HashSet<IReadOnlyList<PmapNote>> given = new(ReferenceEqualityComparer.Instance);

        public NoteCarry(PmapMap origin) => Index(origin, null);

        private void Index(PmapMap map, string? parent)
        {
            if (map.Notes.Count > 0)
            {
                order.Add(map.Notes);
                if (parent is not null)
                    ofDetails[parent] = map.Notes;
            }
            foreach (var step in map.Steps.Where(step => step.Notes.Count > 0))
            {
                ofSteps[step.Id] = step.Notes;
                order.Add(step.Notes);
            }
            foreach (var flow in map.Flows.Where(flow => flow.Notes.Count > 0))
            {
                ofFlows[(flow.Source, flow.Target)] = flow.Notes;
                order.Add(flow.Notes);
            }
            foreach (var step in map.Steps.Where(step => step.SubMap is not null))
                Index(step.SubMap!, step.Id);
        }

        /// <summary>A map of the proposal with the notes of the origin its header, its steps and its flows take, before their own.</summary>
        public PmapMap Carried(PmapMap map, PmapMap? origin) => map with
        {
            Notes = origin is { Notes.Count: > 0 } ? [.. Take(origin.Notes), .. map.Notes] : map.Notes,
            Steps = [.. map.Steps.Select(step => step with
            {
                Notes = ofSteps.TryGetValue(step.Id, out var notes) ? [.. Take(notes), .. step.Notes] : step.Notes,
                SubMap = step.SubMap is { } sub ? Carried(sub, ofDetails.TryGetValue(step.Id, out var header) ? new PmapMap([], [], []) { Notes = header } : null) : null,
            })],
            Flows = [.. map.Flows.Select(flow => ofFlows.TryGetValue((flow.Source, flow.Target), out var notes)
                ? flow with { Notes = [.. Take(notes), .. flow.Notes] } : flow)],
        };

        private IReadOnlyList<PmapNote> Take(IReadOnlyList<PmapNote> notes) => given.Add(notes) ? notes : [];

        /// <summary>The notes no anchor of the proposal took, in the order of the origin: marked « to check », without offset.</summary>
        public IEnumerable<PmapNote> Left() =>
            order.Where(notes => !given.Contains(notes)).SelectMany(notes => notes).Select(note => note with { NeedsReview = true, OffsetX = null, OffsetY = null });
    }

    /// <summary>
    /// The documents of the steps kept, each known by its identifier of origin, else by its name: a document takes of its
    /// origin the translations of its name while it is not rewritten, and its place, its medium and its waiting time when
    /// the proposal leaves them out. An output may take another identifier: the uses of origin follow it there. One the
    /// proposal gives to another step has left the former: an identifier names one output of the project.
    /// </summary>
    private sealed class DocumentCarry(PmapMap proposal, SheetWords words)
    {
        /// <summary>The identifiers of the outputs the proposal gives, on whatever step.</summary>
        private readonly HashSet<string> written = Outputs(proposal).ToHashSet(StringComparer.Ordinal);

        /// <summary>The identifier of each output of origin in the proposal.</summary>
        private readonly Dictionary<string, string> names = new(StringComparer.Ordinal);

        /// <summary>The identifier an output of origin goes by in the project opened.</summary>
        public string NameOf(string document) => names.GetValueOrDefault(document, document);

        /// <summary>The documents of one direction of a step kept: the list the proposal gives is the whole list, none given keeps the one of origin.</summary>
        public IReadOnlyList<PmapDocumentEntry> Carried(IReadOnlyList<PmapDocumentEntry> given, IReadOnlyList<PmapDocumentEntry> kept)
        {
            if (given.Count == 0)
                return [.. kept.Where(entry => !IsWritten(entry))];
            var found = Paired(given, kept, (entry, from) => entry.Id is not null && entry.Id == from.Id, (entry, from) => words.Same(entry.Name, from.Name, from.Translations));
            return [.. given.Select((entry, rank) => found[rank] is { } from ? Carried(entry, from) : entry)];
        }

        private static IEnumerable<string> Outputs(PmapMap map) =>
            map.Steps.SelectMany(step => (step.Sheet?.Outputs.Select(output => output.Id).OfType<string>() ?? []).Concat(step.SubMap is { } sub ? Outputs(sub) : []));

        private bool IsWritten(PmapDocumentEntry entry) => entry.Id is { } id && written.Contains(id);

        private PmapDocumentEntry Carried(PmapDocumentEntry entry, PmapDocumentEntry from)
        {
            if (entry.Id is { } name && from.Id is { } former)
                names[former] = name;
            var (text, translations) = words.Held(entry.Name, entry.Translations, from.Name, from.Translations);
            return entry with
            {
                Id = entry.Id ?? (IsWritten(from) ? null : from.Id), Name = text!, Translations = translations,
                // A share is confirmed for a place: said of another one, it is the word of the proposal alone.
                ShareConfirmed = entry.ShareConfirmed || (from.ShareConfirmed && (entry.Location is null || entry.Location == from.Location)),
                Location = entry.Location ?? from.Location, Medium = entry.Medium ?? from.Medium, WaitHours = entry.WaitHours ?? from.WaitHours,
            };
        }
    }

    /// <summary>A step that may bear a value class: a type with content, and no detail holding steps (its detail carries the classes).</summary>
    private static bool MayBearClass(PmapStep step, PmapMap? sub) =>
        sub is not { Steps.Count: > 0 } && !HasNoContent(step);

    /// <summary>The uses of each map kept when their output is one of another step of the same map.</summary>
    private static PmapMap Settled(PmapMap map)
    {
        var outputs = map.Steps.Where(step => step.Sheet is not null)
            .SelectMany(step => step.Sheet!.Outputs.Where(output => output.Id is not null).Select(output => (Output: output.Id!, Step: step.Id)))
            .GroupBy(pair => pair.Output, StringComparer.Ordinal).ToDictionary(group => group.Key, group => group.First().Step, StringComparer.Ordinal);
        return map with
        {
            Steps = [.. map.Steps.Select(step => step with
            {
                SubMap = step.SubMap is { } sub ? Settled(sub) : null,
                Sheet = step.Sheet is { } sheet
                    ? sheet with { Uses = [.. sheet.Uses.Where(use => outputs.TryGetValue(use.Document, out var producer) && producer != step.Id)] }
                    : null,
            })],
        };
    }
}
