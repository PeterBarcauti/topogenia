// SpeechPartsTests.cs
// The parts of the voice of a sentence (3.5, lot 13): the duration read from the header of a WAV file of PCM and the files that have none, the voice a name of the browser designates, the gate of one reading at a time within its bound, which grows with the length of the text (3.6, lot 12).

using Topogenia.Host.Speech;

namespace Topogenia.Host.Tests.Speech;

public sealed class SpeechPartsTests
{
    /// <summary>The file Windows gave in the proof of the lot (Hortense, pace 1): 304,320 bytes of data at 32,000 bytes a second.</summary>
    [Fact]
    public void The_duration_of_the_wave_of_windows_is_its_data_over_its_bytes_per_second()
    {
        Assert.Equal(9510, WaveDuration.Milliseconds(TestWaves.Pcm(16000, 1, 16, 304320)));
        Assert.Equal(1000, WaveDuration.Milliseconds(FakeSpeech.OneSecond));
        Assert.Equal(500, WaveDuration.Milliseconds(TestWaves.Pcm(44100, 2, 16, 88200)));
    }

    [Fact]
    public void Chunks_before_the_data_are_passed_over_an_odd_one_with_its_padding()
    {
        var wave = TestWaves.Pcm(16000, 1, 16, 32000, ("LIST", new byte[7]), ("fact", new byte[4]));
        Assert.Equal(1000, WaveDuration.Milliseconds(wave));
    }

    [Theory]
    [InlineData(16, 1)]
    [InlineData(15, 0)]
    [InlineData(0, 0)]
    public void The_duration_is_rounded_to_the_nearest_millisecond(int dataBytes, int expected) =>
        Assert.Equal(expected, WaveDuration.Milliseconds(TestWaves.Pcm(16000, 1, 16, dataBytes)));

    public static TheoryData<string, byte[]> NoPcmWaves()
    {
        var pcm = FakeSpeech.OneSecond;
        var data = new byte[32000];
        return new TheoryData<string, byte[]>
        {
            { "empty", [] },
            { "a header cut", pcm[..10] },
            { "not RIFF", Changed(pcm, 0, "RIFX"u8) },
            { "not WAVE", Changed(pcm, 8, "AVI "u8) },
            { "floating point samples", Changed(pcm, 20, [3, 0]) },
            { "bytes per second that do not agree with the samples", Changed(pcm, 28, [0x80, 0x3E, 0, 0]) },
            { "a format chunk too short", TestWaves.Riff(("fmt ", new byte[14]), ("data", data)) },
            { "the data before the format", TestWaves.Riff(("data", data), ("fmt ", pcm[20..38])) },
            { "no data", pcm[..38] },
            { "a data chunk beyond the file", pcm[..1038] },
        };
    }

    [Theory]
    [MemberData(nameof(NoPcmWaves))]
    public void A_file_that_is_no_wave_of_pcm_has_no_duration(string kind, byte[] wave) => Assert.True(WaveDuration.Milliseconds(wave) is null, kind);

    private static byte[] Changed(byte[] wave, int at, ReadOnlySpan<byte> bytes)
    {
        var copy = wave.ToArray();
        bytes.CopyTo(copy.AsSpan(at));
        return copy;
    }

    private static readonly InstalledVoice[] Installed = [FakeSpeech.Hortense, FakeSpeech.Julie, FakeSpeech.David];

    [Fact]
    public void The_name_of_the_browser_is_the_description_windows_gives_a_voice()
    {
        Assert.Same(FakeSpeech.Julie, SpeechVoices.Find(Installed, "Microsoft Julie - French (France)"));
        Assert.Same(FakeSpeech.David, SpeechVoices.Find(Installed, "Microsoft David - English (United States)"));
    }

    [Fact]
    public void A_name_whose_language_is_written_otherwise_finds_the_one_voice_of_its_short_name()
    {
        Assert.Same(FakeSpeech.Hortense, SpeechVoices.Find(Installed, "Microsoft Hortense - Français (France)"));
        var twice = new[] { FakeSpeech.Hortense, FakeSpeech.Hortense with { Id = "VOICE_frCA_Hortense", Name = "Microsoft Hortense - French (Canada)", Language = "fr-CA" } };
        Assert.Null(SpeechVoices.Find(twice, "Microsoft Hortense - Français (France)"));
    }

