// EngineCallTests.cs
// What the engine of piper-plus is given and what is made of its answer, with engines that start nothing: the arguments one by one, the text in a file of lines and never an argument, one run for a whole text, the pace, the work folder of the account, the failures.

namespace Topogenia.LocalVoice.Tests;

public sealed class EngineCallTests : IDisposable
{
    private const string Sentence = "上長は 2 日以内に承認します。";

    private readonly VoiceFolder folder = new();
    private readonly FakeEngines engines = new();

    public void Dispose() => folder.Dispose();

    private static CancellationToken Token => TestContext.Current.CancellationToken;

    /// <summary>The one folder that this synthesizer made for itself under the work folder.</summary>
    private string WorkCopy => Assert.Single(folder.WorkCopies);

    private string Optimised => Path.Combine(WorkCopy, "model", "fake.cpu.opt.onnx");

    private async Task<SynthesisResult> ReadAsync(LocalVoiceSynthesizer voice, string text = Sentence, double rate = 1)
    {
        using var wave = new MemoryStream();
        var result = await voice.SynthesizeAsync(text, "ja-JP", rate, wave, Token);
        Assert.Equal(wave.Length, result.ByteCount);
        return result;
    }

    /// <summary>m2 of the review: the text is in the file of the lines, never on the command line, which other programs can read.</summary>
    [Fact]
    public async Task The_engine_is_given_its_arguments_one_by_one_its_text_in_a_file_and_its_wave_is_returned()
    {
        await using var voice = folder.Synthesizer(engines);

        var result = await ReadAsync(voice);

        var command = engines.Readings.Single();
        var run = Path.Combine(WorkCopy, "run");
        Assert.Equal((Path.Combine(folder.Engines, VoiceFolder.PiperName), folder.Engines), (command.FileName, command.WorkingFolder));
        Assert.Equal(["--quiet", "--model", Path.Combine(WorkCopy, "model", "fake.onnx"), "--config", Path.Combine(WorkCopy, "model", "config.json"),
            "--language", "ja", "--device", "cpu", "--length-scale", "1.15", "--sentence-silence", "0.35", "--no-warmup", "--batch", Path.Combine(run, "lines.txt"),
            "--output-dir", Path.Combine(run, "out")], command.Arguments);
        Assert.Equal(["上長は2日以内に承認します。"], engines.Lines);
        Assert.DoesNotContain(command.Arguments, argument => argument.Contains('上', StringComparison.Ordinal));
        Assert.Equal("1", command.Environment["HF_HUB_OFFLINE"]);
        Assert.Equal(("ja", VoiceEngineKind.PiperPlus, 1d, 22050, 1, 16), (result.Language, result.Engine, result.Rate, result.SampleRate, result.Channels, result.BitsPerSample));
        Assert.Equal(FakeEngines.Wave.Length, result.ByteCount);
        // Neither the lines nor the sounds of the run outlive it.
        Assert.False(Directory.Exists(run));
    }

    [Theory]
    [InlineData(0.5, "2.3", "0.7", 0.5)]
    [InlineData(1.25, "0.92", "0.28", 1.25)]
    [InlineData(2, "0.575", "0.175", 2)]
    [InlineData(5, "0.575", "0.175", 2)]
    [InlineData(0.1, "2.3", "0.7", 0.5)]
    public async Task The_pace_divides_the_scale_of_the_lengths_and_the_silence_within_its_bounds(double rate, string scale, string silence, double applied)
    {
        await using var voice = folder.Synthesizer(engines);

        var result = await ReadAsync(voice, rate: rate);

        var command = engines.Readings.Single();
        Assert.Equal((scale, silence, applied), (FakeEngines.Value(command, "--length-scale"), FakeEngines.Value(command, "--sentence-silence"), result.Rate));
    }

    [Theory]
    [InlineData(0)]
    [InlineData(-1)]
    [InlineData(double.NaN)]
    [InlineData(double.PositiveInfinity)]
    public async Task A_pace_that_is_none_is_refused(double rate)
    {
        await using var voice = folder.Synthesizer(engines);

        await Assert.ThrowsAsync<ArgumentOutOfRangeException>(() => ReadAsync(voice, rate: rate));
        Assert.Empty(engines.Commands);
    }

    /// <summary>A text is a line of the file whatever it holds, never an option of the engine; kanji alone get the hint that keeps them Japanese.</summary>
    [Theory]
    [InlineData("-5 度です。", "-5度です。")]
    [InlineData("準備完了。", "準備完了。\u30FB")]
    [InlineData("--model x", "--エムオーディーイーエルエックス")]
    public async Task The_text_is_one_line_of_the_file_whatever_it_holds(string text, string line)
    {
        await using var voice = folder.Synthesizer(engines);

        await ReadAsync(voice, text);

        Assert.Equal([line], engines.Lines);
        Assert.Equal(18, engines.Readings.Single().Arguments.Count);
    }

