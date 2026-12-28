// VoicevoxNemoTests.cs
// The optional voice VOICEVOX Nemo with a fake library and a fake pack (the real files are not on the computer of the tests): nothing without a pack, the voices offered when the pack and the library pass their check, a refusal told with its reason otherwise, a text read in segments by the voice and the pace asked, the voice given back.

namespace Topogenia.LocalVoice.Tests;

/// <summary>
/// The library of VOICEVOX in memory: every loading and every segment read are kept; a segment answers a sound of a
/// tenth of a second, or what <see cref="Refuse"/> says.
/// </summary>
public sealed class FakeVoicevox : IVoicevoxLibrary
{
    private readonly Lock guard = new();
    private readonly List<(string Core, string Runtime)> loads = [];
    private readonly List<(string Dictionary, string Model, int Threads)> opens = [];
    private readonly List<(string Text, uint Style, double Speed)> readings = [];

    public bool Refuse { get; set; }

    public int Disposed { get; private set; }

    /// <summary>Called before each segment is read: a test cancels there.</summary>
    public Action<int>? Reading { get; set; }

    public IReadOnlyList<(string Core, string Runtime)> Loads
    {
        get
        {
            lock (guard)
                return [.. loads];
        }
    }

    public IReadOnlyList<(string Dictionary, string Model, int Threads)> Opens
    {
        get
        {
            lock (guard)
                return [.. opens];
        }
    }

    public IReadOnlyList<(string Text, uint Style, double Speed)> Readings
    {
        get
        {
            lock (guard)
                return [.. readings];
        }
    }

    /// <summary>The libraries loaded before the core at each loading, in their order.</summary>
    public IReadOnlyList<IReadOnlyList<string>> Dependencies
    {
        get
        {
            lock (guard)
                return [.. dependencies];
        }
    }

    private readonly List<IReadOnlyList<string>> dependencies = [];

    public void Load(IReadOnlyList<string> dependencies, string corePath, string runtimePath)
    {
        if (Refuse)
            throw new DllNotFoundException("fake");
        lock (guard)
        {
            this.dependencies.Add([.. dependencies]);
            loads.Add((corePath, runtimePath));
        }
    }

    public IVoicevoxSession Open(string dictionaryFolder, string modelPath, int threads)
    {
        lock (guard)
            opens.Add((dictionaryFolder, modelPath, threads));
        return new Session(this);
    }

    private sealed class Session(FakeVoicevox owner) : IVoicevoxSession
    {
        public byte[] Read(string text, uint style, double speed)
        {
            int count;
            lock (owner.guard)
            {
                owner.readings.Add((text, style, speed));
                count = owner.readings.Count;
            }
            owner.Reading?.Invoke(count);
            return FakeEngines.Wave;
        }

        public void Dispose() => owner.Disposed++;
    }
}

public sealed class VoicevoxNemoTests : IDisposable
{
    private const string Core = "voicevox_core.dll";
    private const string Runtime = "voicevox_onnxruntime.dll";
    private const string Model = "model/n0.vvm";
    private const string Dictionary = "dict/open_jtalk_dic_utf_8-1.11/";

    private static readonly (string Path, string Role, string Text)[] PackFiles =
    [
        (Model, VoiceFileRoles.Model, "fake-vvm"), (Dictionary + "sys.dic", VoicevoxNemoFiles.DictionaryRole, "fake-dic"),
        (Dictionary + "matrix.bin", VoicevoxNemoFiles.DictionaryRole, "fake-matrix"),
    ];

    private readonly string root = Path.Combine(Path.GetTempPath(), "voicevox-nemo-test-" + Path.GetRandomFileName());
    private readonly FakeVoicevox library = new();
    private readonly List<(string Pack, string Reason)> refusals = [];

