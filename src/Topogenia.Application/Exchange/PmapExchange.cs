// PmapExchange.cs
// The .pmap files (spec 7.5, ADR 054): the copy of a project, the opening of a file as a new project, the duplication.

using System.Text.Json;
using System.Text.Json.Serialization;
using Topogenia.Application.Audit;
using Topogenia.Application.Authorization;
using Topogenia.Application.Commands;
using Topogenia.Application.Ports;
using Topogenia.Application.Presentation;
using Topogenia.Application.Queries;
using Topogenia.Domain.Errors;
using Topogenia.Domain.Model;
using Topogenia.Domain.Projects;
using Topogenia.Domain.Raci;
using Topogenia.Domain.Sheets;
using Topogenia.Domain.Values;
using Topogenia.Domain.Workspace;

namespace Topogenia.Application.Exchange;

/// <summary>
/// The copy of a project: the name of its file, its text, and whether sub-maps beyond 12 levels were left out. A .pmap
/// carries no image (3.6, lot 13 cadrage 5.2): <see cref="Attachments"/> counts the live attachments of the maps copied,
/// which are not in the file, so that the copy says it. <see cref="Left"/> is the exact count of what the option
/// « Compatible 3.5 » left out of the file; null when the option was not asked. A .pmap carries the text of a translation
/// alone: <see cref="StaleMarks"/> counts the translations written in the file that bore the witness « to review », which
/// an opening takes as confirmed (additif point 8: no silent loss). <see cref="TranslationsTooLong"/> counts those into the
/// language of the file that its opening would refuse in the place of their text, whatever the option: they are not in it.
/// </summary>
public sealed record PmapCopy(string? FileName, string Content, bool DepthCut)
{
    public int Attachments { get; init; }

    public int StaleMarks { get; init; }

    public PmapAdditionsLeft? Left { get; init; }

    public int TranslationsTooLong { get; init; }
}

/// <summary>
/// What a .pmap does not carry of what it copies, counted by kind (lot 13, Q4, additif point 8): the images and the
/// witnesses « to review », which no .pmap carries; the translations too long for the file; the notes, the marks « to
/// check » and the translations of the 3.6, which a copy « compatible 3.5 » leaves out, zero otherwise.
/// </summary>
public sealed record PmapLeftOutView(int Attachments, int StaleMarks, int Notes, int ReviewMarks, int Translations)
{
    public static PmapLeftOutView Of(PmapCopy copy)
    {
        ArgumentNullException.ThrowIfNull(copy);
        return new PmapLeftOutView(copy.Attachments, copy.StaleMarks, copy.Left?.Notes ?? 0, copy.Left?.Marks ?? 0, (copy.Left?.Translations ?? 0) + copy.TranslationsTooLong);
    }

    /// <summary>What a duplication leaves in the project of origin, among what it copies.</summary>
    public static PmapLeftOutView Of(PmapOpened duplicated)
    {
        ArgumentNullException.ThrowIfNull(duplicated);
        return new PmapLeftOutView(duplicated.Attachments, duplicated.StaleMarks, 0, 0, duplicated.TranslationsTooLong);
    }
}

/// <summary>
/// A project opened from a file or duplicated (reply 201): what the 1.x returned, the sheets written as drafts besides,
/// and how many addresses of its documents reach another machine (web, network path: pre-audit 68, P3-02), said before a
/// link is followed; whether a duplication left sub-maps out beyond the walks of the domain, said by the header of the route, not the body.
/// </summary>
public sealed record PmapOpened(Guid Id, string Code, Guid RootMapId, int Maps, int Lanes, int Steps, int Flows, int Sheets, IReadOnlyList<string> Uncertainties,
    int RemoteLocations, [property: JsonIgnore] bool DepthCut = false)
{
    /// <summary>The live images of the source that a duplication leaves out (AR-10), said by the header of the route; none for a file.</summary>
    [JsonIgnore]
    public int Attachments { get; init; }

    /// <summary>The translations of the source a duplication copies without their witness « to review », said by the same header.</summary>
    [JsonIgnore]
    public int StaleMarks { get; init; }

    /// <summary>The translations of the source too long to take the place of their text in its copy, said by the same header.</summary>
    [JsonIgnore]
    public int TranslationsTooLong { get; init; }
}

