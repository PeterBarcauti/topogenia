// AssistantTranslationApi.cs
// The routes of a translation by batches turned into their requests (lot 13, cadrage 6.1): the run by a model written as a stream of JSON lines, its progress and its account; the batches planned, the batch copied and the reply pasted when no model is configured.

using System.Diagnostics;
using System.Text;
using System.Text.Json;
using System.Threading.Channels;
using Microsoft.AspNetCore.Http.Features;
using Microsoft.AspNetCore.Http.Json;
using Microsoft.Extensions.Options;
using Topogenia.Application.Assistant;
using Topogenia.Application.Ports;
using Topogenia.Application.Queries;
using Topogenia.Domain.Values;

namespace Topogenia.Host.Api.Assistant;

/// <summary>
/// A line of the stream of a translation by batches (`application/x-ndjson`): `started` with where the texts go, then
/// `progress` lines (the batch, the texts done, the translations written), a line at least every heartbeat, and one
/// `result`, the account of the run, or one `failure` when the code failed after the start.
/// </summary>
public sealed record TranslationEvent(
    string Type,
    AssistantDestinationView? Destination = null,
    TranslationRunProgress? Progress = null,
    TranslationRunResult? Result = null,
    string? Failure = null,
    int? ElapsedMilliseconds = null);

