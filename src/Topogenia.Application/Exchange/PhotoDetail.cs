// PhotoDetail.cs
// The detail of a step filled from the answer read on a photo of a whiteboard (3.7, lot B): its preview with the step, the lanes matched and what it replaces; its writing by the steps of the replacement by a file, the lanes matched with those of the map of the step and the photos joined to the new detail, in one operation undone by one Ctrl+Z, the facilitator's.

using System.Globalization;
using System.Text.Json;
using Topogenia.Application.Assistant;
using Topogenia.Application.Attachments;
using Topogenia.Application.Authorization;
using Topogenia.Application.Milestones;
using Topogenia.Application.OperationLog;
using Topogenia.Application.Ports;
using Topogenia.Application.Presentation;
using Topogenia.Application.Queries;
using Topogenia.Domain.Attachments;
using Topogenia.Domain.Errors;
using Topogenia.Domain.Layout;
using Topogenia.Domain.Model;
using Topogenia.Domain.Values;
using Topogenia.Domain.Workspace;

namespace Topogenia.Application.Exchange;

/// <summary>The step a detail is filled for, said again by the preview: no doubt on what will be filled.</summary>
public sealed record PhotoDetailStep(Guid Id, string Code, string Label);

/// <summary>
/// What the former detail of the step holds, on every level below it: its live steps, notes and images, and its maps.
/// <see cref="Maps"/> is 0 as soon as it holds no step, no note and no image: all at zero says exactly « no detail, or an
/// empty one », so that a detail made by « Detail » and left empty, which is a map of the base, is not told as full.
/// </summary>
public sealed record PhotoDetailReplaced(int Maps, int Steps, int Notes, int Images);

/// <summary>
/// What filling a detail from a photo shows before anything is written: every field of the preview of an insertion
/// (<see cref="PmapInsertionPreview"/>), under the same names, and three more: the step, each lane of the root of the
/// file with the lane of the map of the step it will be the copy of, and what the former detail holds.
/// </summary>
public sealed record PhotoDetailPreview(string? ProjectCode, string ProjectName, string Language, int Maps, int Lanes, int Steps, int Flows, int Sheets,
    int Depth, int Room, IReadOnlyList<string> Uncertainties, int RemoteLocations, IReadOnlyList<string> DroppedLanguages, string Label, int StructureVersion)
{
    public required IReadOnlyList<SharedToolName> SharedTools { get; init; }

    public required PhotoDetailStep Step { get; init; }

    /// <summary>One entry by lane of the root map of the file, in the order of the file.</summary>
    public required IReadOnlyList<PmapLaneMatch> LaneMatches { get; init; }

    public required PhotoDetailReplaced Replaced { get; init; }

    /// <summary>The preview of the insertion of the file under the map of the step, and what the photo adds to it.</summary>
    public static PhotoDetailPreview Of(PmapInsertionPreview insertion, PhotoDetailStep step, IReadOnlyList<PmapLaneMatch> laneMatches, PhotoDetailReplaced replaced)
    {
        ArgumentNullException.ThrowIfNull(insertion);
        return new PhotoDetailPreview(insertion.ProjectCode, insertion.ProjectName, insertion.Language, insertion.Maps, insertion.Lanes, insertion.Steps,
            insertion.Flows, insertion.Sheets, insertion.Depth, insertion.Room, insertion.Uncertainties, insertion.RemoteLocations, insertion.DroppedLanguages,
            insertion.Label, insertion.StructureVersion)
        {
            SharedTools = insertion.SharedTools, Step = step, LaneMatches = laneMatches, Replaced = replaced,
        };
    }
}

/// <summary>What the reading of a photo, the preview and the writing of a detail judge alike on the step aimed (3.7, lot B).</summary>
public static class PhotoDetailRules
{
    /// <summary>
    /// A step whose map has no level left under it takes no detail, whatever the file: FICHIER_INVALIDE with one fault at
    /// `map` (PMAP_PROFONDEUR, `max` 0), the refusal the preview gives to a file of one level. Judged on the map of the
    /// step: the step that the twelfth level details is on the eleventh, and its detail may be filled again.
    /// </summary>
    public static void CheckRoom(ProjectWorkspace workspace, Step step)
    {
        ArgumentNullException.ThrowIfNull(step);
        var room = PmapInsertionRules.Room(workspace, step.MapId);
        if (room == 0)
            throw PmapInsertionRules.TooDeep(room);
    }