/// <summary>
/// `GET /api/projects/{id}/pmap` (reader, A-1.2-15): the structure and the translations and, on option, the sheets, the
/// documents and the uses, read with the role of the user, from which the outline knows which sheet he sees.
/// </summary>
[RequiresRole(MemberRole.Reader)]
public sealed class PmapCopyQuery(Guid projectId, bool withSheets) : ProjectQuery<(ProjectWorkspace Workspace, MemberRole Role, Guid UserId)>(AccessTarget.Project(projectId))
{
    public override WorkspaceContent Content => withSheets ? WorkspaceContent.All : WorkspaceContent.Translations | WorkspaceContent.Rules;

    public override (ProjectWorkspace Workspace, MemberRole Role, Guid UserId) Read(ProjectWorkspace workspace, QueryContext context)
    {
        ArgumentNullException.ThrowIfNull(context);
        return (workspace, context.Role, context.UserId);
    }
}

/// <summary>
/// The copy of a project (the "download a copy" of the interface, A-2.17-43 to 49): the document outlined by the format, each sheet as
/// the user sees it (`SheetRights.ViewerOf`: never a draft for a reader, spec 5.6-1), the comments of presentation of its
/// live steps and flows read beside it (1.5, ADR 105) in the same consistent read (ADR 164), written, its event of export
/// written before the text is handed out (spec 5.5), like the package.
/// </summary>
public sealed class PmapCopyExport(QueryRunner queries, IPmapFormat format, IAuditStore audit, IClock clock, IPresentationCommentStore comments,
    IFlowPresentationCommentStore flowComments, IReadSnapshot snapshot)
{
    public Task<PmapCopy> RunAsync(Guid projectId, bool withSheets, CancellationToken cancellationToken) =>
        RunAsync(projectId, withSheets, compatible: false, cancellationToken);

    /// <summary>
    /// The copy, written for a reader of the 3.5 when <paramref name="compatible"/> is true (lot 13, Q4): the notes, the
    /// marks « to check » and the translations of the 3.6 are left out, counted in the copy.
    /// </summary>
    public async Task<PmapCopy> RunAsync(Guid projectId, bool withSheets, bool compatible, CancellationToken cancellationToken)
    {
        var (workspace, userId, copy) = await WriteAsync(projectId, withSheets, compatible, cancellationToken);
        await audit.AppendAsync(AuditTrail.OfPmapCopy(clock.UtcNow, userId, workspace.ProjectId, withSheets), cancellationToken);
        return copy;
    }

    /// <summary>What the copy of these options would leave out, said before the person confirms (Q4): the copy written and dropped, no event.</summary>
    public async Task<PmapLeftOutView> LeftOutAsync(Guid projectId, bool withSheets, bool compatible, CancellationToken cancellationToken) =>
        PmapLeftOutView.Of((await WriteAsync(projectId, withSheets, compatible, cancellationToken)).Copy);

    private async Task<(ProjectWorkspace Workspace, Guid UserId, PmapCopy Copy)> WriteAsync(Guid projectId, bool withSheets, bool compatible,
        CancellationToken cancellationToken)
    {
        var ((workspace, role, userId), extras) = await snapshot.RunAsync(async token =>
        {
            var read = await queries.RunAsync(new PmapCopyQuery(projectId, withSheets), token);
            return (read, await PmapExtrasReading.OfProjectAsync(comments, flowComments, read.Workspace, token));
        }, cancellationToken);
        Func<Step, SheetViewer>? viewerOf = withSheets ? step => SheetRights.ViewerOf(workspace, step, role, userId) : null;
        var outline = format.Outline(workspace, viewerOf, extras);
        var reduced = compatible ? format.Compatible(outline.Document) : null;
        var now = clock.UtcNow;
        var content = format.Write(reduced?.Document ?? outline.Document, ProductIdentity.Name, now);
        return (workspace, userId, new PmapCopy(format.FileName(workspace.Project, now), content, outline.DepthCut)
        {
            Attachments = PmapCopyCounts.Attachments(workspace, workspace.RootMap.Id), Left = reduced?.Left,
            StaleMarks = PmapCopyCounts.StaleMarks(outline, compatible), TranslationsTooLong = outline.TranslationsTooLong,
        });
    }
}

