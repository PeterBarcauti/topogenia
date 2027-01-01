// IPmapFormat.cs
// Port of the .pmap format (spec 7.5, ADR 054): read a file, outline a project, write a document, build a new project from one.

using Topogenia.Application.Presentation;
using Topogenia.Domain.Errors;
using Topogenia.Domain.Model;
using Topogenia.Domain.Projects;
using Topogenia.Domain.Proposals;
using Topogenia.Domain.Sheets;
using Topogenia.Domain.Values;
using Topogenia.Domain.Workspace;

namespace Topogenia.Application.Ports;

/// <summary>A `.pmap` document, read from a file or outlined from a project: the application sees its project only.</summary>
public interface IPmapDocument
{
    /// <summary>The code of the project of the file, null when absent or malformed (the opening asks for it).</summary>
    string? ProjectCode { get; }

    string ProjectName { get; }

    /// <summary>The points the author of the file asks a person to check, shown before the map opens.</summary>
    IReadOnlyList<string> Uncertainties { get; }

    /// <summary>The distinct addresses of its documents that reach another machine (web, network path), said before a link is followed (pre-audit 68, P3-02).</summary>
    int RemoteLocations { get; }

    /// <summary>What the document holds, every level of its maps counted (the proposal of the assistant, spec 3.0 section 3.4).</summary>
    PmapCounts Counts { get; }

    /// <summary>The rules of the rule set the document carries (`.pmap` 1.6), shown by the preview of an insertion: none by default.</summary>
    int RuleCount => 0;

    /// <summary>
    /// The names that several tools of its sheets would bear once the document, its texts in <paramref name="file"/>, is
    /// inserted into a project of the language <paramref name="project"/> (3.6, ADR 163 point 5): none by default.
    /// </summary>
    IReadOnlyList<SharedToolName> SharedTools(string file, string project) => [];
}

/// <summary>
/// A name that several tools of a file would bear in the language of the project it is inserted into: those tools, in the
/// order of the sheets, stay two tools under the names the file gives them, and the person is told.
/// </summary>
public sealed record SharedToolName(string Name, IReadOnlyList<string> Tools);

/// <summary>The maps, lanes, steps, flows and sheets of a document.</summary>
public sealed record PmapCounts(int Maps, int Lanes, int Steps, int Flows, int Sheets);

/// <summary>A project outlined as a document, and whether its sub-maps went deeper than the level written (A-2.17-47).</summary>
public sealed record PmapOutlineResult(IPmapDocument Document, bool DepthCut)
{
    /// <summary>
    /// The translations of the document that bear the witness « to review » (3.6, lot 13 cadrage 5.2, additif point 8): a
    /// .pmap carries the text of a translation alone, an opening takes each as confirmed, and the copy says how many.
    /// </summary>
    public int StaleMarks { get; init; }

    /// <summary>Those of <see cref="StaleMarks"/> on the translations only the 1.7 carries, which a copy « compatible 3.5 » leaves out.</summary>
    public int StaleMarksOfAdditions { get; init; }

    /// <summary>The translations into the language of the document too long to take the place of their text, which it does not carry: the copy says how many.</summary>
    public int TranslationsTooLong { get; init; }
}

/// <summary>
/// What a document carries that the format of the 3.5 does not (.pmap 1.7, lot 13 cadrage 5.2): its notes, its marks
/// « to check » and the translations of the texts the 3.6 translates.
/// </summary>
public sealed record PmapAdditionsLeft(int Notes, int Marks, int Translations);

/// <summary>A document as a reader of the 3.5 takes it, and the exact count of what was left out of it for that.</summary>
public sealed record PmapCompatible(IPmapDocument Document, PmapAdditionsLeft Left);

/// <summary>
/// The records of a new project built from a document, as changes to write, and what it holds; the lines of the comments
/// of presentation of its new steps and flows (1.5), kept beside the core and written by the application after them.
/// </summary>
public sealed record PmapProjectBuild(Project Project, Guid RootMapId, ChangeSet Changes, int Maps, int Lanes, int Steps, int Flows, int Sheets)
{
    public IReadOnlyList<PresentationComment> Comments { get; init; } = [];

