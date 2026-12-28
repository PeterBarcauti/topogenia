// VideoSpeech.cs
// The voices of the video alone (3.6, lot 12, A3): the optional pack VOICEVOX Nemo that the person drops, read by the library of VOICEVOX of the product, offered for the export of the presentation video and never to the presentation itself; desktop mode only, nothing leaves the computer.

using Topogenia.Application;
using Topogenia.Host.Desktop;
using Topogenia.LocalVoice;

namespace Topogenia.Host.Speech;

/// <summary>
/// Where the voices of the video are: the library in the `voice/voicevox` folder of the application, which the
/// installation alone writes, beside the folder of the engines and never in it; the pack in the folder `ja-nemo` under
/// `voice/packs` of the application or under `voices` of the data of the account, where the person drops it (the same
/// roots as the packs of the local voices). How long the voice stays loaded between two sentences (the time of the
/// module when none is given). The folder of the engines (`voice/engines`), whose libraries of Visual C++, checked by
/// the table of the product, are loaded before the library of VOICEVOX: a computer without Visual C++ installed has them
/// nowhere else. A test gives its own, and its own table of the files.
/// </summary>
public sealed record VideoSpeechOptions(VoiceLocations Locations, TimeSpan? WarmIdle = null, VoiceFileTable? Table = null, string? RuntimeFolder = null)
{
    public static VideoSpeechOptions Of(DesktopPaths paths)
    {
        ArgumentNullException.ThrowIfNull(paths);
        var voice = Path.Combine(AppContext.BaseDirectory, "voice");
        return new VideoSpeechOptions(new VoiceLocations(Path.Combine(voice, "voicevox"), [Path.Combine(voice, "packs"), Path.Combine(paths.Folder, "voices")],
            Path.Combine(paths.Folder, "voice-cache")), RuntimeFolder: Path.Combine(voice, "engines"));
    }
}

/// <summary>
/// A voice of the video is offered as an installed voice whose identifier starts with <see cref="IdPrefix"/> and whose
/// name is « VOICEVOX Nemo (its name in the model) », in Japanese: no voice of Windows nor of a browser has that name,
/// and the route of the local voices of the presentation never lists it. It is offered only when the pack stands there
/// and passes the check of the module with the library; nothing is looked at further without a pack. The library is
/// loaded at the first voice listed, never at the start of the host; the voice is given back after its time. The route
/// of a sentence knows the voices of the last list (the dialog of the video lists them before it asks a sentence), so
/// that a sentence of the presentation never waits for a look at the pack; a reading checks every file whole again.
/// </summary>
public sealed class VideoSpeech(VideoSpeechOptions options, IVoicevoxLibrary? library = null) : IAsyncDisposable, IDisposable
{
    /// <summary>The start of the identifier of every voice of the video, and of no other.</summary>
    public const string IdPrefix = "video-voice:";

    /// <summary>The language of the voices of the video, as the list of the voices gives it.</summary>
    public const string Language = "ja-JP";

    /// <summary>The name of the product as the Japanese voice says it.</summary>
    private static readonly Dictionary<string, string> JapaneseWords = new(StringComparer.Ordinal) { [ProductIdentity.Name] = "\u30C8\u30DD\u30B8\u30A7\u30CB\u30A2" };

    private readonly Lock guard = new();
    private VoicevoxNemoSynthesizer? synthesizer;
    private IReadOnlyList<InstalledVoice> listed = [];
    private bool disposed;

    /// <summary>The name of a voice of the video, as the list of the voices gives it.</summary>
    public static string NameOf(string voice) => $"{VoicevoxNemoFiles.Credit} ({voice})";

    public static bool IsVideo(InstalledVoice voice)
    {
        ArgumentNullException.ThrowIfNull(voice);
        return voice.Id.StartsWith(IdPrefix, StringComparison.Ordinal);
    }

    private VoicevoxNemoSynthesizer Synthesizer
    {
        get
        {
            lock (guard)
            {
                ObjectDisposedException.ThrowIf(disposed, this);
                return synthesizer ??= new VoicevoxNemoSynthesizer(new VoicevoxNemoOptions(options.Locations, options.WarmIdle, JapaneseWords, RuntimeFolder: options.RuntimeFolder),
                    options.Table, library);
            }
        }
    }

    /// <summary>The voices of the video that can read now; why they are not offered while a pack stands there is told to <paramref name="refused"/>.</summary>
    public IReadOnlyList<InstalledVoice> Voices(Action<string, string>? refused)
    {
        IReadOnlyList<InstalledVoice> voices =
            [.. Synthesizer.AvailableVoices(refused).Select(voice => new InstalledVoice(IdPrefix + voice.VoiceName, NameOf(voice.VoiceName), NameOf(voice.VoiceName), Language))];
        Volatile.Write(ref listed, voices);
        return voices;
    }

    /// <summary>The voices of the last list, none before the first one.</summary>
    public IReadOnlyList<InstalledVoice> Listed => Volatile.Read(ref listed);

    /// <summary>Starts loading the voice, so that the first sentence of the video does not wait for it.</summary>
    public void Prepare() => Synthesizer.Prepare();

    /// <summary><paramref name="text"/> read by the voice of the video <paramref name="voice"/> at <paramref name="rate"/>, as a WAV file of PCM; a text without a word is skipped (<see cref="SilentLine"/>).</summary>
    public async Task<byte[]> ReadAloudAsync(string text, InstalledVoice voice, double rate, CancellationToken cancellationToken)
    {
        ArgumentNullException.ThrowIfNull(voice);
        if (!IsVideo(voice))
            throw new NotSupportedException("No voice of the video reads this.");
        if (SilentLine.Of(text) is { } silence)
            return silence;
        using var wave = new MemoryStream();
        await Synthesizer.SynthesizeAsync(text, voice.Id[IdPrefix.Length..], rate, wave, cancellationToken);
        return wave.ToArray();
    }

    /// <summary>
    /// The synthesis of the computer with the voices of the video after its own, for the route of a sentence: a reading
    /// goes to the library of VOICEVOX when its voice is one of the video. Without voices of the video, the synthesis of
    /// the computer as it is.
    /// </summary>
    public static ISpeechSynthesis? With(ISpeechSynthesis? computer, VideoSpeech? video) => video is null ? computer : new WithVideo(computer, video);

    /// <summary>A container disposed of without waiting gives the voice back as well.</summary>
    public void Dispose() => DisposeAsync().AsTask().GetAwaiter().GetResult();

    public async ValueTask DisposeAsync()
    {
        VoicevoxNemoSynthesizer? running;
        lock (guard)
        {
            disposed = true;
            running = synthesizer;
            synthesizer = null;
        }
        if (running is not null)
            await running.DisposeAsync();
    }

    private sealed class WithVideo(ISpeechSynthesis? computer, VideoSpeech video) : ISpeechSynthesis
    {
        public IReadOnlyList<InstalledVoice> Voices() => [.. computer?.Voices() ?? [], .. video.Listed];

        public Task<byte[]> ReadAloudAsync(string text, InstalledVoice voice, double rate, CancellationToken cancellationToken)
        {
            ArgumentNullException.ThrowIfNull(voice);
            if (IsVideo(voice))
                return video.ReadAloudAsync(text, voice, rate, cancellationToken);
            return (computer ?? throw new NotSupportedException("No voice of the computer.")).ReadAloudAsync(text, voice, rate, cancellationToken);
        }
    }
}
