// PmapInsertion.cs
// A .pmap file inserted as a detailed step of the map open, or replacing the detail of one of its steps (3.3, F-208): its preview, then its copy in one operation undone by one Ctrl+Z, the facilitator's; a file that names a project stricter than the project open refused (lot 14 K7).

using System.Text.Json;
using Topogenia.Application.Audit;
using Topogenia.Application.Authorization;
using Topogenia.Application.Commands;
using Topogenia.Application.OperationLog;
using Topogenia.Application.Ports;
using Topogenia.Application.Presentation;
using Topogenia.Application.Queries;
using Topogenia.Application.Steps;
using Topogenia.Domain.Errors;
using Topogenia.Domain.Model;
using Topogenia.Domain.Steps;
using Topogenia.Domain.Structure;
using Topogenia.Domain.SubMaps;
using Topogenia.Domain.Translations;
using Topogenia.Domain.Values;
using Topogenia.Domain.Workspace;

namespace Topogenia.Application.Exchange;

/// <summary>
/// What an insertion shows before anything is written: the project of the file, its language, what it holds, its levels and
/// how many the map leaves room for, the points its author asks to check, how many addresses of its documents reach
/// another machine (pre-audit 68, P3-02), the languages of its translations left out (not
/// configured), the label proposed for the new step, and the structure version of the project read.
/// </summary>
public sealed record PmapInsertionPreview(string? ProjectCode, string ProjectName, string Language, int Maps, int Lanes, int Steps, int Flows, int Sheets,
    int Depth, int Room, IReadOnlyList<string> Uncertainties, int RemoteLocations, IReadOnlyList<string> DroppedLanguages, string Label, int StructureVersion)
{
    /// <summary>The names several tools of the sheets of the file would bear in the project (3.6, ADR 163 point 5): those tools will keep their own, if the sheets are taken.</summary>
    public required IReadOnlyList<SharedToolName> SharedTools { get; init; }
}

/// <summary>What an insertion wrote: the detailed step, its code, its new detailed map, what it holds, the languages left out.</summary>
public sealed record PmapInserted(Guid StepId, string Code, Guid DetailMapId, int Maps, int Lanes, int Steps, int Flows, int Sheets,
    IReadOnlyList<string> DroppedLanguages)
{
    /// <summary>The names several tools of the file would have borne, those tools having kept their own (3.6, ADR 163 point 5); none without the sheets.</summary>
    public required IReadOnlyList<SharedToolName> SharedTools { get; init; }
}

/// <summary>
/// Where a new detailed step goes: a lane of the map open, a column and a row of it (RG-C04 when the cell is taken); or,
/// with <see cref="Anchor"/>, in the flow next to a step of the map, as "Insert a step before / after" places it.
/// </summary>
public sealed record InsertionPlace(Guid LaneId, int Column, int Row)
{
    /// <summary>
    /// The step the new one goes before or after, in the flow (decision of the owner of the project of 17/11/2026, the
    /// practice of Visio, Bizagi, Signavio and bpmn.io): its single flow on that side is cut in two, its label kept on the
    /// side of its origin; the column given is not read then.
    /// </summary>
    public Guid? Anchor { get; init; }

    /// <summary>Before or after <see cref="Anchor"/>; after by default.</summary>
    public InsertPosition Position { get; init; } = InsertPosition.After;

    /// <summary>
    /// The flow of the map the new step goes on, as a shape dropped on a connector in Visio, Bizagi or draw.io (decision of
    /// the owner of the project of 17/11/2026): that flow cut in two, even an exit of a gateway among others; it prevails over
    /// <see cref="Anchor"/>, the column given not read.
    /// </summary>
    public Guid? Flow { get; init; }
}

/// <summary>The code a file carries and the classification of the project of the base that has it, null when none has it.</summary>
public sealed record NamedProjectLevel(string? Code, Classification? Classification);

/// <summary>
/// The refusal of an insertion whose file names a project of the base classified more strictly than the project open
/// (lot 14 K7, neutral audit of the 3.5, CONF-01 path 3), with a message in each language of the host.
/// </summary>
public static class PmapInsertionErrors
{
    /// <summary>The file names a stricter project: open it as a new project, or raise the level of the project open first.</summary>
    public const string StricterProject = "INSERTION_PROJET_PLUS_STRICT";
}

