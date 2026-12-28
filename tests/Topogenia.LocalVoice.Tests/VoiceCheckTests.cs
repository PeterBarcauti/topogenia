// VoiceCheckTests.cs
// The rule of safety of the local voice, with engines that start nothing: a voice is offered and read only when its engine and its pack hold the official files and nothing else; any other state starts no process at all.

namespace Topogenia.LocalVoice.Tests;

public sealed class VoiceCheckTests : IDisposable
{
    private readonly VoiceFolder folder = new();
    private readonly FakeEngines engines = new();

    public void Dispose() => folder.Dispose();

    private static CancellationToken Token => TestContext.Current.CancellationToken;

    private async Task<TFailure> RefusedAsync<TFailure>(string language = "ja")
        where TFailure : Exception
    {
        await using var voice = folder.Synthesizer(engines);
        Assert.DoesNotContain(voice.AvailableVoices(), offered => offered.Language == language);
        using var wave = new MemoryStream();
        var failure = await Assert.ThrowsAsync<TFailure>(() => voice.SynthesizeAsync("こんにちは。", language, 1, wave, Token));
        Assert.Equal(0, wave.Length);
        return failure;
    }

    [Fact]
    public async Task The_voices_whose_engine_and_pack_pass_the_check_are_offered_and_their_engine_is_asked_its_version_once()
    {
        await using var voice = folder.Synthesizer(engines);

        var offered = voice.AvailableVoices();
        var again = voice.AvailableVoices();

        Assert.Equal([new LocalVoice("ja", VoiceEngineKind.PiperPlus, "fake-ja"), new LocalVoice("fr", VoiceEngineKind.PocketTts, "fake-fr")], offered);
        Assert.Equal(offered, again);
        Assert.Equal([Path.Combine(folder.Engines, VoiceFolder.PiperName), Path.Combine(folder.Engines, VoiceFolder.PocketName)], engines.Commands.Select(command => command.FileName));
        Assert.All(engines.Commands, command =>
        {
            Assert.Equal(["--version"], command.Arguments);
            Assert.Equal(folder.Engines, command.WorkingFolder);
        });
    }

    [Fact]
    public async Task A_pack_that_is_missing_or_lacks_a_file_is_not_offered_and_starts_nothing()
    {
        Directory.Delete(Path.Combine(folder.Shipped, "ja"), recursive: true);
        File.Delete(Path.Combine(folder.Dropped, "ja", "model", "fake.onnx"));

        var failure = await RefusedAsync<VoicePackMissingFileException>();

        Assert.Equal(("ja", VoiceFolder.ModelPath), (failure.Subject, failure.File));
        Assert.DoesNotContain(folder.Root, failure.Message, StringComparison.OrdinalIgnoreCase);
        Directory.Delete(Path.Combine(folder.Dropped, "ja"), recursive: true);
        Assert.Equal("ja", (await RefusedAsync<VoicePackMissingFileException>()).File);
        Assert.Empty(engines.Readings);
    }

    [Theory]
    [InlineData("fake-MODEL")]
    [InlineData("fake-model and more")]
    public async Task A_file_of_a_pack_with_another_digest_or_another_size_is_refused_before_anything_starts(string content)
    {
        Directory.Delete(Path.Combine(folder.Dropped, "ja"), recursive: true);
        VoiceFolder.Write(Path.Combine(folder.Shipped, "ja"), VoiceFolder.ModelPath, content);

        var failure = await RefusedAsync<VoicePackIntegrityException>();

        Assert.Equal(("ja", VoiceFolder.ModelPath), (failure.Subject, failure.File));
        Assert.NotEqual(failure.ExpectedSha256, failure.ActualSha256);
        Assert.Empty(engines.Readings);
    }

    [Fact]
    public async Task An_engine_with_another_digest_is_never_started_not_even_for_its_version()
    {
        VoiceFolder.Write(folder.Engines, VoiceFolder.PiperName, "fake-PIPER");

        var failure = await RefusedAsync<VoicePackIntegrityException>();

        Assert.Equal((VoicePackException.EnginesSubject, VoiceFolder.PiperName), (failure.Subject, failure.File));
        Assert.DoesNotContain(engines.Commands, command => command.FileName.EndsWith(VoiceFolder.PiperName, StringComparison.Ordinal));
    }