    public IReadOnlyList<FlowPresentationComment> FlowComments { get; init; } = [];
}

/// <summary>
/// What a whole copy carries beside the structure (`.pmap` 1.5, ADR 105): the lines of the comments of presentation of the
/// steps and of the flows, kept beside the core and read by the application. Given, the outline writes them with the
/// glossary of the project, the code and the status of each pain point and the rules (`.pmap` 1.6); not given (the
/// context of the assistant), it writes none of the five.
/// </summary>
public sealed record PmapExtras(IReadOnlyList<PresentationComment> StepComments, IReadOnlyList<FlowPresentationComment> FlowComments);

/// <summary>
/// A file read to be inserted as the detail of a step (3.3, F-208): the document, the language of its texts and the
/// translations of the name of its project (the label proposed for the step and its translations), the levels of its maps,
/// and the languages of the translations left out because they are not configured.
/// </summary>
public sealed record PmapInsertionFile(IPmapDocument Document, string Language, IReadOnlyDictionary<string, string> NameTranslations, int Depth,
    IReadOnlyList<string> DroppedLanguages)
{
    /// <summary>
    /// Whether the file wrote `project.language` (3.6, decision 149 point 9): without it, <see cref="Language"/> is the default
    /// language the reader put in its place, and the insertion takes the language of origin of the map the file goes under
    /// (`PmapInsertionRules.Hosted`).
    /// </summary>
    public bool LanguageDeclared { get; init; } = true;
}

/// <summary>
/// A template collection read (ADR 114): its name and its description, and each of its processes in the order of the file.
/// </summary>
public sealed record PmapCollection(string Name, string? Description, IReadOnlyList<PmapCollectionItem> Processes);

/// <summary>
/// A process of a collection: its rank, its text as the host read it (the one the opening of a file is then sent), and
/// its document when the reader of the `.pmap` accepts it, its faults (30 at most) otherwise; the language of its texts
/// and its description, shown by the preview (ADR 114 point 4), when it has a document.
/// </summary>
public sealed record PmapCollectionItem(int Index, string Content, IPmapDocument? Document, IReadOnlyList<FileError> Faults)
{
    public string? Name { get; init; }

    public string? Language { get; init; }

    public string? Description { get; init; }
}

/// <summary>
/// A lane read on a photo and the lane of the map of the step it will be the copy of (3.7, decision 168): the name read,
/// the identifier and the name of origin of that lane (both null for a lane made as read), and the mark « to check » the
/// lane of the detail will bear.
/// </summary>
public sealed record PmapLaneMatch(string Name, Guid? LaneId, string? MatchedName, bool NeedsReview);

/// <summary>
/// The detail of a step built from a file (3.3, F-208): its map, what it holds, and the lines of the comments of
/// presentation of its new steps and flows (1.5), kept beside the core and written by the application after them.
/// </summary>
public sealed record PmapDetailBuild(Guid MapId, PmapCounts Counts)
{
    public IReadOnlyList<PresentationComment> Comments { get; init; } = [];

    public IReadOnlyList<FlowPresentationComment> FlowComments { get; init; } = [];
}

/// <summary>
/// The `.pmap` format, implemented by the interchange: the application hands texts and workspaces and gets documents,
/// texts and records back, never the format itself.
/// </summary>
public interface IPmapFormat
{
    /// <summary>Reads a file; FICHIER_INVALIDE with its faults (`FileError`, 30 at most) when it breaks a rule.</summary>
    IPmapDocument Read(string content, LanguageSettings languages, string raciLetters);

    /// <summary>
    /// Reads the proposal of the assistant as <see cref="Read"/> reads a file, without the routes of its flows: a proposal
    /// never sets a route, and a route it copies is neither checked nor kept (ADR 091).
    /// </summary>
    IPmapDocument ReadProposal(string content, LanguageSettings languages, string raciLetters);

