// LocalSpeechTests.cs
// The local voices of the host without the host (3.6, lot 12), with engines that start nothing: the voices offered under their reserved names, found by name beside those of Windows, read at the pace given; none on a processor without AVX2, with an engine missing or a file changed.

using Microsoft.Extensions.Options;
using Topogenia.Host.Api.Presentation;
using Topogenia.Host.Composition;
using Topogenia.Host.Speech;
using Topogenia.Host.Tests.Desktop;
using Topogenia.LocalVoice;

namespace Topogenia.Host.Tests.Speech;

public sealed class LocalSpeechTests : IDisposable
{
    private static readonly InstalledVoice Japanese = new("local-voice:ja", "Topogenia local voice (ja)", "Topogenia local voice (ja)", "ja-JP");

    private static readonly InstalledVoice French = new("local-voice:fr", "Topogenia local voice (fr)", "Topogenia local voice (fr)", "fr-FR");

    private readonly LocalVoiceFolder folder = new();
    private readonly FakeLocalEngines engines = new();

    public void Dispose() => folder.Dispose();

    private static CancellationToken Token => TestContext.Current.CancellationToken;

    private LocalSpeech Local(bool avx2 = true) => new(folder.Options(avx2), folder.Table, engines);

    [Fact]
    public async Task The_local_voices_are_offered_under_a_reserved_identifier_a_stable_name_and_their_language()
    {
        await using var local = Local();

        var voices = local.Voices();

        Assert.Equal([Japanese, French], voices);
        Assert.All(voices, voice => Assert.True(LocalSpeech.IsLocal(voice)));
        Assert.False(LocalSpeech.IsLocal(FakeSpeech.Hortense));
        Assert.Equal("Topogenia local voice (en)", LocalSpeech.NameOf("en"));
    }

    [Fact]
    public async Task A_local_voice_is_found_by_its_exact_name_beside_the_voices_of_windows_and_by_no_other_name()
    {
        await using var local = Local();
        var united = new UnitedSpeech(new FakeSpeech(), local);

        var voices = united.Voices();

        Assert.Equal([FakeSpeech.Hortense, FakeSpeech.Julie, FakeSpeech.David, Japanese, French], voices);
        Assert.Equal(Japanese, SpeechVoices.Find(voices, "Topogenia local voice (ja)"));
        Assert.Equal(FakeSpeech.Hortense, SpeechVoices.Find(voices, "Microsoft Hortense - French (France)"));
        Assert.Null(SpeechVoices.Find(voices, "Topogenia local voice (de)"));
        Assert.Null(SpeechVoices.Find(voices, "topogenia local voice (ja)"));
        Assert.Equal([Japanese, French], new UnitedSpeech(null, local).Voices());
        Assert.Equal(3, new UnitedSpeech(new FakeSpeech(), null).Voices().Count);
    }

    [Theory]
    [InlineData(0.5, "2.3")]
    [InlineData(1, "1.15")]
    [InlineData(1.25, "0.92")]
    [InlineData(2, "0.575")]
    public async Task A_reading_goes_to_the_engine_of_its_voice_with_the_pace_and_a_voice_of_windows_goes_to_windows(double rate, string scale)
    {
        await using var local = Local();
        var windows = new FakeSpeech();
        var united = new UnitedSpeech(windows, local);

        var wave = await united.ReadAloudAsync("上長は 2 日以内に承認します。", Japanese, rate, Token);
        await united.ReadAloudAsync("Bonjour.", FakeSpeech.Hortense, rate, Token);

        var reading = Assert.Single(engines.Readings);
        Assert.Equal(Path.Combine(folder.Engines, LocalVoiceFolder.PiperName), reading.FileName);
        Assert.Equal((scale, "ja"), (FakeLocalEngines.Value(reading, "--length-scale"), FakeLocalEngines.Value(reading, "--language")));
        Assert.Equal(["上長は2日以内に承認します。"], engines.Lines);
        Assert.StartsWith(folder.Locations.WorkFolder, FakeLocalEngines.Value(reading, "--model"), StringComparison.Ordinal);
        Assert.Equal(500, WaveDuration.Milliseconds(wave));
        Assert.Equal(new[] { new SpeechCall("Bonjour.", FakeSpeech.Hortense, rate) }, windows.Calls);
    }

    /// <summary>The name of the product is said in katakana by the Japanese voice, whose engine fails on a Latin letter.</summary>
    [Fact]
    public async Task The_name_of_the_product_reaches_the_japanese_engine_in_katakana()
    {
        await using var local = Local();

        await local.ReadAloudAsync("Topogenia を開きます。", Japanese, 1, Token);

        Assert.Equal(["トポジェニアを開きます。"], engines.Lines);
    }