/// <summary>
/// The rules an insertion shares with its preview (3.3, F-208): the copy of a file, never a live link, decision of the owner
/// of the project of 15/11/2026; the levels of the project bounded at those a `.pmap` carries, so that the assembled
/// project can still be copied whole; the label proposed for the step.
/// </summary>
public static class PmapInsertionRules
{
    /// <summary>The levels a map and the details below it may reach: those a `.pmap` carries (`PmapFormat.DepthMax`, held equal by a test).</summary>
    public const int DepthMax = 12;

    /// <summary>The levels a file may have when its root becomes the detail of a step of the map: 0 when the map has none left.</summary>
    public static int Room(ProjectWorkspace workspace, Guid mapId)
    {
        ArgumentNullException.ThrowIfNull(workspace);
        return Math.Max(0, DepthMax - workspace.Depth(mapId));
    }

    /// <summary>A file too deep for the map: FICHIER_INVALIDE with one fault at `map` (PMAP_PROFONDEUR, the levels left), as a file too deep at its opening.</summary>
    public static void CheckDepth(ProjectWorkspace workspace, Guid mapId, PmapInsertionFile file)
    {
        ArgumentNullException.ThrowIfNull(file);
        var room = Room(workspace, mapId);
        if (file.Depth > room)
            throw TooDeep(room);
    }

    /// <summary>The refusal of a file deeper than the <paramref name="room"/> a map leaves.</summary>
    internal static DomainException TooDeep(int room) => new(ErrorCodes.InvalidFile, RefusalKind.Invalid, new Dictionary<string, object?>
    {
        ["count"] = 1,
        [FileError.DetailsKey] = new[] { new FileError("map", FileErrorCodes.TooDeep, new Dictionary<string, object?> { ["max"] = room }) },
    });

    /// <summary>
    /// What a file would bring under the map <paramref name="mapId"/>, shown before anything is written: the preview of an
    /// insertion, and of a detail filled from a photo (3.7, lot B), read alike.
    /// </summary>
    public static PmapInsertionPreview Preview(ProjectWorkspace workspace, Guid mapId, PmapInsertionFile file)
    {
        var hosted = Hosted(workspace, mapId, file);
        var document = hosted.Document;
        var counts = document.Counts;
        return new PmapInsertionPreview(document.ProjectCode, document.ProjectName, hosted.Language, counts.Maps, counts.Lanes, counts.Steps, counts.Flows,
            counts.Sheets, hosted.Depth, Room(workspace, mapId), document.Uncertainties, document.RemoteLocations, hosted.DroppedLanguages,
            Label(workspace, hosted), workspace.Project.StructureVersion)
        {
            SharedTools = SharedTools(workspace, hosted),
        };
    }

    /// <summary>
    /// The code the file carries (<c>document.ProjectCode</c>, never a code chosen at the insertion) and the classification
    /// of the project of the base, live or in the trash, that has it (as at the opening of a file, lot 14 K1); no level when
    /// the code is missing or names no project. Read before the domain runs, for <see cref="CheckLevel"/>.
    /// </summary>
    public static async Task<NamedProjectLevel> NamedLevelAsync(IProjectReader projects, PmapInsertionFile file, CancellationToken cancellationToken)
    {
        ArgumentNullException.ThrowIfNull(projects);
        ArgumentNullException.ThrowIfNull(file);
        return ProjectCode.TryParse(file.Document.ProjectCode, out var named)
            ? new NamedProjectLevel(named.Value, await projects.ClassificationOfCodeAsync(named.Value, cancellationToken))
            : new NamedProjectLevel(null, null);
    }

    /// <summary>
    /// A file that names a project of the base stricter than the project open is refused, the preview as the copy
    /// (INSERTION_PROJET_PLUS_STRICT with the code of the file, lot 14 K7, CONF-01 path 3): its content would come down to
    /// the level of the project open, which its assistant and its voices online reach, and nothing would say it. The level of
    /// the project open is never changed: raising it stays the gesture of its facilitator, written to the log and never
    /// undone, where an insertion is undone by one Ctrl+Z. The message names the project of the file, never its level.
    /// </summary>
    public static void CheckLevel(ProjectWorkspace workspace, NamedProjectLevel named)
    {
        ArgumentNullException.ThrowIfNull(workspace);
        ArgumentNullException.ThrowIfNull(named);
        if (named.Classification is { } level && ClassificationOrder.RankOf(level) > ClassificationOrder.RankOf(workspace.Project.Classification))
            throw new DomainException(PmapInsertionErrors.StricterProject, RefusalKind.Forbidden,
                new Dictionary<string, object?> { ["project_code"] = named.Code });
    }

