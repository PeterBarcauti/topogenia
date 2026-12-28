// AssistantPanelApi.cs
// The routes of the panel of the assistant turned into their requests: its state, the exchange written as a stream of JSON lines, the prompt copied, the reply pasted (spec 3.0 sections 3.4, 5, 7).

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
using Topogenia.Domain.Errors;
using Topogenia.Domain.Values;
using Topogenia.Host.Errors;

namespace Topogenia.Host.Api.Assistant;

/// <summary>A file joined to a request (lot 4): its name and its content in base64, kept by the page for the conversation.</summary>
public sealed record AssistantFileBody(string? Name, string? Data);

/// <summary>A former turn of the panel, kept by the page: the request of the person, the JSON the model replied, the files joined to the request.</summary>
public sealed record AssistantTurnBody(string? Request, string? Reply, List<AssistantFileBody>? Files = null);

/// <summary>
/// `POST /api/maps/{id}/assistant/exchanges` and its kin: the practice of the tile (`free` without one), the request, the
/// codes of the steps selected, the former turns of the panel, the files joined to the request, the language of a
/// translation (practice `translate`, ADR 083), the maps whose summary is asked (practice `summaries`, plan 3.1, lot R),
/// and the step whose notes are sorted into its sheet (practice `notes`, ADR 143).
/// </summary>
public sealed record AssistantAskBody(string? Intent, string? Request, List<string>? Selection, List<AssistantTurnBody>? History,
    List<AssistantFileBody>? Files = null, string? Language = null, List<Guid>? Maps = null, Guid? Step = null)
{
    /// <summary>The ask of the application, the files decoded with the turn they belong to; VALEUR_INVALIDE for a content that is no base64.</summary>
    public AssistantAsk ToAsk()
    {
        var files = (History ?? []).SelectMany((turn, index) => (turn?.Files ?? []).Select(file => Decoded(file, index)))
            .Concat((Files ?? []).Select(file => Decoded(file, null))).ToList();
        return new(Intent, Request, Selection, History?.Select(turn => new AssistantTurn(turn?.Request ?? "", turn?.Reply ?? "")).ToList())
        {
            Files = files.Count == 0 ? null : files, Language = Language, Maps = Maps, Step = Step,
        };
    }

    private static AssistantFileInput Decoded(AssistantFileBody? file, int? turn)
    {
        if (file?.Data is not { } data)
            return new AssistantFileInput(file?.Name, null, turn);
        try
        {
            return new AssistantFileInput(file.Name, Convert.FromBase64String(data), turn);
        }
        catch (FormatException)
        {
            throw DomainException.Invalid(ErrorCodes.InvalidValue, "files.data");
        }
    }
}

/// <summary>
/// `POST /api/maps/{id}/assistant/replies`: the exchange as for a model, and the reply pasted from the AI of the person;
/// its files are not read again (the person joined them in their AI). For the practice `notes`, the step and the version
/// of the sheet copied with the prompt (ADR 143).
/// </summary>
public sealed record AssistantPasteBody(string? Intent, string? Request, List<string>? Selection, List<AssistantTurnBody>? History, string? Reply,
    string? Language = null, List<Guid>? Maps = null, Guid? Step = null, int? SheetVersion = null)
{
    /// <summary>
    /// The ask the reply answers, rebuilt as it was sent: its language for a translation (ADR 083), its maps for summaries
    /// (plan 3.1, lot R), its step for the notes; without them the prompt read again is not the one copied.
    /// </summary>
    public AssistantAsk ToAsk() =>
        new AssistantAskBody(Intent, Request, Selection, History?.Select(turn => turn with { Files = null }).ToList(), Language: Language, Maps: Maps, Step: Step).ToAsk()
            with { SheetVersion = SheetVersion };
}

/// <summary>The whole prompt of an exchange, to copy into the AI of the person; for the practice `notes`, the version of the sheet read with it, to give back at the paste (ADR 143).</summary>
public sealed record AssistantPromptView(string Prompt, int? SheetVersion = null);

/// <summary>The reply pasted as the panel shows it, or the reason it cannot be read.</summary>
public sealed record AssistantPastedView(AssistantReplyView? Reply, string? Failure, string? Detail);

/// <summary>
/// A line of the stream of an exchange (`application/x-ndjson`): `started` with where the data go, `progress` with the
/// phase, the last thought of the model, the characters written and the time, then one `reply` or one `failure`. The
/// reply of a capture of a whiteboard (3.6) is the text of the model as it wrote it (`raw_text`), read by the page.
/// </summary>
public sealed record AssistantEvent(
    string Type,
    AssistantDestinationView? Destination = null,
    string? Phase = null,
    string? Thought = null,
    int? Characters = null,
    int? ElapsedMilliseconds = null,
    AssistantReplyView? Reply = null,
    string? Failure = null,
    string? Detail = null,
    AssistantCostView? Cost = null,
    string? RawText = null);

