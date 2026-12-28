// MapView.cs
// The view of a map returned by its read and by every structure command (annex A 2.4, 1.x `CarteVue`, AR-50).

using System.Collections.ObjectModel;
using Topogenia.Application.Attachments;
using Topogenia.Application.Notes;
using Topogenia.Application.Sheets;
using Topogenia.Domain.Dissolutions;
using Topogenia.Domain.Maps;
using Topogenia.Domain.Sheets;
using Topogenia.Domain.Values;
using Topogenia.Domain.ValueStreams;

namespace Topogenia.Application.Maps;

/// <summary>A map of the breadcrumb, from the root map down to the map read (1.x `ArianeVue`), with the language its name was entered in.</summary>
public sealed record BreadcrumbView(Guid MapId, string Name, string SourceLanguage, IReadOnlyDictionary<string, string> Translations);

/// <summary>
/// The summary of a map (plan 3.1, lot R): its sentence in its language of origin and its translations, who wrote it (the
/// AI, kept after review, and its model, or a person by hand), when, its version, and whether the map changed since.
/// </summary>
public sealed record MapSummaryView(
    string Text,
    string SourceLanguage,
    IReadOnlyDictionary<string, string> Translations,
    SummaryOrigin Origin,
    string? Model,
    DateTime WrittenAt,
    bool Stale,
    int Version);

public sealed record LaneView(
    Guid Id,
    string Code,
    string Name,
    string SourceLanguage,
    IReadOnlyDictionary<string, string> Translations,
    LaneType Type,
    string Color,
    int SortOrder,
    Guid? ActorUserId,
    int Version)
{
    /// <summary>The headcount of a lane of people (spec 14.2, S4).</summary>
    public int? Headcount { get; init; }

    /// <summary>The mark « to check » a proposal set (3.6, lot 13, cadrage 2.9), until a person takes it off.</summary>
    public bool NeedsReview { get; init; }

    /// <summary>The languages whose translation of the name is « to review », its original changed since (3.6, lot 13), for the facilitator who alone may confirm them; empty for anyone else.</summary>
    public IReadOnlyList<string> Stale { get; init; } = [];
}

/// <summary>
/// A document marker of a step as the map gives it (3.2, ADR 101): the marker of the core, with the medium the document is
/// carried on. A presentation says the type of a document from it.
/// </summary>
public sealed record DocumentMarkerView(Guid DocumentId, string Name, DocumentDirection Direction)
{
    /// <summary>The medium the document is carried on (Makigami M3), a code of its list (`paper`, `email`, `spreadsheet`, `file`, `software`, `other`); null when none was entered.</summary>
    public string? Medium { get; init; }

    /// <summary>The language the name of the document was entered in (decision 148, B8).</summary>
    public string? Language { get; init; }

    /// <summary>The translations of the name of the document, by language (3.6, lot 13).</summary>
    public IReadOnlyDictionary<string, string> Translations { get; init; } = ReadOnlyDictionary<string, string>.Empty;
}

/// <summary>The markers of a step (1.x `ReperesEtape`): documents produced or received, pain points still open.</summary>
public sealed record StepMarkersView(IReadOnlyList<DocumentMarkerView> Documents, IReadOnlyList<PainPointMarker> PainPoints)
{
    /// <summary>
    /// The language each of these pain points was entered in, by its identifier (decision 148, B8): the marker of the core
    /// stays as it is.
    /// </summary>
    public IReadOnlyDictionary<Guid, string> PainPointLanguages { get; init; } = ReadOnlyDictionary<Guid, string>.Empty;

    /// <summary>The translations of the description of these pain points, by identifier then by language (3.6, lot 13); one without translation is not named.</summary>
    public IReadOnlyDictionary<Guid, IReadOnlyDictionary<string, string>> PainPointTranslations { get; init; } =
        ReadOnlyDictionary<Guid, IReadOnlyDictionary<string, string>>.Empty;
}

public sealed record StepView(
    Guid Id,
    string Code,
    string Label,
    string SourceLanguage,
    StepType Type,
    Guid LaneId,
    int Column,
    int Row,
    string Path,
    Guid? SubMapId,
    bool SubMapEmpty,
    Guid? AssigneeUserId,
    AutomationStatus AutomationStatus,
    DateTime LastModified,
    SheetSummary Sheet,
    int Version,
    IReadOnlyDictionary<string, string> Translations,
    StepMarkersView Markers)
{
    /// <summary>The incoming volume of a start step (spec 14.2, S1).</summary>
    public IncomingVolume? Volume { get; init; }

    /// <summary>The value of the step for the customer (Makigami M1), null when not classified.</summary>
    public ValueClass? ValueClass { get; init; }

    /// <summary>The mark « to check » a proposal set (3.6, lot 13, cadrage 2.9), until a person takes it off.</summary>
    public bool NeedsReview { get; init; }

    /// <summary>The languages whose translation of the label is « to review », its original changed since (3.6, lot 13), for the facilitator who alone may confirm them; empty for anyone else.</summary>
    public IReadOnlyList<string> Stale { get; init; } = [];
}