    /// <summary>
    /// The language of origin of the texts of a file inserted under a map (3.6, decision 149 point 9): the one the file
    /// declares (`project.language`), which it keeps (decision 108 point 9); the language of origin of the map otherwise,
    /// never the default language of the installation that the reader put in its place. The preview, the label proposed,
    /// its translations and the build of the detail read it alike.
    /// </summary>
    public static string TextLanguage(ProjectWorkspace workspace, Guid mapId, string language, bool declared)
    {
        ArgumentNullException.ThrowIfNull(workspace);
        return declared ? language : workspace.LiveMap(mapId).SourceLanguage;
    }

    /// <summary>
    /// The file with the language of its texts under the map <paramref name="mapId"/> (<see cref="TextLanguage"/>), taken once,
    /// before the preview, the label proposed and its translations read it.
    /// </summary>
    public static PmapInsertionFile Hosted(ProjectWorkspace workspace, Guid mapId, PmapInsertionFile file)
    {
        ArgumentNullException.ThrowIfNull(file);
        return file with { Language = TextLanguage(workspace, mapId, file.Language, file.LanguageDeclared) };
    }

    /// <summary>
    /// The names several tools of the sheets of a file already <see cref="Hosted"/> would bear in the language of the
    /// project, which owns its names of tools (3.6, ADR 163 point 5): said, never refused nor made one tool.
    /// </summary>
    public static IReadOnlyList<SharedToolName> SharedTools(ProjectWorkspace workspace, PmapInsertionFile file)
    {
        ArgumentNullException.ThrowIfNull(workspace);
        ArgumentNullException.ThrowIfNull(file);
        return file.Document.SharedTools(file.Language, workspace.Project.SourceLanguage);
    }

    /// <summary>
    /// The label proposed for the new step: the name of the project of the file in the language of the texts of the project
    /// when the file gives it, its name otherwise, cut to the length of a label, never inside a character.
    /// </summary>
    public static string Label(ProjectWorkspace workspace, PmapInsertionFile file)
    {
        ArgumentNullException.ThrowIfNull(workspace);
        ArgumentNullException.ThrowIfNull(file);
        var name = file.Language != workspace.TextLanguage && file.NameTranslations.TryGetValue(workspace.TextLanguage, out var translated)
            ? translated : file.Document.ProjectName;
        var trimmed = name.Trim();
        if (trimmed.Length <= StructureEdits.StepLabelMax)
            return trimmed;
        // Never between the two halves of a character outside the basic plane: the label would keep a broken one (audit of the copy 64, P2-06).
        var cut = char.IsHighSurrogate(trimmed[StructureEdits.StepLabelMax - 1]) ? StructureEdits.StepLabelMax - 1 : StructureEdits.StepLabelMax;
        return trimmed[..cut].TrimEnd();
    }

    /// <summary>
    /// The translations of the label of the new step when it is the one proposed: those of the name of the project of the
    /// file, and its name in its language; the language of origin of the step left out by the rule of the translations.
    /// </summary>
    public static Dictionary<string, string?> LabelTranslations(PmapInsertionFile file)
    {
        ArgumentNullException.ThrowIfNull(file);
        var translations = file.NameTranslations.ToDictionary(pair => pair.Key, pair => (string?)pair.Value, StringComparer.Ordinal);
        translations[file.Language] = file.Document.ProjectName;
        return translations
            .Where(pair => pair.Value is { Length: > 0 and <= StructureEdits.StepLabelMax })
            .ToDictionary(pair => pair.Key, pair => pair.Value, StringComparer.Ordinal);
    }
}

