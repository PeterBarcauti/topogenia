// VoicevoxNemoSynthesizer.cs
// The optional voice VOICEVOX Nemo (3.6, lot 12, A3): offered when the person dropped its pack and the library of VOICEVOX passes its check; a text normalised, cut into short segments, read in the process by that library and joined into one WAV file. For the video only: it reads slower than the sentence lasts.

using System.Diagnostics;

namespace Topogenia.LocalVoice;

/// <summary>The library of VOICEVOX in the process: the real one, a fake in the tests.</summary>
public interface IVoicevoxLibrary
{
    /// <summary>
    /// Loads the libraries the core needs (<paramref name="dependencies"/>, checked files, in their order), then the core
    /// and its ONNX Runtime from their checked files, once for the process; throws when Windows refuses one or a function
    /// is missing.
    /// </summary>
    void Load(IReadOnlyList<string> dependencies, string corePath, string runtimePath);

    /// <summary>A synthesizer on the dictionary and the model of the checked pack, the library loaded before; disposed of, its memory is given back.</summary>
    IVoicevoxSession Open(string dictionaryFolder, string modelPath, int threads);
}

/// <summary>A synthesizer of the library with its model loaded.</summary>
public interface IVoicevoxSession : IDisposable
{
    /// <summary>One segment read by the voice of <paramref name="style"/> at <paramref name="speed"/> (1 the normal pace), as a WAV file of PCM.</summary>
    byte[] Read(string text, uint style, double speed);
}

/// <summary>
/// What the caller decides: where the library and the packs are (<see cref="VoiceLocations.EnginesFolder"/> is the
/// folder of the library, a folder of its own), how long the voice stays loaded without reading (its memory, some 500 MB
/// at the first real synthesis, is given back after; none at all with a time of zero), readings in katakana of Latin
/// words, the number of threads of the processor (none given: half the processors, from 2 to 8, the fastest on a hybrid
/// processor in the study), and the folder of the engines of the product (<paramref name="RuntimeFolder"/>), whose
/// libraries of Visual C++ are loaded before the library of VOICEVOX (<see cref="VoicevoxNemoFiles.RuntimeLibrariesEngine"/>);
/// none given, nothing is loaded before it, which a fake library of the tests allows.
/// </summary>
public sealed record VoicevoxNemoOptions(VoiceLocations Locations, TimeSpan? WarmIdle = null, IReadOnlyDictionary<string, string>? JapaneseWords = null, int Threads = 0,
    string? RuntimeFolder = null);

/// <summary>
/// The voice is offered only when its pack stands under a root of the packs, the pack and the library pass the check of
/// the table (<see cref="VoicevoxNemoFiles"/>: the official files and nothing else, no link) and the library loads in the
/// process; without a pack nothing is looked at further and nothing is told. Before the library is loaded and the model
/// read, every file is read whole again, then held open while the voice stays loaded. The loading (some 7 to 11
/// seconds) runs to its end even when the reading that asked it is given up, so that the next reading finds the voice
/// ready. One reading at a time; a segment (a sentence) begun is read to its end (a call to the library cannot be cut),
/// the reading given up between two segments. The pace is applied by the model of the library.
/// </summary>
public sealed class VoicevoxNemoSynthesizer : IAsyncDisposable
{
    public const double RateMin = 0.5;

    public const double RateMax = 2;

    /// <summary>
    /// Short segments: a reading given up waits for the end of one segment only. A segment is one sentence, cut again
    /// past this length: on the computer of the first real synthesis a segment of 120 characters took some 12 to 15
    /// seconds, a sentence of 23 characters some 3 seconds.
    /// </summary>
    private const int MaxSegmentLength = 120;

    /// <summary>The silence between two segments of one text at the normal pace; the pace divides it.</summary>
    private const int SegmentSilenceMs = 180;

    private static readonly TimeSpan DefaultWarmIdle = TimeSpan.FromMinutes(3);

    /// <summary>A library that did not load is tried again after this, not at each look at the voices.</summary>
    private static readonly TimeSpan ProbeAgain = TimeSpan.FromMinutes(1);

    private readonly VoicevoxNemoOptions options;
    private readonly VoiceStore store;
    private readonly VoiceStore? runtimeStore;
    private readonly IVoicevoxLibrary library;
    private readonly SemaphoreSlim gate = new(1, 1);
    private readonly Timer idle;
    private readonly Lock probes = new();
    private (bool Loads, long At)? probed;
    private Task<LoadedVoice>? loading;
    private int disposed;