    /// <summary>
    /// A frame of a detail being brought up, open on a map of the former detail of the step: the deletion of that detail
    /// would refuse (REMONTEE_EN_COURS_DESSOUS, `StructureEdits.DeleteMaps`), so the reading and the preview refuse first.
    /// </summary>
    public static void CheckFrames(ProjectWorkspace workspace, Step step)
    {
        ArgumentNullException.ThrowIfNull(workspace);
        ArgumentNullException.ThrowIfNull(step);
        if (workspace.SubMapOf(step.Id) is not { } former)
            return;
        var below = workspace.Subtree(former.Id).ToHashSet();
        if (workspace.All<Dissolution>().Any(dissolution => dissolution.IsOpen && below.Contains(dissolution.MapId)))
            throw DomainException.Conflict(ErrorCodes.DissolutionInProgressBelow);
    }

    /// <summary>What the former detail of the step holds (<see cref="PhotoDetailReplaced"/>); all at zero without one.</summary>
    public static PhotoDetailReplaced Replaced(ProjectWorkspace workspace, Step step)
    {
        ArgumentNullException.ThrowIfNull(workspace);
        ArgumentNullException.ThrowIfNull(step);
        if (workspace.SubMapOf(step.Id) is not { } former)
            return new PhotoDetailReplaced(0, 0, 0, 0);
        var maps = workspace.Subtree(former.Id);
        var steps = maps.Sum(map => workspace.StepsOf(map).Count);
        var notes = maps.Sum(map => workspace.NotesOfMap(map).Count);
        var images = maps.Sum(map => workspace.AttachmentsOfMap(map).Count);
        return new PhotoDetailReplaced(steps + notes + images == 0 ? 0 : maps.Count, steps, notes, images);
    }
}

/// <summary>
/// `POST /api/steps/{id}/photo-detail/preview` (facilitator; 3.7, lot B): what the answer read on a photo would put under
/// the step, nothing written. It refuses what the writing would refuse, but the version and the photos, in the order of
/// the writing: a step that is not live (INTROUVABLE), a file that names a stricter project
/// (INSERTION_PROJET_PLUS_STRICT), a step that takes no detail (ETAPE_NON_DETAILLABLE), a file too deep for the map of
/// the step (FICHIER_INVALIDE), a frame open under the former detail (REMONTEE_EN_COURS_DESSOUS).
/// </summary>
[RequiresRole(MemberRole.Facilitator)]
public sealed class PhotoDetailPreviewQuery(IPmapFormat format, Guid stepId, PmapInsertionFile file, IProjectReader projects)
    : ProjectQuery<PhotoDetailPreview>(AccessTarget.Step(stepId))
{
    private NamedProjectLevel? named;

    /// <summary>The translations: a lane is matched by its name in the language of the file too.</summary>
    public override WorkspaceContent Content => WorkspaceContent.Translations;

    /// <summary>The level of the project the file names (lot 14 K7), read once the workspace is loaded, before the projection.</summary>
    public override async Task ReadBesideAsync(ProjectWorkspace workspace, BesidePorts beside, CancellationToken cancellationToken) =>
        named = await PmapInsertionRules.NamedLevelAsync(projects, file, cancellationToken);

    public override PhotoDetailPreview Read(ProjectWorkspace workspace, QueryContext context)
    {
        ArgumentNullException.ThrowIfNull(workspace);
        var step = workspace.LiveStep(stepId);
        PmapInsertionRules.CheckLevel(workspace, named ?? throw new InvalidOperationException("The level of the project the file names is read before the projection."));
        if (StepTypes.HasNoContent(step.StepType))
            throw DomainException.Invalid(ErrorCodes.StepNotDetailable);
        PmapInsertionRules.CheckDepth(workspace, step.MapId, file);
        PhotoDetailRules.CheckFrames(workspace, step);
        return PhotoDetailPreview.Of(PmapInsertionRules.Preview(workspace, step.MapId, file), new PhotoDetailStep(step.Id, step.Code, step.Label),
            format.LaneMatches(workspace, file.Document, step.Id), PhotoDetailRules.Replaced(workspace, step));
    }
}