    [Fact]
    public async Task An_engine_that_is_missing_offers_no_voice()
    {
        File.Delete(Path.Combine(folder.Engines, VoiceFolder.PiperName));

        var failure = await RefusedAsync<VoicePackMissingFileException>();

        Assert.Equal((VoicePackException.EnginesSubject, VoiceFolder.PiperName), (failure.Subject, failure.File));
        Directory.Delete(folder.Engines, recursive: true);
        await RefusedAsync<VoicePackMissingFileException>();
        // The other engine, whose file is there and passes, may be asked its version; the missing one starts nothing.
        Assert.DoesNotContain(engines.Commands, command => command.FileName.EndsWith(VoiceFolder.PiperName, StringComparison.Ordinal));
        Assert.Empty(engines.Readings);
    }

    /// <summary>A library dropped beside an engine would be loaded by Windows with it: every voice is refused.</summary>
    [Theory]
    [InlineData("version.dll")]
    [InlineData("more/readme.txt")]
    public async Task A_file_that_the_table_does_not_know_in_the_folder_of_the_engines_refuses_every_voice(string unknown)
    {
        VoiceFolder.Write(folder.Engines, unknown, "unknown");

        var failure = await RefusedAsync<VoicePackUnknownFileException>();

        Assert.Equal(VoicePackException.EnginesSubject, failure.Subject);
        await RefusedAsync<VoicePackUnknownFileException>("fr");
        Assert.Empty(engines.Commands);
    }

    /// <summary>No executable comes from a pack, and nothing that an engine would pick up beside its model: such a pack is refused whole.</summary>
    [Theory]
    [InlineData("bin/fake-piper.exe", false)]
    [InlineData("model/pinyin_single.json", false)]
    [InlineData("model/hidden.bin", true)]
    [InlineData("pack.json/inside.txt", false)]
    public async Task A_file_that_the_table_does_not_know_in_a_pack_refuses_the_pack(string unknown, bool hidden)
    {
        foreach (var root in new[] { folder.Shipped, folder.Dropped })
        {
            VoiceFolder.Write(Path.Combine(root, "ja"), unknown, "fake-piper");
            if (hidden)
                File.SetAttributes(Path.Combine(root, "ja", unknown.Replace('/', Path.DirectorySeparatorChar)), FileAttributes.Hidden | FileAttributes.System);
        }

        var failure = await RefusedAsync<VoicePackUnknownFileException>();

        Assert.Equal("ja", failure.Subject);
        Assert.Empty(engines.Readings);
    }

    /// <summary>The description of a pack is admitted at its root and never read: whatever it says, the table alone decides.</summary>
    [Fact]
    public async Task The_description_of_a_pack_is_never_read()
    {
        VoiceFolder.Write(Path.Combine(folder.Shipped, "ja"), "pack.json", "{ not json at all");
        await using var voice = folder.Synthesizer(engines);
        using var wave = new MemoryStream();

        await voice.SynthesizeAsync("こんにちは。", "ja", 1, wave, Token);

        Assert.Equal(2, voice.AvailableVoices().Count);
        Assert.StartsWith(folder.Engines, engines.Readings.Single().FileName, StringComparison.Ordinal);
    }

    [Fact]
    public async Task A_pack_dropped_stands_in_for_a_shipped_one_that_fails_and_neither_pack_is_ever_written()
    {
        // Nothing kept between two readings: each one starts from the check, and the test may change a file meanwhile.
        await using var voice = folder.Synthesizer(engines, TimeSpan.Zero);
        using var wave = new MemoryStream();
        var dropped = VoiceFolder.Listing(folder.Dropped);

        await voice.SynthesizeAsync("こんにちは。", "ja", 1, wave, Token);
        VoiceFolder.Write(Path.Combine(folder.Shipped, "ja"), VoiceFolder.ModelPath, "fake-MODEL");
        var shipped = VoiceFolder.Listing(folder.Shipped);
        await voice.SynthesizeAsync("こんにちは。", "ja", 1, wave, Token);

        Assert.Equal(2, engines.Readings.Count);
        Assert.Equal(shipped, VoiceFolder.Listing(folder.Shipped));
        Assert.Equal(dropped, VoiceFolder.Listing(folder.Dropped));
        Assert.All(engines.Readings, command => Assert.StartsWith(folder.Work, FakeEngines.Value(command, "--model"), StringComparison.Ordinal));
    }

