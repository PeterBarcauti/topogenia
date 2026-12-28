// PmapModel.cs
// The .pmap document in memory (1.7, 1.1 to 1.6 read): project, rule set, maps, lanes, steps, flows, sheets, comments, notes, as read from a file or built from a project.

using System.Collections.ObjectModel;
using Topogenia.Domain.Documents;
using Topogenia.Domain.Rules;
using Topogenia.Domain.Values;

namespace Topogenia.Interchange.Pmap;

/// <summary>A `.pmap` document (ADR 054): the project, its root map and the points an author asks a person to check.</summary>
public sealed record PmapDocument(PmapProject Project, PmapMap Map, IReadOnlyList<string> Uncertainties)
{
    /// <summary>
    /// The languages whose translations a read for an insertion left out, not configured (3.3, F-208), in their order;
    /// empty for any other read, which refuses them.
    /// </summary>
    public IReadOnlyList<string> DroppedLanguages { get; init; } = [];

    /// <summary>The rule set the file carries (1.6), null without one.</summary>
    public PmapRules? Rules { get; init; }

    /// <summary>The levels of its maps: 1 for a map without detail.</summary>
    public int Depth => DepthOf(Map);

    /// <summary>
    /// The distinct addresses of its documents, at every level, that reach another machine when a person opens them: a web
    /// address, or a network path (<c>\\server\share</c>). A file received from outside may carry them; the opening says
    /// how many before a link is followed (pre-audit 68, P3-02). A drive path stays on the machine.
    /// </summary>
    public int RemoteLocations => LocationsOf(Map).Where(IsRemote).Distinct(StringComparer.Ordinal).Count();

    /// <summary>Whether an address leaves the machine: a web address, or a network path.</summary>
    public static bool IsRemote(string location) =>
        Application.Exchange.RemoteAddresses.IsRemote(location);

    private static IEnumerable<string> LocationsOf(PmapMap map) => map.Steps.SelectMany(step =>
        (step.Sheet is { } sheet ? sheet.Outputs.Concat(sheet.Inputs).Select(document => document.Location).OfType<string>() : [])
        .Concat(step.SubMap is { } sub ? LocationsOf(sub) : []));

    private static int DepthOf(PmapMap map) => 1 + map.Steps.Where(step => step.SubMap is not null).Select(step => DepthOf(step.SubMap!)).DefaultIfEmpty(0).Max();
}

/// <summary>
/// The rule set of a file (1.6, ADR 118 and 128): the document of rules as the file writes it, which its read checked by
/// the core, the name of the file loaded in the project of origin (a name shown, never a path) and the instant of that
/// load in universal time, null when the file does not say it (an opening then takes the instant of the import).
/// </summary>
public sealed record PmapRules(RuleSetDocument Document, string? SourceName, DateTime? LoadedAt)
{
    /// <summary>The rules the file carries.</summary>
    public int Count => Document.Rules?.Count ?? 0;

    /// <summary>
    /// The content of the rule set for a project, read again by the core (<see cref="RuleSetReading.Read"/>) under its
    /// identifier: the content an opening loads. A document its read did not accept is a fault of the caller.
    /// </summary>
    public RuleSetContent ContentFor(Guid projectId) =>
        RuleSetReading.Read(projectId, Document).Content ?? throw new InvalidOperationException("The rule set of a file is checked when the file is read.");
}

/// <summary>The project of a file: a code (null when absent or malformed: the application asks for it), its name and language.</summary>
public sealed record PmapProject(string? Code, string Name, string Language, string? Description, IReadOnlyDictionary<string, string> Translations)
{
    /// <summary>The working day of the project, in hours (1.2, spec 14.2, S6); absent: the default.</summary>
    public decimal? WorkdayHours { get; init; }

    /// <summary>The hours of a full-time equivalent in a month (1.2); absent: the default.</summary>
    public decimal? FteHoursPerMonth { get; init; }

    /// <summary>The glossary of the translations of the project (1.5, ADR 105): one term a line, written by a whole copy only.</summary>
    public string? Glossary { get; init; }

    /// <summary>
    /// Whether the file wrote `project.language` (3.6, decision 149 point 9). A file without it is read in the default language
    /// of the installation, which an opening keeps and an insertion replaces by the language of origin of the map it goes
    /// under. True for a document outlined from a project, whose copy always writes its language.
    /// </summary>
    public bool LanguageDeclared { get; init; } = true;

