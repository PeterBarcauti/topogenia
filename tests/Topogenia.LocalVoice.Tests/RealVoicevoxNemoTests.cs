// RealVoicevoxNemoTests.cs
// Real synthesis by the real library of VOICEVOX and the real pack VOICEVOX Nemo, run only when VOICEVOX_NEMO_FILES names the folder that holds them: the official table passed, each voice at three paces, a long text read in segments, a reading given up, the voice given back after its time and loaded again; the times of the loading and of each sentence, and the memory, written to the output; two short WAV files kept where VOICEVOX_NEMO_PROOFS says; with VOICEVOX_NEMO_ENGINES, the libraries of Visual C++ of the folder of the engines loaded before the library, in their order, and none from the system; a real Japanese sentence of 400 characters read from cold within the bound the host gives the voices of the video.

using System.Diagnostics;

namespace Topogenia.LocalVoice.Tests;

/// <summary>
/// The folder named by the variable is laid out as the product would place it: `voicevox` (the two files of the
/// library) and `packs/ja-nemo` (the model and the dictionary). The files are read where they stand; nothing is written
/// beside them: each test tells it. The library stays loaded in the process of the tests once a test loaded it, so that
/// the time of its loading is told by the first test that loads it.
/// </summary>
public sealed class RealVoicevoxNemoTests(ITestOutputHelper output)
{
    public const string Variable = "VOICEVOX_NEMO_FILES";

    /// <summary>A folder outside the sources where the two short proofs are written, none written without it.</summary>
    public const string ProofsVariable = "VOICEVOX_NEMO_PROOFS";

    private const string Sentence = "工程の手順を確認してから、次の作業に進みます。";

    private static CancellationToken Token => TestContext.Current.CancellationToken;

    private static string Root()
    {
        var root = Environment.GetEnvironmentVariable(Variable);
        Assert.SkipWhen(string.IsNullOrWhiteSpace(root) || !Directory.Exists(root), $"{Variable} names no folder of the library and of the pack.");
        return root!;
    }

    /// <summary>
    /// The folder of the engines of the product, which holds the four libraries of Visual C++ of the table (the folder
    /// given to the build, never the sources: no library of a third party is kept in git); none named, nothing is loaded
    /// before the library of VOICEVOX, which a computer with Visual C++ installed allows.
    /// </summary>
    public const string EnginesVariable = "VOICEVOX_NEMO_ENGINES";

    private static string? RuntimeFolder() => Environment.GetEnvironmentVariable(EnginesVariable) is { Length: > 0 } engines && Directory.Exists(engines) ? engines : null;

    private static VoicevoxNemoOptions Options(string root, TimeSpan? idle = null) =>
        new(new VoiceLocations(Path.Combine(root, "voicevox"), [Path.Combine(root, "packs")], Path.Combine(Path.GetTempPath(), "voicevox-nemo-real")), idle,
            RuntimeFolder: RuntimeFolder());

    /// <summary>The full paths of the modules of the process, in the order Windows lists them.</summary>
    private static List<string> Modules()
    {
        using var process = Process.GetCurrentProcess();
        return [.. process.Modules.Cast<ProcessModule>().Select(module => module.FileName)];
    }