    /// <summary>
    /// A list of the voices starts nothing and may answer on what it remembers of a file by its size and its date. A
    /// start reads every file whole: the first start of each engine, then the first reading; while an engine is kept,
    /// its files are held open and read no more.
    /// </summary>
    [Fact]
    public async Task A_list_remembers_a_digest_by_size_and_date_and_every_start_reads_its_files_whole()
    {
        await using var voice = folder.Synthesizer(engines);
        using var wave = new MemoryStream();

        voice.AvailableVoices();
        var first = voice.DigestsComputed;
        voice.AvailableVoices();
        var listedAgain = voice.DigestsComputed;
        await voice.SynthesizeAsync("こんにちは。", "ja", 1, wave, Token);
        var firstReading = voice.DigestsComputed;
        for (var reading = 0; reading < 2; reading++)
            await voice.SynthesizeAsync("こんにちは。", "ja", 1, wave, Token);
        var nextReadings = voice.DigestsComputed;
        var tokenizer = Path.Combine(folder.Dropped, "fr", "model", "tokenizer.json");
        File.SetLastWriteTimeUtc(tokenizer, File.GetLastWriteTimeUtc(tokenizer).AddSeconds(5));
        voice.AvailableVoices();

        // The list: an engine and two files for Japanese, an engine and three files for French; the same again, whole,
        // for the first start of each engine. The first reading: the engine, the two files of the pack, their two copies.
        Assert.Equal((14, 14, 19, 19, 20), (first, listedAgain, firstReading, nextReadings, voice.DigestsComputed));
    }

    /// <summary>
    /// M2 of the review: a file changed without its size nor its date changing. The list, which remembers, still names
    /// the voice; the reading, which reads the file whole, refuses it and starts nothing.
    /// </summary>
    [Fact]
    public async Task A_file_changed_under_the_same_size_and_the_same_date_is_refused_by_the_reading()
    {
        await using var voice = folder.Synthesizer(engines);
        Assert.Equal(2, voice.AvailableVoices().Count);
        foreach (var root in new[] { folder.Shipped, folder.Dropped })
        {
            var model = Path.Combine(root, "ja", "model", "fake.onnx");
            var (written, created) = (File.GetLastWriteTimeUtc(model), File.GetCreationTimeUtc(model));
            File.WriteAllText(model, "FAKE-model");
            File.SetLastWriteTimeUtc(model, written);
            File.SetCreationTimeUtc(model, created);
        }
        var before = engines.Commands.Count;

        var listed = voice.AvailableVoices();
        var failure = await Assert.ThrowsAsync<VoicePackIntegrityException>(() => voice.SynthesizeAsync("こんにちは。", "ja", 1, Stream.Null, Token));

        Assert.Contains(listed, offered => offered.Language == "ja");
        Assert.Equal(("ja", VoiceFolder.ModelPath), (failure.Subject, failure.File));
        Assert.Equal(before, engines.Commands.Count);
        Assert.Empty(folder.WorkCopies);
    }

    /// <summary>
    /// M1 of the review: a folder reached through a junction is not the folder checked. The folder of the engines, a
    /// pack, a folder inside a pack or the root of the packs as a link refuses the voice, and nothing starts.
    /// </summary>
    [Theory]
    [InlineData("engines")]
    [InlineData("pack")]
    [InlineData("inside")]
    [InlineData("root")]
    public async Task A_folder_that_is_a_link_refuses_the_voice(string linked)
    {
        Directory.Delete(Path.Combine(folder.Dropped, "ja"), recursive: true);
        var place = linked switch
        {
            "engines" => folder.Engines,
            "pack" => Path.Combine(folder.Shipped, "ja"),
            "inside" => Path.Combine(folder.Shipped, "ja", "model"),
            _ => folder.Shipped,
        };
        var real = Path.Combine(folder.Root, "elsewhere");
        Directory.Move(place, real);
        Junctions.Make(place, real);
        try
        {
            var failure = await RefusedAsync<VoicePackUnknownFileException>();

            Assert.Equal(linked == "engines" ? VoicePackException.EnginesSubject : "ja", failure.Subject);
            Assert.DoesNotContain(engines.Commands, command => command.FileName.EndsWith(VoiceFolder.PiperName, StringComparison.Ordinal));
        }
        finally
        {
            Junctions.Remove(place);
        }
    }

