// SpeechApi.cs
// The voice of a sentence of the presentation as a WAV file (3.5, lot 13): read aloud by a voice installed on the computer, in desktop mode only, for every member who may present the map; nothing leaves the computer, nothing is written.

using Microsoft.Extensions.Options;
using Topogenia.Application.Commands;
using Topogenia.Application.Presentation;
using Topogenia.Domain.Errors;
using Topogenia.Domain.Values;
using Topogenia.Host.Composition;
using Topogenia.Host.Speech;

namespace Topogenia.Host.Api.Presentation;

/// <summary>
/// `POST /api/maps/{id}/speech`: the text of one sentence (1 to 2,000 characters, the rules of every entered text), the
/// name of the voice as the browser lists it, and the pace of the presentation (0.5 to 2).
/// </summary>
public sealed record SpeechBody(string? Text, string? Voice, double? Rate);

/// <summary>The WAV file of a sentence as Windows gives it, and its duration in milliseconds measured by the host.</summary>
public sealed record SpeechAudio(byte[] Wave, int DurationMs);

/// <summary>The codes of the refusals of the voice of a sentence, with a message in each language of the host.</summary>
public static class SpeechErrors
{
    /// <summary>
    /// No voice of the computer can read the sentence: the server mode, a desktop mode without the synthesis of Windows,
    /// a synthesis that fails, gives no WAV file of PCM or does not answer within its bound (503).
    /// </summary>
    public const string Unavailable = "VOIX_INDISPONIBLE";

    /// <summary>The voice named is not installed on the computer (404).</summary>
    public const string UnknownVoice = "VOIX_INTROUVABLE";
}

/// <summary>
/// The refusal of a request that only waited: a class of its own, for the constants of <see cref="SpeechErrors"/> are
/// the codes of the contract, and these are none.
/// </summary>
public static class SpeechBusy
{
    /// <summary>The value of the refusal that tells why the voice is unavailable, given in one case only (<see cref="Busy"/>).</summary>
    public const string Reason = "reason";

    /// <summary>
    /// The request waited for the whole of its bound behind another reading and read nothing: the voice did not fail, the
    /// same request may be sent again. The refusal keeps the code <see cref="SpeechErrors.Unavailable"/> and its
    /// message, carries `reason`: `busy`, and is answered 429 in place of 503.
    /// </summary>
    public const string Busy = "busy";

    /// <summary>The refusal of a gate held by another reading.</summary>
    public static DomainException Refusal() =>
        new(SpeechErrors.Unavailable, RefusalKind.Conflict, new Dictionary<string, object?> { [Reason] = Busy });

    /// <summary>Whether <paramref name="refusal"/> is the one of a gate held by another reading.</summary>
    public static bool Is(DomainException refusal)
    {
        ArgumentNullException.ThrowIfNull(refusal);
        return refusal.Code == SpeechErrors.Unavailable && refusal.Details.TryGetValue(Reason, out var reason) && reason is Busy;
    }
}

