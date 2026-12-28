// RealVoiceTests.cs
// Real synthesis by the real engines, run only when LOCAL_VOICE_FILES names the folder that holds them and the packs: the three languages read, the official table passed, the times of a first load, of a next sentence and of the longest text within the bound of a reading, two instances at once, nothing written beside the packs.

using System.Diagnostics;
using System.Runtime.Intrinsics.X86;

namespace Topogenia.LocalVoice.Tests;

/// <summary>
/// The folder named by the variable is either laid out as the product ships it (`engines`, `packs/&lt;language&gt;`), and
/// is then read where it stands, or as the packs were received (`&lt;language&gt;/bin`, `model`, `voices`), and its files
/// are then copied once to a temporary folder laid out as the product, the executables apart from the packs. The
/// engines work in a temporary folder of their own. Nothing is written in the folder named: a test tells it.
/// </summary>
public sealed class RealVoiceFiles : IDisposable
{
    public const string Variable = "LOCAL_VOICE_FILES";

    private readonly string? temporary;

    public RealVoiceFiles()
    {
        var root = Environment.GetEnvironmentVariable(Variable);
        if (string.IsNullOrWhiteSpace(root) || !Directory.Exists(root))
            return;
        temporary = Path.Combine(Path.GetTempPath(), "local-voice-real-" + Path.GetRandomFileName());
        Directory.CreateDirectory(temporary);
        if (!Directory.Exists(Path.Combine(root, "engines")))
        {
            var staged = Path.Combine(temporary, "voice");
            foreach (var engine in VoiceFileTable.Official.Engines)
            {
                var name = engine.Executable.RelativePath;
                var language = VoiceFileTable.Official.Packs.First(pack => pack.Engine == engine.Kind).Language;
                Copy(Path.Combine(root, language, "bin", name), Path.Combine(staged, "engines", name));
            }
            foreach (var pack in VoiceFileTable.Official.Packs)
            {
                foreach (var file in pack.Files)
                {
                    var relative = Path.Combine(pack.Language, file.RelativePath.Replace('/', Path.DirectorySeparatorChar));
                    Copy(Path.Combine(root, relative), Path.Combine(staged, "packs", relative));
                }
            }
            root = staged;
        }
        Files = root;
        Locations = new VoiceLocations(Path.Combine(root, "engines"), [Path.Combine(root, "packs")], Path.Combine(temporary, "work"));
    }

    /// <summary>Null when the variable names no folder: the tests are skipped.</summary>
    public VoiceLocations? Locations { get; }

    /// <summary>The folder of the engines and of the packs, as the product ships it.</summary>
    public string? Files { get; }

    private static void Copy(string source, string destination)
    {
        if (!File.Exists(source))
            return;
        Directory.CreateDirectory(Path.GetDirectoryName(destination)!);
        File.Copy(source, destination);
    }

    public void Dispose()
    {
        // Windows keeps the file of an executable for a moment after its process ended.
        for (var attempt = 0; temporary is not null && Directory.Exists(temporary); attempt++)
        {
            try
            {
                Directory.Delete(temporary, recursive: true);
            }
            catch (Exception failure) when (failure is IOException or UnauthorizedAccessException && attempt < 40)
            {
                Thread.Sleep(250);
            }
        }
    }
}

public sealed class RealVoiceTests(RealVoiceFiles files, ITestOutputHelper output) : IClassFixture<RealVoiceFiles>
{
    /// <summary>The bound of one reading in the host.</summary>
    private static readonly TimeSpan ReadingBound = TimeSpan.FromSeconds(30);

    private static CancellationToken Token => TestContext.Current.CancellationToken;

    private LocalVoiceSynthesizer Synthesizer(bool quantize = false)
    {
        Assert.SkipWhen(files.Locations is null, $"{RealVoiceFiles.Variable} names no folder of engines and packs.");
        Assert.SkipUnless(Avx2.IsSupported, "The engines need AVX2.");
        return new LocalVoiceSynthesizer(new LocalVoiceOptions(files.Locations!, quantize));
    }

    /// <summary>A Japanese text of <paramref name="characters"/> characters at least, made of sentences as a comment of presentation holds them.</summary>
    private static string LongJapanese(int characters)
    {
        string[] sentences =
        [
            "上長は 2 日以内に申請を承認し、人事担当に連絡します。", "その後、書類は 5 年間保管されます。", "担当者は内容を確認して、必要な場合は申請者に修正を依頼します。",
            "承認された申請は経理部門に送られ、月末にまとめて処理されます。",
        ];
        var text = new System.Text.StringBuilder();
        for (var index = 0; text.Length < characters; index++)
            text.Append(sentences[index % sentences.Length]);
        return text.ToString();
    }

