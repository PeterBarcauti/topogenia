// SpeechVoicesApi.cs
// The local voices that the host can read with (3.6, lot 12): their names and languages, in desktop mode only; no path, nothing of the account nor of the computer.

using System.Globalization;
using Microsoft.Extensions.Options;
using Topogenia.Host.Composition;
using Topogenia.Host.Speech;

namespace Topogenia.Host.Api.Presentation;

/// <summary>A local voice: the name to give `POST /api/maps/{id}/speech` as `voice`, and its language (« ja-JP »).</summary>
public sealed record LocalVoiceReply(string Name, string Language);

/// <summary>
/// `GET /api/speech/voices`, for every authenticated user: the local voices whose engine and pack pass their check now.
/// The list is empty in server mode, on a processor that cannot run the engines, and whenever the look at the voices
/// fails (logged by its type only). The voices of Windows are not listed: the browser lists them itself. The journal
/// gets each voice that is not offered with its reason, and each start of an engine made to know whether it runs, with
/// its exit code and its time: what tells a slow antivirus from a library that is missing.
/// </summary>
public sealed partial class SpeechVoicesApi(IOptions<ProductOptions> options, ILogger<SpeechVoicesApi> logger, LocalSpeech? local = null)
{
    public async Task<IReadOnlyList<LocalVoiceReply>> ReadAsync(CancellationToken cancellationToken)
    {
        if (options.Value.Mode != HostMode.Desktop || local is null)
            return [];
        try
        {
            // The first look digests the files of the voices: off the thread of the request.
            var voices = await Task.Run(() => local.Voices((language, reason) => LogRefused(logger, language, reason), probe => LogProbed(logger, probe.Language,
                probe.ExitCode?.ToString(CultureInfo.InvariantCulture) ?? probe.Failure ?? "none", (long)probe.Elapsed.TotalMilliseconds)), cancellationToken);
            LogListed(logger, voices.Count, string.Join(", ", voices.Select(voice => voice.Language)));
            return [.. voices.Select(voice => new LocalVoiceReply(voice.Name, voice.Language))];
        }
        catch (Exception failure) when (failure is not OperationCanceledException)
        {
            LogFailed(logger, failure.GetType().Name);
            return [];
        }
    }

    [LoggerMessage(Level = LogLevel.Information, Message = "Local voices offered: {Count} ({Languages}).")]
    private static partial void LogListed(ILogger logger, int count, string languages);

    [LoggerMessage(Level = LogLevel.Warning, Message = "The local voice of '{Language}' is not offered: {Reason}.")]
    private static partial void LogRefused(ILogger logger, string language, string reason);

    [LoggerMessage(Level = LogLevel.Information, Message = "The engine of the local voice of '{Language}' was asked its version: exit code {ExitCode}, {Milliseconds} ms.")]
    private static partial void LogProbed(ILogger logger, string language, string exitCode, long milliseconds);

    [LoggerMessage(Level = LogLevel.Warning, Message = "The local voices could not be listed: {Kind}.")]
    private static partial void LogFailed(ILogger logger, string kind);
}