    /// <summary>A Chrome that reads the voices through SAPI lists them under the name of SAPI (contre-visite of the auditor).</summary>
    [Fact]
    public void The_name_sapi_gives_a_voice_of_the_computer_finds_that_voice()
    {
        Assert.Same(FakeSpeech.Hortense, SpeechVoices.Find(Installed, "Microsoft Hortense Desktop - French"));
        Assert.Same(FakeSpeech.David, SpeechVoices.Find(Installed, "Microsoft David Desktop - English (United States)"));
        Assert.Null(SpeechVoices.Find(Installed, "Microsoft Zira Desktop - English (United States)"));
        Assert.Null(SpeechVoices.Find(Installed, "Microsoft Hortense Desktop"));
        Assert.Null(SpeechVoices.Find(Installed, " Desktop - French"));
        var twice = new[] { FakeSpeech.Hortense, FakeSpeech.Hortense with { Id = "VOICE_frCA_Hortense", Name = "Microsoft Hortense - French (Canada)", Language = "fr-CA" } };
        Assert.Null(SpeechVoices.Find(twice, "Microsoft Hortense Desktop - French"));
    }

    [Theory]
    [InlineData("Microsoft Denise Online (Natural) - French (France)")]
    [InlineData("Microsoft Hortense")]
    [InlineData("microsoft julie - french (france)")]
    [InlineData(" - French (France)")]
    [InlineData("Google français")]
    public void A_voice_read_online_or_a_name_that_no_voice_bears_designates_none(string name) => Assert.Null(SpeechVoices.Find(Installed, name));

    [Fact]
    public async Task The_gate_reads_one_sentence_at_a_time()
    {
        using var gate = new SpeechGate(TimeSpan.FromMinutes(5));
        var first = new TaskCompletionSource<int>(TaskCreationOptions.RunContinuationsAsynchronously);
        var started = new TaskCompletionSource(TaskCreationOptions.RunContinuationsAsynchronously);
        var reading = gate.RunAsync(_ =>
        {
            started.SetResult();
            return first.Task;
        }, TestContext.Current.CancellationToken);
        await started.Task;
        var secondStarted = false;
        var second = gate.RunAsync(_ =>
        {
            secondStarted = true;
            return Task.FromResult(2);
        }, TestContext.Current.CancellationToken);

        await Task.Delay(200, TestContext.Current.CancellationToken);
        Assert.False(secondStarted);
        first.SetResult(1);

        Assert.Equal((1, 2), (await reading, await second));
        Assert.True(secondStarted);
    }

    /// <summary>
    /// The reading never answers and never ends: without its bound the test would wait for ever, its own timeout fails
    /// it instead. The request is answered at the bound; the gate opens again after the time left to a reading given up.
    /// </summary>
    [Fact(Timeout = 30_000)]
    public async Task A_reading_beyond_the_bound_is_given_up_and_the_gate_opens_again()
    {
        using var gate = new SpeechGate(TimeSpan.FromMilliseconds(300), TimeSpan.FromMilliseconds(100));
        var given = CancellationToken.None;

        await Assert.ThrowsAnyAsync<OperationCanceledException>(() => gate.RunAsync<int>(token =>
        {
            given = token;
            return new TaskCompletionSource<int>().Task;
        }, TestContext.Current.CancellationToken));

        Assert.True(given.IsCancellationRequested);
        Assert.Equal(3, await gate.RunAsync(_ => Task.FromResult(3), TestContext.Current.CancellationToken));
    }

    /// <summary>
    /// M4 of the review: a reading given up still has to end (its engine stopped, its files released). The request is
    /// answered at the bound, but the gate stays closed until that end: the next reading does not start beside it.
    /// </summary>
    [Fact(Timeout = 30_000)]
    public async Task The_gate_opens_only_once_a_reading_given_up_has_ended()
    {
        using var gate = new SpeechGate(TimeSpan.FromMilliseconds(300), TimeSpan.FromMinutes(5));
        var ending = new TaskCompletionSource<int>(TaskCreationOptions.RunContinuationsAsynchronously);
        var clock = System.Diagnostics.Stopwatch.StartNew();

        await Assert.ThrowsAnyAsync<OperationCanceledException>(() => gate.RunAsync(_ => ending.Task, TestContext.Current.CancellationToken));
        var answered = clock.Elapsed;
        var nextStarted = false;
        var busy = await Assert.ThrowsAsync<SpeechGateBusyException>(() => gate.RunAsync(_ =>
        {
            nextStarted = true;
            return Task.FromResult(0);
        }, TestContext.Current.CancellationToken));
        ending.SetException(new InvalidOperationException("The engine was stopped."));

        Assert.True(answered < TimeSpan.FromSeconds(5), $"The request given up was answered after {answered}.");
        Assert.False(nextStarted);
        Assert.IsNotAssignableFrom<OperationCanceledException>(busy);
        // The gate opens when the reading given up ends; a request waits for that moment within its own bound.
        for (var attempt = 0; ; attempt++)
        {
            try
            {
                Assert.Equal(7, await gate.RunAsync(_ => Task.FromResult(7), TestContext.Current.CancellationToken));
                break;
            }
            catch (SpeechGateBusyException) when (attempt < 20)
            {
                // The end of the reading given up is on its way.
            }
        }
    }