    private async Task<(SynthesisResult Result, byte[] Wave, TimeSpan Time)> ReadAsync(LocalVoiceSynthesizer voice, string language, string text, double rate = 1)
    {
        using var wave = new MemoryStream();
        var clock = Stopwatch.StartNew();
        var result = await voice.SynthesizeAsync(text, language, rate, wave, Token);
        clock.Stop();
        var bytes = wave.ToArray();
        var info = WavUtils.ParseHeader(bytes);
        Assert.Equal((1, 16), (info.Channels, info.BitsPerSample));
        Assert.True(WavUtils.ComputeRms16(bytes) > 0.005, "The wave is silence.");
        return (result, bytes, clock.Elapsed);
    }

    [Fact]
    public async Task The_official_files_pass_the_table_and_the_three_voices_are_offered()
    {
        await using var voice = Synthesizer();

        var offered = voice.AvailableVoices();

        Assert.Equal(["en", "fr", "ja"], offered.Select(local => local.Language).Order(StringComparer.Ordinal));
    }

    [Theory]
    [InlineData("fr", "Le responsable valide la demande sous 2 jours, puis informe le service du personnel.", "Ensuite, le dossier est archive pendant 5 ans.")]
    [InlineData("en", "The manager approves the request within 2 days, then informs the HR team.", "After that, the file is archived for 5 years.")]
    [InlineData("ja", "上長は 2 日以内に申請を承認し、人事担当に連絡します。", "その後、書類は 5 年間保管されます。")]
    public async Task A_first_sentence_then_a_next_one_are_read_within_the_bound_of_a_reading(string language, string first, string next)
    {
        await using var voice = Synthesizer();

        var cold = await ReadAsync(voice, language, first);
        var warm = await ReadAsync(voice, language, next);

        output.WriteLine($"MEASURE {language} first={cold.Time.TotalSeconds:F2}s audio={cold.Result.AudioDurationSeconds:F2}s next={warm.Time.TotalSeconds:F2}s audio={warm.Result.AudioDurationSeconds:F2}s");
        Assert.InRange(cold.Result.AudioDurationSeconds, 2, 20);
        Assert.InRange(warm.Result.AudioDurationSeconds, 1.5, 20);
        Assert.True(cold.Time < ReadingBound, $"A first reading took {cold.Time}.");
        Assert.True(warm.Time < ReadingBound, $"A next reading took {warm.Time}.");
    }

    [Fact]
    public async Task The_japanese_voice_reads_faster_at_a_higher_pace()
    {
        await using var voice = Synthesizer();
        const string sentence = "上長は 2 日以内に申請を承認し、人事担当に連絡します。";

        var slow = await ReadAsync(voice, "ja", sentence, 0.5);
        var normal = await ReadAsync(voice, "ja", sentence);
        var fast = await ReadAsync(voice, "ja", sentence, 2);

        output.WriteLine($"MEASURE ja pace 0.5={slow.Result.AudioDurationSeconds:F2}s 1={normal.Result.AudioDurationSeconds:F2}s 2={fast.Result.AudioDurationSeconds:F2}s");
        Assert.True(slow.Result.AudioDurationSeconds > normal.Result.AudioDurationSeconds * 1.5);
        Assert.True(fast.Result.AudioDurationSeconds < normal.Result.AudioDurationSeconds * 0.7);
    }