    /// <summary>
    /// The guard of the loading (study of the integration, 5.2): the four libraries of Visual C++ are loaded from the
    /// folder of the engines, in their order, then the ONNX Runtime, then the core, and the library loads without any
    /// copy of them taken from the folder of the system or from the path. Told only by a process where nothing loaded the
    /// library before: run alone (`-method`), the order and the paths of the modules written to the output.
    /// </summary>
    [Fact]
    public async Task The_libraries_of_Visual_Cpp_are_loaded_from_the_folder_of_the_engines_before_the_library_and_none_from_the_system()
    {
        var root = Root();
        var runtime = RuntimeFolder();
        Assert.SkipWhen(runtime is null, $"{EnginesVariable} names no folder of the engines.");
        var before = Modules();
        Assert.SkipWhen(before.Any(module => Path.GetFileName(module).Equals("voicevox_core.dll", StringComparison.OrdinalIgnoreCase)),
            "The library of VOICEVOX is already loaded in this process: run this test alone.");
        var names = VoiceFileTable.PiperPlusLibraryNames;
        bool OfVisualCpp(string module) => names.Contains(Path.GetFileName(module), StringComparer.OrdinalIgnoreCase);
        output.WriteLine($"before: {string.Join(", ", before.Where(OfVisualCpp).DefaultIfEmpty("no library of Visual C++ loaded"))}.");
        output.WriteLine($"PATH: {Environment.GetEnvironmentVariable("PATH")}");
        await using var voice = new VoicevoxNemoSynthesizer(Options(root));

        Assert.Equal(2, voice.AvailableVoices(null).Count);

        var loaded = Modules().Except(before, StringComparer.OrdinalIgnoreCase).ToList();
        foreach (var module in loaded.Where(module => OfVisualCpp(module) || Path.GetFileName(module).StartsWith("voicevox", StringComparison.OrdinalIgnoreCase)))
            output.WriteLine($"loaded: {module}");
        var fromEngines = names.Select(name => Path.Combine(runtime!, name)).ToList();
        Assert.All(fromEngines, path => Assert.Contains(path, loaded, StringComparer.OrdinalIgnoreCase));
        Assert.Empty(loaded.Where(OfVisualCpp).Except(fromEngines, StringComparer.OrdinalIgnoreCase));
        Assert.DoesNotContain(before, OfVisualCpp);
        var library = Path.Combine(root, "voicevox").Replace('/', Path.DirectorySeparatorChar);
        var order = fromEngines.Append(Path.Combine(library, "voicevox_onnxruntime.dll")).Append(Path.Combine(library, "voicevox_core.dll"))
            .Select(path => loaded.FindIndex(module => module.Equals(path, StringComparison.OrdinalIgnoreCase))).ToList();
        Assert.DoesNotContain(-1, order);
        Assert.Equal(order.Order(), order);
    }

    /// <summary>The private memory of the process, in MB, after a collection of the managed memory.</summary>
    private static long Memory()
    {
        GC.Collect();
        GC.WaitForPendingFinalizers();
        using var process = Process.GetCurrentProcess();
        return process.PrivateMemorySize64 / (1024 * 1024);
    }

    /// <summary>
    /// A wave read by the library: canonical PCM of 16 bits, mono, 24 kHz, of the length told, with sound in it (an RMS
    /// level above -40 dBFS) and no clipping all along; its level and its peak written to the output.
    /// </summary>
    private double Checked(byte[] wave, SynthesisResult result)
    {
        var info = WavUtils.ParseHeader(wave);
        Assert.Equal((24_000, 1, 16), (info.SampleRate, info.Channels, info.BitsPerSample));
        Assert.Equal(wave.LongLength, result.ByteCount);
        Assert.Equal(wave.Length - WavUtils.HeaderSize, info.DataLength);
        var rms = WavUtils.ComputeRms16(wave);
        var samples = wave.AsSpan(WavUtils.HeaderSize);
        var (clipped, peak) = (0, 0);
        for (var at = 0; at + 1 < samples.Length; at += 2)
        {
            var sample = Math.Abs((int)BitConverter.ToInt16(samples[at..(at + 2)]));
            peak = Math.Max(peak, sample);
            if (sample >= short.MaxValue)
                clipped++;
        }
        output.WriteLine($"  wave: {result.AudioDurationSeconds:F2} s, RMS {20 * Math.Log10(rms):F1} dBFS, peak {20 * Math.Log10(peak / 32768d):F1} dBFS, {clipped} samples clipped.");
        Assert.True(rms > 0.01, "the wave is nearly silent");
        Assert.True(clipped < samples.Length / 2 / 1000, $"{clipped} samples clipped");
        return result.AudioDurationSeconds;
    }