    /// <summary>The translations of the description of the project, by language (1.7); none without a description.</summary>
    public IReadOnlyDictionary<string, string> DescriptionTranslations { get; init; } = ReadOnlyDictionary<string, string>.Empty;

    /// <summary>
    /// The names of tools of the project that have a translation (1.7, lot 13 cadrage 2.5, Q3): one entry for a name
    /// however many sheets cite it, no two names equal without the case.
    /// </summary>
    public IReadOnlyList<PmapToolName> ToolTranslations { get; init; } = [];
}

/// <summary>A name of tool of the project and its translations by language (1.7).</summary>
public sealed record PmapToolName(string Name, IReadOnlyDictionary<string, string> Translations);

/// <summary>
/// A note of a map in a file (1.7, lot 13 cadrage 2.7): its text, the colour of its felt pen as a code of the closed
/// list, its mark « to check », its offset to its step or its flow (both axes or none; never on a note of the header)
/// and its translations by language. Its rank is its place in the list of its anchor.
/// </summary>
public sealed record PmapNote(string Text, string? InkColor, bool NeedsReview, int? OffsetX, int? OffsetY, IReadOnlyDictionary<string, string> Translations);

/// <summary>
/// The comment of presentation of a step or of a flow in a file (1.5, ADR 099 revised by ADR 105): its line in the language
/// of the file, absent when it has none, and its other lines by language.
/// </summary>
public sealed record PmapComment(string? Text, IReadOnlyDictionary<string, string> Translations);

/// <summary>A map: its lanes from top to bottom, its steps, its flows.</summary>
public sealed record PmapMap(IReadOnlyList<PmapLane> Lanes, IReadOnlyList<PmapStep> Steps, IReadOnlyList<PmapFlow> Flows)
{
    /// <summary>The summary of the map (1.4, plan 3.1, lot R): its sentence and its translations; written only when it describes the map as it is.</summary>
    public PmapSummary? Summary { get; init; }

    /// <summary>The notes of the header of the map (1.7), in their order.</summary>
    public IReadOnlyList<PmapNote> Notes { get; init; } = [];

    /// <summary>
    /// The name of a sub-map that is not the label of the step it details (a map given to another step keeps its name),
    /// given only by the model of a duplication, which stays in memory; null for a map named as its step. A file never says
    /// it: the format has no place for it, and the sub-map of a file opened takes the label of its step.
    /// </summary>
    public PmapMapName? OwnName { get; init; }
}

/// <summary>The own name of a sub-map and its translations by language (<see cref="PmapMap.OwnName"/>).</summary>
public sealed record PmapMapName(string Text, IReadOnlyDictionary<string, string> Translations);

/// <summary>The summary of a map in a file (1.4): one sentence of 200 characters at most, and its translations by language.</summary>
public sealed record PmapSummary(string Text, IReadOnlyDictionary<string, string> Translations)
{
    /// <summary>The language the sentence is written in, given only by the reading a proposal opened as a project is compared with (`PmapCarry`); a file never says it.</summary>
    public string? WrittenLanguage { get; init; }
}

/// <summary>A lane, by its identifier in the file; type and colour as codes of the application.</summary>
public sealed record PmapLane(string Id, string Name, string Type, string? Color, IReadOnlyDictionary<string, string> Translations)
{
    /// <summary>The headcount of a lane of people (1.2, spec 14.2, S4).</summary>
    public int? Headcount { get; init; }

    /// <summary>The mark « to check » of the lane (1.7, lot 13 cadrage 2.9).</summary>
    public bool NeedsReview { get; init; }

    /// <summary>The language the name is written in, given only by the reading a proposal opened as a project is compared with (`PmapCarry`); a file never says it.</summary>
    public string? WrittenLanguage { get; init; }
}

/// <summary>The incoming volume of a start step (1.2, spec 14.2, S1): a quantity and a period code.</summary>
public sealed record PmapVolume(decimal Quantity, string Period);

/// <summary>The lead time of a sheet (1.2, spec 14.2, S3): a value and a unit code.</summary>
public sealed record PmapLeadTime(decimal Value, string Unit);