/// <summary>What a copy says of what its file does not carry.</summary>
public static class PmapCopyCounts
{
    /// <summary>The live attachments of a live map and of the live maps detailed below it: the images a .pmap never carries.</summary>
    public static int Attachments(ProjectWorkspace workspace, Guid mapId)
    {
        ArgumentNullException.ThrowIfNull(workspace);
        return workspace.Subtree(mapId).Sum(id => workspace.AttachmentsOfMap(id).Count);
    }

    /// <summary>
    /// The translations written in the file whose witness « to review » is lost. The witnesses of the translations a
    /// compatible copy leaves out leave with them: they are counted in what it left.
    /// </summary>
    public static int StaleMarks(PmapOutlineResult outline, bool compatible)
    {
        ArgumentNullException.ThrowIfNull(outline);
        return outline.StaleMarks - (compatible ? outline.StaleMarksOfAdditions : 0);
    }
}

/// <summary>`GET /api/maps/{id}/pmap` (reader, plan 3.1, L7): the project of the map read whole, with the role of the user.</summary>
[RequiresRole(MemberRole.Reader)]
public sealed class MapPmapQuery(Guid mapId) : ProjectQuery<(ProjectWorkspace Workspace, MemberRole Role, Guid UserId)>(AccessTarget.Map(mapId))
{
    public override WorkspaceContent Content => WorkspaceContent.All;

    public override (ProjectWorkspace Workspace, MemberRole Role, Guid UserId) Read(ProjectWorkspace workspace, QueryContext context)
    {
        ArgumentNullException.ThrowIfNull(context);
        return (workspace, context.Role, context.UserId);
    }
}

/// <summary>
/// The copy of one map and of the maps detailed below it, which the image of the map carries when the person asks for it
/// (plan 3.1, L7): the branch outlined by the format with the routes of its flows, each sheet as the user sees it
/// (`SheetRights.ViewerOf`), the comments of presentation of its steps and flows (1.5, ADR 105) read with it in one
/// consistent read (ADR 164), its event of export written before the text is handed out, as the copy of a project. Read
/// for the project as PDF (ADR 113), the same branch and the same viewer, described for the print: no place of a document,
/// no comment read nor handed, no file named, its event with the format `pdf`. INTROUVABLE for a map deleted.
/// </summary>
public sealed class MapPmapExport(QueryRunner queries, IPmapFormat format, IAuditStore audit, IClock clock, IPresentationCommentStore comments,
    IFlowPresentationCommentStore flowComments, IReadSnapshot snapshot)
{
    public Task<PmapCopy> RunAsync(Guid mapId, MapCopyPurpose purpose, CancellationToken cancellationToken) =>
        RunAsync(mapId, purpose, compatible: false, cancellationToken);

    /// <summary>
    /// The copy, written for a reader of the 3.5 when <paramref name="compatible"/> is true (lot 13, Q4), as the copy of a
    /// project: a file kept alone has a version, so the option on another purpose is VALEUR_INVALIDE.
    /// </summary>
    public async Task<PmapCopy> RunAsync(Guid mapId, MapCopyPurpose purpose, bool compatible, CancellationToken cancellationToken)
    {
        if (compatible && purpose != MapCopyPurpose.Copy)
            throw DomainException.InvalidValue("compatible_35");
        // The view and the print show no comment: none is read for them.
        var commented = purpose is not (MapCopyPurpose.View or MapCopyPurpose.Pdf);
        var ((workspace, role, userId), extras) = await snapshot.RunAsync(async token =>
        {
            var read = await queries.RunAsync(new MapPmapQuery(mapId), token);
            return (read, commented ? await PmapExtrasReading.OfBranchAsync(comments, flowComments, read.Workspace, mapId, token) : null);
        }, cancellationToken);
        Func<Step, SheetViewer> viewerOf = step => SheetRights.ViewerOf(workspace, step, role, userId);
        var now = clock.UtcNow;
        // The view in BPMN 2.0 is a consultation, as the map itself: no event (ADR 106), so it reads no more than the map
        // shows, the map alone without the places of its documents, and names no file to keep (audit of the copy 64, P2-03).
        if (purpose == MapCopyPurpose.View)
            return new PmapCopy(null, format.Write(format.OutlineView(workspace, mapId, viewerOf).Document, ProductIdentity.Name, now), DepthCut: false);
        var print = purpose == MapCopyPurpose.Pdf;
        var outline = print ? format.OutlinePrint(workspace, mapId, viewerOf)
            : format.OutlineBranch(workspace, mapId, viewerOf, extras, reopened: purpose == MapCopyPurpose.Copy);
        var reduced = compatible ? format.Compatible(outline.Document) : null;
        var content = format.Write(reduced?.Document ?? outline.Document, ProductIdentity.Name, now);
        // A copy, a .bpmn or the sheets of a PDF leave their trace, before the text leaves the host.
        await audit.AppendAsync(AuditTrail.OfMapPmapCopy(now, userId, workspace.ProjectId, mapId, FormatOf(purpose)), cancellationToken);
        return new PmapCopy(print ? null : format.FileName(workspace.Project, now), content, outline.DepthCut)
        {
            Attachments = print ? 0 : PmapCopyCounts.Attachments(workspace, mapId), Left = reduced?.Left,
            StaleMarks = print ? 0 : PmapCopyCounts.StaleMarks(outline, compatible), TranslationsTooLong = outline.TranslationsTooLong,
        };
    }

    /// <summary>The format the event of an export names: the file the interface writes from the copy, or the copy itself.</summary>
    private static string FormatOf(MapCopyPurpose purpose) => purpose switch
    {
        MapCopyPurpose.Bpmn => "bpmn",
        MapCopyPurpose.Pdf => "pdf",
        _ => "pmap",
    };
}

