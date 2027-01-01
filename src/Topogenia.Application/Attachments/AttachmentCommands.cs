// AttachmentCommands.cs
// The commands of the images joined to a map (3.6, lot 13, cadrage 2.10, Q14): join one, take one away, put another file in its place, the bytes kept beside the core in the same unit of work; link one to a step or to a document of it, show one under another step as well (3.7, lot A, cadrage C7).

using System.Security.Cryptography;
using Topogenia.Application.Assistant;
using Topogenia.Application.Authorization;
using Topogenia.Application.Commands;
using Topogenia.Application.Exchange;
using Topogenia.Application.Milestones;
using Topogenia.Application.OperationLog;
using Topogenia.Application.Ports;
using Topogenia.Domain.Attachments;
using Topogenia.Domain.Errors;
using Topogenia.Domain.Model;
using Topogenia.Domain.Values;
using Topogenia.Domain.Workspace;

namespace Topogenia.Application.Attachments;

/// <summary>
/// A file received to be joined: its bytes, and what they say of themselves. The format and the size of the image are read
/// in the bytes (<see cref="ImageHeaders"/>), never in the name nor in the type the client announces: a program renamed as
/// an image has no header, and the core refuses it (PIECE_FORMAT).
/// </summary>
public sealed class ReceivedImage
{
    public ReceivedImage(byte[] content, string? name)
    {
        ArgumentNullException.ThrowIfNull(content);
        Content = content;
        Name = name;
        Header = ImageHeaders.Read(content);
        Sha256 = Convert.ToHexStringLower(SHA256.HashData(content));
    }

    public byte[] Content { get; }

    /// <summary>The name of the file as the client gives it; the core keeps what follows its last separator.</summary>
    public string? Name { get; }

    public ImageHeader? Header { get; }

    public string Sha256 { get; }

    /// <summary>The request of the core. Without a header the media type is unknown, which it refuses first: the size said then plays no part.</summary>
    internal AttachRequest JoinedTo(Guid mapId, string? kind, string? name) =>
        new(mapId, kind, name, Header is { } read ? Codes.Of(read.MediaType) : null, Sha256, Content.LongLength, Header?.WidthPx ?? 0, Header?.HeightPx ?? 0);
}

/// <summary>
/// What the commands that receive an image share: its bytes kept beside the core, in the unit of work of its header, and
/// what they may carry. The page draws an image again before it sends it, which leaves the picture alone; the host trusts
/// none of that and refuses, for whoever calls the route, an image that still says a place, a date, a device or anything
/// else beside its colour profile (PIECE_METADONNEES), by the parts the photos of the capture are held to. A package brings
/// its images by its own door, held to the same rule (<see cref="PackageImages"/>).
/// </summary>
public abstract class ReceiveImageCommand(IMilestoneContentStore contents, ReceivedImage image, AccessTarget target) : ProjectCommand<Guid>(target)
{
    private Guid projectId;

    protected ReceivedImage Image { get; } = image;

    /// <summary>
    /// The documents, always: an image joined or put in the place of another may cite one, and the core judges a link to a
    /// document on the documents it was given (a document it does not see is one the step does not hold).
    /// </summary>
    public override WorkspaceContent Content => WorkspaceContent.Documents;

    public sealed override Guid Execute(ProjectWorkspace workspace, OperationContext context)
    {
        ArgumentNullException.ThrowIfNull(workspace);
        projectId = workspace.ProjectId;
        // The core first: the format, the name, the size and the room; what the file carries is judged on an image it admits.
        var joined = Join(workspace, context);
        CapturePhotoRules.EnsurePictureAlone(joined.Name, AttachmentRules.MediaTypeOf(joined.MediaType), Image.Content);
        return joined.Id;
    }

    /// <summary>The gesture of the core.</summary>
    protected abstract MapAttachment Join(ProjectWorkspace workspace, OperationContext context);