    /// <summary>M5 of the review: a long text is one start of the engine for all its segments, not one for each.</summary>
    [Fact]
    public async Task A_long_text_is_read_in_one_run_segment_by_segment_and_joined_with_a_silence_that_the_pace_divides()
    {
        await using var voice = new LocalVoiceSynthesizer(new LocalVoiceOptions(folder.Locations, MaxSegmentLength: 80), folder.Table, engines);
        var text = string.Concat(Enumerable.Repeat("上長は申請を確認して承認します。", 12));

        var result = await ReadAsync(voice, text);
        var segments = engines.Lines.Count;
        var fast = await ReadAsync(voice, text, 2);

        Assert.True(segments >= 3);
        Assert.Equal(2, engines.Readings.Count);
        Assert.Equal(44 + segments * (FakeEngines.Wave.Length - 44) + (segments - 1) * (22050 * 180 / 1000 * 2), result.ByteCount);
        Assert.Equal(44 + segments * (FakeEngines.Wave.Length - 44) + (segments - 1) * (22050 * 90 / 1000 * 2), fast.ByteCount);
    }

    [Theory]
    [InlineData("")]
    [InlineData("  \t ")]
    [InlineData("<b></b> \U0001F680")]
    public async Task A_text_with_nothing_to_say_is_refused_and_starts_nothing(string text)
    {
        await using var voice = folder.Synthesizer(engines);

        await Assert.ThrowsAsync<ArgumentException>(() => ReadAsync(voice, text));
        await Assert.ThrowsAsync<NotSupportedException>(async () => await voice.SynthesizeAsync(Sentence, "de", 1, Stream.Null, Token));
        Assert.Empty(engines.Commands);
    }

    [Fact]
    public async Task An_engine_that_fails_gives_no_wave_or_not_one_sound_for_each_line_is_a_failure_that_never_holds_the_text()
    {
        await using var voice = folder.Synthesizer(engines);
        engines.Answer = (command, _) => Task.FromResult(engines.Play(command) with { ExitCode = 3 });
        var failed = await Assert.ThrowsAsync<VoiceSynthesisException>(() => ReadAsync(voice));
        engines.Answer = (command, _) => Task.FromResult(engines.Play(command, [1, 2, 3]));
        var empty = await Assert.ThrowsAsync<VoiceSynthesisException>(() => ReadAsync(voice));
        engines.Answer = (_, _) => Task.FromResult(new EngineOutput(0, []));
        var none = await Assert.ThrowsAsync<VoiceSynthesisException>(() => ReadAsync(voice));

        Assert.Equal(("ja", "ja", "ja"), (failed.Language, empty.Language, none.Language));
        Assert.All(new[] { failed.Message, empty.Message, none.Message }, message => Assert.DoesNotContain("承認", message, StringComparison.Ordinal));
        Assert.False(Directory.Exists(Path.Combine(WorkCopy, "run")));
    }

    [Fact]
    public async Task A_reading_cancelled_is_cancelled_leaves_nothing_of_its_text_and_the_next_one_reads()
    {
        await using var voice = folder.Synthesizer(engines);
        using var cancelled = new CancellationTokenSource();
        engines.Answer = async (_, token) =>
        {
            await cancelled.CancelAsync();
            token.ThrowIfCancellationRequested();
            return new EngineOutput(0, []);
        };

        await Assert.ThrowsAnyAsync<OperationCanceledException>(async () => await voice.SynthesizeAsync(Sentence, "ja", 1, Stream.Null, cancelled.Token));
        var left = Directory.Exists(Path.Combine(WorkCopy, "run"));
        engines.Answer = (command, _) => Task.FromResult(engines.Play(command));

        Assert.False(left);
        Assert.Equal(FakeEngines.Wave.Length, (await ReadAsync(voice)).ByteCount);
    }

