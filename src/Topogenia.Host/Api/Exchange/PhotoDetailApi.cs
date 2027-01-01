// PhotoDetailApi.cs
// The routes of the detail of a step filled from the answer read on a photo of a whiteboard (3.7, lot B), turned into their requests: the answer read as a file, previewed, then written in one operation with If-Match, its photos decoded once the right is granted.

using Topogenia.Application.Assistant;
using Topogenia.Application.Attachments;
using Topogenia.Application.Commands;
using Topogenia.Application.Exchange;
using Topogenia.Application.Milestones;
using Topogenia.Application.Ports;
using Topogenia.Application.Queries;
using Topogenia.Domain.Errors;
using Topogenia.Domain.Raci;
using Topogenia.Domain.Values;
using Topogenia.Host.Api.Assistant;

namespace Topogenia.Host.Api.Exchange;

/// <summary>`POST /api/steps/{id}/photo-detail/preview`: the answer of the model, the text of a `.pmap` file.</summary>
public sealed record PhotoDetailPreviewBody(string? Content);

/// <summary>A photo to join to the new detail: its content in base64. No name: the host names it by its bytes.</summary>
public sealed record PhotoDetailPhotoBody(string? Data = null);

/// <summary>
/// `POST /api/steps/{id}/photo-detail`: the answer of the model and the photos it was read on, in the order of the
/// reading; `photos` missing, null or empty when nothing is to join.
/// </summary>
public sealed record PhotoDetailBody(string? Content, List<PhotoDetailPhotoBody>? Photos = null)
{
    /// <summary>
    /// The photos decoded: VALEUR_INVALIDE on `photos` past the most photos of a capture, then on `photos.data` for a
    /// content missing, empty or that is no base64 (an empty text decodes to no byte without any fault: it is refused
    /// here, by name).
    /// </summary>
    public IReadOnlyList<ReceivedImage> ToPhotos()
    {
        var photos = Photos ?? [];
        if (photos.Count > AssistantCapture.MaxImages)
            throw DomainException.Invalid(ErrorCodes.InvalidValue, "photos");
        return [.. photos.Select(Decoded)];
    }

    private static ReceivedImage Decoded(PhotoDetailPhotoBody? photo)
    {
        if (string.IsNullOrWhiteSpace(photo?.Data))
            throw DomainException.Invalid(ErrorCodes.InvalidValue, "photos.data");
        try
        {
            return new ReceivedImage(Convert.FromBase64String(photo.Data), null);
        }
        catch (FormatException)
        {
            throw DomainException.Invalid(ErrorCodes.InvalidValue, "photos.data");
        }
    }
}

/// <summary>
/// The detail of a step filled from a photo (<see cref="PhotoDetailCommand"/>), the facilitator's. The answer is read as
/// the file of an insertion is (FICHIER_TROP_GROS beyond the content of an opening, FICHIER_INVALIDE with its faults),
/// previewed, then written under the structure version of the preview given by If-Match. The body, which carries the
/// photos, is read once the right on the step is granted (<see cref="GrantedBody"/>); the photos are judged before the file.
/// </summary>
public sealed class PhotoDetailApi(QueryRunner queries, CommandRunner commands, IPmapFormat format, IMilestoneContentStore contents, LanguageSettings languages,
    IProjectReader projects)
{
    /// <summary>
    /// The longest body of the writing: what the capture sends (the photos read, <see cref="AssistantCaptureApi.BodyLimit"/>)
    /// and a file opened (<see cref="PmapApi.OpeningLimit"/>) weigh together, 42 MiB. With the bound of the capture alone,
    /// photos that passed the reading would be refused with their answer at the last click.
    /// </summary>
    public const long BodyLimit = 42L * 1024 * 1024;

    public async Task<PhotoDetailPreview> PreviewAsync(Guid stepId, HttpRequest request, CancellationToken cancellationToken)
    {
        var body = await GrantedBody.ReadAsync<PhotoDetailPreviewBody>(request, queries, typeof(PhotoDetailPreviewQuery), AccessTarget.Step(stepId), cancellationToken);
        return await queries.RunAsync(new PhotoDetailPreviewQuery(format, stepId, Read(body.Content), projects), cancellationToken);
    }

    public async Task<InsertionReply> FillAsync(Guid stepId, HttpRequest request, string? ifMatch, CancellationToken cancellationToken)
    {
        var body = await GrantedBody.ReadAsync<PhotoDetailBody>(request, queries, typeof(PhotoDetailCommand), AccessTarget.Step(stepId), cancellationToken);
        var photos = body.ToPhotos();
        var outcome = await commands.RunAsync(new PhotoDetailCommand(format, contents, stepId, Read(body.Content), photos, languages, projects)
        {
            StructureVersion = ApiInput.Version(ifMatch),
        }, cancellationToken);
        return InsertionReply.Of(outcome);
    }

    private PmapInsertionFile Read(string? content) => format.ReadInsertion(OpenPmapCommand.Bounded(content), languages, RaciRules.KnownLetters);
}