/// <summary>
/// In this order:
/// <list type="number">
/// <item>the desktop mode with its gate and a synthesis, the one of the computer or the local voices (3.6, lot 12),
/// else VOIX_INDISPONIBLE: decided before anything is read, the server mode registering none;</item>
/// <item>the rule of the presentation itself: the comments of presentation of the map read as a presentation reads them
/// when it starts (<see cref="ReadPresentationCommentsQuery"/>: every member, reader included, the administrator;
/// INTROUVABLE for a stranger, a map unknown, a map that is no longer live or a project in the trash), what it read
/// left aside;</item>
/// <item>the voices that can read, looked at only now, so that a caller without the right makes no file of a voice
/// be opened; a list Windows fails to give leaves the other voices (<see cref="ContainedSpeech"/>); without any voice
/// for want of the synthesis of the computer or of its list, VOIX_INDISPONIBLE;</item>
/// <item>the body: the text and the name by the rules of every entered text (<see cref="TextRules"/>), the pace within its
/// bounds, else VALEUR_INVALIDE on `rate`;</item>
/// <item>the voice the name designates among those of the computer and the local ones (<see cref="SpeechVoices"/>,
/// <see cref="UnitedSpeech"/>), else VOIX_INTROUVABLE, or VOIX_INDISPONIBLE when Windows failed to give its list;</item>
/// <item>the reading, one at a time and within the bound of <see cref="SpeechGate"/>, which grows with the length of
/// the text (30 seconds for a short sentence, 120 for the longest text; for a voice of the video alone, VOICEVOX Nemo,
/// 45 seconds and 700 milliseconds a character, ten minutes at most); its WAV file must be PCM, its
/// duration read from its header (<see cref="WaveDuration"/>); any failure is VOIX_INDISPONIBLE, logged by its type
/// only (503). A request whose bound passed while it waited behind another reading is told apart: the same code with
/// `reason`: `busy` (<see cref="SpeechBusy"/>, 429), for the voice did not fail.</item>
/// </list>
/// Only the text, the voice and the pace reach the synthesis; no version, no audit event, nothing in the history.
/// </summary>
public sealed partial class SpeechApi(UserRunner users, IOptions<ProductOptions> options, ILogger<SpeechApi> logger, SpeechGate? gate = null,
    ISpeechSynthesis? synthesis = null, LocalSpeech? local = null, VideoSpeech? video = null)
{
    public const int TextMax = 2000;

    public const int VoiceMax = 200;

    public const double RateMin = 0.5;

    public const double RateMax = 2;

    /// <summary>The media type of the reply.</summary>
    public const string WaveType = "audio/wav";

    /// <summary>The header of the reply that gives the duration of the sound in milliseconds.</summary>
    public const string DurationHeader = "X-Speech-Duration-Ms";

    public async Task<SpeechAudio> SpeakAsync(Guid mapId, SpeechBody body, CancellationToken cancellationToken)
    {
        ArgumentNullException.ThrowIfNull(body);
        if (options.Value.Mode != HostMode.Desktop || gate is null || (synthesis is null && local is null))
            throw Unavailable();
        await users.RunAsync(new ReadPresentationCommentsQuery(mapId), cancellationToken);
        // The voices of the video (3.6, lot 12, A3) after those of the computer: the page asks them for the video only.
        var computer = synthesis is null ? null : new ContainedSpeech(synthesis, kind => LogFailed(logger, kind));
        var united = new UnitedSpeech(VideoSpeech.With(computer, video), local);
        // The first look digests the files of the local voices: off the thread of the request.
        var voices = await Task.Run(() => Installed(united), cancellationToken);
        var unread = computer is null or { Failed: true };
        if (unread && voices.Count == 0)
            throw Unavailable();
        var text = TextRules.Required(body.Text, "text", TextMax);
        var name = TextRules.Required(body.Voice, "voice", VoiceMax);
        var rate = body.Rate ?? throw DomainException.Invalid(ErrorCodes.RequiredField, "rate");
        if (!double.IsFinite(rate) || rate < RateMin || rate > RateMax)
            throw DomainException.InvalidValue("rate");
        // Windows did not give its list: whether the voice named is installed is not known.
        var voice = SpeechVoices.Find(voices, name)
            ?? throw (computer is { Failed: true } ? Unavailable() : new DomainException(SpeechErrors.UnknownVoice, RefusalKind.NotFound));
        var wave = await ReadAloudAsync(gate, united, text, voice, rate, cancellationToken);
        if (WaveDuration.Milliseconds(wave) is not { } duration)
        {
            LogFailed(logger, "NoPcmWave");
            throw Unavailable();
        }
        return new SpeechAudio(wave, duration);
    }

    private IReadOnlyList<InstalledVoice> Installed(ISpeechSynthesis engine)
    {
        try
        {
            return engine.Voices();
        }
        catch (Exception failure) when (failure is not OperationCanceledException)
        {
            LogFailed(logger, failure.GetType().Name);
            throw Unavailable();
        }
    }

    /// <summary>
    /// The reading through the gate: a bound passed during the reading, or any failure, is VOIX_INDISPONIBLE; a bound
    /// passed while the request waited for the gate is the same code told as busy.
    /// </summary>
    private async Task<byte[]> ReadAloudAsync(SpeechGate bound, ISpeechSynthesis engine, string text, InstalledVoice voice, double rate,
        CancellationToken cancellationToken)
    {
        try
        {
            return await bound.RunAsync(token => engine.ReadAloudAsync(text, voice, rate, token), text.Length, VideoSpeech.IsVideo(voice), cancellationToken);
        }
        catch (SpeechGateBusyException)
        {
            LogFailed(logger, "GateBusy");
            throw SpeechBusy.Refusal();
        }
        catch (OperationCanceledException) when (!cancellationToken.IsCancellationRequested)
        {
            LogFailed(logger, "BoundPassed");
            throw Unavailable();
        }
        catch (Exception failure) when (failure is not OperationCanceledException)
        {
            LogFailed(logger, failure.GetType().Name);
            throw Unavailable();
        }
    }

    private static DomainException Unavailable() => new(SpeechErrors.Unavailable, RefusalKind.Conflict);

    [LoggerMessage(Level = LogLevel.Warning, Message = "The voice of the computer did not read the sentence: {Kind}.")]
    private static partial void LogFailed(ILogger logger, string kind);
}
