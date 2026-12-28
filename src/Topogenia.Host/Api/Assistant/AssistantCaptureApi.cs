// AssistantCaptureApi.cs
// The routes of the direct way of the capture of a whiteboard turned into their requests: its state, and the photos sent to the model of the settings, its text written back as a stream of JSON lines (3.6, lot 13).

using Microsoft.Extensions.Options;
using Topogenia.Application.Assistant;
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
/// The direct way of the capture (<see cref="AssistantCapture"/>), the administrator's. A capture is checked before
/// anything is written: a refusal (right, connector, classification, photos) is an ordinary error. Then the reply is the
/// stream of an exchange of the panel (<see cref="AssistantPanelApi.RunStreamAsync"/>): `started`, the progress, a line at
/// least every heartbeat, and one `reply` with the text of the model (`raw_text`) or one `failure`. The person who stops
/// the capture closes the request: the call to the model is cancelled. Nothing is created here, nothing is kept.
/// </summary>
public sealed class AssistantCaptureApi(AssistantCapture capture, AssistantPanelApi panel, IOptions<ProductOptions> options)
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
        var prepared = await capture.PrepareAsync(body.ToFiles(), cancellationToken);
        await panel.RunStreamAsync(http, prepared.Destination, async progress =>
        {
            var result = await capture.RunAsync(prepared, progress, cancellationToken);
            return result.Text is { } text
                ? new AssistantEvent("reply", RawText: text, Cost: result.Cost, ElapsedMilliseconds: result.DurationMilliseconds)
                : new AssistantEvent("failure", Failure: result.Failure, Detail: result.Detail, Cost: result.Cost, ElapsedMilliseconds: result.DurationMilliseconds);
        }, cancellationToken);
    }
}