/// <summary>
/// `POST /api/maps/{id}/insert-pmap/preview` (facilitator, 3.3, F-208): what the file holds and whether the map leaves room
/// for its levels, nothing written; with a step of the map, what replacing its detail would hold, its map the one of the
/// step (INTROUVABLE for a step of another map). A file that names a project stricter than this one is refused here
/// already, as its copy would be (<see cref="PmapInsertionRules.CheckLevel"/>, lot 14 K7).
/// </summary>
[RequiresRole(MemberRole.Facilitator)]
public sealed class PmapInsertionPreviewQuery(Guid mapId, PmapInsertionFile file, IProjectReader projects, Guid? stepId = null)
    : ProjectQuery<PmapInsertionPreview>(AccessTarget.Map(mapId))
{
    private NamedProjectLevel? named;

    public override WorkspaceContent Content => WorkspaceContent.Translations;

    /// <summary>The level of the project the file names (lot 14 K7), read once the workspace is loaded, before the projection.</summary>
    public override async Task ReadBesideAsync(ProjectWorkspace workspace, BesidePorts beside, CancellationToken cancellationToken) =>
        named = await PmapInsertionRules.NamedLevelAsync(projects, file, cancellationToken);

    public override PmapInsertionPreview Read(ProjectWorkspace workspace, QueryContext context)
    {
        ArgumentNullException.ThrowIfNull(workspace);
        workspace.LiveMap(mapId);
        if (stepId is { } id && workspace.LiveStep(id).MapId != mapId)
            throw DomainException.NotFound();
        PmapInsertionRules.CheckLevel(workspace, named ?? throw new InvalidOperationException("The level of the project the file names is read before the projection."));
        return PmapInsertionRules.Preview(workspace, mapId, file);
    }
}

/// <summary>
/// What the insertion and the replacement share: the detail built from the file under a step by the format, its comments of
/// presentation written beside the core after it, in the same unit (`CommentLineRules.Imported`, as at the opening); the
/// level of the project the file names, read before the loading, which refuses a file of a stricter project (lot 14 K7).
/// The replacement by a file and the detail filled from a photo (3.7, lot B) share the steps of <see cref="Replace"/>.
/// </summary>
public abstract class PmapDetailCommand(IPmapFormat format, PmapInsertionFile file, bool withSheets, LanguageSettings languages, IProjectReader projects,
    AccessTarget target) : ProjectCommand<PmapInserted>(target)
{
    private IReadOnlyList<PresentationComment> comments = [];
    private IReadOnlyList<FlowPresentationComment> flowComments = [];
    private PmapInserted? inserted;
    private NamedProjectLevel? named;

    protected PmapInsertionFile File => file;

    /// <summary>The level of the project the file names (lot 14 K7), under the lock of the project and before the loading.</summary>
    public override async Task PrepareAsync(IOperationLog log, Guid userId, CancellationToken cancellationToken) =>
        named = await PmapInsertionRules.NamedLevelAsync(projects, file, cancellationToken);

    /// <summary>A file that names a project stricter than this one refuses the whole operation, before anything is changed.</summary>
    protected void CheckLevel(ProjectWorkspace workspace) =>
        PmapInsertionRules.CheckLevel(workspace, named ?? throw new InvalidOperationException("The level of the project the file names is read before the domain runs."));

    /// <summary>`insert`, `replace` or `photo`, as the event of the audit gives it.</summary>
    protected abstract string Mode { get; }

    /// <summary>What the command wrote, once the domain ran; null before, and when it refused.</summary>
    protected PmapInserted? Inserted => inserted;

    /// <summary>
    /// True for the detail read on a photo (3.7, lot B, cadrage B6): the lanes of the root of the file are matched by their
    /// name with those of the map of the step. False for a file, whose lanes are kept as the file writes them.
    /// </summary>
    protected virtual bool MatchesLanes => false;

    /// <summary>The copy of a file is traced as the opening of a file is (spec 5.5).</summary>
    public override string? AuditKind => AuditKinds.FileInserted;

    public override string? AuditDetails(ChangeSet changes) => inserted is not { } done ? null : JsonSerializer.Serialize(new
    {
        mode = Mode, step = done.StepId, map = done.DetailMapId, maps = done.Maps, steps = done.Steps, sheets = done.Sheets,
    });

    protected LanguageSettings Languages => languages;

    /// <summary>The structure version of the project the preview read (If-Match): a project changed since refuses it (CONFLIT_VERSION).</summary>
    public int? StructureVersion { get; init; }

    /// <summary>The sheets, the documents and the translations, which the opening of a file writes too.</summary>
    public override WorkspaceContent Content => WorkspaceContent.Sheets | WorkspaceContent.Documents | WorkspaceContent.Translations;

    public override string? LogKind => OperationKinds.InsertFile;

    /// <summary>Checks the version read, then builds the detail of the step and keeps its comments for <see cref="WriteBesideAsync"/>.</summary>
    protected PmapInserted Build(ProjectWorkspace workspace, OperationContext context, Step step)
    {
        ArgumentNullException.ThrowIfNull(workspace);
        var built = format.Detail(context, workspace, file.Document, step.Id, languages, withSheets, MatchesLanes);
        var steps = workspace.All<Step>().Where(item => item.DeletedAt is null).ToDictionary(item => item.Id, item => item.SourceLanguage);
        comments = PresentationCommentRules.Imported(built.Comments, steps, languages);
        flowComments = FlowPresentationCommentRules.Imported(built.FlowComments,
            FlowPresentationCommentRules.Origins(workspace.All<Flow>().Where(flow => flow.DeletedAt is null), steps), languages);
        var counts = built.Counts;
        inserted = new PmapInserted(step.Id, workspace.LiveStep(step.Id).Code, built.MapId, counts.Maps, counts.Lanes, counts.Steps, counts.Flows, counts.Sheets,
            file.DroppedLanguages)
        {
            SharedTools = withSheets ? PmapInsertionRules.SharedTools(workspace, PmapInsertionRules.Hosted(workspace, step.MapId, file)) : [],
        };
        return inserted;
    }

    /// <summary>The lock of the command moved the structure version on by one before the load (AR-111): the preview read the one before.</summary>
    protected void CheckVersion(ProjectWorkspace workspace)
    {
        ArgumentNullException.ThrowIfNull(workspace);
        if (StructureVersion is { } read && read != workspace.Project.StructureVersion - 1)
            throw DomainException.Conflict(ErrorCodes.VersionConflict, new Dictionary<string, object?>
            {
                ["object"] = "map", ["updated_by"] = workspace.Project.UpdatedBy, ["updated_at"] = workspace.Project.UpdatedAt,
            });
    }

    /// <summary>
    /// The detail of a live step replaced by the file, the steps the replacement by a file and the detail filled from a
    /// photo share, in this order: the version read, the step (INTROUVABLE), the level of the project the file names, a
    /// step that takes no detail (ETAPE_NON_DETAILLABLE), the depth judged on the map of the step, then its former detail
    /// deleted with every level below it, in the batch of the operation, and the file built in its place.
    /// </summary>
    protected PmapInserted Replace(ProjectWorkspace workspace, OperationContext context, Guid stepId)
    {
        ArgumentNullException.ThrowIfNull(workspace);
        CheckVersion(workspace);
        var step = workspace.LiveStep(stepId);
        CheckLevel(workspace);
        if (StepTypes.HasNoContent(step.StepType))
            throw DomainException.Invalid(ErrorCodes.StepNotDetailable);
        PmapInsertionRules.CheckDepth(workspace, step.MapId, File);
        workspace.Touch(step);
        if (workspace.SubMapOf(step.Id) is { } old)
            SubMapRules.DeleteSubMap(workspace, context, old.Id);
        return Build(workspace, context, step);
    }

    public override async Task WriteBesideAsync(BesidePorts beside, CancellationToken cancellationToken)
    {
        ArgumentNullException.ThrowIfNull(beside);
        if (comments.Count > 0)
            await beside.Comments.AddAsync(comments, cancellationToken);
        if (flowComments.Count > 0)
            await beside.FlowComments.AddAsync(flowComments, cancellationToken);
    }
}