    /// <summary>
    /// M1 and M5 of the review: the engine works on a copy that this process made in a new folder of the account, so
    /// that the pack and the folder of the application are never written, and nothing that was on the disk before is
    /// given to the engine. What the engine writes beside the copy is held from the first run that gave its sound:
    /// nobody can write it, and it is there at each next start.
    /// </summary>
    [Fact]
    public async Task The_engine_works_on_a_held_copy_in_a_new_folder_of_the_account_and_what_it_writes_there_is_held_in_its_turn()
    {
        string[] written = [folder.Shipped, folder.Dropped, folder.Engines];
        var before = written.SelectMany(VoiceFolder.Listing).ToList();
        var atStart = new List<string?>();
        engines.Answer = (command, _) =>
        {
            var optimised = Path.ChangeExtension(FakeEngines.Value(command, "--model"), null) + ".cpu.opt.onnx";
            atStart.Add(File.Exists(optimised) ? File.ReadAllText(optimised) : null);
            if (!File.Exists(optimised))
            {
                File.WriteAllText(optimised, "written by the engine");
                File.WriteAllText(optimised + ".ok", "ok");
            }
            return Task.FromResult(engines.Play(command));
        };
        await using var voice = folder.Synthesizer(engines);

        await ReadAsync(voice);
        await ReadAsync(voice);

        Assert.Equal([null, "written by the engine"], atStart);
        Assert.Equal(before, written.SelectMany(VoiceFolder.Listing));
        foreach (var held in new[] { Path.Combine(WorkCopy, "model", "fake.onnx"), Path.Combine(WorkCopy, "model", "config.json"), Optimised, Optimised + ".ok" })
        {
            Assert.Throws<IOException>(() => File.WriteAllText(held, "changed by somebody"));
            Assert.Throws<IOException>(() => File.Delete(held));
        }
        // A folder that holds an open file can be neither renamed nor replaced.
        var moved = Record.Exception(() => Directory.Move(WorkCopy, WorkCopy + "-moved"));
        Assert.True(moved is IOException or UnauthorizedAccessException, moved?.GetType().Name);
    }

    /// <summary>What a run that was stopped left beside the copy is removed before the next run: the engine never loads a file that this process does not hold.</summary>
    [Fact]
    public async Task What_a_stopped_run_left_beside_the_copy_is_removed_before_the_next_run()
    {
        await using var voice = folder.Synthesizer(engines);
        await ReadAsync(voice);
        File.WriteAllText(Optimised, "left by a run that was stopped");
        File.WriteAllText(Optimised + ".123.00000000.tmp", "left too");
        var seen = new List<bool>();
        engines.Answer = (command, _) =>
        {
            seen.Add(File.Exists(Optimised) || File.Exists(Optimised + ".123.00000000.tmp"));
            return Task.FromResult(engines.Play(command));
        };

        await ReadAsync(voice);

        Assert.Equal([false], seen);
    }

    /// <summary>A file that this process did not put in its folder, or a link, refuses the run; the folder is given up and the next reading makes another.</summary>
    [Theory]
    [InlineData("file")]
    [InlineData("folder")]
    [InlineData("link")]
    public async Task A_stranger_in_the_work_folder_refuses_the_run_and_the_next_reading_works_in_a_new_folder(string stranger)
    {
        await using var voice = folder.Synthesizer(engines);
        await ReadAsync(voice);
        var first = WorkCopy;
        var link = Path.Combine(first, "model", "linked");
        switch (stranger)
        {
            case "file":
                File.WriteAllText(Path.Combine(first, "model", "pinyin_single.json"), "dropped by somebody");
                break;
            case "folder":
                Directory.CreateDirectory(Path.Combine(first, "more"));
                break;
            default:
                Junctions.Make(link, folder.Dropped);
                break;
        }
        try
        {
            var failure = await Assert.ThrowsAsync<VoicePackUnknownFileException>(() => ReadAsync(voice));

            Assert.Equal("ja", failure.Subject);
            Assert.DoesNotContain(folder.Root, failure.Message, StringComparison.OrdinalIgnoreCase);
            Assert.Single(engines.Readings);
            // The folder given up is removed, a link in it as a link: nothing is deleted through it.
            Assert.True(File.Exists(Path.Combine(folder.Dropped, "fr", "model", "tokenizer.json")));
        }
        finally
        {
            Junctions.Remove(link);
        }

        await ReadAsync(voice);

        Assert.NotEqual(first, WorkCopy);
        Assert.Equal(2, engines.Readings.Count);
    }

    /// <summary>M5 of the review: two instances of the product on the same folders each read, at the same time, each in its own folder.</summary>
    [Fact]
    public async Task Two_instances_read_at_the_same_time_each_in_its_own_folder()
    {
        var both = new TaskCompletionSource(TaskCreationOptions.RunContinuationsAsynchronously);
        var running = 0;
        async Task<EngineOutput> TogetherAsync(FakeEngines own, EngineCommand command)
        {
            if (Interlocked.Increment(ref running) == 2)
                both.SetResult();
            await both.Task.WaitAsync(TimeSpan.FromSeconds(20), Token);
            return own.Play(command);
        }
        var others = new FakeEngines();
        engines.Answer = (command, _) => TogetherAsync(engines, command);
        others.Answer = (command, _) => TogetherAsync(others, command);
        await using var one = folder.Synthesizer(engines);
        await using var other = folder.Synthesizer(others);

        var results = await Task.WhenAll(ReadAsync(one), ReadAsync(other));

        Assert.All(results, result => Assert.Equal(FakeEngines.Wave.Length, result.ByteCount));
        Assert.Equal(2, folder.WorkCopies.Count);
        Assert.NotEqual(FakeEngines.Value(engines.Readings.Single(), "--model"), FakeEngines.Value(others.Readings.Single(), "--model"));
    }

