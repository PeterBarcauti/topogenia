// AssistantCapture.cs
// The direct way of the capture of a whiteboard: whether the model of the settings may read a photo, the checks before anything is sent, the call to the connector with the prompt of the capture and one to four photos, the text of the model given back as it is, the audit without any text nor image (3.6, lot 13).

using System.Diagnostics;
using System.Text.Json;
using System.Text.RegularExpressions;
using Topogenia.Application.Audit;
using Topogenia.Application.Ports;
using Topogenia.Domain.Errors;
using Topogenia.Domain.Values;

namespace Topogenia.Application.Assistant;

/// <summary>
/// The state of the direct way (`GET /api/assistant/capture`): open or not, and why not; where the photos would go (the
/// connector, its model and region); the bounds of the photos (how many, the largest, all together, in bytes); the
/// ceiling of the reply of the settings; whether the photos go through a server of the organisation first (said by the host).
/// </summary>
public sealed record AssistantCaptureStatusView(
    bool Available,
    string? Reason,
    string Connector,
    string? Model,
    string? Region,
    int MaxImages,
    long ImageBytes,
    long TotalBytes,
    int MaxOutputTokens)
{
    /// <summary>The host runs in server mode: the photos leave the browser for it, then go from it to the provider.</summary>
    public bool ViaServer { get; init; }
}

/// <summary>Why the direct way is closed, as codes the interface names in its language.</summary>
public static class AssistantCaptureReasons
{
    /// <summary>No connector that calls a model is chosen.</summary>
    public const string NoProvider = "no_provider";

    /// <summary>The models of the connector chosen do not read images.</summary>
    public const string NoImages = "no_images";

    /// <summary>A new project is Internal, which the settings do not allow to send.</summary>
    public const string ClassificationRefused = "classification_refused";
}

/// <summary>The failure of a capture beside those of <see cref="AssistantFailures"/>.</summary>
public static class AssistantCaptureFailures
{
    /// <summary>The provider refused the photo because the model of the settings reads no image.</summary>
    public const string ModelNoImages = "model_no_images";
}

/// <summary>
/// The longest a capture waits for its provider. Past it the call is stopped and the capture ends as a provider that does
/// not answer; each connector keeps its own bound besides.
/// </summary>
public sealed record AssistantCaptureLimits(TimeSpan Exchange)
{
    /// <summary>Ten minutes: a large board read and written by a model that thinks first fits several times.</summary>
    public static AssistantCaptureLimits Default { get; } = new(TimeSpan.FromMinutes(10));
}

/// <summary>A capture checked and ready to send: the connector and the settings it calls with, the prompt, where the photos go, whether the person sees the cost, who asks.</summary>
public sealed record PreparedCapture(
    IAssistantConnector Connector,
    StoredAssistantSettings Settings,
    AssistantPrompt Prompt,
    AssistantDestinationView Destination,
    bool ShowsCost,
    Guid UserId);

/// <summary>The end of a capture: the text the model wrote, as it is, or the code of its failure and the detail of the provider; its time and cost.</summary>
public sealed record AssistantCaptureResult(string? Text, string? Failure, string? Detail, int DurationMilliseconds, AssistantCostView? Cost);

