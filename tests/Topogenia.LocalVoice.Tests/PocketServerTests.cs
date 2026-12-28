// PocketServerTests.cs
// The engine of Pocket TTS kept loaded, with a double that starts no process: one engine at a time, on the loopback alone, its configuration removed once it answers, the pace it has no setting for applied to its sound.

namespace Topogenia.LocalVoice.Tests;

public sealed class PocketServerTests : IDisposable
{
    private readonly VoiceFolder folder = new();
    private readonly FakePocketEngines engines = new();

    public PocketServerTests()
    {
        // The French pack of the folder stands for the English one too: the same files under the other language.
        foreach (var file in Directory.EnumerateFiles(Path.Combine(folder.Dropped, "fr"), "*", SearchOption.AllDirectories))
        {
            var copy = Path.Combine(folder.Dropped, "en", Path.GetRelativePath(Path.Combine(folder.Dropped, "fr"), file));
            Directory.CreateDirectory(Path.GetDirectoryName(copy)!);
            File.Copy(file, copy);
        }
        var french = folder.Table.Pack("fr")!;
        Table = new VoiceFileTable(folder.Table.Engines, [.. folder.Table.Packs, french with { Language = "en", VoiceName = "fake-en" }]);
    }

    private VoiceFileTable Table { get; }

    public void Dispose() => folder.Dispose();

    private static CancellationToken Token => TestContext.Current.CancellationToken;

    private LocalVoiceSynthesizer Synthesizer(bool quantize = false, TimeSpan? idle = null) =>
        new(new LocalVoiceOptions(folder.Locations, quantize, idle), Table, engines);

    private static async Task<SynthesisResult> ReadAsync(LocalVoiceSynthesizer voice, string language, double rate = 1, string text = "Bonjour, le delai est de 2 jours.")
    {
        using var wave = new MemoryStream();
        return await voice.SynthesizeAsync(text, language, rate, wave, Token);
    }

    [Fact]
    public async Task The_engine_is_started_once_on_the_loopback_alone_and_stays_loaded_between_two_sentences()
    {
        await using var voice = Synthesizer();

        await ReadAsync(voice, "fr");
        await ReadAsync(voice, "fr-FR");

        var start = Assert.Single(engines.Starts);
        var arguments = start.Command.Arguments;
        Assert.Equal((Path.Combine(folder.Engines, VoiceFolder.PocketName), folder.Engines), (start.Command.FileName, start.Command.WorkingFolder));
        Assert.Equal(["serve", "--host", "127.0.0.1", "--port", arguments[4], "--config", start.ConfigurationPath, "--default-voice",
            Path.Combine(folder.Dropped, "fr", "voices", "fake.safetensors")], arguments);
        Assert.InRange(int.Parse(arguments[4], System.Globalization.CultureInfo.InvariantCulture), 1024, 65535);
        Assert.Equal(("1", "1"), (start.Command.Environment["HF_HUB_OFFLINE"], start.Command.Environment["TRANSFORMERS_OFFLINE"]));
        Assert.Equal(2, engines.Texts.Count);
        Assert.All(engines.Texts, text => Assert.Contains("deux jours", text, StringComparison.Ordinal));
    }

    [Fact]
    public async Task The_configuration_names_the_checked_files_of_the_pack_and_is_removed_once_the_engine_answers()
    {
        await using var voice = Synthesizer();

        await ReadAsync(voice, "fr");

        var start = Assert.Single(engines.Starts);
        var pack = Path.Combine(folder.Dropped, "fr").Replace('\\', '/');
        Assert.Contains($"weights_path: \"{pack}/model/model.safetensors\"", start.Configuration, StringComparison.Ordinal);
        Assert.Contains($"tokenizer_path: \"{pack}/model/tokenizer.json\"", start.Configuration, StringComparison.Ordinal);
        Assert.DoesNotContain("hf://", start.Configuration, StringComparison.Ordinal);
        Assert.DoesNotContain("http", start.Configuration, StringComparison.OrdinalIgnoreCase);
        Assert.False(Directory.Exists(Path.GetDirectoryName(start.ConfigurationPath)));
    }

    [Fact]
    public async Task One_engine_at_a_time_the_one_of_another_language_is_stopped_before_the_next_starts()
    {
        await using var voice = Synthesizer();

        await ReadAsync(voice, "fr");
        await ReadAsync(voice, "en", text: "The delay is 2 days.");
        await ReadAsync(voice, "fr");

        Assert.Equal([0, 0, 0], engines.Starts.Select(start => start.RunningBefore));
        Assert.Equal(1, engines.Running);
        await voice.DisposeAsync();
        Assert.Equal(0, engines.Running);
    }