    /// <summary>A line without a word (a pictograph, dashes, empty tags) is a second of silence, and no engine starts for it.</summary>
    [Theory]
    [InlineData("\u2705")]
    [InlineData("\u26A0\uFE0F")]
    [InlineData("---")]
    [InlineData("\u2026")]
    [InlineData("<b></b>")]
    public async Task A_line_with_nothing_to_say_is_a_silence_and_starts_no_engine(string text)
    {
        await using var local = Local();

        foreach (var voice in new[] { Japanese, French })
            Assert.Equal(1000, WaveDuration.Milliseconds(await local.ReadAloudAsync(text, voice, 1, Token)));

        Assert.Empty(engines.Readings);
        Assert.Equal(500, WaveDuration.Milliseconds(await local.ReadAloudAsync("こんにちは。", Japanese, 1, Token)));
        Assert.Single(engines.Readings);
    }

    /// <summary>A list Windows fails to give is told by its type and leaves the local voices, which still read.</summary>
    [Fact]
    public async Task A_failure_of_the_voices_of_windows_leaves_the_local_voices()
    {
        await using var local = Local();
        var windows = new FakeSpeech { VoicesFailure = new UnauthorizedAccessException("The voices cannot be read.") };
        var told = new List<string>();
        var contained = new ContainedSpeech(windows, told.Add);
        var united = new UnitedSpeech(contained, local);

        Assert.Equal([Japanese, French], united.Voices());
        Assert.Equal((true, "UnauthorizedAccessException"), (contained.Failed, Assert.Single(told)));
        Assert.Equal(500, WaveDuration.Milliseconds(await united.ReadAloudAsync("こんにちは。", Japanese, 1, Token)));

        windows.VoicesFailure = null;
        Assert.Equal(5, united.Voices().Count);
        Assert.False(contained.Failed);
    }

    [Fact]
    public async Task A_processor_without_avx2_offers_no_local_voice_and_starts_nothing()
    {
        await using var local = Local(avx2: false);

        Assert.Empty(local.Voices());
        await Assert.ThrowsAsync<NotSupportedException>(() => local.ReadAloudAsync("こんにちは。", Japanese, 1, Token));
        Assert.Empty(engines.Commands);
    }

    [Fact]
    public async Task A_file_with_another_digest_removes_its_voice_and_a_reading_by_it_is_refused_before_anything_starts()
    {
        LocalVoiceFolder.Write(folder.JapanesePack, "model/fake.onnx", "fake-MODEL");
        await using var local = Local();

        Assert.Equal([French], local.Voices());
        await Assert.ThrowsAsync<VoicePackIntegrityException>(() => local.ReadAloudAsync("こんにちは。", Japanese, 1, Token));
        Assert.Empty(engines.Readings);
    }

    [Fact]
    public async Task An_engine_changed_is_never_started()
    {
        LocalVoiceFolder.Write(folder.Engines, LocalVoiceFolder.PiperName, "fake-PIPER");
        await using var local = Local();

        Assert.Equal([French], local.Voices());
        await Assert.ThrowsAsync<VoicePackIntegrityException>(() => local.ReadAloudAsync("こんにちは。", Japanese, 1, Token));
        Assert.DoesNotContain(engines.Commands, command => command.FileName.EndsWith(LocalVoiceFolder.PiperName, StringComparison.Ordinal));
    }

    [Fact]
    public async Task Without_the_engines_no_local_voice_is_offered()
    {
        File.Delete(Path.Combine(folder.Engines, LocalVoiceFolder.PiperName));
        await using var japaneseMissing = Local();
        Assert.Equal([French], japaneseMissing.Voices());
        await Assert.ThrowsAsync<VoicePackMissingFileException>(() => japaneseMissing.ReadAloudAsync("こんにちは。", Japanese, 1, Token));

        Directory.Delete(folder.Engines, recursive: true);
        await using var none = Local();
        Assert.Empty(none.Voices());
        Assert.Empty(engines.Readings);
    }

    /// <summary>An executable in a pack, even the official one, refuses the pack: no executable comes from a pack.</summary>
    [Fact]
    public async Task A_pack_that_holds_an_executable_is_refused()
    {
        LocalVoiceFolder.Write(folder.JapanesePack, "bin/" + LocalVoiceFolder.PiperName, "fake-piper");
        await using var local = Local();

        Assert.Equal([French], local.Voices());
        await Assert.ThrowsAsync<VoicePackUnknownFileException>(() => local.ReadAloudAsync("こんにちは。", Japanese, 1, Token));
        Assert.Empty(engines.Readings);
    }

