// PmapLaneMatch.cs
// The lanes read on a photo matched by their name with the lanes of the map of the step they detail (3.7, lot B, decision 168): the key that compares two names, the three provisional names of the capture prompt, and the fate of each lane read, one rule for the preview and for the build.

using System.Text;
using Topogenia.Domain.Model;
using Topogenia.Domain.Translations;
using Topogenia.Domain.Values;
using Topogenia.Domain.Workspace;

namespace Topogenia.Interchange.Pmap;

/// <summary>
/// What a lane read becomes in the detail: the copy of <paramref name="Source"/>, a lane of the map of the step, whole
/// (<paramref name="Whole"/>) or without its holder nor its headcount (one of several lanes of the map under that name);
/// without a source, a lane made as read. <paramref name="NeedsReview"/>: the mark it bears, the one read or the one of the rule.
/// </summary>
internal sealed record PmapLaneFate(PmapLane Read, Lane? Source, bool Whole, bool NeedsReview);

/// <summary>
/// The rule that matches the lanes of the root map of a document read on a photo with the live lanes of the map of the
/// step it details (never those of the former detail, never those of another map). A doubtful reading is marked, never
/// guessed: accents and inner spaces tell two names apart, and a name read twice is matched once.
/// </summary>
public static class PmapLaneMatch
{
    /// <summary>
    /// The names the capture prompt gives to the single lane of a board drawn without bands, in its three languages. They
    /// are written here and not read from the prompt, which the interchange may not reference; a test of the host, which
    /// sees both, fails when the prompt no longer writes one of them.
    /// </summary>
    public static IReadOnlyList<string> ProvisionalNames { get; } = ["Acteur à préciser", "Actor to be named", "担当者（未設定）"];

    /// <summary>The comparison of two keys: the case is ignored, nothing else.</summary>
    private static readonly StringComparer Keys = StringComparer.OrdinalIgnoreCase;

    /// <summary>
    /// The key that compares a name of lane: its compatibility form (NFKC: full and half width alike in every script, the
    /// ideographic space a space), without the spaces around it, its runs of spaces made one. It only compares: no name
    /// kept is changed.
    /// </summary>
    public static string KeyOf(string name)
    {
        ArgumentNullException.ThrowIfNull(name);
        var key = new StringBuilder(name.Length);
        foreach (var character in name.Normalize(NormalizationForm.FormKC).Trim())
        {
            if (!char.IsWhiteSpace(character))
                key.Append(character);
            else if (key[^1] != ' ')
                key.Append(' ');
        }
        return key.ToString();
    }

    /// <summary>
    /// The fate of each lane of <paramref name="map"/>, in the order of the file, under <paramref name="step"/>; the texts
    /// of the file are in <paramref name="language"/>, the language a lane of the map may be named in by its translation.
    /// </summary>
    internal static IReadOnlyList<PmapLaneFate> Of(ProjectWorkspace workspace, Step step, PmapMap map, string language)
    {
        // The single lane of a board without bands, judged first: the lane of the step, as "Detail" makes it, still to check.
        if (map.Lanes is [{ NeedsReview: true } alone] && ProvisionalNames.Any(name => Keys.Equals(KeyOf(name), KeyOf(alone.Name))))
            return [new PmapLaneFate(alone, workspace.LiveLane(step.LaneId), true, true)];
        var named = Named(workspace, step.MapId, language);
        var read = new HashSet<string>(Keys);
        var taken = new HashSet<Guid>();
        var fates = new List<PmapLaneFate>(map.Lanes.Count);
        foreach (var lane in map.Lanes)
        {
            var key = KeyOf(lane.Name);
            var homonyms = named.GetValueOrDefault(key) ?? [];
            // A name read twice is matched once, and a lane of the map is a source once.
            var source = read.Add(key) ? homonyms.FirstOrDefault(found => !taken.Contains(found.Id)) : null;
            if (source is not null)
                taken.Add(source.Id);
            var whole = source is not null && homonyms.Count == 1;
            fates.Add(new PmapLaneFate(lane, source, whole, lane.NeedsReview || !whole));
        }
        return fates;
    }

    /// <summary>The live lanes of a map by the keys of their names, in their order: the name of origin, then the translation into <paramref name="language"/>.</summary>
    private static Dictionary<string, List<Lane>> Named(ProjectWorkspace workspace, Guid mapId, string language)
    {
        var named = new Dictionary<string, List<Lane>>(Keys);
        foreach (var lane in workspace.LanesOf(mapId))
        {
            var names = new HashSet<string>(Keys) { KeyOf(lane.Name) };
            if (TranslationRules.Of(workspace, TranslationObject.Lane, lane.Id).TryGetValue(language, out var translation))
                names.Add(KeyOf(translation.Text));
            foreach (var name in names)
            {
                if (!named.TryGetValue(name, out var lanes))
                    named[name] = lanes = [];
                lanes.Add(lane);
            }
        }
        return named;
    }
}