    /// <summary>The same for a file: a symbolic link in place of a file of a pack. Windows lets an account make one only with a privilege; without it the test cannot be made.</summary>
    [Fact]
    public async Task A_file_that_is_a_link_refuses_the_voice()
    {
        Directory.Delete(Path.Combine(folder.Dropped, "ja"), recursive: true);
        var model = Path.Combine(folder.Shipped, "ja", "model", "fake.onnx");
        var real = Path.Combine(folder.Root, "elsewhere.onnx");
        File.Move(model, real);
        try
        {
            File.CreateSymbolicLink(model, real);
        }
        catch (Exception failure) when (failure is IOException or UnauthorizedAccessException)
        {
            Assert.Skip("This account may not make a symbolic link.");
        }

        var refusal = await RefusedAsync<VoicePackUnknownFileException>();

        Assert.Equal(("ja", VoiceFolder.ModelPath), (refusal.Subject, refusal.File));
        Assert.Empty(engines.Readings);
    }

    /// <summary>
    /// m6 of the review: a library that stands beside an engine is a file of the table as the executable is. Present
    /// with its digest, the voice reads; changed or missing, the engine is never started.
    /// </summary>
    [Theory]
    [InlineData("present")]
    [InlineData("changed")]
    [InlineData("missing")]
    public async Task A_library_of_an_engine_is_checked_as_its_executable_is(string state)
    {
        const string library = "fake-runtime.dll";
        var known = folder.Table.Engines.Select(engine =>
            engine.Kind == VoiceEngineKind.PiperPlus ? engine with { Libraries = [VoiceFolder.Entry(library, VoiceFileRoles.Library, "fake-runtime")] } : engine);
        var table = new VoiceFileTable([.. known], folder.Table.Packs);
        if (state != "missing")
            VoiceFolder.Write(folder.Engines, library, state == "present" ? "fake-runtime" : "fake-RUNTIME");
        await using var voice = new LocalVoiceSynthesizer(new LocalVoiceOptions(folder.Locations), table, engines);

        var offered = voice.AvailableVoices().Select(local => local.Language);
        var reading = voice.SynthesizeAsync("こんにちは。", "ja", 1, Stream.Null, Token);

        if (state == "present")
        {
            await reading;
            Assert.Equal(["ja", "fr"], offered);
            Assert.Single(engines.Readings);
            return;
        }
        var failure = await Assert.ThrowsAnyAsync<VoicePackException>(() => reading);
        Assert.Equal((VoicePackException.EnginesSubject, library), (failure.Subject, (failure as VoicePackIntegrityException)?.File ?? ((VoicePackMissingFileException)failure).File));
        // The other engine has no library of its own and still reads.
        Assert.Equal(["fr"], offered);
        Assert.DoesNotContain(engines.Commands, command => command.FileName.EndsWith(VoiceFolder.PiperName, StringComparison.Ordinal));
    }

    /// <summary>
    /// The table of the product names no library but the four of Visual C++ that the engine of piper-plus imports, in
    /// the order they are loaded (the runtime before the libraries that import it), and the sources keep none of them:
    /// the build takes them in the folder of the voice it is handed and checks them by this table (ADR 160). No debug
    /// library, whose name ends with `d`.
    /// </summary>
    [Fact]
    public void The_table_of_the_product_lists_the_four_libraries_of_the_engine_of_piper_plus_and_the_sources_keep_none()
    {
        var piper = VoiceFileTable.Official.Engine(VoiceEngineKind.PiperPlus)!;
        var pocket = VoiceFileTable.Official.Engine(VoiceEngineKind.PocketTts)!;

        Assert.Equal(["vcruntime140.dll", "vcruntime140_1.dll", "msvcp140.dll", "msvcp140_1.dll"], VoiceFileTable.PiperPlusLibraryNames);
        Assert.Empty(pocket.Libraries);
        Assert.Equal(VoiceFileTable.PiperPlusLibraryNames, piper.Libraries.Select(library => library.RelativePath));
        Assert.All(piper.Libraries, library => Assert.Equal(VoiceFileRoles.Library, library.Role));
        Assert.Empty(Directory.GetFiles(Path.Combine(Sources(), "build"), "*.dll", SearchOption.AllDirectories));
    }

    /// <summary>The folder of the sources: the one that holds the solution, above the folder of the tests built.</summary>
    private static string Sources()
    {
        var folder = new DirectoryInfo(AppContext.BaseDirectory);
        while (folder is not null && !File.Exists(Path.Combine(folder.FullName, "Topogenia.sln")))
            folder = folder.Parent;
        return folder?.FullName ?? throw new InvalidOperationException("The folder of the sources is not found.");
    }