    /// <summary>The folder of an instance is removed when it ends; the one of an instance that was killed is removed by the next, the one of a living instance is left alone.</summary>
    [Fact]
    public async Task The_folder_of_an_instance_that_ended_is_removed_and_the_one_of_a_living_instance_is_left()
    {
        var living = folder.Synthesizer(engines);
        await ReadAsync(living);
        var kept = WorkCopy;
        var killed = Path.Combine(Path.GetDirectoryName(kept)!, "left-by-a-killed-instance");
        VoiceFolder.Write(killed, "model/fake.cpu.opt.onnx", "left");

        await using (var next = folder.Synthesizer(new FakeEngines()))
        {
            await ReadAsync(next);
            Assert.Equal(2, folder.WorkCopies.Count);
            Assert.Contains(kept, folder.WorkCopies);
            Assert.DoesNotContain(killed, folder.WorkCopies);
        }
        await living.DisposeAsync();

        Assert.Empty(folder.WorkCopies);
        Assert.Empty(Directory.GetFiles(Path.GetDirectoryName(kept)!));
    }

    /// <summary>The work folder itself, or a folder on the way to the copy, as a link: nothing is copied through it and nothing starts.</summary>
    [Theory]
    [InlineData("work")]
    [InlineData("language")]
    public async Task A_work_folder_that_is_a_link_refuses_the_voice(string linked)
    {
        var real = Path.Combine(folder.Root, "elsewhere");
        Directory.CreateDirectory(real);
        var place = linked == "work" ? folder.Work : Path.Combine(folder.Work, "ja");
        Directory.CreateDirectory(Path.GetDirectoryName(place)!);
        Junctions.Make(place, real);
        try
        {
            await using var voice = folder.Synthesizer(engines);

            var failure = await Assert.ThrowsAsync<VoicePackUnknownFileException>(() => ReadAsync(voice));

            Assert.Equal("ja", failure.Subject);
            Assert.Empty(engines.Readings);
            Assert.DoesNotContain(Directory.EnumerateFiles(real, "*", SearchOption.AllDirectories), file => file.EndsWith(".onnx", StringComparison.Ordinal));
        }
        finally
        {
            Junctions.Remove(place);
        }
    }

    [Fact]
    public async Task A_work_folder_that_cannot_be_made_is_a_voice_refused_and_starts_nothing()
    {
        File.WriteAllText(folder.Work, "a file where the folder should be");
        await using var voice = folder.Synthesizer(engines);

        var failure = await Assert.ThrowsAsync<VoicePackMissingFileException>(() => ReadAsync(voice));

        Assert.Equal(("ja", "work"), (failure.Subject, failure.File));
        Assert.Empty(engines.Readings);
    }

    /// <summary>
    /// A folder of data named with `/`, or through `..`, is the same folder: the files that this process holds there are
    /// found again when the folder is looked at, the engine is given paths as Windows writes them, and the voice reads,
    /// the second time with what the engine wrote beside its copy.
    /// </summary>
    [Theory]
    [InlineData("slashes")]
    [InlineData("parent")]
    public async Task A_work_folder_named_with_slashes_or_through_a_parent_reads_as_any_other(string written)
    {
        var work = written == "slashes" ? folder.Work.Replace('\\', '/') : Path.Combine(folder.Root, "other", "..", "work");
        engines.Answer = (command, _) =>
        {
            var optimised = Path.ChangeExtension(FakeEngines.Value(command, "--model"), null) + ".cpu.opt.onnx";
            if (!File.Exists(optimised))
            {
                File.WriteAllText(optimised, "written by the engine");
                File.WriteAllText(optimised + ".ok", "ok");
            }
            return Task.FromResult(engines.Play(command));
        };
        await using var voice = new LocalVoiceSynthesizer(new LocalVoiceOptions(folder.Locations with { WorkFolder = work }), folder.Table, engines);

        await ReadAsync(voice);
        await ReadAsync(voice);

        Assert.Equal(2, engines.Readings.Count);
        Assert.All(engines.Readings, command =>
        {
            Assert.Equal(Path.Combine(WorkCopy, "model", "fake.onnx"), FakeEngines.Value(command, "--model"));
            Assert.Equal(Path.Combine(WorkCopy, "run", "lines.txt"), FakeEngines.Value(command, "--batch"));
        });
        Assert.Throws<IOException>(() => File.Delete(Optimised));
    }
}
