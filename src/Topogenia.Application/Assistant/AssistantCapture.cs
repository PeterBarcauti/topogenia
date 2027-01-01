// AssistantCapture.cs
// The direct way of the capture of a whiteboard: whether the model of the settings may read a photo, the checks before anything is sent, the call to the connector with the prompt of the capture and one to four photos, the text of the model given back as it is, the audit without any text nor image (3.6, lot 13); its second entry, for a map: the photo read for the detail of a step, the facilitator's, under the classification of the project (3.7, lot B).

using System.Diagnostics;
using System.Text.Json;
using System.Text.RegularExpressions;
using Topogenia.Application.Audit;
using Topogenia.Application.Authorization;
using Topogenia.Application.Exchange;
using Topogenia.Application.Ports;
using Topogenia.Application.Queries;
using Topogenia.Domain.Errors;
using Topogenia.Domain.Values;
using Topogenia.Domain.Workspace;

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

    /// <summary>
    /// The classification the way was judged on, for a map: the one of its project (3.7, lot B), which the page names when
    /// the way is closed for it. Null for a project yet to create, judged Internal.
    /// </summary>
    public Classification? Classification { get; init; }
}

/// <summary>Why the direct way is closed, as codes the interface names in its language.</summary>
public static class AssistantCaptureReasons
{
    /// <summary>No connector that calls a model is chosen.</summary>
    public const string NoProvider = "no_provider";

    /// <summary>The models of the connector chosen do not read images.</summary>
    public const string NoImages = "no_images";

    /// <summary>The classification judged, Internal for a new project and the one of the project for a map, is one the settings do not allow to send.</summary>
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
    Guid UserId)
{
    /// <summary>The project of the map a photo is read for (3.7, lot B), which the event of the audit names; null for a project yet to create.</summary>
    public Guid? ProjectId { get; init; }
}

/// <summary>What the capture on a map reads of its project once the right is granted: the project, its classification, the name of the map.</summary>
public sealed record PhotoCaptureAccess(Guid ProjectId, Classification Classification, string MapName);

/// <summary>
/// The right to read a photo for the detail of a step of a map (3.7, lot B, cadrage B1): the facilitator's, on a live map
/// (INTROUVABLE for a map in the trash, which the reader of the rights still finds). With a step, the one aimed, it
/// refuses before anything is sent to a provider what the writing would refuse whatever the file holds, in the order of
/// the writing: a step that is not live, or neither on the map nor the one the map details (INTROUVABLE); a start, an end,
/// a parallel or an inclusive step (ETAPE_NON_DETAILLABLE); no level left under the map of the step, the one of the step
/// and never the map shown (FICHIER_INVALIDE, as a file of one level would be refused); a frame open under its former
/// detail (REMONTEE_EN_COURS_DESSOUS). It writes nothing.
/// </summary>
[RequiresRole(MemberRole.Facilitator)]
public sealed class PhotoCaptureAccessQuery(Guid mapId, Guid? stepId = null) : ProjectQuery<PhotoCaptureAccess>(AccessTarget.Map(mapId))
{
    public override PhotoCaptureAccess Read(ProjectWorkspace workspace, QueryContext context)
    {
        ArgumentNullException.ThrowIfNull(workspace);
        var map = workspace.LiveMap(mapId);
        if (stepId is { } id)
            Judge(workspace, map, id);
        return new PhotoCaptureAccess(workspace.ProjectId, workspace.Project.Classification, map.Name);
    }

    private static void Judge(ProjectWorkspace workspace, Domain.Model.ProcessMap map, Guid stepId)
    {
        var step = workspace.LiveStep(stepId);
        if (step.MapId != map.Id && step.Id != map.ParentStepId)
            throw DomainException.NotFound();
        if (StepTypes.HasNoContent(step.StepType))
            throw DomainException.Invalid(ErrorCodes.StepNotDetailable);
        PhotoDetailRules.CheckRoom(workspace, step);
        PhotoDetailRules.CheckFrames(workspace, step);
    }
}

/// <summary>The end of a capture: the text the model wrote, as it is, or the code of its failure and the detail of the provider; its time and cost.</summary>
public sealed record AssistantCaptureResult(string? Text, string? Failure, string? Detail, int DurationMilliseconds, AssistantCostView? Cost);