/// <summary>
/// What the copy of a map is read for (ADR 106): a copy of the file (an image carries it), the export of a .bpmn that the
/// interface writes from it, the sheets of the project as PDF (ADR 113), each an event of export with its format, or the
/// view in BPMN 2.0, a consultation without event.
/// </summary>
public enum MapCopyPurpose { Copy, Bpmn, View, Pdf }

/// <summary>
/// `POST /api/projects/import-pmap` (administrator, A-1.2-17 to 20): a file read whole before anything is written, its
/// faults listed (FICHIER_INVALIDE), then a new project under the code and the name of the request, those of the file
/// otherwise (A-2.17-38), built by the format and written in one unit with its event of audit (`{"mode":"pmap"}`). A
/// proposal of the assistant names its map of origin (ADR 082): that map is read too, and its steps named by the proposal
/// carry what the proposal leaves out into the new project (`IPmapFormat.Carry`), read as the facilitator the
/// administrator acts as sees them (spec 3.0 section 3.3); the map of origin is not changed, and the new project is
/// never less strict than the project of that map (neutral audit of the 3.5, CONF-01). A file is born from no project and
/// carries no classification: it opens confidential, or at the stricter level of the project its code names
/// (<see cref="FileBirth"/>; decision of 29/11/2026). The project of the map of origin is read, and the proposal dressed
/// from it, in one consistent read before the unit (ADR 164): what a workshop writes there meanwhile is not carried. In the
/// unit, the project of that map must still be live, and the code still free; a detailed map deleted meanwhile is
/// carried as it was read.
/// </summary>
[RequiresAdmin]
public sealed class OpenPmapCommand(IPmapFormat format, string? content, string? code, string? name, Guid? originMapId = null) : UserRequest<PmapOpened>
{
    /// <summary>The longest content opened, in characters (the 1.x `ServiceFichiers.ContenuMax`: 5 000 steps fit in less than 2 MB).</summary>
    public const int ContentMax = 8 * 1024 * 1024;