/// <summary>
/// The panel of the assistant (<see cref="AssistantExchanges"/>). An exchange is checked before anything is written: a
/// refusal (right, connector, classification, size) is an ordinary error. Then the reply is a stream of JSON lines: the
/// line `started`, the progress of the model, a line at least every <see cref="Heartbeat"/> so that nothing on the way (a
/// proxy, IIS) cuts a long exchange, and the reply or the failure. The person who stops the exchange closes the request:
/// the call to the model is cancelled. The body of each route, whose former turns and files may be large, is read once the
/// right is granted (<see cref="GrantedBody"/>): the one of a member on a map, of the administrator for a project yet to
/// create. What only the facilitator may ask is known by the practice, which the body says: checked by the exchange.
/// </summary>
public sealed partial class AssistantPanelApi(AssistantExchanges exchanges, QueryRunner queries, ErrorMessages messages, ICurrentUser currentUser, LanguageSettings languages,
    IOptions<JsonOptions> json, ILogger<AssistantPanelApi> logger)
{
    /// <summary>The media type of the stream of an exchange.</summary>
    public const string StreamType = "application/x-ndjson";

    /// <summary>
    /// The largest body of an exchange or of a prompt to copy, 40 MiB: the files of the conversation in base64 (20 MB at most,
    /// a third larger) and the longest prompt (<see cref="AssistantBounds.PromptMax"/>), three bytes a character.
    /// </summary>
    public const long BodyLimit = 40L * 1024 * 1024;

    /// <summary>
    /// The largest body of a reply pasted, 20 MiB: the reply (<see cref="AssistantBounds.PastedMax"/>) and the longest prompt,
    /// three bytes a character; its files stay in the AI of the person.
    /// </summary>
    public const long PastedLimit = 20L * 1024 * 1024;

    /// <summary>The longest silence of the stream.</summary>
    public static readonly TimeSpan Heartbeat = TimeSpan.FromSeconds(2);

    public Task<AssistantStatusView> StatusAsync(Guid mapId, CancellationToken cancellationToken) => exchanges.StatusAsync(mapId, cancellationToken);

    public async Task<AssistantPromptView> PromptAsync(Guid? mapId, HttpRequest request, CancellationToken cancellationToken)
    {
        var body = await BodyAsync<AssistantAskBody>(mapId, request, cancellationToken);
        var copied = await exchanges.CopyPromptAsync(mapId, body.ToAsk(), cancellationToken);
        return new AssistantPromptView(copied.Prompt, copied.SheetVersion);
    }

    public async Task<AssistantPastedView> PastedAsync(Guid? mapId, HttpRequest request, CancellationToken cancellationToken)
    {
        var body = await BodyAsync<AssistantPasteBody>(mapId, request, cancellationToken);
        var result = await exchanges.ReadPastedAsync(mapId, body.ToAsk(), body.Reply, cancellationToken);
        return new AssistantPastedView(Messages(result.Reply), result.Failure, result.Detail);
    }

    /// <summary>An exchange on a map, or on a project yet to create when <paramref name="mapId"/> is null, written to the response as a stream.</summary>
    public async Task ExchangeAsync(Guid? mapId, HttpContext http, CancellationToken cancellationToken)
    {
        ArgumentNullException.ThrowIfNull(http);
        var body = await BodyAsync<AssistantAskBody>(mapId, http.Request, cancellationToken);
        var prepared = mapId is { } map
            ? await exchanges.PrepareAsync(map, body.ToAsk(), cancellationToken)
            : await exchanges.PrepareCreationAsync(body.ToAsk(), cancellationToken);
        await RunStreamAsync(http, prepared.Destination, async progress =>
        {
            var result = await exchanges.RunAsync(prepared, progress, cancellationToken);
            return result.Reply is { } reply
                ? new AssistantEvent("reply", Reply: Messages(reply), Cost: result.Cost, ElapsedMilliseconds: result.DurationMilliseconds)
                : new AssistantEvent("failure", Failure: result.Failure, Detail: result.Detail, Cost: result.Cost, ElapsedMilliseconds: result.DurationMilliseconds);
        }, cancellationToken);
    }

    /// <summary>The body read once the right is granted: that of any member on the map, whose schema an exchange reads, or that of the administrator without one.</summary>
    private Task<TBody> BodyAsync<TBody>(Guid? mapId, HttpRequest request, CancellationToken cancellationToken) => mapId is { } map
        ? GrantedBody.ReadAsync<TBody>(request, queries, typeof(AssistantContextQuery), AccessTarget.Map(map), cancellationToken)
        : GrantedBody.ReadAsync<TBody>(request, () =>
        {
            exchanges.DemandCreation();
            return Task.CompletedTask;
        }, cancellationToken);

    /// <summary>
    /// Writes a run that was checked as the stream of an exchange: the line `started` with where the data go, the progress
    /// and the heartbeats, then the line the run ends with (its reply or its failure). The run is given the progress to tell.
    /// </summary>
    public async Task RunStreamAsync(HttpContext http, AssistantDestinationView destination, Func<IProgress<AssistantProgress>, Task<AssistantEvent>> ending,
        CancellationToken cancellationToken)
    {
        ArgumentNullException.ThrowIfNull(http);
        ArgumentNullException.ThrowIfNull(ending);
        var response = http.Response;
        response.ContentType = StreamType + "; charset=utf-8";
        response.Headers.CacheControl = "no-store";
        // The lines leave as they are written: no buffer of the server, nor of a proxy that reads this header.
        response.Headers["X-Accel-Buffering"] = "no";
        http.Features.Get<IHttpResponseBodyFeature>()?.DisableBuffering();
        var clock = Stopwatch.StartNew();
        await WriteAsync(response, new AssistantEvent("started", Destination: destination), cancellationToken);
        var lines = Channel.CreateUnbounded<AssistantEvent>(new UnboundedChannelOptions { SingleReader = true });
        var progress = new LineProgress(lines.Writer);
        var run = Task.Run(async () =>
        {
            try
            {
                lines.Writer.TryWrite(await ending(progress));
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
            // The run works with the services of the request (its unit of work, its audit): the request ends once the run
            // has ended, a cancelled exchange too, whose audit is still to write (audit 4.3). The run never throws.
            await run;
        }
    }

    /// <summary>Writes the lines of the run as they come, and the last progress again at each heartbeat while none comes.</summary>
    private async Task StreamAsync(HttpResponse response, ChannelReader<AssistantEvent> lines, Stopwatch clock, CancellationToken cancellationToken)
    {
        var last = new AssistantEvent("progress", Phase: Codes.Of(AssistantPhase.Waiting), Characters: 0);
        Task<bool>? waiting = null;
        try
        {
            while (true)
            {
                waiting ??= lines.WaitToReadAsync(cancellationToken).AsTask();
                if (await Task.WhenAny(waiting, Task.Delay(Heartbeat, cancellationToken)) != waiting)
                {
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
            // A failure of the code once the stream has started cannot become an error of HTTP: the panel reads a failure.
            LogFailed(logger, failure.GetType().FullName ?? failure.GetType().Name);
            await WriteAsync(response, new AssistantEvent("failure", Failure: AssistantFailures.Other, ElapsedMilliseconds: Elapsed(clock)), CancellationToken.None);
        }
    }

    /// <summary>The messages of the faults of a proposal, in the language of the person.</summary>
    private AssistantReplyView? Messages(AssistantReplyView? reply)
    {
        if (reply?.Proposal is not { Faults.Count: > 0 } proposal)
            return reply;
        var language = currentUser.User?.Language ?? languages.DefaultLanguage;
        var faults = proposal.Faults.Select(fault => fault with { Message = RefusalWords.Told(messages, fault.Code, language, fault.Values) }).ToList();
        return reply with { Proposal = proposal with { Faults = faults } };
    }

    private async Task WriteAsync(HttpResponse response, AssistantEvent line, CancellationToken cancellationToken)
    {
        var text = JsonSerializer.Serialize(line, json.Value.SerializerOptions) + "\n";
        await response.Body.WriteAsync(Encoding.UTF8.GetBytes(text), cancellationToken);
        await response.Body.FlushAsync(cancellationToken);
    }

    /// <summary>By its type only, never by its message nor its stack, as `ErrorMiddleware` logs an internal error (ADR 036).</summary>
    [LoggerMessage(Level = LogLevel.Error, Message = "The exchange of the assistant failed after its start: {Type}.")]
    private static partial void LogFailed(ILogger logger, string type);

    private static int Elapsed(Stopwatch clock) => (int)Math.Min(int.MaxValue, clock.ElapsedMilliseconds);

    /// <summary>The progress of the model turned into lines of the stream.</summary>
    private sealed class LineProgress(ChannelWriter<AssistantEvent> writer) : IProgress<AssistantProgress>
    {
        public void Report(AssistantProgress value) =>
            writer.TryWrite(new AssistantEvent("progress", Phase: Codes.Of(value.Phase), Thought: value.Thought, Characters: value.Characters));
    }
}