    /// <summary>
    /// Reads a file to insert as the detail of a step (3.3, F-208) as <see cref="Read"/> reads it, except that a translation
    /// or a line of a comment in a language that is not configured is left out and its language listed, not a fault.
    /// </summary>
    PmapInsertionFile ReadInsertion(string content, LanguageSettings languages, string raciLetters);

    /// <summary>
    /// Reads a template collection (ADR 114): FICHIER_INVALIDE with its faults when its envelope breaks a rule, otherwise
    /// each process read as <see cref="Read"/> reads a file, a process refused alone with its faults.
    /// </summary>
    PmapCollection ReadCollection(string content, LanguageSettings languages, string raciLetters);

    /// <summary>
    /// Builds the root map of a document read by <see cref="ReadInsertion"/> as the detail of a live step without one, and
    /// every level below it, by the rules of the opening of a file: RACI, routes, colours, summaries, translations, and the
    /// sheets as drafts when <paramref name="withSheets"/> is true (none otherwise). FICHIER_INVALIDE with its place in the
    /// file when a rule refuses it. With <paramref name="matchLanes"/> (the detail read on a photo, 3.7, decision 168), the
    /// lanes of the root map of the document are matched by their name with the lanes of the map of the step, as
    /// <see cref="LaneMatches"/> says them; without it the lanes are those of the file, as the file writes them.
    /// </summary>
    PmapDetailBuild Detail(OperationContext context, ProjectWorkspace workspace, IPmapDocument document, Guid stepId, LanguageSettings languages, bool withSheets,
        bool matchLanes = false);

    /// <summary>
    /// What the build of a detail with its lanes matched would make of each lane of the root map of the document, in the
    /// order of the file, read without writing anything (3.7, decision 168): the preview and the build read one rule.
    /// </summary>
    IReadOnlyList<PmapLaneMatch> LaneMatches(ProjectWorkspace workspace, IPmapDocument document, Guid stepId) => [];

    /// <summary>
    /// The document of a project: its sheets when <paramref name="viewerOf"/> is given, each as that viewer sees it,
    /// none otherwise (a duplication copies no sheet, AR-10); what a whole copy carries besides when
    /// <paramref name="extras"/> is given (1.5).
    /// </summary>
    PmapOutlineResult Outline(ProjectWorkspace workspace, Func<Step, SheetViewer>? viewerOf, PmapExtras? extras);

    /// <summary>
    /// The document of one map of a project, as the map open in the panel of the assistant (spec 3.0 section 3.1): the map
    /// named under the project, without its sub-maps (the schema of the project gives them), its sheets as
    /// <paramref name="viewerOf"/> gives them, each in the language of the project when it has a translation into it. The
    /// sheet of <paramref name="asWritten"/>, the step whose notes are to be sorted, keeps its own words (ADR 143).
    /// </summary>
    PmapOutlineResult OutlineMap(ProjectWorkspace workspace, Guid mapId, Func<Step, SheetViewer> viewerOf, Guid? asWritten);

    /// <summary>
    /// The document of a map and of the maps detailed below it down to the levels of the format, the routes of its flows
    /// kept, its sheets as <paramref name="viewerOf"/> gives them: the copy an image of the map carries to be opened again
    /// (plan 3.1, L7); what a whole copy carries besides when <paramref name="extras"/> is given (1.5). Not
    /// <paramref name="reopened"/> (the source of a .bpmn): no text is held to the bound of an opening, as in the print.
    /// </summary>
    PmapOutlineResult OutlineBranch(ProjectWorkspace workspace, Guid mapId, Func<Step, SheetViewer> viewerOf, PmapExtras? extras, bool reopened = true);