    /// <summary>A request whose bound passes while another reading holds the gate read nothing: it is told busy, not given up as a voice that failed.</summary>
    [Fact(Timeout = 30_000)]
    public async Task A_request_whose_bound_passes_while_it_waits_for_the_gate_is_told_busy()
    {
        using var gate = new SpeechGate(TimeSpan.FromMilliseconds(300));
        var held = new TaskCompletionSource<int>(TaskCreationOptions.RunContinuationsAsynchronously);
        var started = new TaskCompletionSource(TaskCreationOptions.RunContinuationsAsynchronously);
        var holding = gate.RunAsync(token =>
        {
            started.SetResult();
            // A reading that ends on its own time, whatever its bound.
            return held.Task;
        }, TestContext.Current.CancellationToken);
        await started.Task;
        var read = false;

        await Assert.ThrowsAsync<SpeechGateBusyException>(() => gate.RunAsync(_ =>
        {
            read = true;
            return Task.FromResult(4);
        }, TestContext.Current.CancellationToken));

        // Given up before it may end: the two bounds pass at almost the same moment, and a reading that ends first answers.
        await Assert.ThrowsAnyAsync<OperationCanceledException>(() => holding);
        held.SetResult(1);
        Assert.False(read);
    }

    /// <summary>
    /// The bound of a reading grows with the length of its text (3.6, lot 12): 30 seconds for the shortest, 45
    /// milliseconds more for each character, 120 seconds for the longest text of the route and never more.
    /// </summary>
    [Theory]
    [InlineData(0, 30_000)]
    [InlineData(1, 30_045)]
    [InlineData(100, 34_500)]
    [InlineData(800, 66_000)]
    [InlineData(2000, 120_000)]
    [InlineData(100_000, 120_000)]
    [InlineData(-5, 30_000)]
    public void The_bound_of_the_host_grows_with_the_length_of_the_text_up_to_its_ceiling(int characters, int milliseconds)
    {
        using var gate = new SpeechGate(SpeechGate.DefaultBound);

        Assert.Equal(TimeSpan.FromMilliseconds(milliseconds), gate.BoundFor(characters));
    }

    /// <summary>
    /// The voices of the video alone (VOICEVOX Nemo, 3.6, lot 12) have their own rule, from the measures of the lot: 45
    /// seconds for the shortest text, 700 milliseconds more for each character, ten minutes at most; a Japanese sentence
    /// of 400 characters has 325 seconds, where the rule of the other voices, which keep it, gives 48.
    /// </summary>
    [Theory]
    [InlineData(0, 45_000, 30_000)]
    [InlineData(23, 61_100, 31_035)]
    [InlineData(400, 325_000, 48_000)]
    [InlineData(700, 535_000, 61_500)]
    [InlineData(793, 600_000, 65_685)]
    [InlineData(2000, 600_000, 120_000)]
    [InlineData(-5, 45_000, 30_000)]
    public void The_voices_of_the_video_alone_have_a_bound_of_their_own_the_other_voices_keep_theirs(int characters, int video, int other)
    {
        using var gate = new SpeechGate(SpeechGate.DefaultBound);

        Assert.Equal((TimeSpan.FromMilliseconds(video), TimeSpan.FromMilliseconds(other), TimeSpan.FromMilliseconds(other)),
            (gate.BoundFor(characters, video: true), gate.BoundFor(characters, video: false), gate.BoundFor(characters)));
    }

    /// <summary>The same reading, longer than the rule of the other voices gives its text: given up for another voice, read for a voice of the video alone.</summary>
    [Fact(Timeout = 30_000)]
    public async Task A_reading_of_a_voice_of_the_video_alone_is_held_to_its_own_bound()
    {
        using var gate = new SpeechGate(TimeSpan.FromMilliseconds(300), TimeSpan.FromMilliseconds(100), TimeSpan.FromMilliseconds(1), TimeSpan.FromSeconds(20))
        {
            VideoBound = TimeSpan.FromMilliseconds(300),
            VideoPerCharacter = TimeSpan.FromMilliseconds(10),
            VideoCeiling = TimeSpan.FromSeconds(20),
        };
        static async Task<int> Slow(CancellationToken token)
        {
            await Task.Delay(TimeSpan.FromMilliseconds(1500), token);
            return 7;
        }

        await Assert.ThrowsAnyAsync<OperationCanceledException>(() => gate.RunAsync(Slow, 400, video: false, TestContext.Current.CancellationToken));
        var read = await gate.RunAsync(Slow, 400, video: true, TestContext.Current.CancellationToken);

        Assert.Equal(7, read);
    }