/// <summary>
/// A step: its lane in the same map, label, type and automation as codes, column (null for the automatic placement),
/// row, the RACI roles of the other lanes by their identifier, its sub-map, its translations and its sheet (1.1).
/// </summary>
public sealed record PmapStep(
    string Id,
    string Lane,
    string Label,
    string Type,
    int? Column,
    int Row,
    string Automation,
    IReadOnlyDictionary<string, string> Raci,
    PmapMap? SubMap,
    IReadOnlyDictionary<string, string> Translations,
    PmapSheet? Sheet)
{
    /// <summary>The incoming volume of a start step (1.2).</summary>
    public PmapVolume? Volume { get; init; }

    /// <summary>The value of the step for the customer as a code (1.4, Makigami M1), null when not classified.</summary>
    public string? ValueClass { get; init; }

    /// <summary>The comment of presentation of the step (1.5), null without one.</summary>
    public PmapComment? Comment { get; init; }

    /// <summary>The mark « to check » of the step (1.7).</summary>
    public bool NeedsReview { get; init; }

    /// <summary>The notes of the step (1.7), in their order.</summary>
    public IReadOnlyList<PmapNote> Notes { get; init; } = [];

    /// <summary>The language the label is written in, given only by the reading a proposal opened as a project is compared with (`PmapCarry`); a file never says it.</summary>
    public string? WrittenLanguage { get; init; }
}

/// <summary>A flow between two steps of the same map, by their identifiers, with its label and its translations (1.1).</summary>
public sealed record PmapFlow(string Source, string Target, string? Label, IReadOnlyDictionary<string, string> Translations)
{
    /// <summary>The share of the cases of an exit of a decision or an inclusive gateway, in percent (1.2, spec 14.2, S2).</summary>
    public decimal? Share { get; init; }

    /// <summary>The route chosen by the user (1.3, ADR 091), null for the drawing alone.</summary>
    public PmapRoute? Route { get; init; }

    /// <summary>The comment of presentation of the flow (1.5), its original in the language of origin of its source step; null without one.</summary>
    public PmapComment? Comment { get; init; }

    /// <summary>The mark « to check » of the flow (1.7).</summary>
    public bool NeedsReview { get; init; }

    /// <summary>The notes of the flow (1.7), in their order.</summary>
    public IReadOnlyList<PmapNote> Notes { get; init; } = [];

    /// <summary>The language the label is written in, given only by the reading a proposal opened as a project is compared with (`PmapCarry`); a file never says it.</summary>
    public string? WrittenLanguage { get; init; }
}

/// <summary>The route of a flow chosen by the user (1.3, ADR 091): its sides by their codes (`top`...), and one passage.</summary>
public sealed record PmapRoute(string? From, string? To, PmapPassage? Via);

/// <summary>
/// A passage: an aisle (the one right of the column, −1 before the column 0), the middle of a column, or a row of a lane of
/// the map by its identifier, along the band at its top or its bottom, or through its middle without an edge.
/// </summary>
public sealed record PmapPassage(int? Aisle, string? Lane, int? Row, string? Edge)
{
    /// <summary>The column whose middle the flow passes through.</summary>
    public int? Column { get; init; }
}

/// <summary>
/// The sheet block of a step (AR-93), every part optional: the fields of the form, the procedure, the free text, the
/// documents the step produces and receives from outside, and the outputs of other steps it uses.
/// </summary>
public sealed record PmapSheet(
    string? Actor,
    string? Purpose,
    string? Tools,
    string? Frequency,
    decimal? DurationMinutes,
    IReadOnlyList<PmapTask> Procedure,
    string? FreeText,
    IReadOnlyList<PmapDocumentEntry> Outputs,
    IReadOnlyList<PmapDocumentEntry> Inputs,
    IReadOnlyList<PmapUse> Uses)
{
    /// <summary>The lead time (1.2).</summary>
    public PmapLeadTime? LeadTime { get; init; }

    /// <summary>The shortest duration, in minutes (1.4, Makigami M5).</summary>
    public decimal? DurationMinMinutes { get; init; }

    /// <summary>The longest duration, in minutes (1.4, Makigami M5).</summary>
    public decimal? DurationMaxMinutes { get; init; }

    /// <summary>The numbers of the rules the step applies (1.6), in the order entered; a number need not be in the rule set.</summary>
    public IReadOnlyList<string> Rules { get; init; } = [];

    /// <summary>The translations of the actor, by language (1.7); none without an actor.</summary>
    public IReadOnlyDictionary<string, string> ActorTranslations { get; init; } = ReadOnlyDictionary<string, string>.Empty;

    /// <summary>The translations of the purpose, by language (1.7).</summary>
    public IReadOnlyDictionary<string, string> PurposeTranslations { get; init; } = ReadOnlyDictionary<string, string>.Empty;

    /// <summary>The translations of the free text, by language (1.7).</summary>
    public IReadOnlyDictionary<string, string> FreeTextTranslations { get; init; } = ReadOnlyDictionary<string, string>.Empty;

    public bool IsEmpty => Actor is null && Purpose is null && Tools is null && Frequency is null && DurationMinutes is null && LeadTime is null
        && DurationMinMinutes is null && DurationMaxMinutes is null
        && Procedure.Count == 0 && FreeText is null && Outputs.Count == 0 && Inputs.Count == 0 && Uses.Count == 0 && Rules.Count == 0;
}

