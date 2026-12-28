// LocalVoiceSynthesizer.cs
// The local voice of the three languages: the voices whose files pass the check, and a text normalised, cut into segments, read by the engine of its language and joined into one WAV file.

using System.Diagnostics;
using System.Globalization;

namespace Topogenia.LocalVoice;

/// <summary>
/// What the caller decides: where the files are, whether the model of Pocket TTS is loaded on 8 bits (a computer short
/// of memory: about 390 MB in place of 840), how long an engine stays loaded and its files held without reading (none
/// at all with a time of zero: every reading then starts from the check), the length of a segment, and readings in
/// katakana of Latin words that the Japanese rules do not know.
/// </summary>
public sealed record LocalVoiceOptions(VoiceLocations Locations, bool PocketQuantizeInt8 = false, TimeSpan? WarmIdle = null, int MaxSegmentLength = 420,
    IReadOnlyDictionary<string, string>? JapaneseWords = null);

/// <summary>
/// Before a voice is offered its engine and its pack are checked against the table (<see cref="VoiceStore"/>); before an
/// engine is started, and before a file is given to it, every file concerned is read whole again, then held open until
/// the engine has no more use of it, so that what was digested is what the engine reads. The engine of piper-plus runs
/// once for a text, all its segments in one run, on the copy of <see cref="PiperWorkCopy"/>; its executable, its
/// libraries and that copy stay held between two sentences. The engine of Pocket TTS stays loaded between two
/// sentences, one at a time: reading another language stops the one that runs before the other starts, and a reading
/// that fails or is given up once a segment was asked stops it, so that the next reading starts a new one and never
/// waits behind a sentence nobody listens to. What read nothing for <see cref="LocalVoiceOptions.WarmIdle"/> is
/// stopped and released. One reading at a time for each engine. The pace is applied by piper-plus; Pocket TTS has no
/// setting for it: its sound is stretched in time, its pitch kept, within the bounds of <see cref="WavTimeStretch"/>.
/// </summary>
public sealed class LocalVoiceSynthesizer : ILocalVoiceSynthesizer
{
    public const double RateMin = 0.5;

    public const double RateMax = 2;

    /// <summary>The silence between two segments of one text at the normal pace; the pace divides it.</summary>
    private const int SegmentSilenceMs = 180;

    private static readonly TimeSpan DefaultWarmIdle = TimeSpan.FromMinutes(10);

    /// <summary>The first start of an engine may wait for the scan of an antivirus.</summary>
    private static readonly TimeSpan ProbeBound = TimeSpan.FromSeconds(20);

    /// <summary>An engine that did not start is asked again after this, not at each look at the voices.</summary>
    private static readonly TimeSpan ProbeAgain = TimeSpan.FromMinutes(1);

    private readonly LocalVoiceOptions options;
    private readonly VoiceStore store;
    private readonly IEngineProcesses processes;
    private readonly EngineTemp temp;
    private readonly PiperPlusEngine piper;
    private readonly SemaphoreSlim piperGate = new(1, 1);
    private readonly SemaphoreSlim pocketGate = new(1, 1);
    private readonly Timer idle;
    private readonly Lock probes = new();
    private readonly Dictionary<VoiceEngineKind, (VoiceEngineStart Probe, long At)> probed = [];
    private PocketTtsServer? pocket;
    private PiperSession? session;
    private int disposed;

    /// <summary>The engine of piper-plus ready to run: its executable and its pack checked and held, and its work copy.</summary>
    private sealed record PiperSession(VerifiedVoice Voice, PiperWorkCopy Copy) : IDisposable
    {
        public void Dispose()
        {
            Copy.Dispose();
            Voice.Dispose();
        }
    }

    public LocalVoiceSynthesizer(LocalVoiceOptions options, VoiceFileTable? table = null, IEngineProcesses? processes = null)
    {
        ArgumentNullException.ThrowIfNull(options);
        ArgumentNullException.ThrowIfNull(options.Locations);
        this.options = options;
        // Every engine works with TEMP and TMP in the folder of the account (`voice-cache`), never in the temporary
        // folder of the account: what an engine writes there goes with the data of the product.
        temp = new EngineTemp(options.Locations.WorkFolder);
        this.processes = temp.Around(processes ?? new WindowsEngineProcesses());
        store = new VoiceStore(table ?? VoiceFileTable.Official, options.Locations);
        piper = new PiperPlusEngine(this.processes);
        idle = new Timer(state => _ = StopIdleAsync(), null, Timeout.InfiniteTimeSpan, Timeout.InfiniteTimeSpan);
    }

