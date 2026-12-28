// VideoVoicesApi.cs
// The voices of the presentation video alone (3.6, lot 12, A3): the voices of the optional pack VOICEVOX Nemo that the host can read with, their names and language, in desktop mode only; no path, nothing of the account nor of the computer.

using Microsoft.Extensions.Options;
using Topogenia.Host.Composition;
using Topogenia.Host.Speech;

namespace Topogenia.Host.Api.Presentation;

/// <summary>
/// `GET /api/speech/video-voices`, for every authenticated user: the voices of the video whose pack and library pass
/// their check now, each named as `POST /api/maps/{id}/speech` takes it. The list is empty in server mode, without a
/// pack, and whenever the look at the voices fails (logged by its type only). A list that offers them starts loading
/// the voice, so that the first sentence of the video does not wait for it. Without a pack nothing is logged: nothing
/// changes for whoever did not drop one.
/// </summary>
public sealed partial class VideoVoicesApi(IOptions<ProductOptions> options, ILogger<VideoVoicesApi> logger, VideoSpeech? video = null)
{
    public async Task<IReadOnlyList<LocalVoiceReply>> ReadAsync(CancellationToken cancellationToken)
    {
        if (options.Value.Mode != HostMode.Desktop || video is null)
            return [];
        try
        {
            // The first look digests the files of the pack and loads the library: off the thread of the request.
            var voices = await Task.Run(() => video.Voices((pack, reason) => LogRefused(logger, pack, reason)), cancellationToken);
            if (voices.Count == 0)
                return [];
            LogListed(logger, voices.Count);
            video.Prepare();
            return [.. voices.Select(voice => new LocalVoiceReply(voice.Name, voice.Language))];
        }
        catch (Exception failure) when (failure is not OperationCanceledException)
        {
            LogFailed(logger, failure.GetType().Name);
            return [];
        }
    }

    [LoggerMessage(Level = LogLevel.Information, Message = "Voices of the video offered: {Count}.")]
    private static partial void LogListed(ILogger logger, int count);

    [LoggerMessage(Level = LogLevel.Warning, Message = "The voices of the video ('{Pack}') are not offered: {Reason}.")]
    private static partial void LogRefused(ILogger logger, string pack, string reason);

    [LoggerMessage(Level = LogLevel.Warning, Message = "The voices of the video could not be listed: {Kind}.")]
    private static partial void LogFailed(ILogger logger, string kind);
}