    public VoicevoxNemoTests()
    {
        VoiceFolder.Write(Library, Core, "fake-core");
        VoiceFolder.Write(Library, Runtime, "fake-runtime");
        Directory.CreateDirectory(Shipped);
        Directory.CreateDirectory(Dropped);
        Table = new VoiceFileTable(
            [new(VoiceEngineKind.VoicevoxCore, VoiceFolder.Entry(Core, VoiceFileRoles.Library, "fake-core"), [VoiceFolder.Entry(Runtime, VoiceFileRoles.Library, "fake-runtime")])],
            [new(VoicevoxNemoFiles.PackFolder, VoiceEngineKind.VoicevoxCore, VoicevoxNemoFiles.Credit, [.. PackFiles.Select(file => VoiceFolder.Entry(file.Path, file.Role, file.Text))])]);
    }

    private string Library => Path.Combine(root, "voicevox");

    private string Shipped => Path.Combine(root, "packs");

    private string Dropped => Path.Combine(root, "voices");

    private string Pack => Path.Combine(Dropped, VoicevoxNemoFiles.PackFolder);

    private VoiceFileTable Table { get; }

    private static CancellationToken Token => TestContext.Current.CancellationToken;

    public void Dispose()
    {
        if (Directory.Exists(root))
            Directory.Delete(root, recursive: true);
    }

    private void DropPack()
    {
        foreach (var (path, _, text) in PackFiles)
            VoiceFolder.Write(Pack, path, text);
        VoiceFolder.Write(Pack, VoiceFileTable.DescriptionFileName, "{ \"name\": \"VOICEVOX Nemo\" }");
    }

    private VoicevoxNemoSynthesizer Voice(TimeSpan? idle = null) =>
        new(new VoicevoxNemoOptions(new VoiceLocations(Library, [Shipped, Dropped], Path.Combine(root, "work")), idle, Threads: 4), Table, library);

    private IReadOnlyList<LocalVoice> Offered(VoicevoxNemoSynthesizer voice) => voice.AvailableVoices((pack, reason) => refusals.Add((pack, reason)));

    [Fact]
    public async Task Without_a_pack_nothing_is_offered_nothing_is_told_and_the_library_is_not_looked_at()
    {
        Directory.Delete(Library, recursive: true);
        await using var voice = Voice();

        Assert.Empty(Offered(voice));
        Assert.Empty(refusals);
        Assert.Empty(library.Loads);
    }

    [Fact]
    public async Task A_pack_and_a_library_that_pass_the_check_offer_the_two_voices_and_the_library_is_loaded_once_from_its_checked_files()
    {
        DropPack();
        await using var voice = Voice();

        var offered = Offered(voice);
        var again = Offered(voice);

        Assert.Equal([new LocalVoice(VoiceLanguages.Japanese, VoiceEngineKind.VoicevoxCore, "女声1"), new LocalVoice(VoiceLanguages.Japanese, VoiceEngineKind.VoicevoxCore, "男声2")], offered);
        Assert.Equal(offered, again);
        Assert.Empty(refusals);
        Assert.Equal([(Path.Combine(Library, Core), Path.Combine(Library, Runtime))], library.Loads);
        Assert.Empty(library.Opens);
    }

    /// <summary>
    /// A folder of engines with the four libraries of Visual C++ of a table of the product, and a synthesizer told to
    /// load them from there before the library of VOICEVOX.
    /// </summary>
    private (VoicevoxNemoSynthesizer Voice, string Engines) WithRuntime()
    {
        var engines = Path.Combine(root, "engines");
        foreach (var name in VoiceFileTable.PiperPlusLibraryNames)
            VoiceFolder.Write(engines, name, "fake " + name);
        var product = new VoiceFileTable(
            [new(VoicevoxNemoFiles.RuntimeLibrariesEngine, VoiceFolder.Entry("engine.exe", VoiceFileRoles.Executable, "fake engine"),
                [.. VoiceFileTable.PiperPlusLibraryNames.Select(name => VoiceFolder.Entry(name, VoiceFileRoles.Library, "fake " + name))])],
            []);
        var voice = new VoicevoxNemoSynthesizer(new VoicevoxNemoOptions(new VoiceLocations(Library, [Shipped, Dropped], Path.Combine(root, "work")), RuntimeFolder: engines),
            Table, library, product);
        return (voice, engines);
    }