    /// <summary>
    /// The notices of the licences that stand at the root of the French and English packs are files of the table, with
    /// their digest: a pack shipped with them passes, and they are no file in excess. The Japanese pack has none.
    /// </summary>
    [Fact]
    public void The_table_of_the_product_knows_the_notices_of_the_french_and_english_packs()
    {
        var notices = VoiceFileTable.Official.Packs.ToDictionary(pack => pack.Language, pack => pack.Files.Where(file => file.Role == VoiceFileRoles.Notice).ToList());

        Assert.Equal(["en", "fr", "ja"], notices.Keys.Order(StringComparer.Ordinal));
        Assert.Empty(notices["ja"]);
        Assert.Equal(("NOTICE.txt", 2958L), (Assert.Single(notices["fr"]).RelativePath, notices["fr"][0].Size));
        Assert.Equal(("NOTICE.txt", 3099L), (Assert.Single(notices["en"]).RelativePath, notices["en"][0].Size));
        Assert.All(VoiceFileTable.Official.Packs.SelectMany(pack => pack.Files), file => Assert.Matches("^[0-9a-f]{64}$", file.Sha256));
    }

    /// <summary>A notice at the root of a pack is checked as every other file: present with its digest the voice is offered, changed or missing the pack is refused.</summary>
    [Theory]
    [InlineData("present")]
    [InlineData("changed")]
    [InlineData("missing")]
    public async Task A_notice_of_a_pack_is_a_file_of_the_table_checked_as_the_others(string state)
    {
        var packs = folder.Table.Packs.Select(pack =>
            pack.Language == "fr" ? pack with { Files = [.. pack.Files, VoiceFolder.Entry("NOTICE.txt", VoiceFileRoles.Notice, "the notices")] } : pack);
        var table = new VoiceFileTable(folder.Table.Engines, [.. packs]);
        if (state != "missing")
            VoiceFolder.Write(Path.Combine(folder.Dropped, "fr"), "NOTICE.txt", state == "present" ? "the notices" : "THE notices");
        await using var voice = new LocalVoiceSynthesizer(new LocalVoiceOptions(folder.Locations), table, engines);

        var offered = voice.AvailableVoices().Select(local => local.Language);

        Assert.Equal(state == "present" ? ["ja", "fr"] : ["ja"], offered);
    }

    /// <summary>
    /// The journal of the host is told each start made to know whether an engine runs, with its exit code and its
    /// time: once for an engine that starts, and the refusal of an engine that does not start carries them too.
    /// </summary>
    [Fact]
    public async Task Each_start_made_to_know_whether_an_engine_runs_is_told_with_its_exit_code_and_its_time()
    {
        await using var voice = folder.Synthesizer(engines);
        var probes = new List<VoiceEngineStart>();
        var refusals = new List<(string Language, string Reason)>();

        voice.AvailableVoices((language, reason) => refusals.Add((language, reason)), probes.Add);
        voice.AvailableVoices((language, reason) => refusals.Add((language, reason)), probes.Add);

        Assert.Equal([("ja", VoiceEngineKind.PiperPlus, (int?)0), ("fr", VoiceEngineKind.PocketTts, 0)], probes.Select(probe => (probe.Language, probe.Engine, probe.ExitCode)));
        Assert.All(probes, probe => Assert.True(probe.Elapsed >= TimeSpan.Zero && probe.Failure is null));
        Assert.Empty(refusals);

        engines.VersionCode = unchecked((int)0xC0000135);
        await using var blocked = folder.Synthesizer(engines);
        probes.Clear();

        Assert.Empty(blocked.AvailableVoices((language, reason) => refusals.Add((language, reason)), probes.Add));

        Assert.Equal([(int?)-1073741515, -1073741515], probes.Select(probe => probe.ExitCode));
        Assert.Equal(["ja", "fr"], refusals.Select(refusal => refusal.Language));
        Assert.All(refusals, refusal => Assert.Matches(@"^the engine did not start \(exit code -1073741515, \d+ ms\)$", refusal.Reason));
    }

    /// <summary>
    /// A pack that fails its check is told with its language and a reason in a few words: the official file by the
    /// name the table gives it, a file that is not official by its extension only, never a path.
    /// </summary>
    [Theory]
    [InlineData("model/fake.onnx", "fake-MODEL", "a file is not the official one (model/fake.onnx, in the pack)")]
    [InlineData("Notes of someone.EXE", "x", "a file that is not official stands there (extension .exe, in the pack)")]
    [InlineData("model/someone", "x", "a file that is not official stands there (a folder, a link or a file of another kind, in the pack)")]
    public async Task A_pack_that_fails_its_check_is_told_with_its_language_and_a_reason_without_a_path(string relative, string content, string reason)
    {
        VoiceFolder.Write(Path.Combine(folder.Shipped, "ja"), relative, content);
        VoiceFolder.Write(Path.Combine(folder.Dropped, "ja"), relative, content);
        await using var voice = folder.Synthesizer(engines);
        var refusals = new List<(string Language, string Reason)>();

        var offered = voice.AvailableVoices((language, why) => refusals.Add((language, why)));

        Assert.Equal(["fr"], offered.Select(local => local.Language));
        Assert.Equal([("ja", reason)], refusals);
    }

