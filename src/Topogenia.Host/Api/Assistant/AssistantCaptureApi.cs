// AssistantCaptureApi.cs
// The routes of the direct way of the capture of a whiteboard turned into their requests: its state, and the photos sent to the model of the settings, its text written back as a stream of JSON lines (3.6, lot 13); the same for a map, the photo read for the detail of a step (3.7, lot B).

using Microsoft.Extensions.Options;
using Topogenia.Application.Assistant;
using Topogenia.Application.Ports;
using Topogenia.Application.Queries;
using Topogenia.Domain.Errors;
using Topogenia.Host.Composition;

namespace Topogenia.Host.Api.Assistant;

/// <summary>`POST /api/assistant/capture`: one to four photos of one board, each with a name and its content in base64. No prompt: the host sends its own.</summary>
public sealed record AssistantCaptureBody(List<AssistantFileBody>? Files = null)
{
    /// <summary>The photos decoded; VALEUR_INVALIDE for a content that is no base64.</summary>
    public IReadOnlyList<AssistantFileInput> ToFiles() => [.. (Files ?? []).Select(Decoded)];

    private static AssistantFileInput Decoded(AssistantFileBody? file)
    {
        if (file?.Data is not { } data)
            return new AssistantFileInput(file?.Name, null);
        try
        {
            return new AssistantFileInput(file.Name, Convert.FromBase64String(data));
        }
        catch (FormatException)
        {
            throw DomainException.Invalid(ErrorCodes.InvalidValue, "files.data");
        }
    }
}

/// <summary>
/// `POST /api/maps/{id}/assistant/capture` (3.7, lot B): the step whose detail the photos are read for, on the map or the
/// one the map details, and one to four photos as those of <see cref="AssistantCaptureBody"/>.
/// </summary>
public sealed record MapCaptureBody(Guid? StepId, List<AssistantFileBody>? Files = null)
{
    /// <summary>The photos decoded (VALEUR_INVALIDE on `files.data`), when the capture asks for them: after its other refusals.</summary>
    public IReadOnlyList<AssistantFileInput> ToFiles() => new AssistantCaptureBody(Files).ToFiles();
}

/// <summary>
/// The direct way of the capture (<see cref="AssistantCapture"/>), the administrator's for a project yet to create, the
/// facilitator's for a map (3.7, lot B: its right is judged on the map before the photos are read, its step before anything is sent). A capture is checked before
/// anything is written: a refusal (right, connector, classification, photos) is an ordinary error. Then the reply is the
/// stream of an exchange of the panel (<see cref="AssistantPanelApi.RunStreamAsync"/>): `started`, the progress, a line at
/// least every heartbeat, and one `reply` with the text of the model (`raw_text`) or one `failure`. The person who stops
/// the capture closes the request: the call to the model is cancelled. Nothing is created here, nothing is kept.
/// </summary>
public sealed class AssistantCaptureApi(AssistantCapture capture, AssistantPanelApi panel, QueryRunner queries, IOptions<ProductOptions> options)
{
    /// <summary>The longest body of a capture: four photos within the bound of all the files of a connector (20 MB), in base64, a third larger.</summary>
    public const long BodyLimit = 32L * 1024 * 1024;

    /// <summary>The state of the direct way; the host says whether the photos go through a server first.</summary>
    public async Task<AssistantCaptureStatusView> StatusAsync(CancellationToken cancellationToken)
    {
        return (await capture.StatusAsync(cancellationToken)) with { ViaServer = options.Value.Mode == HostMode.Server };
    }

    /// <summary>A capture written to the response as a stream; its photos are read once the right is granted (<see cref="GrantedBody"/>).</summary>
    public async Task CaptureAsync(HttpContext http, CancellationToken cancellationToken)
    {
        ArgumentNullException.ThrowIfNull(http);
        var body = await GrantedBody.ReadAsync<AssistantCaptureBody>(http.Request, () =>
        {
            capture.Demand();
            return Task.CompletedTask;
        }, cancellationToken);
        await StreamAsync(http, await capture.PrepareAsync(body.ToFiles(), cancellationToken), cancellationToken);
    }

    /// <summary>The state of the direct way for a map, judged on the classification of its project.</summary>
    public async Task<AssistantCaptureStatusView> StatusAsync(Guid mapId, CancellationToken cancellationToken)
    {
        return (await capture.StatusAsync(mapId, cancellationToken)) with { ViaServer = options.Value.Mode == HostMode.Server };
    }

    /// <summary>
    /// A photo read for the detail of a step, written to the response as a stream. The body is read once the right on the
    /// map is granted; the step it names is required, and judged with the map before the provider, the classification and
    /// the photos, which are decoded last.
    /// </summary>
    public async Task CaptureAsync(Guid mapId, HttpContext http, CancellationToken cancellationToken)
    {
        ArgumentNullException.ThrowIfNull(http);
        var body = await GrantedBody.ReadAsync<MapCaptureBody>(http.Request, queries, typeof(PhotoCaptureAccessQuery), AccessTarget.Map(mapId), cancellationToken);
        var stepId = ApiInput.Required(body.StepId, "step_id");
        await StreamAsync(http, await capture.PrepareAsync(mapId, stepId, body.ToFiles, cancellationToken), cancellationToken);
    }

    private Task StreamAsync(HttpContext http, PreparedCapture prepared, CancellationToken cancellationToken) =>
        panel.RunStreamAsync(http, prepared.Destination, async progress =>
        {
            var result = await capture.RunAsync(prepared, progress, cancellationToken);
            return result.Text is { } text
                ? new AssistantEvent("reply", RawText: text, Cost: result.Cost, ElapsedMilliseconds: result.DurationMilliseconds)
                : new AssistantEvent("failure", Failure: result.Failure, Detail: result.Detail, Cost: result.Cost, ElapsedMilliseconds: result.DurationMilliseconds);
        }, cancellationToken);
}