    /// <summary>
    /// The content written once by mark and by project. The bytes received are those of the mark: a content the project
    /// already keeps under it is written again, so that joining the same image heals one lost or damaged beside the core.
    /// Written again in its place, never erased first: it is the same content, and the thumbnail it has stays (ADR 167).
    /// </summary>
    public override Task WriteBesideAsync(Presentation.BesidePorts beside, CancellationToken cancellationToken) =>
        contents.WriteAttachmentsAsync(projectId, new Dictionary<string, byte[]> { [Image.Sha256] = Image.Content }, cancellationToken);
}

/// <summary>
/// `POST /api/maps/{id}/attachments` (new in 3.6, Facilitator): an image joined to a live map, as a `diagram`, a `photo` or
/// a `document`; since the 3.7 (lot A, cadrage C7) linked in the same gesture to a step of the map, with or without a
/// document of that step: one entry of the operation log, one undo.
/// </summary>
[RequiresRole(MemberRole.Facilitator)]
public sealed class AttachImageCommand(IMilestoneContentStore contents, Guid mapId, string? kind, ReceivedImage image)
    : ReceiveImageCommand(contents, image, AccessTarget.Map(mapId))
{
    /// <summary>The step of the map the image is shown under, null for an image of the map.</summary>
    public Guid? StepId { get; init; }

    /// <summary>The document of <see cref="StepId"/> the image is the picture of, null for the image of a screen or of a form.</summary>
    public Guid? DocumentId { get; init; }

    public override string? LogKind => OperationKinds.Attach;

    public override Guid? MapOf(ProjectWorkspace workspace) => Target.Id;

    protected override MapAttachment Join(ProjectWorkspace workspace, OperationContext context) =>
        AttachmentOperations.Attach(workspace, context, Image.JoinedTo(Target.Id, kind, Image.Name) with { StepId = StepId, DocumentId = DocumentId });
}

/// <summary>
/// `PUT /api/attachments/{id}/content` with If-Match (new in 3.6, Facilitator): another file in the place of an image, on
/// its map, under its kind unless one is given and under its name unless the request gives one. The header of an image never
/// changes: the former one goes to the trash and a new one takes its place, one entry of the operation log, so one undo
/// gives the former image back. It is one of the two gestures the refusal PIECE_JOINTE_ILLISIBLE asks for. The new header
/// keeps the link of the former one, its step and its document (3.7, lot A, cadrage R6), the dissolved step of an open
/// frame included (P4): the image stays where it was shown.
/// </summary>
[RequiresRole(MemberRole.Facilitator)]
public sealed class ReplaceAttachmentCommand(IMilestoneContentStore contents, Guid attachmentId, string? kind, ReceivedImage image)
    : ReceiveImageCommand(contents, image, AccessTarget.Attachment(attachmentId))
{
    public override string? LogKind => OperationKinds.ReplaceAttachment;

    public override Guid? MapOf(ProjectWorkspace workspace)
    {
        ArgumentNullException.ThrowIfNull(workspace);
        return workspace.LiveAttachment(Target.Id).MapId;
    }

    protected override MapAttachment Join(ProjectWorkspace workspace, OperationContext context)
    {
        var former = workspace.LiveAttachment(Target.Id);
        AttachmentOperations.Remove(workspace, context, former.Id);
        var request = Image.JoinedTo(former.MapId, kind ?? Codes.Of(former.Kind), Image.Name ?? former.Name);
        return AttachmentOperations.Attach(workspace, context, request with { StepId = former.StepId, DocumentId = former.DocumentId });
    }

    /// <summary>The If-Match of the request on the attachment replaced.</summary>
    public static ReplaceAttachmentCommand WithVersion(IMilestoneContentStore contents, Guid attachmentId, string? kind, ReceivedImage image, int? version) =>
        new(contents, attachmentId, kind, image) { Versions = AttachmentVersion.Of(attachmentId, version) };
}

/// <summary>
/// `DELETE /api/attachments/{id}` with If-Match (new in 3.6, Facilitator): the header goes to the trash. Its content stays
/// beside the core for the undo and the milestones that cite it; the purge alone erases it once nothing does.
/// </summary>
[RequiresRole(MemberRole.Facilitator)]
public sealed class RemoveAttachmentCommand(Guid attachmentId) : ProjectCommand<Guid>(AccessTarget.Attachment(attachmentId))
{
    public override string? LogKind => OperationKinds.RemoveAttachment;

