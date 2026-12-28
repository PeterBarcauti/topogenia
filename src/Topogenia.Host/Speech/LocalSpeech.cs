// LocalSpeech.cs
// The local voices of the presentation (3.6, lot 12): the voices that the engines shipped with the product read from the packs of voices, offered under a reserved name; desktop mode only, nothing leaves the computer.

using System.Runtime.Intrinsics.X86;
using Topogenia.Application;
using Topogenia.Host.Desktop;
using Topogenia.LocalVoice;

namespace Topogenia.Host.Speech;

/// <summary>
/// What the desktop mode decides for the local voices: where the engines and the packs are, whether the processor has
/// the instructions the engines need (AVX2; without them an engine ends at its first instruction), and whether the
/// computer is short of memory (the model is then loaded on 8 bits), and how long an engine stays loaded between two
/// sentences (the time of the module when none is given). A test gives its own.
/// </summary>
public sealed record LocalSpeechOptions(VoiceLocations Locations, bool Avx2Supported, bool ShortOfMemory, TimeSpan? WarmIdle = null)
{
    /// <summary>Below this physical memory the model of the kept engine is loaded on 8 bits.</summary>
    private const long ComfortableMemory = 6L * 1024 * 1024 * 1024;

    /// <summary>
    /// The engines are in the `voice/engines` folder of the application, which the installation alone writes, never in a
    /// pack. The packs are looked for in `voice/packs` of the application first (the pack shipped), then in the `voices`
    /// folder of the data of the account (a pack dropped by the user): the same table of digests judges both, and a pack
    /// dropped never takes the place of a shipped one that passes. The engines work in the `voice-cache` folder of the
    /// data of the account: the folder of the application receives no writing.
    /// </summary>
    public static LocalSpeechOptions Of(DesktopPaths paths)
    {
        ArgumentNullException.ThrowIfNull(paths);
        var voice = Path.Combine(AppContext.BaseDirectory, "voice");
        var locations = new VoiceLocations(Path.Combine(voice, "engines"), [Path.Combine(voice, "packs"), Path.Combine(paths.Folder, "voices")],
            Path.Combine(paths.Folder, "voice-cache"));
        return new LocalSpeechOptions(locations, Avx2.IsSupported, GC.GetGCMemoryInfo().TotalAvailableMemoryBytes < ComfortableMemory);
    }
}

/// <summary>
/// A local voice is offered as an installed voice whose identifier starts with <see cref="IdPrefix"/> and whose name is
/// the name of the product followed by « local voice » and its language: no voice of Windows nor of a browser has that
/// name. A voice is offered only when its engine and its pack pass the check of the module (the official digests, and
/// nothing else in their folders); nothing is offered on a processor without AVX2. The engines are made at the first
/// voice asked, never at the start of the host, and stopped with it.
/// </summary>
public sealed class LocalSpeech(LocalSpeechOptions options, VoiceFileTable table, IEngineProcesses processes) : IAsyncDisposable, IDisposable
{
    /// <summary>The start of the identifier of every local voice, and of no other.</summary>
    public const string IdPrefix = "local-voice:";

    private static readonly Dictionary<string, string> Tags = new(StringComparer.Ordinal)
    {
        [VoiceLanguages.French] = "fr-FR", [VoiceLanguages.English] = "en-US", [VoiceLanguages.Japanese] = "ja-JP",
    };

    /// <summary>The name of the product as the Japanese voice says it.</summary>
    private static readonly Dictionary<string, string> JapaneseWords = new(StringComparer.Ordinal) { [ProductIdentity.Name] = "\u30C8\u30DD\u30B8\u30A7\u30CB\u30A2" };

    private readonly Lock guard = new();
    private LocalVoiceSynthesizer? synthesizer;
    private bool disposed;

    /// <summary>The name of the local voice of a language of two letters, as the list of the voices gives it.</summary>
    public static string NameOf(string language) => $"{ProductIdentity.Name} local voice ({language})";

    public static bool IsLocal(InstalledVoice voice)
    {
        ArgumentNullException.ThrowIfNull(voice);
        return voice.Id.StartsWith(IdPrefix, StringComparison.Ordinal);
    }