    /// <summary>
    /// The journal of the host gets, beside the voices offered and refused, each start made to know whether an engine
    /// runs, with its exit code and its time; an engine that does not start has them in its refusal too. Neither a path
    /// nor a text is written.
    /// </summary>
    [Fact]
    public async Task The_journal_of_the_host_gets_the_exit_code_and_the_time_of_each_start_of_an_engine_asked_its_version()
    {
        var journal = new CapturingLogger<SpeechVoicesApi>();
        var desktop = Options.Create(new ProductOptions { Mode = HostMode.Desktop });
        await using var local = Local();

        var offered = await new SpeechVoicesApi(desktop, journal, local).ReadAsync(Token);

        Assert.Equal(2, offered.Count);
        Assert.Equal(3, journal.Lines.Count);
        Assert.All(journal.Lines.Take(2).Zip(["ja", "fr"]), line =>
            Assert.Matches($@"^The engine of the local voice of '{line.Second}' was asked its version: exit code 0, \d+ ms\.$", line.First));
        Assert.Equal("Local voices offered: 2 (ja-JP, fr-FR).", journal.Lines[^1]);

        engines.VersionCode = unchecked((int)0xC0000135);
        journal.Lines.Clear();
        await using var blocked = Local();

        Assert.Empty(await new SpeechVoicesApi(desktop, journal, blocked).ReadAsync(Token));

        Assert.Equal(2, journal.Lines.Count(line => line.Contains("was asked its version: exit code -1073741515, ", StringComparison.Ordinal)));
        Assert.Equal(2, journal.Lines.Count(line => line.Contains("is not offered: the engine did not start (exit code -1073741515, ", StringComparison.Ordinal)));
        Assert.DoesNotContain(journal.Lines, line => line.Contains(folder.Root, StringComparison.OrdinalIgnoreCase));
    }

    /// <summary>
    /// A pack that fails its check of integrity leaves one sober line in the journal of the host: the language and the
    /// reason, the file by the name the table gives it, no path of the computer.
    /// </summary>
    [Fact]
    public async Task The_journal_of_the_host_gets_the_language_and_the_reason_of_a_pack_that_fails_its_check_without_a_path()
    {
        LocalVoiceFolder.Write(folder.JapanesePack, "model/fake.onnx", "fake-MODEL");
        var journal = new CapturingLogger<SpeechVoicesApi>();
        await using var local = Local();

        var offered = await new SpeechVoicesApi(Options.Create(new ProductOptions { Mode = HostMode.Desktop }), journal, local).ReadAsync(Token);

        Assert.Equal(["fr-FR"], offered.Select(voice => voice.Language));
        Assert.Contains("The local voice of 'ja' is not offered: a file is not the official one (model/fake.onnx, in the pack).", journal.Lines);
        Assert.DoesNotContain(journal.Lines, line => line.Contains(folder.Root, StringComparison.OrdinalIgnoreCase) || line.Contains(Path.GetTempPath(), StringComparison.OrdinalIgnoreCase));
    }

    [Fact]
    public void The_desktop_mode_looks_for_the_engines_in_the_application_for_the_packs_there_first_then_in_the_data_of_the_account_where_the_engines_work()
    {
        var data = Path.Combine(Path.GetTempPath(), "local-voice-data");
        var paths = Topogenia.Host.Desktop.DesktopPaths.Of(new Topogenia.Host.Composition.DesktopOptions { Folder = data });

        var options = LocalSpeechOptions.Of(paths);

        var voice = Path.Combine(AppContext.BaseDirectory, "voice");
        Assert.Equal(Path.Combine(voice, "engines"), options.Locations.EnginesFolder);
        Assert.Equal([Path.Combine(voice, "packs"), Path.Combine(paths.Folder, "voices")], options.Locations.PackRoots);
        // The engines work in the data of the account, never in the folder of the application.
        Assert.Equal(Path.Combine(paths.Folder, "voice-cache"), options.Locations.WorkFolder);
        Assert.False(options.Locations.WorkFolder.StartsWith(AppContext.BaseDirectory, StringComparison.OrdinalIgnoreCase));
        Assert.Null(options.WarmIdle);
        Assert.Equal(System.Runtime.Intrinsics.X86.Avx2.IsSupported, options.Avx2Supported);
    }
}