/// <summary>
/// `POST /api/maps/{id}/insert-pmap` with If-Match (facilitator, 3.3, F-208): a new step in the lane, the column and the
/// row chosen (`StepOperations.Create`, RG-C04 when the cell is taken), under the label typed or the one proposed (with the
/// translations of the name of the file then), then the file as its detail. One operation of the log, undone by one Ctrl+Z;
/// any refusal refuses all of it.
/// </summary>
[RequiresRole(MemberRole.Facilitator)]
public sealed class InsertPmapCommand(IPmapFormat format, Guid mapId, PmapInsertionFile file, InsertionPlace place, string? label, bool withSheets,
    LanguageSettings languages, IProjectReader projects) : PmapDetailCommand(format, file, withSheets, languages, projects, AccessTarget.Map(mapId))
{
    protected override string Mode => "insert";

    public override Guid? MapOf(ProjectWorkspace workspace) => mapId;

    public override PmapInserted Execute(ProjectWorkspace workspace, OperationContext context)
    {
        ArgumentNullException.ThrowIfNull(workspace);
        ArgumentNullException.ThrowIfNull(place);
        CheckVersion(workspace);
        workspace.LiveMap(mapId);
        CheckLevel(workspace);
        var hosted = PmapInsertionRules.Hosted(workspace, mapId, File);
        PmapInsertionRules.CheckDepth(workspace, mapId, hosted);
        var proposed = PmapInsertionRules.Label(workspace, hosted);
        var chosen = string.IsNullOrWhiteSpace(label) ? proposed : label.Trim();
        var created = Place(workspace, context, chosen);
        if (chosen == proposed)
            TranslationRules.WriteManual(workspace, context, TranslationObject.Step, created.Id, PmapInsertionRules.LabelTranslations(hosted), Languages);
        return Build(workspace, context, workspace.LiveStep(created.Id));
    }

    /// <summary>
    /// The new step: in a cell (`StepOperations.Create`); on a flow of the map, that flow cut in two, in the lane chosen; or in
    /// the flow next to a step of the map (`StepInsertion.Insert`, before or after only), then moved into the lane chosen when
    /// it is not the one it was put in, its flows following it. A flow cut gives its mark « to check » with its label.
    /// </summary>
    private StepResult Place(ProjectWorkspace workspace, OperationContext context, string label)
    {
        if (place.Flow is { } flowId)
            return OnFlow(workspace, context, flowId, label);
        if (place.Anchor is not { } anchor)
            return StepOperations.Create(workspace, context, new CreateStepRequest(mapId, place.LaneId, place.Column, label, null, place.Row));
        var reference = workspace.LiveStep(anchor);
        if (reference.MapId != mapId)
            throw DomainException.NotFound();
        if (place.Position is not (InsertPosition.Before or InsertPosition.After))
            throw DomainException.InvalidValue("position");
        StructureEdits.LaneOfMap(workspace, mapId, place.LaneId);
        return Moved(workspace, context, MarkedCuts.Insert(workspace, context, new InsertStepRequest(anchor, place.Position, label)));
    }

    /// <summary>The new step moved into the lane chosen when it is not the one it was put in, its flows following it (a lane of another map: VALEUR_INVALIDE on `lane_id`; a deleted lane: COULOIR_SUPPRIME).</summary>
    private StepResult Moved(ProjectWorkspace workspace, OperationContext context, StepResult created)
    {
        var lane = StructureEdits.LaneOfMap(workspace, mapId, place.LaneId);
        if (lane.Id != workspace.LiveStep(created.Id).LaneId)
            StepOperations.Update(workspace, context, new UpdateStepRequest(created.Id) { LaneId = new FieldChange<Guid>(lane.Id) });
        return created;
    }

    /// <summary>
    /// The new step on a flow of the map: the operation of the core (`StepInsertion.InsertOnFlow`, F-214), written once
    /// for the map and for a file, as "Insert a step after" its origin puts it (A-2.7): the column after the origin
    /// (RG-C04 when the cell is taken), in the lane chosen, at the row of the origin in its lane, the first row in another
    /// one; the flow cut into origin to step, its label, share, translations and departure side kept, and step to target.
    /// A flow of another map or deleted: INTROUVABLE; a lane of another map: VALEUR_INVALIDE on `lane_id`; a deleted
    /// lane: COULOIR_SUPPRIME.
    /// </summary>
    private StepResult OnFlow(ProjectWorkspace workspace, OperationContext context, Guid flowId, string label) =>
        MarkedCuts.InsertOnFlow(workspace, context, new InsertOnFlowRequest(mapId, flowId, place.LaneId, label));
}

/// <summary>
/// `POST /api/steps/{id}/replace-pmap` with If-Match (facilitator, 3.3, F-208): the detail of a step replaced by a file,
/// the newer version of the process it was copied from: its old detail deleted with every level below it (in the batch of
/// the operation, as "Delete the detail"), then the file built as its detail; a step without detail takes one. A start,
/// an end, a parallel or an inclusive step refuses (ETAPE_NON_DETAILLABLE). One operation, undone by one Ctrl+Z.
/// </summary>
[RequiresRole(MemberRole.Facilitator)]
public sealed class ReplaceDetailCommand(IPmapFormat format, Guid stepId, PmapInsertionFile file, bool withSheets, LanguageSettings languages,
    IProjectReader projects) : PmapDetailCommand(format, file, withSheets, languages, projects, AccessTarget.Step(stepId))
{
    protected override string Mode => "replace";

    public override Guid? MapOf(ProjectWorkspace workspace)
    {
        ArgumentNullException.ThrowIfNull(workspace);
        return workspace.LiveStep(stepId).MapId;
    }

    public override PmapInserted Execute(ProjectWorkspace workspace, OperationContext context) => Replace(workspace, context, stepId);
}
