// AttachmentApi.cs
// The routes of the images joined to a map turned into their requests (3.6, lot 13): list, join, serve, replace, take away; the right checked before a byte of a file is read; link, show under another step as well, write and serve a thumbnail (3.7, lot A).

using Topogenia.Application.Attachments;
using Topogenia.Application.Commands;
using Topogenia.Application.Milestones;
using Topogenia.Application.Ports;
using Topogenia.Application.Queries;
using Topogenia.Domain.Attachments;
using Topogenia.Host.Api.Rules;

namespace Topogenia.Host.Api.Attachments;

/// <summary>
/// `PUT /api/attachments/{id}/link`: the step of its map the image is shown under, and the document of that step it is the
/// picture of; both null or left out unlink it. A document without a step is refused by the core (CHAMP_OBLIGATOIRE).
/// </summary>
public sealed record LinkAttachmentBody(Guid? StepId, Guid? DocumentId);

/// <summary>
/// `POST /api/attachments/{id}/also`: the other step of its map the image is shown under as well, required
/// (CHAMP_OBLIGATOIRE on `step_id` when null or left out), and the document of that step if it is the picture of one.
/// </summary>
public sealed record AttachAlsoBody(Guid? StepId, Guid? DocumentId);

/// <summary>
/// Reads the requests of the attachments and runs them. A file is the raw body of its request (`application/octet-stream`)
/// and its name comes in the header `X-File-Name`, percent-encoded, never in the address that the logs of IIS write, as a
/// file of rules (ADR 125). The right, then the version as the request gives it, are judged before a byte of the file is
/// read. The body of a route may hold one MiB more than an image (<see cref="BodyLimit"/>): a file just above its bound is
/// refused by the core with that bound (PIECE_TROP_GROSSE), a mass above the limit by the route, unread.
/// </summary>
public sealed class AttachmentApi(QueryRunner queries, CommandRunner commands, IMilestoneContentStore contents, IVersionRequirement versions)
{
    /// <summary>The limit of the body of a file: the bound of an image and one MiB (11 MiB).</summary>
    public const long BodyLimit = AttachmentRules.ContentBytesMax + 1024 * 1024;

    /// <summary>The limit of the body of a thumbnail: its bound, to the byte (64 KiB). A heavier one is refused by the route, unread.</summary>
    public const long ThumbnailBodyLimit = AttachmentThumbnail.ContentBytesMax;

    public async Task<IReadOnlyList<AttachmentView>> ListAsync(Guid mapId, CancellationToken cancellationToken) =>
        await queries.RunAsync(new GetMapAttachmentsQuery(mapId), cancellationToken);

    public async Task<AttachmentContent> ReadAsync(Guid attachmentId, CancellationToken cancellationToken) =>
        await queries.RunAsync(new ReadAttachmentQuery(contents, attachmentId), cancellationToken);

    /// <summary>The step and the document of the link come in the address, beside the kind: the body is the file.</summary>
    public async Task<StructureReply> AttachAsync(Guid mapId, AttachmentLink link, HttpRequest request, string? fileName, CancellationToken cancellationToken)
    {
        ArgumentNullException.ThrowIfNull(link);
        ArgumentNullException.ThrowIfNull(request);
        await queries.DemandAsync(typeof(AttachImageCommand), AccessTarget.Map(mapId), cancellationToken);
        var image = new ReceivedImage(await BodyBytes.ReadAsync(request, BodyLimit, cancellationToken), RuleApi.FileNameOf(fileName));
        var command = new AttachImageCommand(contents, mapId, link.Kind, image) { StepId = link.StepId, DocumentId = link.DocumentId };
        var outcome = await commands.RunAsync(command, cancellationToken);
        return StructureReply.Of(outcome, outcome.Result);
    }

    public async Task<StructureReply> LinkAsync(Guid attachmentId, LinkAttachmentBody body, string? ifMatch, CancellationToken cancellationToken)
    {
        ArgumentNullException.ThrowIfNull(body);
        var outcome = await commands.RunAsync(LinkAttachmentCommand.WithVersion(attachmentId, body.StepId, body.DocumentId, ApiInput.Version(ifMatch)), cancellationToken);
        return StructureReply.Of(outcome, attachmentId);
    }

    /// <summary>`id` of the reply is the new attachment, on the content of the one named.</summary>
    public async Task<StructureReply> AttachAlsoAsync(Guid attachmentId, AttachAlsoBody body, CancellationToken cancellationToken)
    {
        ArgumentNullException.ThrowIfNull(body);
        var outcome = await commands.RunAsync(new AttachAlsoCommand(attachmentId, body.StepId, body.DocumentId), cancellationToken);
        return StructureReply.Of(outcome, outcome.Result);
    }

    public async Task<ThumbnailContent> ReadThumbnailAsync(Guid attachmentId, CancellationToken cancellationToken) =>
        await queries.RunAsync(new ReadThumbnailQuery(attachmentId), cancellationToken);

    /// <summary>
    /// The right is judged before a byte of the thumbnail is read. `id` of the reply is the attachment named, `ids` every
    /// live attachment of the project that shows the same content and so has this thumbnail from now on; no map, and
    /// `structure_version` as it was: a thumbnail is a cache, writing one does not change the project.
    /// </summary>
    public async Task<StructureReply> WriteThumbnailAsync(Guid attachmentId, HttpRequest request, CancellationToken cancellationToken)
    {
        ArgumentNullException.ThrowIfNull(request);
        await queries.DemandAsync(typeof(WriteThumbnailCommand), AccessTarget.Attachment(attachmentId), cancellationToken);
        var content = await BodyBytes.ReadAsync(request, ThumbnailBodyLimit, cancellationToken);
        var outcome = await commands.RunAsync(new WriteThumbnailCommand(attachmentId, content), cancellationToken);
        return StructureReply.Of(outcome, attachmentId, ids: outcome.Result);
    }

    /// <summary>`id` of the reply is the new attachment, which took the place of the one named.</summary>
    public async Task<StructureReply> ReplaceAsync(Guid attachmentId, string? kind, HttpRequest request, string? fileName, string? ifMatch,
        CancellationToken cancellationToken)
    {
        ArgumentNullException.ThrowIfNull(request);
        await queries.DemandAsync(typeof(ReplaceAttachmentCommand), AccessTarget.Attachment(attachmentId), cancellationToken);
        var version = ApiInput.Version(ifMatch);
        VersionCheck.EnsureRead(versions);
        var image = new ReceivedImage(await BodyBytes.ReadAsync(request, BodyLimit, cancellationToken), RuleApi.FileNameOf(fileName));
        var outcome = await commands.RunAsync(ReplaceAttachmentCommand.WithVersion(contents, attachmentId, kind, image, version), cancellationToken);
        return StructureReply.Of(outcome, outcome.Result);
    }

    public async Task<StructureReply> RemoveAsync(Guid attachmentId, string? ifMatch, CancellationToken cancellationToken)
    {
        var outcome = await commands.RunAsync(RemoveAttachmentCommand.WithVersion(attachmentId, ApiInput.Version(ifMatch)), cancellationToken);
        return StructureReply.Of(outcome, attachmentId);
    }
}

/// <summary>What the address of `POST /api/maps/{id}/attachments` says of the image joined: its kind, and since the 3.7 the step and the document it is linked to.</summary>
public sealed record AttachmentLink(string? Kind, Guid? StepId, Guid? DocumentId);