    [Fact]
    public async Task The_real_pack_passes_the_official_table_and_each_voice_reads_a_sentence()
    {
        var root = Root();
        var listing = VoiceFolder.Listing(root);
        await using var voice = new VoicevoxNemoSynthesizer(Options(root));
        List<string> refusals = [];

        var offered = voice.AvailableVoices((pack, reason) => refusals.Add($"{pack}: {reason}"));

        Assert.Empty(refusals);
        Assert.Equal(VoicevoxNemoFiles.Voices.Select(one => one.Name), offered.Select(one => one.VoiceName));
        var proofs = Environment.GetEnvironmentVariable(ProofsVariable);
        foreach (var name in VoicevoxNemoFiles.Voices.Select(one => one.Name))
        {
            using var wave = new MemoryStream();
            var clock = Stopwatch.StartNew();
            var result = await voice.SynthesizeAsync(Sentence, name, 1, wave, Token);
            output.WriteLine($"{name}: {clock.Elapsed.TotalSeconds:F1} s for {result.AudioDurationSeconds:F1} s of sound, {result.SampleRate} Hz.");
            Assert.InRange(Checked(wave.ToArray(), result), 1, 15);
            if (!string.IsNullOrWhiteSpace(proofs))
            {
                Directory.CreateDirectory(proofs);
                await File.WriteAllBytesAsync(Path.Combine(proofs, $"nemo-{VoicevoxNemoFiles.Voices.First(one => one.Name == name).Style}.wav"), wave.ToArray(), Token);
            }
        }
        Assert.Equal(listing, VoiceFolder.Listing(root));
    }

    /// <summary>
    /// A real Japanese sentence of more than 400 characters, one sentence with no full stop, of the kind a step of a
    /// procedure gives.
    /// </summary>
    private const string LongSentence = "この手順書では、受け入れた部品を検査室に運び、外観と寸法を確認したうえで、図面の公差に合わない部品を不適合品の棚に分けて置き、記録用紙に品番と数量と担当者の名前を書き込み、班長が内容を確かめて押印したあと、合格した部品だけを組み立て工程の一時保管場所へ移し、移した時刻と台車の番号を工程管理表に記入し、組み立て班がその表を見て必要な数だけを取り出せるようにし、取り出した部品の数と残りの数が毎日の終わりに一致しているかを品質保証の担当者が照合して、差があった場合には原因を調べ、再発を防ぐための対策を翌朝の打ち合わせで全員に伝え、対策が守られているかを一週間後に班長と品質保証の担当者が現場で確かめ、確かめた結果を工程管理表の備考欄に書き残し、同じ不適合が三回続いたときには部品の仕入れ先にも連絡して、検査の基準と梱包の方法を見直してもらうことを、新しく配属された作業者にも分かるように順を追って説明します。";

    /// <summary>
    /// The bound the host gives a text read by a voice of the video alone (`SpeechGate.BoundFor(characters, video: true)`
    /// of the host, which this project does not reference: the same rule, its figures checked by the tests of the host):
    /// 45 seconds, 700 milliseconds more for each character, ten minutes at most.
    /// </summary>
    private static TimeSpan VideoBound(int characters) => TimeSpan.FromMilliseconds(Math.Min(600_000, 45_000 + (700 * characters)));

    /// <summary>
    /// The sentence of 400 characters read from cold (the dictionary and the model loaded by this reading, the library
    /// too when the test runs alone) at the slowest pace of the export, within the bound of the host: the time, the
    /// sound and the share of the bound used written to the output.
    /// </summary>
    [Fact]
    public async Task A_real_sentence_of_400_characters_is_read_from_cold_within_the_bound_of_the_voices_of_the_video()
    {
        var root = Root();
        Assert.True(LongSentence.Length >= 400, LongSentence.Length.ToString(System.Globalization.CultureInfo.InvariantCulture));
        await using var voice = new VoicevoxNemoSynthesizer(Options(root));
        using var wave = new MemoryStream();

        var clock = Stopwatch.StartNew();
        var result = await voice.SynthesizeAsync(LongSentence, "女声1", 0.75, wave, Token);
        var elapsed = clock.Elapsed;

        var seconds = Checked(wave.ToArray(), result);
        var bound = VideoBound(LongSentence.Length);
        output.WriteLine($"sentence of {LongSentence.Length} characters at the pace 0.75, from cold: {elapsed.TotalSeconds:F1} s for {seconds:F1} s of sound; bound of the host {bound.TotalSeconds:F0} s ({elapsed / bound:P0} used); memory {Memory()} MB.");
        Assert.True(elapsed < bound, $"{elapsed} is beyond the bound {bound}");
        Assert.InRange(seconds, 40, 240);
    }

