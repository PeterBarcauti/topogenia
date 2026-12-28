// EngineTempTests.cs
// The temporary folder of the engines, with engines that start nothing: TEMP and TMP of both engines and the configuration of Pocket TTS under the work folder of the account (`voice-cache\temp`), never under the temporary folder of the account; the folders of ended instances removed at the first start, the one of a living instance kept; the folder held while an engine runs, removed when the last one stops.

namespace Topogenia.LocalVoice.Tests;

public sealed class EngineTempTests : IDisposable
{
    /// <summary>The folder of the temporary folders of the instances under the work folder (`EngineTemp.FolderName`).</summary>
    private const string TempName = "temp";

    private readonly VoiceFolder folder = new();

    public void Dispose() => folder.Dispose();

    private static CancellationToken Token => TestContext.Current.CancellationToken;

    private string TempRoot => Path.Combine(folder.Work, TempName);

    private static async Task ReadAsync(LocalVoiceSynthesizer voice, string text, string language)
    {
        using var wave = new MemoryStream();
        await voice.SynthesizeAsync(text, language, 1, wave, Token);
    }

    /// <summary>The one folder of this process under `temp`, beside its lock file.</summary>
    private string Own => Assert.Single(Directory.GetDirectories(TempRoot));

    [Fact]
    public async Task Both_engines_get_TEMP_and_TMP_in_the_work_folder_of_the_account_and_the_configuration_of_Pocket_TTS_is_written_there()
    {
        var piper = new FakeEngines();
        var pocket = new FakePocketEngines();
        await using (var japanese = folder.Synthesizer(piper))
        await using (var french = new LocalVoiceSynthesizer(new LocalVoiceOptions(folder.Locations), folder.Table, pocket))
        {
            await ReadAsync(japanese, "上長は承認します。", "ja-JP");
            await ReadAsync(french, "Bonjour.", "fr");

            var all = piper.Commands.Concat(pocket.Starts.Select(start => start.Command)).ToList();
            Assert.True(all.Count >= 2, all.Count.ToString(System.Globalization.CultureInfo.InvariantCulture));
            foreach (var command in all)
            {
                var temporary = command.Environment["TEMP"];
                Assert.Equal(temporary, command.Environment["TMP"]);
                Assert.Equal(TempRoot, Path.GetDirectoryName(temporary));
                Assert.Equal("1", command.Environment["HF_HUB_OFFLINE"]);
            }
            var start = Assert.Single(pocket.Starts);
            Assert.StartsWith(start.Command.Environment["TEMP"] + Path.DirectorySeparatorChar, start.ConfigurationPath, StringComparison.OrdinalIgnoreCase);
            Assert.StartsWith(Path.Combine(folder.Work, TempName) + Path.DirectorySeparatorChar, start.ConfigurationPath, StringComparison.OrdinalIgnoreCase);
            Assert.False(Directory.Exists(Path.GetDirectoryName(start.ConfigurationPath)));
            // The run of piper-plus ended and gave its folder back; the kept engine of Pocket TTS holds its own.
            Assert.Equal(start.Command.Environment["TEMP"], Own);
        }

        Assert.Empty(Directory.GetDirectories(TempRoot));
        Assert.Empty(Directory.GetFiles(TempRoot));
    }

    [Fact]
    public async Task The_folders_of_ended_instances_are_removed_at_the_first_start_and_the_one_of_a_living_instance_is_kept()
    {
        var ended = Path.Combine(TempRoot, "ended");
        Directory.CreateDirectory(Path.Combine(ended, "pocket-left"));
        await File.WriteAllTextAsync(Path.Combine(ended, "pocket-left", "config.yaml"), "left", Token);
        var living = Path.Combine(TempRoot, "living");
        Directory.CreateDirectory(living);
        await using var held = new FileStream(living + ".lock", FileMode.CreateNew, FileAccess.ReadWrite, FileShare.None, 1, FileOptions.DeleteOnClose);
        var engines = new FakeEngines();
        await using var voice = folder.Synthesizer(engines);

        await ReadAsync(voice, "上長は承認します。", "ja-JP");

        Assert.False(Directory.Exists(ended));
        Assert.False(File.Exists(ended + ".lock"));
        Assert.True(Directory.Exists(living));
        var used = engines.Readings.Single().Environment["TEMP"];
        Assert.Equal(TempRoot, Path.GetDirectoryName(used));
        Assert.NotEqual(living, used);
        Assert.Equal([living], Directory.GetDirectories(TempRoot));
    }

    [Fact]
    public async Task Nothing_is_made_before_an_engine_starts_and_the_folder_is_held_while_an_engine_runs()
    {
        var pocket = new FakePocketEngines();
        var voice = new LocalVoiceSynthesizer(new LocalVoiceOptions(folder.Locations), folder.Table, pocket);

        Assert.False(Directory.Exists(TempRoot));
        await ReadAsync(voice, "Bonjour.", "fr");
        var own = Own;
        Assert.True(File.Exists(own + ".lock"));
        await voice.DisposeAsync();

        Assert.False(Directory.Exists(own));
        Assert.False(File.Exists(own + ".lock"));
    }

    [Fact]
    public async Task A_run_of_piper_plus_gives_its_folder_back_when_it_ends()
    {
        var engines = new FakeEngines();
        await using var voice = folder.Synthesizer(engines);

        await ReadAsync(voice, "上長は承認します。", "ja-JP");

        Assert.Equal(TempRoot, Path.GetDirectoryName(engines.Readings.Single().Environment["TEMP"]));
        Assert.Empty(Directory.GetDirectories(TempRoot));
        Assert.Empty(Directory.GetFiles(TempRoot));
    }
}
