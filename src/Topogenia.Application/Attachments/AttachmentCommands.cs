// AttachmentCommands.cs
// The commands of the images joined to a map (3.6, lot 13, cadrage 2.10, Q14): join one, take one away, put another file in its place, the bytes kept beside the core in the same unit of work.

using System.Security.Cryptography;
using Topogenia.Application.Assistant;
using Topogenia.Application.Authorization;
using Topogenia.Application.Commands;
using Topogenia.Application.Exchange;
using Topogenia.Application.Milestones;
using Topogenia.Application.OperationLog;
using Topogenia.Application.Ports;
using Topogenia.Domain.Attachments;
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
    /// </summary>
    public override async Task WriteBesideAsync(Presentation.BesidePorts beside, CancellationToken cancellationToken)
    {
        await contents.EraseAttachmentsAsync(projectId, [Image.Sha256], cancellationToken);
        await contents.AddAttachmentsAsync(projectId, new Dictionary<string, byte[]> { [Image.Sha256] = Image.Content }, cancellationToken);
    }
}

/// <summary>`POST /api/maps/{id}/attachments` (new in 3.6, Facilitator): an image joined to a live map, as a `diagram` or a `photo`.</summary>
[RequiresRole(MemberRole.Facilitator)]
public sealed class AttachImageCommand(IMilestoneContentStore contents, Guid mapId, string? kind, ReceivedImage image)
    : ReceiveImageCommand(contents, image, AccessTarget.Map(mapId))
{
    public override string? LogKind => OperationKinds.Attach;

    public override Guid? MapOf(ProjectWorkspace workspace) => Target.Id;

    protected override MapAttachment Join(ProjectWorkspace workspace, OperationContext context) =>
        AttachmentOperations.Attach(workspace, context, Image.JoinedTo(Target.Id, kind, Image.Name));
}

/// <summary>
/// `PUT /api/attachments/{id}/content` with If-Match (new in 3.6, Facilitator): another file in the place of an image, on
/// its map, under its kind unless one is given and under its name unless the request gives one. The header of an image never
/// changes: the former one goes to the trash and a new one takes its place, one entry of the operation log, so one undo
/// gives the former image back. It is one of the two gestures the refusal PIECE_JOINTE_ILLISIBLE asks for.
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
        return AttachmentOperations.Attach(workspace, context, Image.JoinedTo(former.MapId, kind ?? Codes.Of(former.Kind), Image.Name ?? former.Name));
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

/// <summary>The version of an attachment the client read.</summary>
internal static class AttachmentVersion
{
    public static IReadOnlyList<VersionCheck> Of(Guid attachmentId, int? version) =>
        version is { } read ? [VersionCheck.Of<MapAttachment>(MapAttachment.KeyOf(attachmentId), read)] : [];
}