    [Fact]
    public async Task The_real_voice_reads_at_three_paces_a_long_text_in_segments_stops_when_given_up_and_is_given_back_after_its_time()
    {
        var root = Root();
        var listing = VoiceFolder.Listing(root);
        var idle = TimeSpan.FromSeconds(4);
        var start = Memory();
        await using var voice = new VoicevoxNemoSynthesizer(Options(root, idle));

        // The library: loaded once for the process (already there when the other test ran first).
        var clock = Stopwatch.StartNew();
        Assert.Equal(2, voice.AvailableVoices(null).Count);
        output.WriteLine($"library looked at and loaded: {clock.Elapsed.TotalSeconds:F1} s; memory {start} MB -> {Memory()} MB.");

        // Each voice at three paces: the first sentence loads the dictionary and the model; a slower pace gives a longer sound.
        foreach (var name in VoicevoxNemoFiles.Voices.Select(one => one.Name))
        {
            var lengths = new List<double>();
            foreach (var pace in new[] { 0.75, 1, 1.5 })
            {
                using var wave = new MemoryStream();
                clock.Restart();
                var result = await voice.SynthesizeAsync(Sentence, name, pace, wave, Token);
                lengths.Add(Checked(wave.ToArray(), result));
                output.WriteLine($"{name} at {pace:F2}: {clock.Elapsed.TotalSeconds:F2} s for {result.AudioDurationSeconds:F2} s of sound; memory {Memory()} MB.");
            }
            Assert.True(lengths[0] > lengths[1] * 1.15 && lengths[1] > lengths[2] * 1.2, $"{name}: {string.Join(", ", lengths)}");
        }
        var loaded = Memory();

        // A long text: read in segments, joined into one wave longer than the sentence twelve times over less the silences.
        var text = string.Concat(Enumerable.Repeat(Sentence, 12));
        using (var wave = new MemoryStream())
        {
            clock.Restart();
            var result = await voice.SynthesizeAsync(text, "女声1", 1, wave, Token);
            var seconds = Checked(wave.ToArray(), result);
            output.WriteLine($"long text of {text.Length} characters: {clock.Elapsed.TotalSeconds:F1} s for {seconds:F1} s of sound.");
            Assert.InRange(seconds, 30, 90);
        }

        // Given up: the reading stops at the end of the segment in progress, the next one reads.
        using (var cancel = CancellationTokenSource.CreateLinkedTokenSource(Token))
        using (var wave = new MemoryStream())
        {
            cancel.CancelAfter(TimeSpan.FromSeconds(1.5));
            clock.Restart();
            await Assert.ThrowsAnyAsync<OperationCanceledException>(() => voice.SynthesizeAsync(text, "男声2", 1, wave, cancel.Token));
            output.WriteLine($"given up after 1.5 s: stopped at {clock.Elapsed.TotalSeconds:F1} s.");
            Assert.True(clock.Elapsed < TimeSpan.FromSeconds(8), "the reading did not stop at the end of its sentence");
            Assert.Equal(0, wave.Length);
        }
        using (var wave = new MemoryStream())
        {
            var result = await voice.SynthesizeAsync(Sentence, "男声2", 1, wave, Token);
            Assert.InRange(Checked(wave.ToArray(), result), 1, 15);
        }

        // Given back after its time: the dictionary and the model are no longer held, then loaded again for the next sentence.
        await Task.Delay(idle + TimeSpan.FromSeconds(3), Token);
        var dictionary = Path.Combine(root, "packs", VoicevoxNemoFiles.PackFolder, "dict", "open_jtalk_dic_utf_8-1.11", "sys.dic");
        using (new FileStream(dictionary, FileMode.Open, FileAccess.Read, FileShare.None))
        {
        }
        var released = Memory();
        output.WriteLine($"given back after {idle.TotalSeconds:F0} s without reading: memory {loaded} MB -> {released} MB.");
        using (var wave = new MemoryStream())
        {
            clock.Restart();
            var result = await voice.SynthesizeAsync(Sentence, "女声1", 1, wave, Token);
            output.WriteLine($"loaded again and read: {clock.Elapsed.TotalSeconds:F1} s for {Checked(wave.ToArray(), result):F1} s of sound.");
        }
        Assert.Equal(listing, VoiceFolder.Listing(root));
    }
}