    /// <summary>How many files were read whole to be digested since the start.</summary>
    public int DigestsComputed => store.Digests.Computed;

    public IReadOnlyList<LocalVoice> AvailableVoices() => AvailableVoices(null);

    /// <summary>
    /// The same list, and why a voice is not offered, told to <paramref name="refused"/> (the language, the reason in a
    /// few words, never a text read nor a path): what the journal of the host writes, so that a silence can be explained.
    /// </summary>
    public IReadOnlyList<LocalVoice> AvailableVoices(Action<string, string>? refused) => AvailableVoices(refused, null);

    /// <summary>
    /// The same list; each start of an engine made to know whether it runs is told to <paramref name="started"/>, with
    /// its exit code and its time: once for an engine that starts, again after a while for one that does not.
    /// </summary>
    public IReadOnlyList<LocalVoice> AvailableVoices(Action<string, string>? refused, Action<VoiceEngineStart>? started)
    {
        ObjectDisposedException.ThrowIf(Volatile.Read(ref disposed) != 0, this);
        var voices = new List<LocalVoice>();
        foreach (var pack in store.Table.Packs)
        {
            try
            {
                // A list starts nothing: a digest remembered may answer. The first start of an engine reads its files whole.
                using (store.Open(pack.Language, whole: false))
                {
                }
                var probe = Probe(pack, started);
                if (probe.ExitCode == 0)
                    voices.Add(new LocalVoice(pack.Language, pack.Engine, pack.VoiceName));
                else
                    refused?.Invoke(pack.Language, $"the engine did not start ({Told(probe)})");
            }
            catch (Exception failure) when (failure is VoicePackException or IOException or UnauthorizedAccessException)
            {
                // A pack or an engine that fails its check is a voice that is not offered.
                // A language without its pack is the ordinary case, no refusal to tell.
                if (!(failure is VoicePackMissingFileException missing && missing.File == pack.Language))
                    refused?.Invoke(pack.Language, ReasonOf(failure));
            }
        }
        return voices;
    }

    /// <summary>
    /// Why a pack or an engine failed its check, as a journal writes it: no path and no text. A file of the table is
    /// told by the name the table gives it; a file the table does not know by its extension only, its name being
    /// someone's; a failure of the system by its type only, its message being able to hold a path of the account.
    /// </summary>
    private static string ReasonOf(Exception failure) => failure switch
    {
        VoicePackMissingFileException missing => $"an official file is missing ({missing.File}{Among(missing)})",
        VoicePackIntegrityException changed => $"a file is not the official one ({changed.File}{Among(changed)})",
        VoicePackUnknownFileException unknown => $"a file that is not official stands there ({KindOf(unknown.File)}{Among(unknown)})",
        _ => $"its files could not be read ({failure.GetType().Name})",
    };

    private static string Among(VoicePackException refusal) => refusal.Subject == VoicePackException.EnginesSubject ? ", among the engines" : ", in the pack";

    /// <summary>The extension of a file that is not official, when it is a short one of letters and digits; nothing else of its name.</summary>
    private static string KindOf(string file)
    {
        var extension = Path.GetExtension(file);
        return extension.Length is > 1 and <= 9 && extension.Skip(1).All(char.IsAsciiLetterOrDigit) ? "extension " + extension.ToLowerInvariant() : "a folder, a link or a file of another kind";
    }

    /// <summary>The exit code and the time of a start, as a journal writes them: no path, no text.</summary>
    private static string Told(VoiceEngineStart probe) => string.Create(CultureInfo.InvariantCulture,
        $"exit code {(probe.ExitCode is { } code ? code.ToString(CultureInfo.InvariantCulture) : "none")}{(probe.Failure is null ? string.Empty : ", " + probe.Failure)}, {probe.Elapsed.TotalMilliseconds:0} ms");