    [Fact]
    public async Task A_file_missing_in_a_pack_or_among_the_engines_is_told_by_its_name_in_the_table()
    {
        File.Delete(Path.Combine(folder.Shipped, "ja", "model", "config.json"));
        File.Delete(Path.Combine(folder.Dropped, "ja", "model", "config.json"));
        File.Delete(Path.Combine(folder.Engines, VoiceFolder.PocketName));
        await using var voice = folder.Synthesizer(engines);
        var refusals = new List<(string Language, string Reason)>();

        Assert.Empty(voice.AvailableVoices((language, why) => refusals.Add((language, why))));

        Assert.Equal([("ja", "an official file is missing (model/config.json, in the pack)"), ("fr", $"an official file is missing ({VoiceFolder.PocketName}, among the engines)")], refusals);
    }

    /// <summary>The message of a failure of the system holds the path of the file: the journal gets its type only.</summary>
    [Fact]
    public async Task A_file_that_cannot_be_read_is_told_by_the_type_of_the_failure_never_by_its_message()
    {
        Directory.Delete(Path.Combine(folder.Shipped, "ja"), recursive: true);
        await using var voice = folder.Synthesizer(engines);
        var refusals = new List<(string Language, string Reason)>();

        using (new FileStream(Path.Combine(folder.Dropped, "ja", "model", "fake.onnx"), FileMode.Open, FileAccess.ReadWrite, FileShare.None))
            voice.AvailableVoices((language, why) => refusals.Add((language, why)));

        Assert.Equal([("ja", "its files could not be read (IOException)")], refusals);
    }

    /// <summary>A language without its pack is the ordinary case: nothing is told.</summary>
    [Fact]
    public async Task A_language_without_its_pack_is_no_refusal_to_tell()
    {
        Directory.Delete(Path.Combine(folder.Shipped, "ja"), recursive: true);
        Directory.Delete(Path.Combine(folder.Dropped, "ja"), recursive: true);
        await using var voice = folder.Synthesizer(engines);
        var refusals = new List<(string Language, string Reason)>();

        voice.AvailableVoices((language, why) => refusals.Add((language, why)));

        Assert.Empty(refusals);
    }

    /// <summary>An engine that Windows does not start, or that does not answer, has no exit code: the kind of the failure is told in its place.</summary>
    [Fact]
    public async Task A_start_that_gives_no_exit_code_is_told_by_the_kind_of_its_failure()
    {
        var throwing = new ThrowingEngines();
        await using var voice = new LocalVoiceSynthesizer(new LocalVoiceOptions(folder.Locations), folder.Table, throwing);
        var probes = new List<VoiceEngineStart>();
        var reasons = new List<string>();

        Assert.Empty(voice.AvailableVoices((_, reason) => reasons.Add(reason), probes.Add));

        Assert.All(probes, probe => Assert.Equal((null, nameof(InvalidOperationException)), (probe.ExitCode, probe.Failure)));
        Assert.All(reasons, reason => Assert.Matches(@"^the engine did not start \(exit code none, InvalidOperationException, \d+ ms\)$", reason));
        Assert.Equal(2, probes.Count);
    }

    /// <summary>Engines that Windows refuses to start.</summary>
    private sealed class ThrowingEngines : IEngineProcesses
    {
        public Task<EngineOutput> RunAsync(EngineCommand command, CancellationToken cancellationToken) => throw new InvalidOperationException("The engine did not start.");

        public IRunningEngine Start(EngineCommand command) => throw new InvalidOperationException("The engine did not start.");
    }

    [Fact]
    public async Task An_engine_that_does_not_start_offers_no_voice()
    {
        engines.VersionCode = unchecked((int)0xC0000135);
        await using var voice = folder.Synthesizer(engines);

        Assert.Empty(voice.AvailableVoices());
        Assert.Empty(voice.AvailableVoices());
        Assert.Equal(2, engines.Commands.Count);
    }
}