    /// <summary>A gate whose bound of the shortest text is beyond its ceiling keeps that bound: a text never has less than the shortest.</summary>
    [Fact]
    public void The_bound_of_a_text_is_never_under_the_bound_of_the_shortest()
    {
        using var gate = new SpeechGate(TimeSpan.FromMinutes(5));

        Assert.Equal(TimeSpan.FromMinutes(5), gate.BoundFor(2000));
    }

    /// <summary>The same reading, longer than the bound of the shortest text: given up for a short text, read for a long one, whose bound is longer.</summary>
    [Fact(Timeout = 30_000)]
    public async Task A_reading_longer_than_the_bound_of_a_short_text_is_read_when_its_text_is_long()
    {
        using var gate = new SpeechGate(TimeSpan.FromMilliseconds(300), TimeSpan.FromMilliseconds(100), TimeSpan.FromMilliseconds(10), TimeSpan.FromSeconds(20));
        static async Task<int> Slow(CancellationToken token)
        {
            await Task.Delay(TimeSpan.FromMilliseconds(1500), token);
            return 9;
        }

        await Assert.ThrowsAnyAsync<OperationCanceledException>(() => gate.RunAsync(Slow, 10, TestContext.Current.CancellationToken));
        var read = await gate.RunAsync(Slow, 1500, TestContext.Current.CancellationToken);

        Assert.Equal(9, read);
        Assert.Equal((TimeSpan.FromMilliseconds(400), TimeSpan.FromMilliseconds(15_300), TimeSpan.FromSeconds(20)), (gate.BoundFor(10), gate.BoundFor(1500), gate.BoundFor(5000)));
    }

    /// <summary>
    /// M6 of the review, the narrow race between a sentence asked ahead and the sentence said: a request that waited a
    /// moment for the gate keeps the whole of its bound for its reading. The wait and the reading together pass the
    /// bound here, each one alone does not: the sentence is read.
    /// </summary>
    [Fact(Timeout = 30_000)]
    public async Task The_time_of_a_reading_starts_when_it_has_the_gate_not_when_it_is_asked()
    {
        using var gate = new SpeechGate(TimeSpan.FromSeconds(3));
        var started = new TaskCompletionSource(TaskCreationOptions.RunContinuationsAsynchronously);
        var first = gate.RunAsync(async token =>
        {
            started.SetResult();
            await Task.Delay(TimeSpan.FromSeconds(2), token);
            return 1;
        }, TestContext.Current.CancellationToken);
        await started.Task;

        var second = gate.RunAsync(async token =>
        {
            await Task.Delay(TimeSpan.FromSeconds(2), token);
            return 2;
        }, TestContext.Current.CancellationToken);

        Assert.Equal((1, 2), (await first, await second));
    }

    /// <summary>A request given up while it waits for the gate never read, and it neither took nor gave back the place of another.</summary>
    [Fact]
    public async Task A_request_given_up_while_it_waits_leaves_the_gate_as_it_was()
    {
        using var gate = new SpeechGate(TimeSpan.FromMinutes(5));
        var held = new TaskCompletionSource<int>(TaskCreationOptions.RunContinuationsAsynchronously);
        var started = new TaskCompletionSource(TaskCreationOptions.RunContinuationsAsynchronously);
        var holding = gate.RunAsync(_ =>
        {
            started.SetResult();
            return held.Task;
        }, TestContext.Current.CancellationToken);
        await started.Task;
        using var leaving = CancellationTokenSource.CreateLinkedTokenSource(TestContext.Current.CancellationToken);
        var read = false;
        var waiting = gate.RunAsync(_ =>
        {
            read = true;
            return Task.FromResult(4);
        }, leaving.Token);

        await leaving.CancelAsync();
        await Assert.ThrowsAnyAsync<OperationCanceledException>(() => waiting);
        held.SetResult(1);

        Assert.Equal(1, await holding);
        Assert.False(read);
        Assert.Equal(5, await gate.RunAsync(_ => Task.FromResult(5), TestContext.Current.CancellationToken));
    }
}