    [Fact]
    public async Task The_libraries_of_Visual_Cpp_of_the_folder_of_the_engines_are_loaded_before_the_core_in_their_order_from_their_checked_files()
    {
        DropPack();
        var (voice, engines) = WithRuntime();
        await using var _ = voice;

        Assert.Equal(2, Offered(voice).Count);
        using var wave = new MemoryStream();
        await voice.SynthesizeAsync("こんにちは。", "女声1", 1, wave, Token);

        Assert.Empty(refusals);
        Assert.Equal(["vcruntime140.dll", "vcruntime140_1.dll", "msvcp140.dll", "msvcp140_1.dll"], VoiceFileTable.PiperPlusLibraryNames);
        Assert.All(library.Dependencies, loaded => Assert.Equal(VoiceFileTable.PiperPlusLibraryNames.Select(name => Path.Combine(engines, name)), loaded));
        Assert.Equal(2, library.Dependencies.Count);
        // The executable of the engine is neither needed nor read: the libraries alone stand in this folder.
        Assert.False(File.Exists(Path.Combine(engines, "engine.exe")));
    }

    [Fact]
    public async Task A_library_of_Visual_Cpp_of_another_digest_or_an_unknown_file_beside_it_refuses_the_voice_and_loads_nothing()
    {
        DropPack();
        var (voice, engines) = WithRuntime();
        await using (voice)
        {
            VoiceFolder.Write(engines, "msvcp140.dll", "fake msvcp140.dlX");
            Assert.Empty(Offered(voice));
        }
        var (other, otherEngines) = WithRuntime();
        await using (other)
        {
            VoiceFolder.Write(otherEngines, "version.dll", "rogue");
            Assert.Empty(Offered(other));
        }

        Assert.Equal(2, refusals.Count);
        Assert.StartsWith(nameof(VoicePackIntegrityException), refusals[0].Reason, StringComparison.Ordinal);
        Assert.StartsWith(nameof(VoicePackUnknownFileException), refusals[1].Reason, StringComparison.Ordinal);
        Assert.Empty(library.Loads);
    }

    [Fact]
    public async Task A_file_that_the_table_does_not_hold_refuses_the_pack_with_its_reason_and_loads_nothing()
    {
        DropPack();
        VoiceFolder.Write(Pack, "model/other.dll", "rogue");
        await using var voice = Voice();

        Assert.Empty(Offered(voice));
        var (pack, reason) = Assert.Single(refusals);
        Assert.Equal(VoicevoxNemoFiles.PackFolder, pack);
        Assert.StartsWith(nameof(VoicePackUnknownFileException), reason, StringComparison.Ordinal);
        Assert.Empty(library.Loads);
    }

    [Fact]
    public async Task A_file_of_another_digest_refuses_the_pack_with_its_reason()
    {
        DropPack();
        VoiceFolder.Write(Pack, Model, "fake-vvX");
        await using var voice = Voice();

        Assert.Empty(Offered(voice));
        Assert.StartsWith(nameof(VoicePackIntegrityException), Assert.Single(refusals).Reason, StringComparison.Ordinal);
        Assert.Empty(library.Loads);
    }

    [Fact]
    public async Task A_pack_without_the_library_of_the_product_is_refused_with_its_reason()
    {
        DropPack();
        File.Delete(Path.Combine(Library, Runtime));
        await using var voice = Voice();

        Assert.Empty(Offered(voice));
        Assert.StartsWith(nameof(VoicePackMissingFileException), Assert.Single(refusals).Reason, StringComparison.Ordinal);
        Assert.Empty(library.Loads);
    }

    [Fact]
    public async Task A_library_that_Windows_refuses_is_told_and_offers_nothing()
    {
        DropPack();
        library.Refuse = true;
        await using var voice = Voice();

        Assert.Empty(Offered(voice));
        Assert.Equal((VoicevoxNemoFiles.PackFolder, "the library of VOICEVOX did not load"), Assert.Single(refusals));
    }