/// <summary>A flow with the names of the documents it carries (outputs of the source used by the target).</summary>
public sealed record FlowView(
    Guid Id,
    Guid SourceStepId,
    Guid TargetStepId,
    string? Label,
    IReadOnlyList<string> Documents,
    int Version,
    IReadOnlyDictionary<string, string> Translations)
{
    /// <summary>The share of the cases of an exit of a decision or an inclusive gateway, in percent (spec 14.2, S2).</summary>
    public decimal? SharePercent { get; init; }

    /// <summary>The route chosen by the user (ADR 091), null when the drawing chooses everything.</summary>
    public FlowRouteView? Route { get; init; }

    /// <summary>The mark « to check » a proposal set (3.6, lot 13, cadrage 2.9), until a person takes it off.</summary>
    public bool NeedsReview { get; init; }

    /// <summary>The translations of the names of <see cref="Documents"/>, in their order (3.6, lot 13), each by language, empty for a name not translated.</summary>
    public IReadOnlyList<IReadOnlyDictionary<string, string>> DocumentTranslations { get; init; } = [];

    /// <summary>The languages whose translation of the label is « to review », its original changed since (3.6, lot 13), for the facilitator who alone may confirm them; empty for anyone else.</summary>
    public IReadOnlyList<string> Stale { get; init; } = [];
}

/// <summary>The route chosen for a flow (ADR 091): its two sides, null for the side of the drawing, and its passage.</summary>
public sealed record FlowRouteView(FlowSide? SourceSide, FlowSide? TargetSide, FlowPassageView? Via);

/// <summary>
/// A passage, one of: an aisle (the one right of the column, −1 before the column 0), the middle of a column, or a row of a
/// lane, along the band at its edge (top or bottom) or through its middle (no edge).
/// </summary>
public sealed record FlowPassageView(int? Aisle, int? Column, Guid? LaneId, int? Row, FlowSide? Edge);

public sealed record WarningView(Guid StepId, string Code);

/// <summary>A visible RACI role of a step on a lane (the responsible lane R is the lane of the step and is not listed).</summary>
public sealed record RaciView(Guid StepId, Guid LaneId, RaciRole Role);

/// <summary>
/// The read-only sheet of the remainder of the open frame (1.x `RemonteeVue.fiche`), as the viewer may see it (weakness
/// 1.x 5.6-1, `SheetVisibility.ForRemainder`): the facilitator sees the draft, anyone else the latest validated version,
/// or an empty sheet. Nobody fills it: the dissolved step is gone.
/// </summary>
public sealed record RemainderSheetView(SheetStatus Status, SheetContent Content, bool IsDraft, SheetVersionView? Validated, string? ClarificationRequest)
{
    /// <summary>
    /// The language of the sheet read, by the rule of the sheet of a step (decision 148, B8): the language of the sheet
    /// when the viewer reads its draft or one of its versions, else the language of the dissolved step. Always given.
    /// </summary>
    public string? Language { get; init; }

    /// <summary>The sheet read, by language it has a translation in (3.6, lot 13), by the rule of the sheet of a step: never a word of a draft to whoever does not see it.</summary>
    public IReadOnlyDictionary<string, SheetTranslationView> Translations { get; init; } = ReadOnlyDictionary<string, SheetTranslationView>.Empty;
}

/// <summary>
/// The languages of the texts of the remainder of the open frame (decision 148, B8), beside the frame that the closed core
/// gives as it is (`FrameView`): the language of the label of the dissolved step, of the name of each document it produced
/// or used, by the identifier of the document, and of the description of each of its pain points, by their identifier.
/// The remainder is shown to every member with the map: its languages are read by whoever reads its texts.
/// </summary>
public sealed record RemainderLanguagesView(string StepLabel, IReadOnlyDictionary<Guid, string> Documents, IReadOnlyDictionary<Guid, string> PainPoints);

/// <summary>What the viewer may do on the map: change its structure (facilitator), and the role he acts with.</summary>
public sealed record MapRightsView(bool Structure, MemberRole Role);