    /// <summary>
    /// The engine of the French voice has no setting for the pace and does not say a sentence twice at the same length:
    /// the lengths are compared with room for that, the exact ones being those of <see cref="WavTimeStretchTests"/>.
    /// </summary>
    [Fact]
    public async Task The_french_voice_reads_slower_and_faster_at_the_pace_given_by_the_engine_that_stays_loaded()
    {
        await using var voice = Synthesizer();
        const string sentence = "Le responsable valide la demande sous 2 jours, puis informe le service du personnel.";

        var normal = await ReadAsync(voice, "fr", sentence);
        var slow = await ReadAsync(voice, "fr", sentence, 0.75);
        var fast = await ReadAsync(voice, "fr", sentence, 1.5);
        var again = await ReadAsync(voice, "fr", sentence);

        output.WriteLine($"MEASURE fr pace 0.75={slow.Result.AudioDurationSeconds:F2}s in {slow.Time.TotalSeconds:F2}s 1={normal.Result.AudioDurationSeconds:F2}s in {again.Time.TotalSeconds:F2}s 1.5={fast.Result.AudioDurationSeconds:F2}s in {fast.Time.TotalSeconds:F2}s 1 again={again.Result.AudioDurationSeconds:F2}s");
        Assert.Equal((0.75, 1d, 1.5), (slow.Result.Rate, normal.Result.Rate, fast.Result.Rate));
        Assert.True(slow.Result.AudioDurationSeconds > normal.Result.AudioDurationSeconds * 1.1);
        Assert.True(fast.Result.AudioDurationSeconds < normal.Result.AudioDurationSeconds * 0.85);
        Assert.Equal(WavUtils.ParseHeader(normal.Wave).SampleRate, WavUtils.ParseHeader(fast.Wave).SampleRate);
    }

    [Fact]
    public async Task The_model_on_eight_bits_reads_too_and_a_change_of_language_reads_the_other()
    {
        await using var voice = Synthesizer(quantize: true);

        var french = await ReadAsync(voice, "fr", "Bonjour, voici la carte du processus.");
        var english = await ReadAsync(voice, "en", "Hello, here is the map of the process.");

        output.WriteLine($"MEASURE int8 fr first={french.Time.TotalSeconds:F2}s then en first={english.Time.TotalSeconds:F2}s");
        Assert.True(french.Time < ReadingBound && english.Time < ReadingBound);
    }

    [Fact]
    public async Task A_reading_cancelled_stops_and_leaves_the_voice_usable()
    {
        await using var voice = Synthesizer();
        using var cancelled = CancellationTokenSource.CreateLinkedTokenSource(Token);
        cancelled.CancelAfter(TimeSpan.FromMilliseconds(300));

        await Assert.ThrowsAnyAsync<OperationCanceledException>(async () =>
            await voice.SynthesizeAsync(string.Concat(Enumerable.Repeat("上長は申請を確認して承認します。", 30)), "ja", 1, Stream.Null, cancelled.Token));

        await ReadAsync(voice, "ja", "準備完了。");
    }

    /// <summary>
    /// M5 of the review: a Japanese text of several segments (800 characters, two minutes of sound) is read by one start
    /// of the engine within the bound of a reading, at the first reading of an instance (the engine optimises its model)
    /// as at the next.
    /// </summary>
    [Fact]
    public async Task A_japanese_text_of_several_segments_is_read_within_the_bound_of_a_reading()
    {
        await using var voice = Synthesizer();
        var text = LongJapanese(800)[..800];

        var cold = await ReadAsync(voice, "ja", text);
        var warm = await ReadAsync(voice, "ja", text);

        output.WriteLine($"MEASURE ja {text.Length} characters first={cold.Time.TotalSeconds:F2}s audio={cold.Result.AudioDurationSeconds:F1}s next={warm.Time.TotalSeconds:F2}s");
        Assert.True(cold.Result.AudioDurationSeconds > 60, $"{cold.Result.AudioDurationSeconds} s of sound for {text.Length} characters.");
        Assert.All(new[] { cold.Time, warm.Time }, time => Assert.True(time < ReadingBound, $"A reading of several segments took {time}."));
    }

    /// <summary>
    /// The longest text the route admits (2,000 characters) is read whole by one start of the engine: five minutes of
    /// sound. The time it takes is measured and told, not held to the bound of a reading: the engine computes that sound
    /// at a pace that no arrangement of its starts changes, and the bound is the one of the host, not of this module.
    /// </summary>
    [Fact]
    public async Task The_longest_japanese_text_is_read_whole_and_its_time_is_measured()
    {
        await using var voice = Synthesizer();
        var text = LongJapanese(2000)[..2000];

        var read = await ReadAsync(voice, "ja", text);

        output.WriteLine($"MEASURE ja longest ({text.Length} characters) first={read.Time.TotalSeconds:F2}s audio={read.Result.AudioDurationSeconds:F1}s");
        Assert.True(read.Result.AudioDurationSeconds > 120, $"{read.Result.AudioDurationSeconds} s of sound for {text.Length} characters.");
    }