/// <summary>A line of the procedure: what is done, with which tool, and its nature code.</summary>
public sealed record PmapTask(string Text, string? Tool, string? Nature)
{
    /// <summary>
    /// The identifier of the operation in the file (1.7, lot 13 cadrage 2.2), null without one: the one of the operation
    /// of the project for a draft outlined, any identifier for a file written by a person or an AI. A build never keeps
    /// it: every operation it writes takes a new identifier.
    /// </summary>
    public string? Id { get; init; }

    /// <summary>The translations of the text of the line, by language (1.7).</summary>
    public IReadOnlyDictionary<string, string> Translations { get; init; } = ReadOnlyDictionary<string, string>.Empty;
}

/// <summary>
/// A document of a step: its identifier in the file (needed only for an output that another step uses), its name, its
/// link, whether its share is confirmed, the waiting time of an external input.
/// </summary>
public sealed record PmapDocumentEntry(string? Id, string Name, string? Location, bool ShareConfirmed, decimal? WaitHours)
{
    /// <summary>The medium the document is carried on as a code (1.4, Makigami M3), null when not given.</summary>
    public string? Medium { get; init; }

    /// <summary>The translations of the name of the document, by language (1.7).</summary>
    public IReadOnlyDictionary<string, string> Translations { get; init; } = ReadOnlyDictionary<string, string>.Empty;
}

/// <summary>
/// The use by a step of an output of another step of the same map, named by the identifier of the output in the file,
/// with the waiting time, the part usable as is (%C&amp;A) and the pain point it raises on the producing step.
/// </summary>
public sealed record PmapUse(string Document, decimal? WaitHours, int? PercentCompleteAccurate, string? PainPoint, decimal? LostHoursPerMonth)
{
    /// <summary>The action decided on the pain point (1.4, Makigami M7).</summary>
    public string? Action { get; init; }

    /// <summary>Who carries the action, as written.</summary>
    public string? Owner { get; init; }

    /// <summary>The day the action is due.</summary>
    public DateOnly? DueDate { get; init; }

    /// <summary>The readable code of the pain point in its project (1.5), informative: an opening numbers its pain points itself.</summary>
    public string? PainPointCode { get; init; }

    /// <summary>The status of the pain point as a code (1.5), null when the file does not say it.</summary>
    public string? PainPointStatus { get; init; }

    /// <summary>The translations of the description of the pain point, by language (1.7); none without a pain point.</summary>
    public IReadOnlyDictionary<string, string> PainPointTranslations { get; init; } = ReadOnlyDictionary<string, string>.Empty;

    /// <summary>The translations of the action decided on the pain point, by language (1.7); none without an action.</summary>
    public IReadOnlyDictionary<string, string> ActionTranslations { get; init; } = ReadOnlyDictionary<string, string>.Empty;

    /// <summary>
    /// The status the opening gives to the pain point (ADR 116 point 10): the one the file says, open or dealt with, the
    /// status of its creation when the file says none (a proposal never keeps one). The domain raises the pain point
    /// reported, then its rule of the status (`PainPointRules.ChangeStatus`) gives it this one.
    /// </summary>
    public Domain.Values.PainPointStatus Status => PainPointStatus is { } code
        ? Codes.Parse<Domain.Values.PainPointStatus>(code, "pain_point_status")
        : PainPointRules.ProducedStatus;

    /// <summary>The use as the domain reads it, its pain point and its action plan with it, whatever the status of the pain point.</summary>
    public DocumentUseInput Input => new(WaitHours, PercentCompleteAccurate, PainPoint, LostHoursPerMonth) { Action = Action, Owner = Owner, DueDate = DueDate };
}