    /// <summary>The proposal with what its map of origin gives it, and the project of that map, as one read gave them; null without a map of origin.</summary>
    private (IPmapDocument Document, Project BornFrom)? carried;

    public override AccessTarget? Target => originMapId is { } map ? AccessTarget.Map(map) : null;

    /// <summary>
    /// The text of a file to read, empty when absent; FICHIER_TROP_GROS beyond <see cref="ContentMax"/> characters, before
    /// any reading: the bound of the opening, of the insertion of a file (F-208) and of the preview of a collection (ADR 114).
    /// </summary>
    public static string Bounded(string? content)
    {
        var text = content ?? string.Empty;
        if (text.Length > ContentMax)
            throw new DomainException(ErrorCodes.FileTooLarge, RefusalKind.Invalid, new Dictionary<string, object?> { ["max"] = ContentMax / (1024 * 1024) });
        return text;
    }

    public override bool InUnitOfWork => true;

    /// <summary>A file alone reads no project: it is read in the unit, as any creation.</summary>
    public override bool PreparesInSnapshot => originMapId is not null;

    public override async Task PrepareAsync(UserScope scope, CancellationToken cancellationToken)
    {
        ArgumentNullException.ThrowIfNull(scope);
        if (originMapId is not { } map)
            return;
        // A proposal of the assistant opened as a new project (ADR 082) never sets a route (ADR 091). Every letter of the RACI
        // opens, whatever the setting, which says what a person types (T-FICR-09 revised on 16/11/2026): a copy opens again as it was.
        var proposal = format.ReadProposal(Bounded(content), scope.Languages, RaciRules.KnownLetters);
        var origin = await scope.Ports.Store.LoadAsync(scope.Project, WorkspaceContent.All, cancellationToken) ?? throw DomainException.NotFound();
        // The comments of presentation live beside the core: read with the map, they follow the steps and the flows kept.
        var extras = await PmapExtrasReading.OfBranchAsync(scope.Ports.Comments, scope.Ports.FlowComments, origin, map, cancellationToken);
        carried = (format.Carry(proposal, origin, map, step => SheetRights.ViewerOf(origin, step, MemberRole.Facilitator, scope.User.Id), extras), origin.Project);
    }

    public override async Task<PmapOpened> RunAsync(UserScope scope, CancellationToken cancellationToken)
    {
        ArgumentNullException.ThrowIfNull(scope);
        if (originMapId is not { } map)
        {
            var file = format.Read(Bounded(content), scope.Languages, RaciRules.KnownLetters);
            return await PmapCreation.WriteAsync(scope, format, file, code, name, AuditKinds.ProjectImported,
                JsonSerializer.Serialize(new { mode = "pmap" }), null, cancellationToken);
        }
        var (document, bornFrom) = carried ?? throw new InvalidOperationException("The map of origin is read before the unit of work.");
        return await PmapCreation.WriteAsync(scope, format, document, code, name, AuditKinds.ProjectImported,
            JsonSerializer.Serialize(new { mode = "pmap", origin = map }), bornFrom, cancellationToken);
    }
}

/// <summary>
/// `POST /api/projects/{id}/duplicate` (administrator, the source read: A-1.2-21, 22): the document of the source outlined
/// in memory without its sheets (AR-10), every level of its sub-maps kept (AR-118: no file is written, the 12 levels
/// of the format do not apply), its translations of steps and flows kept (spec 7.5), its comments of presentation and
/// its glossary kept (1.5, ADR 105), its notes with their translations, its marks « to check » and the translations of
/// the description of its project kept (1.7, lot 13 task 13.20: the notes are always loaded), no attachment (AR-10), then the path of the opening under the code and the name of the request; its event
/// of audit names the source (S-5.5-03). The copy is never less strict than its source (neutral audit of the 3.5, CONF-01).
/// The source is read, and its document outlined, in one consistent read before the unit (ADR 164): the copy is the source
/// of that instant, whatever a workshop writes there meanwhile. In the unit, the source must still be live, and the code
/// still free.
/// </summary>
[RequiresAdmin]
public sealed class DuplicateProjectCommand(IPmapFormat format, Guid projectId, string? code, string? name) : UserRequest<PmapOpened>
{
    /// <summary>The source as one read gave it: its document, its project, the attachments the copy leaves behind.</summary>
    private sealed record Outlined(PmapOutlineResult Model, Project Source, int Attachments);