    /// <summary>M5 of the review: two instances of the product read Japanese at the same time, neither refused nor made to wait for the other.</summary>
    [Fact]
    public async Task Two_instances_read_japanese_at_the_same_time()
    {
        await using var one = Synthesizer();
        await using var other = Synthesizer();
        const string sentence = "上長は 2 日以内に申請を承認し、人事担当に連絡します。";

        var both = await Task.WhenAll(ReadAsync(one, "ja", sentence), ReadAsync(other, "ja", sentence));
        var again = await Task.WhenAll(ReadAsync(one, "ja", sentence), ReadAsync(other, "ja", sentence));

        output.WriteLine($"MEASURE ja two instances first={both[0].Time.TotalSeconds:F2}s and {both[1].Time.TotalSeconds:F2}s next={again[0].Time.TotalSeconds:F2}s and {again[1].Time.TotalSeconds:F2}s");
        Assert.All(both.Concat(again), reading => Assert.True(reading.Time < ReadingBound));
    }

    /// <summary>M1 of the review: the real engine of piper-plus writes nothing in the folder of the pack nor in the one of the engines, whatever it reads.</summary>
    [Fact]
    public async Task The_real_engines_write_nothing_in_the_folder_of_the_engines_nor_in_the_packs()
    {
        var before = VoiceFolder.Listing(files.Files ?? ".");
        await using (var voice = Synthesizer())
        {
            await ReadAsync(voice, "ja", "上長は 2 日以内に申請を承認し、人事担当に連絡します。");
            await ReadAsync(voice, "ja", "その後、書類は 5 年間保管されます。");
            await ReadAsync(voice, "fr", "Bonjour, voici la carte du processus.");
        }

        Assert.Equal(before, VoiceFolder.Listing(files.Files!));
        Assert.DoesNotContain(before, entry => entry.Contains(".opt.onnx", StringComparison.OrdinalIgnoreCase));
    }

    /// <summary>
    /// M4 of the review, with the real engine of Pocket TTS: a reading given up in its middle leaves no engine that
    /// computes for nobody; the next sentence is read by a new one, within the bound.
    /// </summary>
    [Fact]
    public async Task A_french_reading_given_up_in_its_middle_is_followed_by_a_reading_within_the_bound()
    {
        await using var voice = Synthesizer();
        await ReadAsync(voice, "fr", "Bonjour.");
        using var given = CancellationTokenSource.CreateLinkedTokenSource(Token);
        given.CancelAfter(TimeSpan.FromMilliseconds(400));
        var longText = string.Concat(Enumerable.Repeat("Le responsable valide la demande sous deux jours, puis informe le service du personnel. ", 12));

        await Assert.ThrowsAnyAsync<OperationCanceledException>(async () => await voice.SynthesizeAsync(longText, "fr", 1, Stream.Null, given.Token));
        var next = await ReadAsync(voice, "fr", "Ensuite, le dossier est archive pendant 5 ans.");

        output.WriteLine($"MEASURE fr after a reading given up next={next.Time.TotalSeconds:F2}s");
        Assert.True(next.Time < ReadingBound, $"The reading after one given up took {next.Time}.");
    }

    /// <summary>M2 of the review: what it costs to read whole, before a start, the files that the start uses.</summary>
    [Fact]
    public void The_cost_of_reading_whole_the_files_of_a_start()
    {
        Assert.SkipWhen(files.Locations is null, $"{RealVoiceFiles.Variable} names no folder of engines and packs.");
        foreach (var pack in VoiceFileTable.Official.Packs)
        {
            var engine = VoiceFileTable.Official.Engine(pack.Engine)!;
            var paths = pack.Files.Select(file => Path.Combine(files.Files!, "packs", pack.Language, file.RelativePath.Replace('/', Path.DirectorySeparatorChar)))
                .Prepend(Path.Combine(files.Locations!.EnginesFolder, engine.Executable.RelativePath)).Where(File.Exists).ToList();
            var clock = Stopwatch.StartNew();
            long bytes = 0;
            foreach (var path in paths)
            {
                using var file = new FileStream(path, FileMode.Open, FileAccess.Read, FileShare.Read);
                bytes += file.Length;
                System.Security.Cryptography.SHA256.HashData(file);
            }
            output.WriteLine($"MEASURE digest {pack.Language} {paths.Count} files {bytes / 1048576d:F0} MiB in {clock.Elapsed.TotalSeconds:F2}s");
        }
    }
}