/// <summary>
/// The languages of the project (ADR 083): its language of origin, in which every text is created and which alone may
/// change the structure, the number of its texts, and for each language the number written in it (original or
/// translation), from which the client shows how far each language is translated. Its total and its written texts are those
/// of the maps, as in the 3.5; the sheets, the notes and the translations « to review » are counted beside them.
/// </summary>
public sealed record ProjectLanguagesView(string Origin, int Total, IReadOnlyDictionary<string, int> Written)
{
    /// <summary>The texts of the sheets, of their documents, pain points and tools, as the viewer reads them (3.6, lot 13, cadrage 3.2): never one of a draft he does not see.</summary>
    public LanguageCountsView Sheets { get; init; } = LanguageCountsView.None;

    /// <summary>The texts of the notes (3.6, lot 13).</summary>
    public LanguageCountsView Notes { get; init; } = LanguageCountsView.None;

    /// <summary>For each language, the translations « to review » among those the viewer reads (3.6, lot 13); a language without one is not named.</summary>
    public IReadOnlyDictionary<string, int> Stale { get; init; } = ReadOnlyDictionary<string, int>.Empty;
}

/// <summary>A part of the texts of a project: their number, and for each language the number written in it.</summary>
public sealed record LanguageCountsView(int Total, IReadOnlyDictionary<string, int> Written)
{
    public static LanguageCountsView None { get; } = new(0, ReadOnlyDictionary<string, int>.Empty);
}

/// <summary>
/// An object named by the completeness check of the value stream (ADR 085): the readable code and the label of a step or
/// a lane, in its language of origin, with its map; for a detailed map, those of the step it details, for the root map the
/// code of the project and the name of the map. Each mention thus names its object, a detailed map included.
/// </summary>
public sealed record StreamSubjectView(string Code, string Label, string SourceLanguage, Guid MapId);

/// <summary>
/// The whole map as the 1.x `GET /api/cartes/{id}` returned it (annex A 2.4), with integer versions (D06) and the structure
/// version of the project, so that the client knows whether its map is up to date (spec 4.7), and the languages of the
/// project (ADR 083).
/// </summary>
public sealed record MapView(
    Guid Id,
    Guid ProjectId,
    string ProjectCode,
    string Name,
    string SourceLanguage,
    IReadOnlyDictionary<string, string> Translations,
    Guid? ParentStepId,
    int Depth,
    int RecommendedDepth,
    IReadOnlyList<BreadcrumbView> Breadcrumb,
    IReadOnlyList<LaneView> Lanes,
    IReadOnlyList<StepView> Steps,
    IReadOnlyList<FlowView> Flows,
    IReadOnlyList<WarningView> Warnings,
    IReadOnlyList<RaciView> Raci,
    string RaciLetters,
    MapRightsView Rights,
    int Version,
    int StructureVersion,
    FrameView? Dissolution,
    RemainderSheetView? DissolutionSheet,
    ProjectLanguagesView Languages)
{
    /// <summary>
    /// The value stream of the map and its detailed maps (ADR 085), computed by the core at every reading with the sheets as
    /// the viewer sees them: the figures of its steps, flows and lanes, the main path, the totals and the completeness check.
    /// </summary>
    public required MapStream ValueStream { get; init; }

    /// <summary>The objects named by the completeness check of <see cref="ValueStream"/>, by identifier of the step, lane or map.</summary>
    public required IReadOnlyDictionary<Guid, StreamSubjectView> StreamSubjects { get; init; }

    /// <summary>The summary of the map (plan 3.1, lot R), or null when none is written.</summary>
    public MapSummaryView? Summary { get; init; }

    /// <summary>The languages of the texts of the remainder of the open frame (decision 148, B8), or null without an open frame.</summary>
    public RemainderLanguagesView? DissolutionLanguages { get; init; }

    /// <summary>The live notes of the map (3.6, lot 13, cadrage 2.7): those of its header, of its steps and of its flows, in the order of the core.</summary>
    public IReadOnlyList<NoteView> Notes { get; init; } = [];

    /// <summary>The headers of the images joined to the map (3.6, lot 13, cadrage 2.10), by creation; their contents are read one by one.</summary>
    public IReadOnlyList<AttachmentView> Attachments { get; init; } = [];

    /// <summary>
    /// The languages whose translation of the name of the map is « to review » (3.6, lot 13), for the facilitator alone. The
    /// name of a detailed map is the label of the step it details: translated and confirmed with it.
    /// </summary>
    public IReadOnlyList<string> Stale { get; init; } = [];
}