/// <summary>
/// The direct way of the capture (3.6). It makes a project yet to create: the administrator's, as the opening of a file
/// and the project described from the home page. Before anything is sent: a connector that calls a model and reads
/// images (IA_INDISPONIBLE otherwise: the page then keeps the copy and paste), the classification Internal allowed
/// (IA_CLASSIFICATION_REFUSEE), one to <see cref="MaxImages"/> photos, each a JPEG, a PNG or a WebP by its name and by
/// its first bytes, within the bounds of the connector (each photo, and all together), its dimensions read in its header
/// within the bounds of the page, and made of nothing but what a picture needs to be drawn (<see cref="CapturePhotoRules"/>):
/// what the screen says of a capture is held here, for a client that calls the route itself as for the page. The call to
/// the provider is stopped with the request of the person, and past <see cref="AssistantCaptureLimits.Exchange"/>. The model receives the prompt of the capture kept by the host,
/// never one given by the page, and the photos under neutral names. Its text is given back as it is: the page reads it
/// as an answer pasted, and nothing is created here. Nothing is kept of the photos. Each capture writes one event of
/// the audit, without any text nor image.
/// </summary>
public sealed partial class AssistantCapture(
    AssistantPorts ports,
    ICaptureInstructions instructions,
    IDocumentTextReader documents,
    AssistantCaptureLimits limits,
    IAuditStore audit,
    IClock clock,
    ICurrentUser currentUser)
{
    /// <summary>The most photos of one capture: the views of one board, in their order.</summary>
    public const int MaxImages = 4;

    /// <summary>The practice written in the audit: none of the panel.</summary>
    public const string Intent = "capture";

    /// <summary>
    /// What a provider says when its model reads no image: "image_url is only supported by certain models", "this model
    /// does not support image input", "images are not supported".
    /// </summary>
    [GeneratedRegex(
        @"\b(does not|doesn't|do not|don't|cannot|can't|not|un)\s?support(ed|s)?\b.{0,80}\b(images?|image_url|vision|multimodal)\b|" +
        @"\b(images?|image_url|vision|multimodal)\b.{0,80}\b(not supported|unsupported|not available|only supported)\b",
        RegexOptions.IgnoreCase | RegexOptions.CultureInvariant)]
    private static partial Regex ImagesRefused();

    /// <summary>The state of the direct way, read when the dialog opens (`GET /api/assistant/capture`, administrator).</summary>
    public async Task<AssistantCaptureStatusView> StatusAsync(CancellationToken cancellationToken)
    {
        Admin();
        var settings = (await SettingsAsync(cancellationToken)).Settings;
        var bounds = AssistantFileBounds.Of(settings.Connector);
        // The reason is read on the kind of the provider chosen, not on its connector: the state calls nobody.
        var reason = !AssistantConnectors.CallsModel(settings.Connector) ? AssistantCaptureReasons.NoProvider
            : !AssistantConnectors.ReadsImages(settings.Connector) ? AssistantCaptureReasons.NoImages
            : !Allowed(settings) ? AssistantCaptureReasons.ClassificationRefused
            : null;
        return new AssistantCaptureStatusView(reason is null, reason, Codes.Of(settings.Connector), settings.Model, settings.Region, MaxImages, bounds.ImageBytes,
            bounds.TotalBytes, settings.MaxOutputTokens);
    }

    /// <summary>The right to capture a whiteboard, checked alone: the host reads the photos only once it is granted. The capture checks it again.</summary>
    public void Demand() => Admin();

    /// <summary>A capture checked and built (`POST /api/assistant/capture`, administrator): every refusal comes here, before anything is sent.</summary>
    public async Task<PreparedCapture> PrepareAsync(IReadOnlyList<AssistantFileInput>? files, CancellationToken cancellationToken)
    {
        var user = Admin();
        var stored = await SettingsAsync(cancellationToken);
        var settings = stored.Settings;
        var connector = ConnectorOrNull(settings);
        if (connector is null || !AssistantConnectors.ReadsImages(settings.Connector))
            throw new DomainException(AssistantErrors.Unavailable, RefusalKind.Invalid);
        if (!Allowed(settings))
            throw new DomainException(AssistantErrors.ClassificationRefused, RefusalKind.Forbidden,
                new Dictionary<string, object?> { ["classification"] = Codes.Of(Classification.Internal) });
        if (files is null || files.Count == 0)
            throw DomainException.Invalid(ErrorCodes.RequiredField, "files");
        var bounds = AssistantFileBounds.Of(settings.Connector) with { Files = MaxImages };
        // No photo belongs to a former turn: a capture has none.
        var read = AssistantAttachmentRules.Read([.. files.Select(file => new AssistantFileInput(file?.Name, file?.Content))], 0, bounds, documents).Current;
        var photos = read.Select(Neutral).ToList();
        var prompt = new AssistantPrompt(AssistantIntent.Create, AssistantScope.NewProject, [], null, AssistantSchemaFormat.None, [], null, null, [],
            RequestOf(photos.Count), settings.MaxOutputTokens)
        {
            Attachments = photos, RawSystem = instructions.Prompt,
        };
        var destination = new AssistantDestinationView(Codes.Of(settings.Connector), settings.Model, settings.Region, Codes.Of(Classification.Internal),
            Codes.Of(AssistantScope.NewProject), null);
        return new PreparedCapture(connector, stored, prompt, destination, user.IsAdmin, user.Id);
    }

    /// <summary>
    /// Sends a prepared capture and gives the text of the model back; its progress told as it comes. The failures of the
    /// provider are results; the cancellation of the person is audited, then thrown.
    /// </summary>
    public async Task<AssistantCaptureResult> RunAsync(PreparedCapture prepared, IProgress<AssistantProgress> progress, CancellationToken cancellationToken)
    {
        ArgumentNullException.ThrowIfNull(prepared);
        ArgumentNullException.ThrowIfNull(progress);
        var watch = Stopwatch.StartNew();
        var usage = AssistantUsage.None;
        string? model = null;
        var left = false;
        Task<AssistantCaptureResult> Ended(string? text, string? failure, string? detail) =>
            FinishAsync(prepared, new AssistantCaptureResult(text, failure, detail, Elapsed(watch), Cost(prepared, model, usage)), usage);
        // The call ends with the request of the person, or past the bound of a capture.
        using var limit = CancellationTokenSource.CreateLinkedTokenSource(cancellationToken);
        try
        {
            var connection = ConnectionOf(prepared.Settings, out var refused);
            if (connection is null)
                return await Ended(null, refused, null);
            left = true;
            limit.CancelAfter(limits.Exchange);
            var outcome = await prepared.Connector.ExchangeAsync(connection, prepared.Prompt, progress, limit.Token);
            usage = outcome.Usage;
            model = outcome.Model ?? prepared.Settings.Settings.Model;
            if (!outcome.Succeeded)
            {
                // Whatever the connector relays of its provider, the key never reaches the interface.
                var detail = ProviderMessages.Relayed(outcome.Detail, connection.Secret);
                return await Ended(null, FailureOf(outcome.Failure, outcome.Detail), detail);
            }
            return string.IsNullOrWhiteSpace(outcome.Text) ? await Ended(null, AssistantFailures.InvalidReply, null) : await Ended(outcome.Text, null, null);
        }
        catch (OperationCanceledException) when (cancellationToken.IsCancellationRequested)
        {
            await FinishAsync(prepared, new AssistantCaptureResult(null, AssistantFailures.Cancelled, null, Elapsed(watch), null), usage);
            throw;
        }
        catch (OperationCanceledException) when (limit.IsCancellationRequested)
        {
            // The bound of a capture is passed: told as a provider that does not answer, and audited as such.
            return await Ended(null, AssistantFailures.Unreachable, null);
        }
        catch (Exception) when (left)
        {
            // A capture that left is in the audit whatever failed after it; the fault is then thrown as it is.
            await FinishAsync(prepared, new AssistantCaptureResult(null, AssistantFailures.Other, null, Elapsed(watch), null), usage);
            throw;
        }
    }

    /// <summary>
    /// The code of a failure of the provider: the one of the connector, but a request refused whose message says that the
    /// model reads no image, told as such (the person then chooses another model, or the copy and paste).
    /// </summary>
    public static string FailureOf(string? failure, string? detail)
    {
        var code = failure ?? AssistantFailures.Other;
        return code is AssistantFailures.Other or AssistantFailures.ModelUnknown && detail is not null && ImagesRefused().IsMatch(detail.ReplaceLineEndings(" "))
            ? AssistantCaptureFailures.ModelNoImages
            : code;
    }

    /// <summary>The request sent with the photos: how many views of the board, in their order.</summary>
    private static string RequestOf(int photos) => photos == 1
        ? "Voici la photo du tableau blanc. Applique la consigne et réponds uniquement par le fichier .pmap, en JSON."
        : $"Voici {photos} photos du même tableau blanc, dans leur ordre. Applique la consigne et réponds uniquement par le fichier .pmap, en JSON.";

    /// <summary>
    /// A photo checked, kept only as a JPEG, a PNG or a WebP (IA_FICHIER_FORMAT for any other file the assistant reads),
    /// its dimensions bounded and without metadata (<see cref="CapturePhotoRules"/>), its bytes as they were received,
    /// under a neutral name: the name of the file of the person may say a place or a name, and never reaches the provider.
    /// </summary>
    private static AssistantAttachment Neutral(AssistantAttachment photo, int index)
    {
        var extension = photo.Kind != AttachmentKind.Image ? null : photo.MediaType switch
        {
            "image/jpeg" => ".jpg",
            "image/png" => ".png",
            "image/webp" => ".webp",
            _ => null,
        };
        if (extension is null || photo.Content is not { } content)
            throw new DomainException(AssistantErrors.FileFormat, RefusalKind.Invalid, new Dictionary<string, object?> { ["name"] = photo.Name });
        CapturePhotoRules.Check(photo.Name, photo.MediaType, content);
        return photo with { Name = $"photo-{index + 1}{extension}" };
    }

    /// <summary>The user, who must be the administrator: the capture makes a project yet to create.</summary>
    private CurrentUser Admin()
    {
        var user = currentUser.User ?? throw new DomainException(ErrorCodes.NotAuthenticated, RefusalKind.Forbidden);
        return user.IsAdmin ? user : throw DomainException.Forbidden();
    }

    private async Task<StoredAssistantSettings> SettingsAsync(CancellationToken cancellationToken) =>
        await ports.Settings.ReadAsync(cancellationToken) ?? new StoredAssistantSettings(AssistantSettings.Default, null);

    /// <summary>The connector that calls a model, or null for none, the copy and paste, or a kind the installation has not.</summary>
    private IAssistantConnector? ConnectorOrNull(AssistantSettings settings) =>
        AssistantConnectors.CallsModel(settings.Connector) ? ports.Of(settings.Connector) : null;

    /// <summary>A project yet to create is Internal until its properties change.</summary>
    private static bool Allowed(AssistantSettings settings) => settings.AllowedClassifications.Contains(Classification.Internal);

    /// <summary>The settings and the key of the API unprotected for the call; null with the reason when the key is missing or unreadable.</summary>
    private AssistantConnection? ConnectionOf(StoredAssistantSettings stored, out string? refused)
    {
        refused = null;
        var settings = stored.Settings;
        if (!AssistantConnectors.TakesKey(settings.Connector))
            return new AssistantConnection(settings, null);
        if (stored.ProtectedSecret is not { } kept)
        {
            refused = AssistantFailures.KeyMissing;
            return null;
        }
        var secret = ports.Protector.Unprotect(kept);
        if (string.IsNullOrEmpty(secret))
        {
            refused = AssistantFailures.KeyUnreadable;
            return null;
        }
        return new AssistantConnection(settings, secret);
    }

    /// <summary>The cost for the administrator, as for an exchange of the panel: the tokens always, the dollars for Claude.</summary>
    private static AssistantCostView? Cost(PreparedCapture prepared, string? model, AssistantUsage usage)
    {
        if (!prepared.ShowsCost || model is null)
            return null;
        var dollars = prepared.Settings.Settings.Connector is AssistantConnector.Anthropic or AssistantConnector.Bedrock ? AssistantPrices.Estimate(model, usage) : null;
        return new AssistantCostView(model, usage.InputTokens, usage.CacheReadTokens, usage.CacheWriteTokens, usage.OutputTokens, dollars);
    }

    /// <summary>Writes the event of the capture, as the one of an exchange: who, when, the connector and the model, the tokens, the outcome, the number of photos; never a text nor an image.</summary>
    private async Task<AssistantCaptureResult> FinishAsync(PreparedCapture prepared, AssistantCaptureResult result, AssistantUsage usage)
    {
        var settings = prepared.Settings.Settings;
        var details = JsonSerializer.Serialize(new
        {
            connector = Codes.Of(settings.Connector), model = settings.Model, scope = Codes.Of(prepared.Prompt.Scope), intent = Intent,
            form = (string?)null, succeeded = result.Failure is null, failure = result.Failure, corrected = false,
            duration_ms = result.DurationMilliseconds, input_tokens = usage.InputTokens, cache_read_tokens = usage.CacheReadTokens,
            cache_write_tokens = usage.CacheWriteTokens, output_tokens = usage.OutputTokens,
            files = prepared.Prompt.Attachments.Count, file_kinds = prepared.Prompt.Attachments.Select(file => Codes.Of(file.Kind)).Distinct().Order().ToList(),
        });
        // Written alone, outside any unit of work; written even when the person stopped the capture, whose request is cancelled.
        await audit.AppendAsync(AuditTrail.OfAssistantExchange(clock.UtcNow, prepared.UserId, null, details), CancellationToken.None);
        return result;
    }

    private static int Elapsed(Stopwatch watch) => (int)Math.Min(int.MaxValue, watch.ElapsedMilliseconds);
}