/// <summary>
/// The direct way of the capture (3.6). Its first entry makes a project yet to create: the administrator's, as the
/// opening of a file and the project described from the home page, judged Internal. Its second entry (3.7, lot B) reads
/// a photo for the detail of a step of a map: the facilitator's (<see cref="PhotoCaptureAccessQuery"/>), judged on the
/// classification of the project, its request asking for no project code; everything else is shared. Before anything
/// is sent: a connector that calls a model and reads images (IA_INDISPONIBLE otherwise: the page then keeps the copy and
/// paste), the classification judged allowed (IA_CLASSIFICATION_REFUSEE), one to <see cref="MaxImages"/> photos, each a JPEG, a PNG or a WebP by its name and by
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
    ICurrentUser currentUser,
    QueryRunner queries)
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
        return State((await SettingsAsync(cancellationToken)).Settings, Classification.Internal);
    }

    /// <summary>The state of the direct way for a map (`GET /api/maps/{id}/assistant/capture`, facilitator): judged on the classification of its project, which it names.</summary>
    public async Task<AssistantCaptureStatusView> StatusAsync(Guid mapId, CancellationToken cancellationToken)
    {
        var access = await queries.RunAsync(new PhotoCaptureAccessQuery(mapId), cancellationToken);
        return State((await SettingsAsync(cancellationToken)).Settings, access.Classification) with { Classification = access.Classification };
    }

    private static AssistantCaptureStatusView State(AssistantSettings settings, Classification classification)
    {
        var bounds = AssistantFileBounds.Of(settings.Connector);
        // The reason is read on the kind of the provider chosen, not on its connector: the state calls nobody.
        var reason = !AssistantConnectors.CallsModel(settings.Connector) ? AssistantCaptureReasons.NoProvider
            : !AssistantConnectors.ReadsImages(settings.Connector) ? AssistantCaptureReasons.NoImages
            : !Allowed(settings, classification) ? AssistantCaptureReasons.ClassificationRefused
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
        return Prepared(user, await SettingsAsync(cancellationToken), Classification.Internal, AssistantScope.NewProject, null, () => files);
    }

    /// <summary>
    /// A photo read for the detail of a step, checked and built (`POST /api/maps/{id}/assistant/capture`, facilitator; 3.7,
    /// lot B): the right, the map and the step first (<see cref="PhotoCaptureAccessQuery"/>), then the provider, the
    /// classification of the project, the photos. The photos are given as they come and decoded last
    /// (<paramref name="files"/> is called once every other refusal is passed): a step refused costs no decoding. The cost
    /// stays the administrator's.
    /// </summary>
    public async Task<PreparedCapture> PrepareAsync(Guid mapId, Guid stepId, Func<IReadOnlyList<AssistantFileInput>?> files, CancellationToken cancellationToken)
    {
        ArgumentNullException.ThrowIfNull(files);
        var user = currentUser.User ?? throw new DomainException(ErrorCodes.NotAuthenticated, RefusalKind.Forbidden);
        var access = await queries.RunAsync(new PhotoCaptureAccessQuery(mapId, stepId), cancellationToken);
        var prepared = Prepared(user, await SettingsAsync(cancellationToken), access.Classification, AssistantScope.Map, access.MapName, files);
        return prepared with { ProjectId = access.ProjectId };
    }

    /// <summary>The checks and the prompt the two entries share; the request of a capture on a map (<paramref name="mapName"/> given) asks for no project code.</summary>
    private PreparedCapture Prepared(CurrentUser user, StoredAssistantSettings stored, Classification classification, AssistantScope scope, string? mapName,
        Func<IReadOnlyList<AssistantFileInput>?> given)
    {
        var settings = stored.Settings;
        var connector = ConnectorOrNull(settings);
        if (connector is null || !AssistantConnectors.ReadsImages(settings.Connector))
            throw new DomainException(AssistantErrors.Unavailable, RefusalKind.Invalid);
        if (!Allowed(settings, classification))
            throw new DomainException(AssistantErrors.ClassificationRefused, RefusalKind.Forbidden,
                new Dictionary<string, object?> { ["classification"] = Codes.Of(classification) });
        var files = given();
        if (files is null || files.Count == 0)
            throw DomainException.Invalid(ErrorCodes.RequiredField, "files");
        var bounds = AssistantFileBounds.Of(settings.Connector) with { Files = MaxImages };
        // No photo belongs to a former turn: a capture has none.
        var read = AssistantAttachmentRules.Read([.. files.Select(file => new AssistantFileInput(file?.Name, file?.Content))], 0, bounds, documents).Current;
        var photos = read.Select(Neutral).ToList();
        var prompt = new AssistantPrompt(AssistantIntent.Create, scope, [], null, AssistantSchemaFormat.None, [], null, null, [],
            RequestOf(photos.Count, forMap: scope == AssistantScope.Map), settings.MaxOutputTokens)
        {
            Attachments = photos, RawSystem = instructions.Prompt,
        };
        var destination = new AssistantDestinationView(Codes.Of(settings.Connector), settings.Model, settings.Region, Codes.Of(classification), Codes.Of(scope), mapName);
        // The cost is the administrator's, as for an exchange on a map: a facilitator who is not one is told none.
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

    /// <summary>
    /// The request sent with the photos: how many views of the board, in their order. For a map (3.7, lot B) it asks for
    /// no project code: the answer becomes the detail of a step of a project that has its own, and a code read on the board
    /// could name another project of the base. The prompt itself does not change.
    /// </summary>
    private static string RequestOf(int photos, bool forMap)
    {
        var request = photos == 1
            ? "Voici la photo du tableau blanc. Applique la consigne et réponds uniquement par le fichier .pmap, en JSON."
            : $"Voici {photos} photos du même tableau blanc, dans leur ordre. Applique la consigne et réponds uniquement par le fichier .pmap, en JSON.";
        return forMap ? request + " N'écris pas project.code." : request;
    }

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

    /// <summary>The classification judged is one the settings allow to send: Internal for a project yet to create, the one of the project for a map.</summary>
    private static bool Allowed(AssistantSettings settings, Classification classification) => settings.AllowedClassifications.Contains(classification);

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
        await audit.AppendAsync(AuditTrail.OfAssistantExchange(clock.UtcNow, prepared.UserId, prepared.ProjectId, details), CancellationToken.None);
        return result;
    }

    private static int Elapsed(Stopwatch watch) => (int)Math.Min(int.MaxValue, watch.ElapsedMilliseconds);
}