/// <summary>
/// `POST /api/steps/{id}/photo-detail` with If-Match (facilitator; 3.7, lot B): the detail of a step filled from the
/// answer read on a photo. No second engine: the steps of the replacement by a file (<see cref="PmapDetailCommand.Replace"/>),
/// with its sheets, and two things more. The lanes of the root of the file are matched by their name with those of the map
/// of the step (cadrage B6). The photos read are joined to the new detailed map, as photos, under no step and no
/// document, once the former detail is deleted (its images, gone to the trash, leave their places): each named by its
/// bytes, `photo-{i}` and the extension of the format read in them, never by a name announced; the core judges them
/// (PIECE_FORMAT, PIECE_TROP_GROSSE, PIECES_LIMITE, PIECES_VOLUME), then what they carry beside their picture
/// (PIECE_METADONNEES, IA_FICHIER_ILLISIBLE). One operation of the log, undone by one Ctrl+Z; any refusal refuses all of
/// it, the detail with the photos.
/// </summary>
[RequiresRole(MemberRole.Facilitator)]
public sealed class PhotoDetailCommand(IPmapFormat format, IMilestoneContentStore contents, Guid stepId, PmapInsertionFile file, IReadOnlyList<ReceivedImage> photos,
    LanguageSettings languages, IProjectReader projects) : PmapDetailCommand(format, file, true, languages, projects, AccessTarget.Step(stepId))
{
    private Guid projectId;
    private IReadOnlyList<string> warnings = [];

    protected override string Mode => "photo";

    protected override bool MatchesLanes => true;

    /// <summary>Its own kind, so that the undo names a detail filled from a photo.</summary>
    public override string? LogKind => OperationKinds.DetailFromPhoto;

    public override Guid? MapOf(ProjectWorkspace workspace)
    {
        ArgumentNullException.ThrowIfNull(workspace);
        return workspace.LiveStep(stepId).MapId;
    }

    public override PmapInserted Execute(ProjectWorkspace workspace, OperationContext context)
    {
        ArgumentNullException.ThrowIfNull(workspace);
        projectId = workspace.ProjectId;
        var inserted = Replace(workspace, context, stepId);
        // The former detail is deleted: its images no longer count. The core first, for every photo in its order: the
        // format, the size and the room; what a photo carries is judged on an image the core admits.
        var joined = new List<(MapAttachment Header, ReceivedImage Photo)>();
        foreach (var photo in photos)
            joined.Add((AttachmentOperations.Attach(workspace, context, photo.JoinedTo(inserted.DetailMapId, Codes.Of(Domain.Values.AttachmentKind.Photo), NameOf(photo, joined.Count + 1))), photo));
        foreach (var (header, photo) in joined)
            CapturePhotoRules.EnsurePictureAlone(header.Name, AttachmentRules.MediaTypeOf(header.MediaType), photo.Content);
        warnings = LayoutWarnings.Depth(workspace, context, inserted.DetailMapId);
        return inserted;
    }

    /// <summary>The neutral name of a photo: its rank from 1 and the extension of the format its bytes say; without a format, the core refuses it.</summary>
    private static string NameOf(ReceivedImage photo, int rank)
    {
        var extension = photo.Header?.MediaType switch
        {
            AttachmentMediaType.Jpeg => ".jpg",
            AttachmentMediaType.Png => ".png",
            AttachmentMediaType.Webp => ".webp",
            _ => string.Empty,
        };
        return string.Create(CultureInfo.InvariantCulture, $"photo-{rank}{extension}");
    }

    /// <summary>PROFONDEUR_DEPASSEE when the new detail is deeper than advised, as « Detail » says it.</summary>
    public override IReadOnlyList<string> WarningsOf(PmapInserted result) => warnings;

    /// <summary>The event of a file inserted, with its mode and the number of photos joined: identifiers and counts only.</summary>
    public override string? AuditDetails(ChangeSet changes) => Inserted is not { } done ? null : JsonSerializer.Serialize(new
    {
        mode = Mode, step = done.StepId, map = done.DetailMapId, maps = done.Maps, steps = done.Steps, sheets = done.Sheets, photos = photos.Count,
    });

    /// <summary>
    /// The comments of presentation of the file, as every detail built from a file; then the bytes of the photos, kept
    /// beside the core in the unit of work of their headers, once by mark: two photos of the same bytes are two images of
    /// one content. A photo whose bytes the project already keeps is that content written again in its place: the
    /// thumbnail another image gave it stays (ADR 167).
    /// </summary>
    public override async Task WriteBesideAsync(BesidePorts beside, CancellationToken cancellationToken)
    {
        await base.WriteBesideAsync(beside, cancellationToken);
        var kept = photos.DistinctBy(photo => photo.Sha256).ToDictionary(photo => photo.Sha256, photo => photo.Content, StringComparer.Ordinal);
        if (kept.Count == 0)
            return;
        await contents.WriteAttachmentsAsync(projectId, kept, cancellationToken);
    }
}
