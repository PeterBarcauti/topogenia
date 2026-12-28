// ProposalApi.cs
// The routes of a proposal of the assistant on the map open turned into their requests: its preview compared with the map, its application in one operation with If-Match (spec 3.0 sections 3.1-5 to 7, ADR 079).

using Topogenia.Application.Assistant;
using Topogenia.Application.Commands;
using Topogenia.Application.Ports;
using Topogenia.Application.Presentation;
using Topogenia.Application.Queries;
using Topogenia.Domain.Raci;
using Topogenia.Domain.Values;

namespace Topogenia.Host.Api.Assistant;

/// <summary>
/// The translation of a comment of presentation a reply brought (ADR 099 revised): its step, the original it was
/// translated from, as the reply gave it, and its text.
/// </summary>
public sealed record ProposalCommentBody(Guid? StepId, string? Original, string? Text);

/// <summary>
/// The translation of the comment of presentation of a flow a reply brought (ADR 099, lot J10): its flow, the original it
/// was translated from, as the reply gave it, and its text.
/// </summary>
public sealed record ProposalFlowCommentBody(Guid? FlowId, string? Original, string? Text);

/// <summary>
/// `POST /api/maps/{id}/assistant/preview` and `/apply`: the text of the `.pmap` proposed, and for a translation by the
/// assistant its language (ADR 083: only the translations into it are taken) and the translations of the comments of
/// presentation the reply brought beside it (ADR 099 revised), those of the steps and those of the flows (lot J10).
/// </summary>
public sealed record ProposalBody(string? Pmap, string? Language = null, List<ProposalCommentBody>? Comments = null)
{
    public List<ProposalFlowCommentBody>? FlowComments { get; init; }
}

/// <summary>
/// Reads the `.pmap` of a proposal into the state wanted of the map (FICHIER_INVALIDE with its faults otherwise; every
/// letter of the RACI, whatever the setting, as an opening does, ADR 105 point 7), then previews it, or applies it under
/// the structure version of the preview given by If-Match (CONFLIT_VERSION when the map changed since). The application
/// replies with the map, as every write of the map. Each body is read once the right is granted (<see cref="GrantedBody"/>).
/// </summary>
public sealed class ProposalApi(QueryRunner queries, CommandRunner commands, IPmapFormat format, LanguageSettings languages)
{
    /// <summary>
    /// The largest body of a proposal, 16 MiB: its `.pmap` and its comments come from one reply of the assistant, 4 Mi
    /// characters at most (<see cref="AssistantBounds.ReplyMax"/>), three bytes a character.
    /// </summary>
    public const long BodyLimit = 16L * 1024 * 1024;

    public async Task<ProposalPreviewView> PreviewAsync(Guid mapId, HttpRequest request, CancellationToken cancellationToken)
    {
        var body = await GrantedBody.ReadAsync<ProposalBody>(request, queries, typeof(PreviewProposalQuery), AccessTarget.Map(mapId), cancellationToken);
        var proposed = DesiredMaps.Read(format, body.Pmap, languages, RaciRules.KnownLetters);
        return await queries.RunAsync(new PreviewProposalQuery(mapId, proposed.Map, languages)
        {
            Roles = proposed.Roles, Language = body.Language, Comments = CommentsOf(body), FlowComments = FlowCommentsOf(body),
        }, cancellationToken);
    }

    private static List<CommentTranslation>? CommentsOf(ProposalBody body) =>
        body.Comments?.Select(comment => new CommentTranslation(ApiInput.Required(comment.StepId, "step_id"), comment.Original, comment.Text)).ToList();

    private static List<FlowCommentTranslation>? FlowCommentsOf(ProposalBody body) =>
        body.FlowComments?.Select(comment => new FlowCommentTranslation(ApiInput.Required(comment.FlowId, "flow_id"), comment.Original, comment.Text)).ToList();

    public async Task<StructureReply> ApplyAsync(Guid mapId, HttpRequest request, string? ifMatch, CancellationToken cancellationToken)
    {
        var body = await GrantedBody.ReadAsync<ProposalBody>(request, queries, typeof(ApplyProposalCommand), AccessTarget.Map(mapId), cancellationToken);
        var proposed = DesiredMaps.Read(format, body.Pmap, languages, RaciRules.KnownLetters);
        var outcome = await commands.RunAsync(new ApplyProposalCommand(mapId, proposed.Map, ApiInput.Version(ifMatch), languages)
        {
            Roles = proposed.Roles, Language = body.Language, Comments = CommentsOf(body), FlowComments = FlowCommentsOf(body),
        }, cancellationToken);
        return StructureReply.Of(outcome, mapId);
    }
}