    [Fact]
    public async Task A_long_text_is_read_in_short_segments_by_the_voice_and_the_pace_asked_and_joined_into_one_wave()
    {
        DropPack();
        await using var voice = Voice();
        var sentence = "工程の手順を確認してから、次の作業に進みます。";
        var text = string.Concat(Enumerable.Repeat(sentence, 12));
        using var wave = new MemoryStream();

        var result = await voice.SynthesizeAsync(text, "女声1", 3, wave, Token);

        // One segment per sentence: a reading given up waits for one sentence only.
        Assert.Equal(12, library.Readings.Count);
        Assert.All(library.Readings, reading =>
        {
            Assert.Equal(10005u, reading.Style);
            Assert.Equal(VoicevoxNemoSynthesizer.RateMax, reading.Speed);
            Assert.Equal(sentence, reading.Text);
        });
        Assert.Equal(VoiceEngineKind.VoicevoxCore, result.Engine);
        Assert.Equal(VoicevoxNemoSynthesizer.RateMax, result.Rate);
        Assert.Equal(wave.Length, result.ByteCount);
        Assert.True(wave.Length > FakeEngines.Wave.Length * library.Readings.Count / 2);
        var (dictionary, model, threads) = Assert.Single(library.Opens);
        Assert.Equal(Path.Combine(Pack, "dict", "open_jtalk_dic_utf_8-1.11"), dictionary);
        Assert.Equal(Path.Combine(Pack, "model", "n0.vvm"), model);
        Assert.Equal(4, threads);
    }

    [Fact]
    public async Task A_sentence_keeps_its_closing_quote_and_a_sentence_too_long_is_cut_again_where_it_pauses()
    {
        DropPack();
        await using var voice = Voice();
        var clause = "工程の手順を確認してから、";
        var longSentence = string.Concat(Enumerable.Repeat(clause, 14)) + "進みます。";
        using var wave = new MemoryStream();

        await voice.SynthesizeAsync("「確認します。」次へ進みます！" + longSentence, "女声1", 1, wave, Token);

        var texts = library.Readings.Select(reading => reading.Text).ToList();
        Assert.Equal(["「確認します。」", "次へ進みます！"], texts.Take(2));
        Assert.True(texts.Count > 3);
        Assert.All(texts.Skip(2), text => Assert.InRange(text.Length, 1, 120));
        Assert.Equal(longSentence, string.Concat(texts.Skip(2)));
    }

    [Fact]
    public async Task The_name_of_the_product_is_said_as_given_and_the_male_voice_reads_with_its_style()
    {
        DropPack();
        await using var voice = new VoicevoxNemoSynthesizer(new VoicevoxNemoOptions(new VoiceLocations(Library, [Shipped, Dropped], Path.Combine(root, "work")),
            JapaneseWords: new Dictionary<string, string> { ["Topogenia"] = "トポジェニア" }), Table, library);
        using var wave = new MemoryStream();

        await voice.SynthesizeAsync("Topogenia で作成。", "男声2", 1, wave, Token);

        var reading = Assert.Single(library.Readings);
        Assert.Equal(10000u, reading.Style);
        Assert.Contains("トポジェニア", reading.Text, StringComparison.Ordinal);
        Assert.DoesNotContain("Topogenia", reading.Text, StringComparison.Ordinal);
    }

    [Fact]
    public async Task A_name_that_is_not_a_voice_of_the_pack_reads_nothing_and_loads_nothing()
    {
        DropPack();
        await using var voice = Voice();
        using var wave = new MemoryStream();

        await Assert.ThrowsAsync<ArgumentException>(() => voice.SynthesizeAsync("こんにちは。", "fake-ja", 1, wave, Token));

        Assert.Empty(library.Opens);
        Assert.Equal(0, wave.Length);
    }

    [Fact]
    public async Task A_reading_without_a_valid_pack_is_refused_and_writes_nothing()
    {
        DropPack();
        VoiceFolder.Write(Pack, Model, "fake-vvX");
        await using var voice = Voice();
        using var wave = new MemoryStream();

        await Assert.ThrowsAsync<VoicePackIntegrityException>(() => voice.SynthesizeAsync("こんにちは。", "女声1", 1, wave, Token));

        Assert.Empty(library.Opens);
        Assert.Equal(0, wave.Length);
    }