    private LocalVoiceSynthesizer Synthesizer
    {
        get
        {
            lock (guard)
            {
                ObjectDisposedException.ThrowIf(disposed, this);
                return synthesizer ??= new LocalVoiceSynthesizer(new LocalVoiceOptions(options.Locations, options.ShortOfMemory, options.WarmIdle, JapaneseWords: JapaneseWords), table, processes);
            }
        }
    }

    /// <summary>The local voices that can read now, none on a processor without AVX2. Their files are checked at each call, digested once.</summary>
    public IReadOnlyList<InstalledVoice> Voices() => Voices(null);

    /// <summary>The same list; why a voice is not offered is told to <paramref name="refused"/> (the language, the reason).</summary>
    public IReadOnlyList<InstalledVoice> Voices(Action<string, string>? refused) => Voices(refused, null);

    /// <summary>The same list; each start of an engine made to know whether it runs is told to <paramref name="started"/>, with its exit code and its time.</summary>
    public IReadOnlyList<InstalledVoice> Voices(Action<string, string>? refused, Action<VoiceEngineStart>? started)
    {
        if (!options.Avx2Supported)
        {
            refused?.Invoke("*", "the processor has no AVX2");
            return [];
        }
        return [.. Synthesizer.AvailableVoices(refused, started).Where(voice => Tags.ContainsKey(voice.Language)).Select(voice =>
            new InstalledVoice(IdPrefix + voice.Language, NameOf(voice.Language), NameOf(voice.Language), Tags[voice.Language]))];
    }

    /// <summary>
    /// <paramref name="text"/> read by the local <paramref name="voice"/> as a WAV file of PCM, at <paramref name="rate"/>:
    /// the engine of the Japanese voice reads at that pace; the sound of the French and English voices, whose engine has
    /// no setting for it, is stretched in time by the module, its pitch kept, from 0.75 to 1.5. A text without a word
    /// starts no engine: its line is skipped (<see cref="SilentLine"/>).
    /// </summary>
    public async Task<byte[]> ReadAloudAsync(string text, InstalledVoice voice, double rate, CancellationToken cancellationToken)
    {
        ArgumentNullException.ThrowIfNull(voice);
        if (!options.Avx2Supported || !IsLocal(voice))
            throw new NotSupportedException("No local voice reads this.");
        if (SilentLine.Of(text) is { } silence)
            return silence;
        using var wave = new MemoryStream();
        await Synthesizer.SynthesizeAsync(text, voice.Id[IdPrefix.Length..], rate, wave, cancellationToken);
        return wave.ToArray();
    }

    /// <summary>A container disposed of without waiting stops the engines as well.</summary>
    public void Dispose() => DisposeAsync().AsTask().GetAwaiter().GetResult();

    public async ValueTask DisposeAsync()
    {
        LocalVoiceSynthesizer? running;
        lock (guard)
        {
            disposed = true;
            running = synthesizer;
            synthesizer = null;
        }
        if (running is not null)
            await running.DisposeAsync();
    }
}

/// <summary>
/// The voices of the computer and the local voices as one synthesis: the voices of Windows first, as they were alone
/// before, then the local ones; a reading goes to the local engines when its voice is a local one, to Windows otherwise.
/// Either part may be missing.
/// </summary>
public sealed class UnitedSpeech(ISpeechSynthesis? computer, LocalSpeech? local) : ISpeechSynthesis
{
    public IReadOnlyList<InstalledVoice> Voices() => [.. computer?.Voices() ?? [], .. local?.Voices() ?? []];

    public Task<byte[]> ReadAloudAsync(string text, InstalledVoice voice, double rate, CancellationToken cancellationToken)
    {
        ArgumentNullException.ThrowIfNull(voice);
        if (LocalSpeech.IsLocal(voice))
            return (local ?? throw new NotSupportedException("No local voice.")).ReadAloudAsync(text, voice, rate, cancellationToken);
        return (computer ?? throw new NotSupportedException("No voice of the computer.")).ReadAloudAsync(text, voice, rate, cancellationToken);
    }
}
