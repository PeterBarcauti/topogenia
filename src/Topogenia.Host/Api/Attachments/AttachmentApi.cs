// AttachmentApi.cs
// The routes of the images joined to a map turned into their requests (3.6, lot 13): list, join, serve, replace, take away; the right checked before a byte of a file is read.

using Topogenia.Application.Attachments;
using Topogenia.Application.Commands;
using Topogenia.Application.Milestones;
using Topogenia.Application.Ports;
using Topogenia.Application.Queries;
using Topogenia.Domain.Attachments;
using Topogenia.Host.Api.Rules;

namespace Topogenia.Host.Api.Attachments;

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

    public async Task<IReadOnlyList<AttachmentView>> ListAsync(Guid mapId, CancellationToken cancellationToken) =>
        await queries.RunAsync(new GetMapAttachmentsQuery(mapId), cancellationToken);

    public async Task<AttachmentContent> ReadAsync(Guid attachmentId, CancellationToken cancellationToken) =>
        await queries.RunAsync(new ReadAttachmentQuery(contents, attachmentId), cancellationToken);

    public async Task<StructureReply> AttachAsync(Guid mapId, string? kind, HttpRequest request, string? fileName, CancellationToken cancellationToken)
    {
        ArgumentNullException.ThrowIfNull(request);
        await queries.DemandAsync(typeof(AttachImageCommand), AccessTarget.Map(mapId), cancellationToken);
        var image = new ReceivedImage(await BodyBytes.ReadAsync(request, BodyLimit, cancellationToken), RuleApi.FileNameOf(fileName));
        var outcome = await commands.RunAsync(new AttachImageCommand(contents, mapId, kind, image), cancellationToken);
        return StructureReply.Of(outcome, outcome.Result);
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