    /// <summary>
    /// This version of the engine has no setting for the pace: it is asked nothing more, and the sound it gives (a tenth
    /// of a second) is stretched in time, within the bounds of <see cref="WavTimeStretch"/>; the result tells the pace applied.
    /// </summary>
    [Theory]
    [InlineData(0.5, 0.75)]
    [InlineData(0.75, 0.75)]
    [InlineData(0.9, 0.9)]
    [InlineData(1.25, 1.25)]
    [InlineData(1.5, 1.5)]
    [InlineData(2, 1.5)]
    public async Task The_pace_is_applied_to_the_sound_of_this_engine_within_its_bounds_and_the_result_tells_it(double rate, double applied)
    {
        await using var voice = Synthesizer();

        var result = await ReadAsync(voice, "fr", rate);

        Assert.Equal((applied, VoiceEngineKind.PocketTts), (result.Rate, result.Engine));
        Assert.Equal(0.1 / applied, result.AudioDurationSeconds, 0.0001);
        Assert.DoesNotContain(engines.Starts.Single().Command.Arguments, argument => argument.Contains("speed", StringComparison.OrdinalIgnoreCase));
    }

    [Fact]
    public async Task At_the_normal_pace_the_sound_of_this_engine_is_written_as_it_gave_it()
    {
        await using var voice = Synthesizer();
        using var wave = new MemoryStream();

        var result = await voice.SynthesizeAsync("Bonjour.", "en", 1, wave, Token);

        Assert.Equal(1d, result.Rate);
        Assert.Equal(WavUtils.NormalizeWav(FakeEngines.Wave, out _), wave.ToArray());
    }

    /// <summary>The change of the pace from a sentence to the next one needs no new engine: the one loaded reads both.</summary>
    [Fact]
    public async Task A_pace_changed_between_two_sentences_is_the_pace_of_the_next_one_by_the_same_engine()
    {
        await using var voice = Synthesizer();

        var normal = await ReadAsync(voice, "fr");
        var faster = await ReadAsync(voice, "fr", 1.25);
        var slower = await ReadAsync(voice, "fr", 0.75);

        Assert.Equal([0.1, 0.08, 0.1 / 0.75], [normal.AudioDurationSeconds, faster.AudioDurationSeconds, slower.AudioDurationSeconds], (one, other) => Math.Abs(one - other) < 0.0001);
        Assert.Single(engines.Starts);
    }

    [Fact]
    public async Task The_model_is_loaded_on_eight_bits_when_the_options_ask_it()
    {
        await using var voice = Synthesizer(quantize: true);

        await ReadAsync(voice, "fr");

        Assert.Equal("--quantize", engines.Starts.Single().Command.Arguments[^1]);
    }

    [Fact]
    public async Task An_engine_that_read_nothing_for_its_time_is_stopped_and_the_next_sentence_starts_another()
    {
        await using var voice = Synthesizer(idle: TimeSpan.FromMilliseconds(150));

        await ReadAsync(voice, "fr");
        for (var wait = 0; wait < 100 && engines.Running != 0; wait++)
            await Task.Delay(50, Token);
        var afterIdle = engines.Running;
        await ReadAsync(voice, "fr");

        Assert.Equal((0, 2), (afterIdle, engines.Starts.Count));
    }

    [Fact]
    public async Task An_engine_that_ends_while_it_starts_is_a_failure_and_leaves_no_configuration()
    {
        engines.EndsAtOnce = true;
        await using var voice = Synthesizer();

        var failure = await Assert.ThrowsAsync<VoiceSynthesisException>(() => ReadAsync(voice, "fr"));

        Assert.Equal("fr", failure.Language);
        // Started once more on another port, then given up.
        Assert.Equal(2, engines.Starts.Count);
        Assert.NotEqual(engines.Starts[0].Command.Arguments[4], engines.Starts[1].Command.Arguments[4]);
        Assert.False(Directory.Exists(Path.GetDirectoryName(engines.Starts[0].ConfigurationPath)));
        Assert.DoesNotContain("jours", failure.Message, StringComparison.Ordinal);
    }

    /// <summary>M3 of the review: an engine that found its port taken ends while it starts; it is started once more on another port and reads.</summary>
    [Fact]
    public async Task An_engine_whose_port_was_taken_is_started_once_more_on_another_port()
    {
        engines.EndingStarts = 1;
        await using var voice = Synthesizer();

        await ReadAsync(voice, "fr");

        Assert.Equal(2, engines.Starts.Count);
        Assert.Single(engines.Texts);
    }

    /// <summary>
    /// M3 of the review: another program answers on the port given to the engine. Windows tells that the other end of
    /// the connection is not the process started: the connection is closed, the start fails, and no text was ever sent.
    /// </summary>
    [Fact]
    public async Task A_port_answered_by_another_process_than_the_engine_is_never_sent_a_text()
    {
        // The listener of the double belongs to the process of the tests; the engine started says to be another.
        engines.ProcessId = 4;
        await using var voice = Synthesizer();

        var failure = await Assert.ThrowsAsync<VoiceSynthesisException>(() => ReadAsync(voice, "fr"));

        Assert.Equal("fr", failure.Language);
        Assert.Equal(2, engines.Starts.Count);
        Assert.Empty(engines.Texts);
        Assert.Equal(0, engines.Running);
    }