    /// <summary>
    /// Whether the checked engine starts on this computer: asked its version once, its files read whole and held for
    /// that start. An executable that Windows refuses to run (a policy of the company, a library of the system that is
    /// missing) is an engine that reads nothing. The start itself is told to <paramref name="told"/>, never the answer
    /// remembered from an earlier one.
    /// </summary>
    private VoiceEngineStart Probe(VoicePackEntry pack, Action<VoiceEngineStart>? told)
    {
        lock (probes)
        {
            if (probed.TryGetValue(pack.Engine, out var known) && (known.Probe.ExitCode == 0 || Stopwatch.GetElapsedTime(known.At) < ProbeAgain))
                return known.Probe;
            using var voice = store.Open(pack.Language, whole: true);
            int? exitCode = null;
            string? failure = null;
            var clock = Stopwatch.StartNew();
            try
            {
                using var bound = new CancellationTokenSource(ProbeBound);
                var offline = pack.Engine == VoiceEngineKind.PiperPlus ? PiperPlusEngine.Offline : PocketTtsServer.Offline;
                var command = new EngineCommand(voice.EnginePath, ["--version"], offline, voice.EnginesFolder);
                exitCode = Task.Run(() => processes.RunAsync(command, bound.Token)).GetAwaiter().GetResult().ExitCode;
            }
            catch (SystemException stopped)
            {
                // It did not start, or did not answer: no voice by this engine for now.
                failure = stopped.GetType().Name;
            }
            var probe = new VoiceEngineStart(pack.Language, pack.Engine, exitCode, clock.Elapsed, failure);
            probed[pack.Engine] = (probe, Stopwatch.GetTimestamp());
            told?.Invoke(probe);
            return probe;
        }
    }

    public async Task<SynthesisResult> SynthesizeAsync(string text, string language, double rate, Stream destination, CancellationToken cancellationToken)
    {
        ObjectDisposedException.ThrowIf(Volatile.Read(ref disposed) != 0, this);
        ArgumentNullException.ThrowIfNull(destination);
        if (!double.IsFinite(rate) || rate <= 0)
            throw new ArgumentOutOfRangeException(nameof(rate));
        var code = VoiceLanguages.Normalize(language);
        var pack = store.Table.Pack(code) ?? throw new VoicePackMissingFileException(code, code);
        var segments = TextNormalizer.SplitForSynthesis(TextNormalizer.Normalize(text, code, options.JapaneseWords), options.MaxSegmentLength);
        if (segments.Count == 0)
            throw new ArgumentException("The text holds nothing to say.", nameof(text));
        var clock = Stopwatch.StartNew();
        var pace = Math.Clamp(rate, RateMin, RateMax);
        var (waves, applied) = pack.Engine == VoiceEngineKind.PiperPlus
            ? (await ReadByPiperAsync(code, segments, pace, cancellationToken), pace)
            : WavTimeStretch.Paced(await ReadByPocketAsync(code, segments, cancellationToken), rate);
        var wave = WavUtils.ConcatenateWavs(waves, (int)Math.Round(SegmentSilenceMs / applied), out var info);
        await destination.WriteAsync(wave, cancellationToken);
        await destination.FlushAsync(cancellationToken);
        return new SynthesisResult(code, pack.Engine, applied, clock.Elapsed, wave.LongLength, info.SampleRate, info.Channels, info.BitsPerSample);
    }

    private TimeSpan WarmIdle => options.WarmIdle ?? DefaultWarmIdle;

    private async Task<List<byte[]>> ReadByPiperAsync(string language, IReadOnlyList<string> segments, double rate, CancellationToken cancellationToken)
    {
        await piperGate.WaitAsync(cancellationToken);
        try
        {
            ObjectDisposedException.ThrowIf(Volatile.Read(ref disposed) != 0, this);
            idle.Change(Timeout.InfiniteTimeSpan, Timeout.InfiniteTimeSpan);
            // Off the thread of the caller: the first sentence reads the engine and the model whole and copies the model.
            var ready = await Task.Run(() => Ready(language), CancellationToken.None);
            cancellationToken.ThrowIfCancellationRequested();
            try
            {
                return await piper.SynthesizeAsync(ready.Voice, ready.Copy, segments, rate, cancellationToken);
            }
            catch (VoicePackException)
            {
                // The work folder holds what this process did not put there: it is given up, the next reading makes another.
                Release();
                throw;
            }
        }
        finally
        {
            if (WarmIdle == TimeSpan.Zero)
                Release();
            else if (Volatile.Read(ref disposed) == 0)
                idle.Change(WarmIdle, Timeout.InfiniteTimeSpan);
            piperGate.Release();
        }
    }