    public override Guid? MapOf(ProjectWorkspace workspace)
    {
        ArgumentNullException.ThrowIfNull(workspace);
        return workspace.LiveAttachment(Target.Id).MapId;
    }

    public override Guid Execute(ProjectWorkspace workspace, OperationContext context) => AttachmentOperations.Remove(workspace, context, Target.Id);

    /// <summary>The If-Match of the request on the attachment.</summary>
    public static RemoveAttachmentCommand WithVersion(Guid attachmentId, int? version) =>
        new(attachmentId) { Versions = AttachmentVersion.Of(attachmentId, version) };
}

/// <summary>
/// `PUT /api/attachments/{id}/link` with If-Match (new in 3.7, lot A, cadrage C7, Facilitator): a live image linked to a
/// step of its map, with or without a document of that step, moved to another one, or unlinked (both null: it is an image
/// of the map again). The header keeps its identifier and its content; its version moves on, one undo gives the former
/// link back. The right is the one of the images, a link to a document included: the image is written, not the document.
/// </summary>
[RequiresRole(MemberRole.Facilitator)]
public sealed class LinkAttachmentCommand(Guid attachmentId, Guid? stepId, Guid? documentId) : ProjectCommand<Guid>(AccessTarget.Attachment(attachmentId))
{
    public override string? LogKind => OperationKinds.LinkAttachment;

    /// <summary>The documents: the core judges a link to a document on the documents it was given.</summary>
    public override WorkspaceContent Content => WorkspaceContent.Documents;

    public override Guid? MapOf(ProjectWorkspace workspace)
    {
        ArgumentNullException.ThrowIfNull(workspace);
        return workspace.LiveAttachment(Target.Id).MapId;
    }

    public override Guid Execute(ProjectWorkspace workspace, OperationContext context) =>
        AttachmentOperations.Link(workspace, context, Target.Id, stepId, documentId).Id;

    /// <summary>The If-Match of the request on the attachment.</summary>
    public static LinkAttachmentCommand WithVersion(Guid attachmentId, Guid? stepId, Guid? documentId, int? version) =>
        new(attachmentId, stepId, documentId) { Versions = AttachmentVersion.Of(attachmentId, version) };
}

/// <summary>
/// `POST /api/attachments/{id}/also` (new in 3.7, lot A, cadrage C7, Facilitator, no If-Match): the image of a live
/// attachment shown under another step of its map as well, with or without a document of that step. A new header on the
/// content already kept, without a byte: it counts among the 60 of the project and adds nothing to its volume. The image
/// named is not changed, so no version of it is checked. The step is required (CHAMP_OBLIGATOIRE on `step_id`), told
/// before the core is asked: an identifier left out is never read as an empty one.
/// </summary>
[RequiresRole(MemberRole.Facilitator)]
public sealed class AttachAlsoCommand(Guid attachmentId, Guid? stepId, Guid? documentId) : ProjectCommand<Guid>(AccessTarget.Attachment(attachmentId))
{
    public override string? LogKind => OperationKinds.AttachAlso;

    /// <inheritdoc cref="LinkAttachmentCommand.Content"/>
    public override WorkspaceContent Content => WorkspaceContent.Documents;

    public override Guid? MapOf(ProjectWorkspace workspace)
    {
        ArgumentNullException.ThrowIfNull(workspace);
        return workspace.LiveAttachment(Target.Id).MapId;
    }

    public override Guid Execute(ProjectWorkspace workspace, OperationContext context)
    {
        if (stepId is not { } step)
            throw DomainException.Invalid(ErrorCodes.RequiredField, AttachmentRules.StepField);
        return AttachmentOperations.AttachAlso(workspace, context, Target.Id, step, documentId).Id;
    }
}

/// <summary>The version of an attachment the client read.</summary>
internal static class AttachmentVersion
{
    public static IReadOnlyList<VersionCheck> Of(Guid attachmentId, int? version) =>
        version is { } read ? [VersionCheck.Of<MapAttachment>(MapAttachment.KeyOf(attachmentId), read)] : [];
}