    [Fact]
    public async Task A_reading_given_up_stops_between_two_segments_and_the_next_one_reads()
    {
        DropPack();
        await using var voice = Voice();
        using var cancel = CancellationTokenSource.CreateLinkedTokenSource(Token);
        library.Reading = count =>
        {
            if (count == 1)
                cancel.Cancel();
        };
        var text = string.Concat(Enumerable.Repeat("工程の手順を確認してから、次の作業に進みます。", 12));
        using var wave = new MemoryStream();

        await Assert.ThrowsAnyAsync<OperationCanceledException>(() => voice.SynthesizeAsync(text, "女声1", 1, wave, cancel.Token));
        library.Reading = null;
        await voice.SynthesizeAsync("こんにちは。", "女声1", 1, wave, Token);

        Assert.Equal(2, library.Readings.Count);
        Assert.Single(library.Opens);
    }

    [Fact]
    public async Task With_a_time_of_zero_the_voice_is_given_back_after_each_reading_and_loaded_again_for_the_next()
    {
        DropPack();
        await using var voice = Voice(TimeSpan.Zero);
        using var wave = new MemoryStream();

        await voice.SynthesizeAsync("こんにちは。", "女声1", 1, wave, Token);
        Assert.Equal(1, library.Disposed);
        await voice.SynthesizeAsync("こんにちは。", "女声1", 1, wave, Token);

        Assert.Equal(2, library.Opens.Count);
        Assert.Equal(2, library.Disposed);
    }

    [Fact]
    public async Task The_voice_kept_warm_is_given_back_when_the_synthesizer_is_disposed_of()
    {
        DropPack();
        var voice = Voice();
        using var wave = new MemoryStream();
        await voice.SynthesizeAsync("こんにちは。", "女声1", 1, wave, Token);
        Assert.Equal(0, library.Disposed);

        await voice.DisposeAsync();

        Assert.Equal(1, library.Disposed);
        // The files held while the voice was loaded are free again.
        File.Delete(Path.Combine(Pack, "model", "n0.vvm"));
    }

    [Fact]
    public async Task Prepared_the_voice_is_loaded_ahead_once_and_the_first_reading_finds_it_loaded()
    {
        DropPack();
        await using var voice = Voice();

        voice.Prepare();
        for (var waited = 0; library.Opens.Count == 0 && waited < 100; waited++)
            await Task.Delay(50, Token);
        using var wave = new MemoryStream();
        await voice.SynthesizeAsync("こんにちは。", "女声1", 1, wave, Token);

        Assert.Single(library.Opens);
        Assert.Single(library.Readings);
    }

    [Fact]
    public async Task With_a_time_of_zero_nothing_is_loaded_ahead()
    {
        DropPack();
        await using var voice = Voice(TimeSpan.Zero);

        voice.Prepare();
        await Task.Delay(200, Token);

        Assert.Empty(library.Opens);
    }

    [Fact]
    public void The_official_table_holds_the_library_and_the_pack_of_the_study_apart_from_the_voices_of_the_product()
    {
        var table = VoicevoxNemoFiles.Official;

        var engine = Assert.Single(table.Engines);
        var pack = Assert.Single(table.Packs);
        Assert.Equal(VoiceEngineKind.VoicevoxCore, engine.Kind);
        Assert.Equal(["voicevox_core.dll", "voicevox_onnxruntime.dll"], engine.Libraries.Prepend(engine.Executable).Select(file => file.RelativePath));
        Assert.Equal(VoicevoxNemoFiles.PackFolder, pack.Language);
        Assert.Equal(10, pack.Files.Count);
        Assert.Equal(VoiceFileRoles.Model, Assert.Single(pack.Files, file => file.RelativePath == "model/n0.vvm").Role);
        Assert.All(pack.Files.Concat(engine.Libraries).Append(engine.Executable), file =>
        {
            Assert.Matches("^[0-9a-f]{64}$", file.Sha256);
            Assert.True(file.Size > 0);
        });
        Assert.DoesNotContain(VoiceFileTable.Official.Packs, official => official.Language == pack.Language);
        Assert.DoesNotContain(VoiceFileTable.Official.Engines, official => official.Kind == VoiceEngineKind.VoicevoxCore);
        Assert.Equal([10005u, 10000u], VoicevoxNemoFiles.Voices.Select(voice => voice.Style));
    }
}