    private Outlined? outlined;

    public override AccessTarget? Target => AccessTarget.Project(projectId);

    public override bool InUnitOfWork => true;

    public override bool PreparesInSnapshot => true;

    public override async Task PrepareAsync(UserScope scope, CancellationToken cancellationToken)
    {
        ArgumentNullException.ThrowIfNull(scope);
        var source = await scope.Ports.Store.LoadAsync(scope.Project, WorkspaceContent.Translations | WorkspaceContent.Rules, cancellationToken) ?? throw DomainException.NotFound();
        var extras = await PmapExtrasReading.OfProjectAsync(scope.Ports.Comments, scope.Ports.FlowComments, source, cancellationToken);
        outlined = new Outlined(format.Model(source, extras), source.Project, PmapCopyCounts.Attachments(source, source.RootMap.Id));
    }

    public override async Task<PmapOpened> RunAsync(UserScope scope, CancellationToken cancellationToken)
    {
        ArgumentNullException.ThrowIfNull(scope);
        var (model, source, attachments) = outlined ?? throw new InvalidOperationException("The source is read before the unit of work.");
        var details = JsonSerializer.Serialize(new { source = source.Id });
        var duplicated = await PmapCreation.WriteAsync(scope, format, model.Document, code, name, AuditKinds.ProjectDuplicated, details, source, cancellationToken);
        return duplicated with { DepthCut = model.DepthCut, Attachments = attachments, StaleMarks = model.StaleMarks, TranslationsTooLong = model.TranslationsTooLong };
    }
}

/// <summary>
/// What the opening and the duplication share: the code and the name chosen, the project built and written with its event.
/// A project born from another one (the source of a duplication, the project of the map of origin of a proposal) is never
/// less strict than it: the format carries no classification, so the build gives `internal`, and the new project keeps
/// the stricter of the two (<see cref="SourceBirth"/>; neutral audit of the 3.5, CONF-01). A file is born from
/// none: it takes the level of <see cref="FileBirth"/>.
/// </summary>
internal static class PmapCreation
{
    public static async Task<PmapOpened> WriteAsync(UserScope scope, IPmapFormat format, IPmapDocument document, string? code, string? name,
        string auditKind, string details, Project? bornFrom, CancellationToken cancellationToken)
    {
        var chosenCode = string.IsNullOrWhiteSpace(code) ? document.ProjectCode : code.Trim();
        // Trimmed before the format compares it with the name of the file, whose translations it keeps when equal (1.x `ServiceFichiers.cs:172`).
        var chosenName = string.IsNullOrWhiteSpace(name) ? document.ProjectName : name.Trim();
        var codes = await scope.Ports.Projects.CodesAsync(chosenCode ?? string.Empty, cancellationToken);
        var inputs = new ProjectCreationInputs(codes, scope.Languages, scope.User.Language,
            new PeopleLookup([], new Dictionary<string, DirectoryEntry>(), scope.Ports.Administrators.Logins));
        var built = format.Build(scope.Operation, document, chosenCode ?? string.Empty, chosenName, inputs);
        if (bornFrom is not null)
            built = built with { Project = await SourceBirth.ClassifyAsync(scope.Ports.Projects, built.Project, bornFrom, cancellationToken) };
        else
            built = built with { Project = await FileBirth.ClassifyAsync(scope.Ports.Projects, built.Project, document.ProjectCode, cancellationToken) };
        var audit = AuditTrail.Event(scope.Operation, auditKind, scope.User.Id, built.Project.Id, details);
        // The new project is written once, as built: loading the rule set of the document touches the project
        // (`RuleSetRules.Replace`), which the build seeded, and that forced change is not a second write of the record.
        var changes = built.Changes.Changes.Where(change => change.Key != built.Project.Key);
        await scope.Ports.Store.SaveAsync(new ChangeSet([new RecordChange(ChangeKind.Created, null, built.Project), .. changes,
            new RecordChange(ChangeKind.Created, null, audit)]), cancellationToken);
        await WriteCommentsAsync(scope, built, cancellationToken);
        return new PmapOpened(built.Project.Id, built.Project.Code, built.RootMapId, built.Maps, built.Lanes, built.Steps, built.Flows, built.Sheets,
            document.Uncertainties, document.RemoteLocations);
    }

