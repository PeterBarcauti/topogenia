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
/// In this order:
/// <list type="number">
/// <item>the desktop mode with the synthesis of the computer and its gate, else VOIX_INDISPONIBLE: decided before anything
/// is read, the server mode registering neither;</item>
/// <item>the rule of the presentation itself: the comments of presentation of the map read as a presentation reads them
/// when it starts (<see cref="ReadPresentationCommentsQuery"/>: every member, reader included, the administrator;
/// INTROUVABLE for a stranger, a map unknown, a map that is no longer live or a project in the trash), what it read
/// left aside;</item>
/// <item>the body: the text and the name by the rules of every entered text (<see cref="TextRules"/>), the pace within its
/// bounds, else VALEUR_INVALIDE on `rate`;</item>
/// <item>the voice of the computer the name designates (<see cref="SpeechVoices"/>), else VOIX_INTROUVABLE;</item>
/// <item>the reading, one at a time and within the bound of <see cref="SpeechGate"/>; its WAV file must be PCM, its
/// duration read from its header (<see cref="WaveDuration"/>); any failure is VOIX_INDISPONIBLE, logged by its type only.</item>
/// </list>
/// Only the text, the voice and the pace reach the synthesis; no version, no audit event, nothing in the history.
/// </summary>
public sealed partial class SpeechApi(UserRunner users, IOptions<ProductOptions> options, ILogger<SpeechApi> logger, SpeechGate? gate = null,
    ISpeechSynthesis? synthesis = null)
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
        if (options.Value.Mode != HostMode.Desktop || gate is null || synthesis is null)
            throw Unavailable();
        await users.RunAsync(new ReadPresentationCommentsQuery(mapId), cancellationToken);
        var text = TextRules.Required(body.Text, "text", TextMax);
        var name = TextRules.Required(body.Voice, "voice", VoiceMax);
        var rate = body.Rate ?? throw DomainException.Invalid(ErrorCodes.RequiredField, "rate");
        if (!double.IsFinite(rate) || rate < RateMin || rate > RateMax)
            throw DomainException.InvalidValue("rate");
        var voice = SpeechVoices.Find(Installed(synthesis), name) ?? throw new DomainException(SpeechErrors.UnknownVoice, RefusalKind.NotFound);
        var wave = await ReadAloudAsync(gate, synthesis, text, voice, rate, cancellationToken);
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

    /// <summary>The reading through the gate: a bound passed while the request still waits, or any failure, is VOIX_INDISPONIBLE.</summary>
    private async Task<byte[]> ReadAloudAsync(SpeechGate bound, ISpeechSynthesis engine, string text, InstalledVoice voice, double rate,
        CancellationToken cancellationToken)
    {
        try
        {
            return await bound.RunAsync(token => engine.ReadAloudAsync(text, voice, rate, token), cancellationToken);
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