    /// <summary>The voice loaded: its files checked and held, and the synthesizer of the library.</summary>
    private sealed record LoadedVoice(VerifiedVoice Voice, IVoicevoxSession Session) : IDisposable
    {
        public void Dispose()
        {
            Session.Dispose();
            Voice.Dispose();
        }
    }

    /// <summary>
    /// <paramref name="table"/> is the one of VOICEVOX Nemo, <paramref name="productTable"/> the one of the engines of
    /// the product that judges the libraries of Visual C++ (<see cref="VoicevoxNemoFiles.Official"/> and
    /// <see cref="VoiceFileTable.Official"/> when none is given).
    /// </summary>
    public VoicevoxNemoSynthesizer(VoicevoxNemoOptions options, VoiceFileTable? table = null, IVoicevoxLibrary? library = null, VoiceFileTable? productTable = null)
    {
        ArgumentNullException.ThrowIfNull(options);
        ArgumentNullException.ThrowIfNull(options.Locations);
        this.options = options;
        store = new VoiceStore(table ?? VoicevoxNemoFiles.Official, options.Locations);
        if (options.RuntimeFolder is { } runtimeFolder)
            runtimeStore = new VoiceStore(productTable ?? VoiceFileTable.Official, new VoiceLocations(runtimeFolder, [], options.Locations.WorkFolder));
        this.library = library ?? new VoicevoxLibrary();
        idle = new Timer(state => _ = StopIdleAsync(), null, Timeout.InfiniteTimeSpan, Timeout.InfiniteTimeSpan);
    }

    /// <summary>
    /// The voices of the pack that can read now, none without a pack; why they are not offered when a pack stands there
    /// is told to <paramref name="refused"/> (the folder of the pack, the reason in a few words).
    /// </summary>
    public IReadOnlyList<LocalVoice> AvailableVoices(Action<string, string>? refused)
    {
        ObjectDisposedException.ThrowIf(Volatile.Read(ref disposed) != 0, this);
        if (store.Table.Pack(VoicevoxNemoFiles.PackFolder) is not { } pack || !options.Locations.PackRoots.Any(root => Directory.Exists(Path.Combine(root, pack.Language))))
            return [];
        try
        {
            // A list loads nothing but the library, once, its files read whole for it; else a digest remembered may answer.
            var loads = Loads(pack, out var looked);
            if (!looked)
            {
                using (store.Open(pack.Language, whole: false))
                {
                }
            }
            if (!loads)
            {
                refused?.Invoke(pack.Language, "the library of VOICEVOX did not load");
                return [];
            }
            return [.. VoicevoxNemoFiles.Voices.Select(voice => new LocalVoice(VoiceLanguages.Japanese, VoiceEngineKind.VoicevoxCore, voice.Name))];
        }
        catch (Exception failure) when (failure is VoicePackException or IOException or UnauthorizedAccessException)
        {
            refused?.Invoke(pack.Language, $"{failure.GetType().Name}: {failure.Message}");
            return [];
        }
    }

    /// <summary>
    /// Whether the checked library loads in the process: its files and those of the pack read whole and held for that
    /// loading (<paramref name="looked"/>), asked again a minute after a refusal; else the answer known, nothing looked at.
    /// </summary>
    private bool Loads(VoicePackEntry pack, out bool looked)
    {
        lock (probes)
        {
            looked = false;
            if (probed is { } known && (known.Loads || Stopwatch.GetElapsedTime(known.At) < ProbeAgain))
                return known.Loads;
            using var voice = store.Open(pack.Language, whole: true);
            using var runtime = runtimeStore?.OpenLibraries(VoicevoxNemoFiles.RuntimeLibrariesEngine, whole: true);
            looked = true;
            var loads = false;
            try
            {
                library.Load(runtime?.Paths ?? [], voice.EnginePath, RuntimePath(voice));
                loads = true;
            }
            catch (Exception failure) when (failure is SystemException or VoiceSynthesisException)
            {
                // Windows refused the library (a library of the system missing, a rule of the company), or a function is missing.
            }
            probed = (loads, Stopwatch.GetTimestamp());
            return loads;
        }
    }