    /// <summary>
    /// What the view in BPMN 2.0 draws of a map (ADR 106), read without any event: the map alone, without its sub-maps (the
    /// view knows its detailed steps from the map), the routes of its flows kept, its sheets as <paramref name="viewerOf"/>
    /// gives them, without the place of any document nor the comments and the glossary a whole copy carries; the code and
    /// the status of each pain point kept, as the map shows them (audit of the copy 65); no more than the map shows, never
    /// a copy of the branch to take away (audit of the copy 64, P2-03).
    /// </summary>
    PmapOutlineResult OutlineView(ProjectWorkspace workspace, Guid mapId, Func<Step, SheetViewer> viewerOf);

    /// <summary>
    /// What the project as PDF prints of a map and of the maps detailed below it (3.4, lot 5, ADR 113): the branch of
    /// <see cref="OutlineBranch"/> down to the levels of the format, its sheets as <paramref name="viewerOf"/> gives them,
    /// without the place of any document nor the comments and the glossary a whole copy carries (arbitration 9 of the
    /// lot: the host serves nothing the PDF does not print); the code and the status of each pain point kept, by which a
    /// sheet cites it.
    /// </summary>
    PmapOutlineResult OutlinePrint(ProjectWorkspace workspace, Guid mapId, Func<Step, SheetViewer> viewerOf);

    /// <summary>
    /// The state wanted of a map from a document read (the proposal of the assistant, spec 3.0 section 7): its root map,
    /// its lanes, steps and flows with their translations (ADR 081), its sub-maps and the sheets of its steps (ADR 082),
    /// the columns placed as at the opening of a file when the document gives none.
    /// </summary>
    DesiredMap Desired(IPmapDocument document);

    /// <summary>
    /// The roles of the RACI of a document read, which <see cref="Desired"/> does not carry: the letter of each lane, by the
    /// identifier of the step then the one of the lane, for the steps of every level that have one.
    /// </summary>
    IReadOnlyDictionary<string, IReadOnlyDictionary<string, string>> Roles(IPmapDocument document);

    /// <summary>
    /// The `.pmap` of a map and of every level below it, without the sheets, with the translations: what a translation
    /// by the assistant returns translated (ADR 083).
    /// </summary>
    PmapOutlineResult OutlineTree(ProjectWorkspace workspace, Guid mapId);

    /// <summary>
    /// A proposal opened as a new project with what its map of origin holds (ADR 082): the map and every map below it read
    /// with their sheets as <paramref name="viewerOf"/> gives them and the comments of presentation of
    /// <paramref name="extras"/>; each step of the proposal named by one of their codes takes what the proposal leaves out or
    /// cannot say.
    /// </summary>
    IPmapDocument Carry(IPmapDocument proposal, ProjectWorkspace origin, Guid mapId, Func<Step, SheetViewer> viewerOf, PmapExtras extras);

    /// <summary>
    /// The model of a duplication (A-1.2-21): the document of a project without its sheets (AR-10), every level of its
    /// sub-maps kept within the walks of the domain (51 maps, AR-67), since no file is written (AR-118); the comments of
    /// presentation and the glossary when <paramref name="extras"/> is given (1.5).
    /// </summary>
    PmapOutlineResult Model(ProjectWorkspace workspace, PmapExtras? extras);

    /// <summary>
    /// The document without what the 1.7 adds (the option « Compatible 3.5 », lot 13 Q4): written, it declares the 1.6 at
    /// most and a reader of the 3.5 opens it; the count of what it leaves is exact, and zero when nothing is left.
    /// </summary>
    PmapCompatible Compatible(IPmapDocument document);

    /// <summary>The text of a document, written by <paramref name="generatedBy"/> at <paramref name="generatedAt"/>.</summary>
    string Write(IPmapDocument document, string generatedBy, DateTime generatedAt);

    /// <summary>A new project from a document, under a code and a name, by the rules of the domain.</summary>
    PmapProjectBuild Build(OperationContext context, IPmapDocument document, string code, string name, ProjectCreationInputs inputs);

    /// <summary>The name of the file of a copy (A-1.2-16): code, short name, day.</summary>
    string FileName(Project project, DateTime exportedAt);
}