    /// <summary>M3 of the review: the engine is ready on 200 alone; a route of health that answers 404 is no engine ready, and no text is sent.</summary>
    [Fact]
    public async Task An_answer_404_on_the_route_of_health_is_no_engine_ready()
    {
        engines.HealthStatus = 404;
        await using var voice = Synthesizer();
        using var given = CancellationTokenSource.CreateLinkedTokenSource(Token);
        given.CancelAfter(TimeSpan.FromSeconds(2));

        await Assert.ThrowsAnyAsync<OperationCanceledException>(async () => await voice.SynthesizeAsync("Bonjour.", "fr", 1, Stream.Null, given.Token));

        Assert.Empty(engines.Texts);
        Assert.Equal(0, engines.Running);
    }

    /// <summary>m1 of the review: the configuration is held against every writer from before the engine starts until it answers.</summary>
    [Fact]
    public async Task The_configuration_cannot_be_written_by_another_program_while_the_engine_starts()
    {
        await using var voice = Synthesizer();

        await ReadAsync(voice, "fr");

        Assert.False(engines.Starts.Single().ConfigurationWritable);
    }

    /// <summary>
    /// M4 of the review: a reading given up once its segment was asked leaves an engine that may be stuck or still
    /// compute. It is stopped before the reading returns; the next reading starts another and reads.
    /// </summary>
    [Theory]
    [InlineData("cancelled")]
    [InlineData("fails")]
    public async Task A_reading_given_up_or_failed_in_its_middle_stops_the_engine_and_the_next_reading_starts_another(string end)
    {
        var asked = new TaskCompletionSource(TaskCreationOptions.RunContinuationsAsynchronously);
        engines.BeforeAnswer = async stop =>
        {
            asked.TrySetResult();
            if (end == "fails")
                throw new IOException("The engine closes the connection.");
            await Task.Delay(Timeout.Infinite, stop);
        };
        await using var voice = Synthesizer();
        using var given = CancellationTokenSource.CreateLinkedTokenSource(Token);

        var reading = voice.SynthesizeAsync("Bonjour.", "fr", 1, Stream.Null, given.Token);
        await asked.Task.WaitAsync(TimeSpan.FromSeconds(20), Token);
        if (end == "cancelled")
        {
            await given.CancelAsync();
            await Assert.ThrowsAnyAsync<OperationCanceledException>(() => reading);
        }
        else
        {
            await Assert.ThrowsAsync<VoiceSynthesisException>(() => reading);
        }
        var runningAfter = engines.Running;
        engines.BeforeAnswer = _ => Task.CompletedTask;
        await ReadAsync(voice, "fr");

        Assert.Equal((0, 2, 1), (runningAfter, engines.Starts.Count, engines.Running));
    }

    /// <summary>m4 of the review: the synthesizer disposed of while a reading is in progress waits for it and sets no timer that is gone.</summary>
    [Fact]
    public async Task A_synthesizer_disposed_of_during_a_reading_waits_for_it_and_stops_the_engine()
    {
        var asked = new TaskCompletionSource(TaskCreationOptions.RunContinuationsAsynchronously);
        engines.BeforeAnswer = async stop =>
        {
            asked.TrySetResult();
            await Task.Delay(Timeout.Infinite, stop);
        };
        var voice = Synthesizer();
        using var given = CancellationTokenSource.CreateLinkedTokenSource(Token);

        var reading = voice.SynthesizeAsync("Bonjour.", "fr", 1, Stream.Null, given.Token);
        await asked.Task.WaitAsync(TimeSpan.FromSeconds(20), Token);
        var disposing = voice.DisposeAsync().AsTask();
        await Task.Delay(100, Token);
        var waited = !disposing.IsCompleted;
        await given.CancelAsync();

        await Assert.ThrowsAnyAsync<OperationCanceledException>(() => reading);
        await disposing;
        Assert.True(waited);
        Assert.Equal(0, engines.Running);
    }

    [Fact]
    public async Task A_pack_changed_after_the_engine_stopped_is_refused_at_the_next_start()
    {
        await using var voice = Synthesizer(idle: TimeSpan.FromMilliseconds(100));
        await ReadAsync(voice, "fr");
        for (var wait = 0; wait < 100 && engines.Running != 0; wait++)
            await Task.Delay(50, Token);
        VoiceFolder.Write(Path.Combine(folder.Dropped, "fr"), "voices/fake.safetensors", "fake-VOICE");

        await Assert.ThrowsAsync<VoicePackIntegrityException>(() => ReadAsync(voice, "fr"));

        Assert.Single(engines.Starts);
    }
}