    /// <summary>
    /// Starts the loading of the voice, off the thread of the caller, when no reading holds it and none runs: the voice is
    /// then ready, or nearly, when its first sentence is asked. Given back after its time if nothing reads; nothing is
    /// loaded ahead with a time of zero, which keeps nothing between two readings.
    /// </summary>
    public void Prepare()
    {
        if (Volatile.Read(ref disposed) != 0 || WarmIdle == TimeSpan.Zero || !gate.Wait(TimeSpan.Zero))
            return;
        try
        {
            _ = Loaded().ContinueWith(static loaded => loaded.Exception, CancellationToken.None, TaskContinuationOptions.OnlyOnFaulted, TaskScheduler.Default);
            Rest();
        }
        finally
        {
            gate.Release();
        }
    }

    /// <summary>The path of the ONNX Runtime of the checked library, beside its core.</summary>
    private string RuntimePath(VerifiedVoice voice)
    {
        var engine = store.Table.Engine(VoiceEngineKind.VoicevoxCore) ?? throw new VoicePackMissingFileException(VoicePackException.EnginesSubject, VoicePackException.EnginesSubject);
        return VoiceStore.Under(voice.EnginesFolder, engine.Libraries[0].RelativePath);
    }

    /// <summary>
    /// <paramref name="text"/> read aloud by the voice named <paramref name="voiceName"/> (<see cref="VoicevoxNemoFiles.Voices"/>)
    /// at <paramref name="rate"/>, written to <paramref name="destination"/> as one canonical WAV file of PCM.
    /// </summary>
    public async Task<SynthesisResult> SynthesizeAsync(string text, string voiceName, double rate, Stream destination, CancellationToken cancellationToken)
    {
        ObjectDisposedException.ThrowIf(Volatile.Read(ref disposed) != 0, this);
        ArgumentNullException.ThrowIfNull(destination);
        if (!double.IsFinite(rate) || rate <= 0)
            throw new ArgumentOutOfRangeException(nameof(rate));
        var voice = VoicevoxNemoFiles.Voices.FirstOrDefault(one => string.Equals(one.Name, voiceName, StringComparison.Ordinal))
            ?? throw new ArgumentException("No voice of VOICEVOX Nemo has this name.", nameof(voiceName));
        var segments = Segments(TextNormalizer.Normalize(text, VoiceLanguages.Japanese, options.JapaneseWords));
        if (segments.Count == 0)
            throw new ArgumentException("The text holds nothing to say.", nameof(text));
        var clock = Stopwatch.StartNew();
        var pace = Math.Clamp(rate, RateMin, RateMax);
        var waves = await ReadAsync(segments, voice.Style, pace, cancellationToken);
        var wave = WavUtils.ConcatenateWavs(waves, (int)Math.Round(SegmentSilenceMs / pace), out var info);
        await destination.WriteAsync(wave, cancellationToken);
        await destination.FlushAsync(cancellationToken);
        return new SynthesisResult(VoiceLanguages.Japanese, VoiceEngineKind.VoicevoxCore, pace, clock.Elapsed, wave.LongLength, info.SampleRate, info.Channels, info.BitsPerSample);
    }

    /// <summary>
    /// The normalised text cut at the end of each sentence (。！？ and their narrow forms), the closing brackets and quotes
    /// that follow kept with it; a sentence longer than <see cref="MaxSegmentLength"/> cut again where it pauses.
    /// </summary>
    private static List<string> Segments(string normalized)
    {
        ArgumentNullException.ThrowIfNull(normalized);
        var segments = new List<string>();
        var start = 0;
        for (var index = 0; index < normalized.Length; index++)
        {
            if (normalized[index] is not ('\u3002' or '\uFF01' or '\uFF1F' or '!' or '?') && index < normalized.Length - 1)
                continue;
            while (index + 1 < normalized.Length && normalized[index + 1] is '\u300D' or '\u300F' or '\uFF09' or ')' or '"' or '\u201D' or '\u3002' or '\uFF01' or '\uFF1F')
                index++;
            var sentence = normalized[start..(index + 1)].Trim();
            start = index + 1;
            if (sentence.Length > 0)
                segments.AddRange(TextNormalizer.SplitForSynthesis(sentence, MaxSegmentLength));
        }
        return segments;
    }

    private TimeSpan WarmIdle => options.WarmIdle ?? DefaultWarmIdle;

    private int Threads => options.Threads > 0 ? options.Threads : Math.Clamp(Environment.ProcessorCount / 2, 2, 8);

