// EnrichedProject.cs
// The sample project enriched for the proof of the milestones (3.5, lot 3, T10): what the sample already holds (a trash, an open frame, drafts, a pain point without a step, an empty detailed map), and two homonymous documents and a text that carries a dropped character.

using Topogenia.Domain.Model;
using Topogenia.Domain.Values;

namespace Topogenia.Interchange.Tests.Support;

/// <summary>
/// The sample of <see cref="SampleProject"/>, which already holds a deleted step and lane with what hangs on them, an open
/// frame, sheets in draft and validated, a pain point without a step and an empty detailed map (<see cref="SampleProject.EmptySubMap"/>),
/// enriched with what the proof of the milestones also asks: two documents of the same name on one step, and a step whose
/// label carries U+202E, as a text of a 3.4 database brought up to the 3.5 may.
/// </summary>
public static class EnrichedProject
{
    /// <summary>The dropped character the label carries.</summary>
    public const string Dropped = "‮";

    public static SampleProject Create()
    {
        var sample = new SampleProject();
        var step = sample.Steps["E004"];
        foreach (var n in new[] { 1, 2 })
            sample.Add(new Document(Guid.Parse($"00000000-0000-0000-0000-00000000d1{n:x2}"), step, DocumentDirection.Input, "Formulaire", null, null, null, false,
                sample.Language, SampleProject.At(95 + n), sample.Alice, null, null, 1));
        return sample.With(record => record is Step found && found.Id == sample.Steps["E002"] ? found with { Label = Dropped + found.Label } : record);
    }
}