/// <summary>
/// A translation of the whole project by the assistant, by batches (<see cref="AssistantTranslations"/>). The run is
/// checked before anything is written: a refusal (right, language, scope, classification, connector) is an ordinary
/// error. Then the reply is a stream of JSON lines, as an exchange of the panel: the person who stops it closes the
/// request (the button, the panel or the page closed alike); the batch under way ends and is written, no other leaves,
/// every batch written stays, and the progress names the texts saved for a resume. The application that quits cuts the
/// exchange under way, so that « Quit » never waits for a provider slow to reply. A second run of the same project, whatever
/// its language, is refused before its stream while the first one has not written its last batch (IA_TRADUCTION_EN_COURS,
/// review L, revised after the independent review of the rights, M-DD-3), whatever the page does; the page asks when it is
/// over (<see cref="StateAsync"/>). The body of each route is read once the right is granted (<see cref="GrantedBody"/>).
/// </summary>
public sealed partial class AssistantTranslationApi(AssistantTranslations translations, QueryRunner queries, IOptions<JsonOptions> json, ILogger<AssistantTranslationApi> logger,
    IHostApplicationLifetime lifetime)
{
    /// <summary>
    /// The largest body of a run or of a plan, 4 MiB: a resume names the texts it saved, 20,000 at most of 120 characters
    /// each (<see cref="AssistantTranslations.DoneMax"/>), which the mebibyte of an ordinary route could not hold.
    /// </summary>
    public const long ResumeLimit = 4L * 1024 * 1024;

    /// <summary>
    /// The largest body of a reply pasted, 16 MiB: the reply, 4 Mi characters at most, its line breaks and quotes escaped,
    /// and the 200 texts of its batch, bounded one by one. Beyond, nothing it may hold is right.
    /// </summary>
    public const long ReplyLimit = 16L * 1024 * 1024;

    public async Task<TranslationPlanView> PlanAsync(Guid mapId, HttpRequest request, CancellationToken cancellationToken) =>
        await translations.PlanAsync(mapId, await BodyAsync<TranslationAsk>(mapId, request, cancellationToken), cancellationToken);

    public async Task<TranslationCopiedView> CopyAsync(Guid mapId, HttpRequest request, CancellationToken cancellationToken) =>
        await translations.CopyAsync(mapId, await BodyAsync<TranslationCopyAsk>(mapId, request, cancellationToken), cancellationToken);

    public async Task<TranslationBatchOutcomeView> PasteAsync(Guid mapId, HttpRequest request, CancellationToken cancellationToken) =>
        await translations.PasteAsync(mapId, await BodyAsync<TranslationPasteAsk>(mapId, request, cancellationToken), cancellationToken);

    /// <summary>Whether a run by a model of the project in the language is still under way, after waiting a while for its end.</summary>
    public Task<TranslationRunStateView> StateAsync(Guid mapId, string? language, CancellationToken cancellationToken) =>
        translations.StateAsync(mapId, language, cancellationToken);

    /// <summary>A run by a model, written to the response as a stream of JSON lines.</summary>
    public async Task RunAsync(Guid mapId, HttpContext http, CancellationToken cancellationToken)
    {
        ArgumentNullException.ThrowIfNull(http);
        var body = await BodyAsync<TranslationAsk>(mapId, http.Request, cancellationToken);
        var prepared = await translations.PrepareAsync(mapId, body, cancellationToken);
        // Freed by the run at its end; here only when the run never started (the request gone before its first line).
        using var lease = prepared.Lease;
        var response = http.Response;
        response.ContentType = AssistantPanelApi.StreamType + "; charset=utf-8";
        response.Headers.CacheControl = "no-store";
        response.Headers["X-Accel-Buffering"] = "no";
        http.Features.Get<IHttpResponseBodyFeature>()?.DisableBuffering();
        var clock = Stopwatch.StartNew();
        var settings = prepared.Settings.Settings;
        var destination = new AssistantDestinationView(Codes.Of(settings.Connector), settings.Model, settings.Region, Codes.Of(prepared.Read.Classification),
            Codes.Of(AssistantScope.Project), prepared.Read.MapName);
        await WriteAsync(response, new TranslationEvent("started", Destination: destination), cancellationToken);
        var lines = Channel.CreateUnbounded<TranslationEvent>(new UnboundedChannelOptions { SingleReader = true });
        var progress = new LineProgress(lines.Writer);
        var run = Task.Run(async () =>
        {
            try
            {
                var result = await translations.RunAsync(prepared, progress, cancellationToken, lifetime.ApplicationStopping);
                lines.Writer.TryWrite(new TranslationEvent("result", Result: result, ElapsedMilliseconds: result.DurationMilliseconds));
                lines.Writer.TryComplete();
            }
            catch (Exception failure)
            {
                lines.Writer.TryComplete(failure);
            }
        }, CancellationToken.None);
        try
        {
            await StreamAsync(response, lines.Reader, clock, cancellationToken);
        }
        finally
        {
            // The run works with the services of the request (its units of work, its audit): the request ends once the run has ended.
            await run;
        }
    }

    private Task<TBody> BodyAsync<TBody>(Guid mapId, HttpRequest request, CancellationToken cancellationToken) =>
        GrantedBody.ReadAsync<TBody>(request, queries, typeof(TranslationRunQuery), AccessTarget.Map(mapId), cancellationToken);

    /// <summary>Writes the lines of the run as they come, and the last progress again at each heartbeat while none comes.</summary>
    private async Task StreamAsync(HttpResponse response, ChannelReader<TranslationEvent> lines, Stopwatch clock, CancellationToken cancellationToken)
    {
        TranslationEvent? last = null;
        Task<bool>? waiting = null;
        try
        {
            while (true)
            {
                waiting ??= lines.WaitToReadAsync(cancellationToken).AsTask();
                if (await Task.WhenAny(waiting, Task.Delay(AssistantPanelApi.Heartbeat, cancellationToken)) != waiting)
                {
                    if (last is not null)
                        await WriteAsync(response, last with { ElapsedMilliseconds = Elapsed(clock) }, cancellationToken);
                    continue;
                }
                var more = await waiting;
                waiting = null;
                if (!more)
                    break;
                while (lines.TryRead(out var line))
                {
                    if (line.Type == "progress")
                        last = line;
                    await WriteAsync(response, line.ElapsedMilliseconds is null ? line with { ElapsedMilliseconds = Elapsed(clock) } : line, cancellationToken);
                }
            }
        }
        catch (Exception failure) when (failure is not OperationCanceledException || !cancellationToken.IsCancellationRequested)
        {
            // A failure of the code once the stream has started cannot become an error of HTTP: the page reads a failure.
            LogFailed(logger, failure.GetType().FullName ?? failure.GetType().Name);
            await WriteAsync(response, new TranslationEvent("failure", Failure: AssistantFailures.Other, ElapsedMilliseconds: Elapsed(clock)), CancellationToken.None);
        }
    }

    private async Task WriteAsync(HttpResponse response, TranslationEvent line, CancellationToken cancellationToken)
    {
        var text = JsonSerializer.Serialize(line, json.Value.SerializerOptions) + "\n";
        await response.Body.WriteAsync(Encoding.UTF8.GetBytes(text), cancellationToken);
        await response.Body.FlushAsync(cancellationToken);
    }

    /// <summary>By its type only, never by its message nor its stack, as `ErrorMiddleware` logs an internal error (ADR 036).</summary>
    [LoggerMessage(Level = LogLevel.Error, Message = "The translation by batches failed after its start: {Type}.")]
    private static partial void LogFailed(ILogger logger, string type);

    private static int Elapsed(Stopwatch clock) => (int)Math.Min(int.MaxValue, clock.ElapsedMilliseconds);

    /// <summary>The progress of the run turned into lines of the stream.</summary>
    private sealed class LineProgress(ChannelWriter<TranslationEvent> writer) : IProgress<TranslationRunProgress>
    {
        public void Report(TranslationRunProgress value) => writer.TryWrite(new TranslationEvent("progress", Progress: value));
    }
}