    /// <summary>
    /// The comments of presentation of the new steps and flows (1.5, ADR 105), written beside the core after them in the same
    /// unit, by the rule of every import (`CommentLineRules.Imported`): the line in the language of origin of its step (of
    /// the source step for a flow) is the original.
    /// </summary>
    private static async Task WriteCommentsAsync(UserScope scope, PmapProjectBuild built, CancellationToken cancellationToken)
    {
        var records = built.Changes.Changes.Select(change => change.After).ToList();
        var origins = records.OfType<Step>().ToDictionary(step => step.Id, step => step.SourceLanguage);
        var comments = PresentationCommentRules.Imported(built.Comments, origins, scope.Languages);
        var flowComments = FlowPresentationCommentRules.Imported(built.FlowComments,
            FlowPresentationCommentRules.Origins(records.OfType<Flow>(), origins), scope.Languages);
        if (comments.Count > 0)
            await scope.Ports.Comments.AddAsync(comments, cancellationToken);
        if (flowComments.Count > 0)
            await scope.Ports.FlowComments.AddAsync(flowComments, cancellationToken);
    }
}

/// <summary>
/// The classification of a project opened from a file, born from no project (decision of 29/11/2026, neutral audit of the
/// 3.5, CONF-01): a copy kept and opened again, a table, a flowchart or an image read into a file, a proposal opened
/// without its map of origin. The format carries no classification, so the build gives `internal`; the project is born
/// confidential, or at the level of the project of the base, live or in the trash, whose code the file carries when that
/// level is stricter. It only raises, never lowers, and writes no change of classification: the project is born at that
/// level, as a creation with a level asked (`project.created` alone), and its facilitator lowers it by the usual gesture.
/// </summary>
internal static class FileBirth
{
    /// <summary>The level a file is born at when it names no stricter project.</summary>
    public const Classification Floor = Classification.Confidential;

    public static async Task<Project> ClassifyAsync(IProjectReader projects, Project built, string? fileCode, CancellationToken cancellationToken)
    {
        var level = ClassificationOrder.Strictest(built.Classification, Floor);
        if (ProjectCode.TryParse(fileCode, out var named) && await projects.ClassificationOfCodeAsync(named.Value, cancellationToken) is { } stricter)
            level = ClassificationOrder.Strictest(level, stricter);
        return built with { Classification = level };
    }
}

/// <summary>
/// The comments of presentation a whole copy carries (1.5, ADR 105), read beside the workspace as the package reads them:
/// those of the live steps and flows of the project, or of a map and of every level below it.
/// </summary>
internal static class PmapExtrasReading
{
    public static async Task<PmapExtras> OfProjectAsync(IPresentationCommentStore comments, IFlowPresentationCommentStore flowComments,
        ProjectWorkspace workspace, CancellationToken cancellationToken) =>
        new(await PresentationCommentRules.OfLiveStepsAsync(comments, workspace, cancellationToken),
            await FlowPresentationCommentRules.OfLiveFlowsAsync(flowComments, workspace, cancellationToken));

    public static async Task<PmapExtras> OfBranchAsync(IPresentationCommentStore comments, IFlowPresentationCommentStore flowComments,
        ProjectWorkspace workspace, Guid mapId, CancellationToken cancellationToken)
    {
        var steps = PresentationCommentRules.TreeSteps(workspace, mapId).Select(step => step.Id).ToList();
        var flows = FlowPresentationCommentRules.TreeFlows(workspace, mapId).Select(flow => flow.Id).ToList();
        return new(steps.Count == 0 ? [] : await comments.OfStepsAsync(steps, cancellationToken),
            flows.Count == 0 ? [] : await flowComments.OfFlowsAsync(flows, cancellationToken));
    }
}