    private async Task<List<byte[]>> ReadAsync(IReadOnlyList<string> segments, uint style, double pace, CancellationToken cancellationToken)
    {
        await gate.WaitAsync(cancellationToken);
        try
        {
            ObjectDisposedException.ThrowIf(Volatile.Read(ref disposed) != 0, this);
            idle.Change(Timeout.InfiniteTimeSpan, Timeout.InfiniteTimeSpan);
            var ready = await Loaded().WaitAsync(cancellationToken);
            var waves = new List<byte[]>(segments.Count);
            foreach (var segment in segments)
            {
                cancellationToken.ThrowIfCancellationRequested();
                // Off the thread of the caller; a segment begun is read to its end.
                waves.Add(await Task.Run(() => ready.Session.Read(segment, style, pace), CancellationToken.None));
            }
            return waves;
        }
        finally
        {
            Rest();
            gate.Release();
        }
    }

    /// <summary>The voice loaded, else its loading, started now if none runs: off the thread of the caller, never cut by it.</summary>
    private Task<LoadedVoice> Loaded()
    {
        if (loading is { IsFaulted: true } or { IsCanceled: true })
            loading = null;
        return loading ??= Task.Run(Load, CancellationToken.None);
    }

    private LoadedVoice Load()
    {
        var voice = store.Open(VoicevoxNemoFiles.PackFolder, whole: true);
        try
        {
            // The libraries of Visual C++ are held while Windows loads them; once loaded, their files stay mapped.
            using (var runtime = runtimeStore?.OpenLibraries(VoicevoxNemoFiles.RuntimeLibrariesEngine, whole: true))
                library.Load(runtime?.Paths ?? [], voice.EnginePath, RuntimePath(voice));
            var dictionary = Path.GetDirectoryName(voice.PathOf(VoicevoxNemoFiles.DictionaryRole)) ?? throw new VoicePackMissingFileException(VoicevoxNemoFiles.PackFolder, VoicevoxNemoFiles.DictionaryRole);
            return new LoadedVoice(voice, library.Open(dictionary, voice.PathOf(VoiceFileRoles.Model), Threads));
        }
        catch
        {
            voice.Dispose();
            throw;
        }
    }

    /// <summary>After a reading: the voice given back at once with a time of zero, else after its time; a loading that still runs is waited for.</summary>
    private void Rest()
    {
        if (Volatile.Read(ref disposed) != 0)
            return;
        if (WarmIdle == TimeSpan.Zero && loading is not { IsCompleted: false })
            Release();
        else
            idle.Change(WarmIdle == TimeSpan.Zero ? TimeSpan.FromSeconds(1) : WarmIdle, Timeout.InfiniteTimeSpan);
    }

    private void Release()
    {
        var done = loading;
        if (done is null || !done.IsCompleted)
            return;
        loading = null;
        if (done.IsCompletedSuccessfully)
            done.Result.Dispose();
    }

    /// <summary>What read nothing for its time is given back; a reading in progress, or a loading, keeps it.</summary>
    private async Task StopIdleAsync()
    {
        try
        {
            if (Volatile.Read(ref disposed) != 0 || !await gate.WaitAsync(TimeSpan.Zero))
                return;
            try
            {
                if (loading is { IsCompleted: false })
                    idle.Change(WarmIdle == TimeSpan.Zero ? TimeSpan.FromSeconds(1) : WarmIdle, Timeout.InfiniteTimeSpan);
                else
                    Release();
            }
            finally
            {
                gate.Release();
            }
        }
        catch (ObjectDisposedException)
        {
            // The synthesizer was disposed of meanwhile: it gave the voice back itself.
        }
    }

    /// <summary>Waits for the reading and the loading in progress, gives the voice back; the timer is disposed of last.</summary>
    public async ValueTask DisposeAsync()
    {
        if (Interlocked.Exchange(ref disposed, 1) != 0)
            return;
        await gate.WaitAsync();
        try
        {
            if (loading is { } pending)
            {
                loading = null;
                try
                {
                    (await pending).Dispose();
                }
                catch (Exception failure) when (failure is VoicePackException or VoiceSynthesisException or SystemException)
                {
                    // A loading that failed holds nothing.
                }
            }
        }
        finally
        {
            gate.Release();
        }
        await idle.DisposeAsync();
    }
}