    /// <summary>The session of piper-plus for <paramref name="language"/>: the one held, else a new one, its files read whole.</summary>
    private PiperSession Ready(string language)
    {
        if (session is { } held && held.Voice.Pack.Language == language)
            return held;
        Release();
        var voice = store.Open(language, whole: true);
        try
        {
            return session = new PiperSession(voice, PiperWorkCopy.Create(store.WorkFolder, voice, store.Digests));
        }
        catch
        {
            voice.Dispose();
            throw;
        }
    }

    private void Release()
    {
        if (session is { } held)
        {
            session = null;
            held.Dispose();
        }
    }

    private async Task<List<byte[]>> ReadByPocketAsync(string language, IReadOnlyList<string> segments, CancellationToken cancellationToken)
    {
        await pocketGate.WaitAsync(cancellationToken);
        try
        {
            ObjectDisposedException.ThrowIf(Volatile.Read(ref disposed) != 0, this);
            idle.Change(Timeout.InfiniteTimeSpan, Timeout.InfiniteTimeSpan);
            var server = await LoadedAsync(language, cancellationToken);
            var waves = new List<byte[]>(segments.Count);
            try
            {
                foreach (var segment in segments)
                    waves.Add(await server.SynthesizeAsync(segment, cancellationToken));
            }
            catch
            {
                // A segment was asked and did not come back whole: the engine may be stuck, or still compute a sentence
                // that nobody waits for. It is stopped here, before the gate opens; the next reading starts another.
                await StopPocketAsync();
                throw;
            }
            return waves;
        }
        finally
        {
            if (WarmIdle == TimeSpan.Zero)
                await StopPocketAsync();
            else if (Volatile.Read(ref disposed) == 0)
                idle.Change(WarmIdle, Timeout.InfiniteTimeSpan);
            pocketGate.Release();
        }
    }

    /// <summary>The engine of Pocket TTS loaded for <paramref name="language"/>: the one that runs, else a new one once the other is stopped.</summary>
    private async Task<PocketTtsServer> LoadedAsync(string language, CancellationToken cancellationToken)
    {
        if (pocket is { HasExited: false } running && running.Language == language)
            return running;
        await StopPocketAsync();
        // The files read whole, then the start while they are held: the engine loads what was checked.
        using var voice = await Task.Run(() => store.Open(language, whole: true), CancellationToken.None);
        // The temporary folder held while the configuration is written and the engine starts; the engine then holds it.
        using var lease = temp.Take();
        return pocket = await PocketTtsServer.StartAsync(processes, voice, options.PocketQuantizeInt8, lease.Folder, cancellationToken);
    }

    private async Task StopPocketAsync()
    {
        if (pocket is { } running)
        {
            pocket = null;
            await running.DisposeAsync();
        }
    }

    /// <summary>What read nothing for the time of the options is stopped and released; a reading in progress keeps its engine.</summary>
    private async Task StopIdleAsync()
    {
        try
        {
            if (Volatile.Read(ref disposed) == 0 && await pocketGate.WaitAsync(TimeSpan.Zero))
            {
                try
                {
                    await StopPocketAsync();
                }
                finally
                {
                    pocketGate.Release();
                }
            }
            if (Volatile.Read(ref disposed) == 0 && await piperGate.WaitAsync(TimeSpan.Zero))
            {
                try
                {
                    Release();
                }
                finally
                {
                    piperGate.Release();
                }
            }
        }
        catch (ObjectDisposedException)
        {
            // The synthesizer was disposed of meanwhile: its engines are stopped by it.
        }
    }

    /// <summary>Waits for the readings in progress, stops the engines, releases the files; the timer is disposed of last, once no reading can set it.</summary>
    public async ValueTask DisposeAsync()
    {
        if (Interlocked.Exchange(ref disposed, 1) != 0)
            return;
        await pocketGate.WaitAsync();
        try
        {
            await StopPocketAsync();
        }
        finally
        {
            pocketGate.Release();
        }
        await piperGate.WaitAsync();
        try
        {
            Release();
        }
        finally
        {
            piperGate.Release();
        }
        temp.Dispose();
        await idle.DisposeAsync();
    }
}
