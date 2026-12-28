// PmapAdditions.cs
// What a .pmap document carries that only the 1.7 holds (3.6, lot 13 cadrage 5.2): whether it carries any, how many of each kind, and the same document without them, which the version 3.5 reads.

using System.Collections.ObjectModel;

namespace Topogenia.Interchange.Pmap;

/// <summary>
/// What a copy « compatible 3.5 » leaves out of a document, by kind (lot 13 cadrage, Q4: the loss is said and chosen,
/// never silent): the notes, the marks « to check » on lanes, steps and flows (the mark of a note leaves with its note),
/// and the translations of the 3.6, one for each text in each language.
/// </summary>
public sealed record PmapAdditionCounts(int Notes, int Marks, int Translations)
{
    public bool Any => Notes > 0 || Marks > 0 || Translations > 0;
}

/// <summary>
/// The additions of the 1.7: the notes of the maps, the steps and the flows; the mark « to check » of a lane, a step and
/// a flow; the translations of the description of the project, of the names of tools, of the actor, the purpose and the
/// free text of a sheet, of the lines of its procedure, of its documents, of its pain points and their actions. The
/// identifier of an operation is of the 1.7 too, but alone it never raises the version: a project without any of the
/// rest is written as the 3.5 wrote it, without identifiers. The translations of the six types of the 3.5 (project name,
/// lane, step, flow, summary) are no addition.
/// </summary>
public static class PmapAdditions
{
    private static readonly ReadOnlyDictionary<string, string> None = ReadOnlyDictionary<string, string>.Empty;

    /// <summary>Whether the document carries an addition that makes its file a 1.7.</summary>
    public static bool In(PmapDocument document)
    {
        ArgumentNullException.ThrowIfNull(document);
        return Count(document).Any;
    }

    /// <summary>The additions of the document, by kind.</summary>
    public static PmapAdditionCounts Count(PmapDocument document)
    {
        ArgumentNullException.ThrowIfNull(document);
        var project = document.Project.DescriptionTranslations.Count + document.Project.ToolTranslations.Sum(tool => tool.Translations.Count);
        return Count(document.Map, new PmapAdditionCounts(0, 0, project));
    }

    private static PmapAdditionCounts Count(PmapMap map, PmapAdditionCounts counts)
    {
        var notes = map.Notes.Concat(map.Steps.SelectMany(step => step.Notes)).Concat(map.Flows.SelectMany(flow => flow.Notes)).ToList();
        var here = new PmapAdditionCounts(
            counts.Notes + notes.Count,
            counts.Marks + map.Lanes.Count(lane => lane.NeedsReview) + map.Steps.Count(step => step.NeedsReview) + map.Flows.Count(flow => flow.NeedsReview),
            counts.Translations + notes.Sum(note => note.Translations.Count) + map.Steps.Sum(step => step.Sheet is { } sheet ? Translations(sheet) : 0));
        return map.Steps.Where(step => step.SubMap is not null).Aggregate(here, (sum, step) => Count(step.SubMap!, sum));
    }

    private static int Translations(PmapSheet sheet) =>
        sheet.ActorTranslations.Count + sheet.PurposeTranslations.Count + sheet.FreeTextTranslations.Count
        + sheet.Procedure.Sum(task => task.Translations.Count)
        + sheet.Outputs.Concat(sheet.Inputs).Sum(entry => entry.Translations.Count)
        + sheet.Uses.Sum(use => use.PainPointTranslations.Count + use.ActionTranslations.Count);

    /// <summary>
    /// The document without any addition of the 1.7, the identifiers of the operations included: what a copy
    /// « compatible 3.5 » writes, and what the writer writes of a document that carries identifiers only.
    /// </summary>
    public static PmapDocument Without(PmapDocument document)
    {
        ArgumentNullException.ThrowIfNull(document);
        return document with
        {
            Project = document.Project with { DescriptionTranslations = None, ToolTranslations = [] },
            Map = Without(document.Map),
        };
    }

    private static PmapMap Without(PmapMap map) => map with
    {
        Notes = [],
        Lanes = [.. map.Lanes.Select(lane => lane with { NeedsReview = false })],
        Steps = [.. map.Steps.Select(step => step with
        {
            NeedsReview = false,
            Notes = [],
            // A sub-map that held notes only details nothing once they are left out: the 3.5 writes none.
            SubMap = step.SubMap is { Steps.Count: > 0 } sub ? Without(sub) : null,
            Sheet = step.Sheet is { } sheet ? Without(sheet) : null,
        })],
        Flows = [.. map.Flows.Select(flow => flow with { NeedsReview = false, Notes = [] })],
    };

    private static PmapSheet Without(PmapSheet sheet) => sheet with
    {
        ActorTranslations = None,
        PurposeTranslations = None,
        FreeTextTranslations = None,
        Procedure = [.. sheet.Procedure.Select(task => task with { Id = null, Translations = None })],
        Outputs = [.. sheet.Outputs.Select(entry => entry with { Translations = None })],
        Inputs = [.. sheet.Inputs.Select(entry => entry with { Translations = None })],
        Uses = [.. sheet.Uses.Select(use => use with { PainPointTranslations = None, ActionTranslations = None })],
    };
}
