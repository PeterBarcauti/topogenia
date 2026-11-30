// SpeechPartsTests.cs
// The parts of the voice of a sentence (3.5, lot 13): the duration read from the header of a WAV file of PCM and the files that have none, the voice a name of the browser designates, the gate of one reading at a time within its bound.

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

    /// <summary>The reading never answers: without its bound the test would wait for ever, its own timeout fails it instead.</summary>
    [Fact(Timeout = 30_000)]
    public async Task A_reading_beyond_the_bound_is_given_up_and_the_gate_opens_again()
    {
        using var gate = new SpeechGate(TimeSpan.FromMilliseconds(300));
        var given = CancellationToken.None;

        await Assert.ThrowsAnyAsync<OperationCanceledException>(() => gate.RunAsync<int>(token =>
        {
            given = token;
            return new TaskCompletionSource<int>().Task;
        }, TestContext.Current.CancellationToken));

        Assert.True(given.IsCancellationRequested);
        Assert.Equal(3, await gate.RunAsync(_ => Task.FromResult(3), TestContext.Current.CancellationToken));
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
