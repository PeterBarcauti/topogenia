// VideoSpeechRoutesTests.cs
// The voices of the video through the whole host (3.6, lot 12, A3): the list of `GET /api/speech/video-voices` with and without the optional pack VOICEVOX Nemo and in server mode, a sentence of the video read by it, and the list of the voices of the presentation that never holds it; a fake library and a fake pack.

using Microsoft.Extensions.DependencyInjection;
using Topogenia.Host.Speech;
using Topogenia.Host.Tests.Infrastructure;
using Topogenia.LocalVoice;
using Topogenia.Persistence.Tests.Infrastructure;

namespace Topogenia.Host.Tests.Speech;

/// <summary>The library of VOICEVOX in memory: every segment read is kept, each answers half a second of PCM.</summary>
public sealed class FakeVoicevoxLibrary : IVoicevoxLibrary
{
    private readonly Lock guard = new();
    private readonly List<(string Text, uint Style, double Speed)> readings = [];

    public IReadOnlyList<(string Text, uint Style, double Speed)> Readings
    {
        get
        {
            lock (guard)
                return [.. readings];
        }
    }

    public void Reset()
    {
        lock (guard)
            readings.Clear();
    }

    public void Load(IReadOnlyList<string> dependencies, string corePath, string runtimePath)
    {
    }

    public IVoicevoxSession Open(string dictionaryFolder, string modelPath, int threads) => new Session(this);

    private sealed class Session(FakeVoicevoxLibrary owner) : IVoicevoxSession
    {
        public byte[] Read(string text, uint style, double speed)
        {
            lock (owner.guard)
                owner.readings.Add((text, style, speed));
            return FakeLocalEngines.HalfSecond;
        }

        public void Dispose()
        {
        }
    }
}

/// <summary>
/// A desktop host on SQLite whose voices of the video are those of a fake pack (`packs/ja-nemo`) and a fake library
/// (`voicevox`), checked against a table of their digests, with the voices of Windows of <see cref="FakeSpeech"/>.
/// </summary>
public sealed class VideoSpeechHost : IAsyncLifetime
{
    private static readonly (string Path, string Role, string Text)[] PackFiles =
        [("model/n0.vvm", VoiceFileRoles.Model, "fake-vvm"), ("dict/open_jtalk_dic_utf_8-1.11/sys.dic", VoicevoxNemoFiles.DictionaryRole, "fake-dic")];

    private ApiHost? host;

    public VideoSpeechHost()
    {
        LocalVoiceFolder.Write(Library, "voicevox_core.dll", "fake-core");
        LocalVoiceFolder.Write(Library, "voicevox_onnxruntime.dll", "fake-runtime");
        Table = new VoiceFileTable(
            [new(VoiceEngineKind.VoicevoxCore, Entry("voicevox_core.dll", VoiceFileRoles.Library, "fake-core"), [Entry("voicevox_onnxruntime.dll", VoiceFileRoles.Library, "fake-runtime")])],
            [new(VoicevoxNemoFiles.PackFolder, VoiceEngineKind.VoicevoxCore, VoicevoxNemoFiles.Credit, [.. PackFiles.Select(file => Entry(file.Path, file.Role, file.Text))])]);
        DropPack();
    }

    public string Root { get; } = Path.Combine(Path.GetTempPath(), "video-voice-test-" + Path.GetRandomFileName());

    private string Library => Path.Combine(Root, "voicevox");

    public string Pack => Path.Combine(Root, "packs", VoicevoxNemoFiles.PackFolder);

    private VoiceFileTable Table { get; }

    public FakeVoicevoxLibrary Voicevox { get; } = new();

    public FakeSpeech Windows { get; } = new();

    public ApiHost Host => host ?? throw new InvalidOperationException("The host of the voices of the video is not started.");

    public void DropPack()
    {
        foreach (var (path, _, text) in PackFiles)
            LocalVoiceFolder.Write(Pack, path, text);
    }

    public void RemovePack()
    {
        if (Directory.Exists(Pack))
            Directory.Delete(Pack, recursive: true);
    }

    private static VoiceFileEntry Entry(string path, string role, string text)
    {
        var bytes = System.Text.Encoding.UTF8.GetBytes(text);
        return new VoiceFileEntry(path, role, Convert.ToHexStringLower(System.Security.Cryptography.SHA256.HashData(bytes)), bytes.Length);
    }

    public async ValueTask InitializeAsync() =>
        host = await ApiHost.StartAsync(EngineKind.Sqlite, services =>
        {
            foreach (var type in new[] { typeof(ISpeechSynthesis), typeof(VideoSpeechOptions), typeof(IVoicevoxLibrary) })
            {
                foreach (var registered in services.Where(service => service.ServiceType == type).ToList())
                    services.Remove(registered);
            }
            services.AddSingleton<ISpeechSynthesis>(Windows);
            services.AddSingleton(new VideoSpeechOptions(new VoiceLocations(Library, [Path.Combine(Root, "packs")], Path.Combine(Root, "work")), TimeSpan.Zero, Table));
            services.AddSingleton<IVoicevoxLibrary>(Voicevox);
        });

    public async ValueTask DisposeAsync()
    {
        if (host is not null)
            await host.DisposeAsync();
        if (Directory.Exists(Root))
            Directory.Delete(Root, recursive: true);
    }
}

public sealed class VideoSpeechRoutesTests : IClassFixture<VideoSpeechHost>, IClassFixture<ApiHosts>
{
    private const string Route = "/api/speech/video-voices";

    private const string Woman = "VOICEVOX Nemo (女声1)";

    private readonly VideoSpeechHost video;
    private readonly ApiHosts hosts;

    public VideoSpeechRoutesTests(VideoSpeechHost video, ApiHosts hosts)
    {
        ArgumentNullException.ThrowIfNull(video);
        this.video = video;
        this.hosts = hosts;
        video.DropPack();
        video.Voicevox.Reset();
        video.Windows.Reset();
    }

    [Fact]
    public async Task With_the_pack_every_authenticated_user_reads_the_two_voices_of_the_video_and_the_voices_of_the_presentation_never_hold_them()
    {
        using var anonymous = video.Host.As(null);
        using var stranger = video.Host.As(Logins.Stranger);

        Assert.Equal(401, (await anonymous.GetAsync(Route)).Status);
        var reply = await stranger.GetAsync(Route);
        var presentation = await stranger.GetAsync("/api/speech/voices");

        Assert.Equal("""[{"name":"VOICEVOX Nemo (女声1)","language":"ja-JP"},{"name":"VOICEVOX Nemo (男声2)","language":"ja-JP"}]""", reply.Body);
        Assert.DoesNotContain(video.Root, reply.Body, StringComparison.OrdinalIgnoreCase);
        Assert.Equal(200, presentation.Status);
        Assert.DoesNotContain("VOICEVOX", presentation.Body, StringComparison.Ordinal);
        Assert.Empty(video.Voicevox.Readings);
    }

    [Fact]
    public async Task A_sentence_of_the_video_is_read_by_the_voice_named_at_the_pace_given_and_windows_reads_nothing()
    {
        var project = await ApiProject.CreateAsync(video.Host);
        using var reader = project.Reader;
        Assert.Contains(Woman, (await reader.GetAsync(Route)).Body, StringComparison.Ordinal);

        var reply = await reader.PostAsync(SpeechRoutesTests.Route(project.RootMapId), new { text = "工程を確認します。", voice = Woman, rate = 1.5 });

        Assert.True(reply.Status == 200, reply.Body);
        Assert.Equal(("audio/wav", "500"), (reply.Headers["Content-Type"], reply.Headers["X-Speech-Duration-Ms"]));
        Assert.Equal([("工程を確認します。", 10005u, 1.5)], video.Voicevox.Readings);
        Assert.Empty(video.Windows.Calls);
    }

    /// <summary>One line without a word, or voices Windows cannot give, never leave the rest of the video without its sound.</summary>
    [Fact]
    public async Task A_line_with_nothing_to_say_or_a_failure_of_windows_leaves_the_voice_of_the_video()
    {
        var project = await ApiProject.CreateAsync(video.Host);
        using var reader = project.Reader;
        Assert.Contains(Woman, (await reader.GetAsync(Route)).Body, StringComparison.Ordinal);
        video.Windows.VoicesFailure = new UnauthorizedAccessException("The voices cannot be read.");

        var skipped = await reader.PostAsync(SpeechRoutesTests.Route(project.RootMapId), new { text = "\u2705", voice = Woman, rate = 1 });
        var read = await reader.PostAsync(SpeechRoutesTests.Route(project.RootMapId), new { text = "工程を確認します。", voice = Woman, rate = 1 });

        Assert.Equal((200, "1000"), (skipped.Status, skipped.Headers["X-Speech-Duration-Ms"]));
        Assert.Equal((200, "500"), (read.Status, read.Headers["X-Speech-Duration-Ms"]));
        Assert.Equal([("工程を確認します。", 10005u, 1d)], video.Voicevox.Readings);
    }

    [Fact]
    public async Task Without_the_pack_the_list_is_empty_and_its_voice_is_not_found()
    {
        video.RemovePack();
        var project = await ApiProject.CreateAsync(video.Host);
        using var reader = project.Reader;

        Assert.Equal("[]", (await reader.GetAsync(Route)).Body);
        (await reader.PostAsync(SpeechRoutesTests.Route(project.RootMapId), new { text = "工程を確認します。", voice = Woman, rate = 1 })).Refused(404, "VOIX_INTROUVABLE");
        Assert.Equal(200, (await reader.PostAsync(SpeechRoutesTests.Route(project.RootMapId), new { text = "Bonjour.", voice = FakeSpeech.Hortense.Name, rate = 1 })).Status);
        Assert.Empty(video.Voicevox.Readings);
    }

    [Fact]
    public async Task A_pack_whose_file_changed_is_not_offered()
    {
        LocalVoiceFolder.Write(video.Pack, "model/n0.vvm", "fake-vvX");
        // The host remembers a digest by the size and the date of its file, and the two texts have one size: a date no other test writes.
        File.SetLastWriteTimeUtc(Path.Combine(video.Pack, "model", "n0.vvm"), DateTime.UtcNow.AddHours(1));
        using var reader = video.Host.As(Logins.Reader);

        Assert.Equal("[]", (await reader.GetAsync(Route)).Body);
    }

    /// <summary>
    /// The desktop mode looks for the library in `voice/voicevox`, for the pack where the local voices look for theirs,
    /// and loads the libraries of Visual C++ of `voice/engines` before the library: a computer without Visual C++ has
    /// them nowhere else, and no copy of them stands beside the library.
    /// </summary>
    [Fact]
    public void The_desktop_mode_loads_the_libraries_of_Visual_Cpp_from_the_folder_of_the_engines_and_the_library_from_its_own_folder()
    {
        var paths = Topogenia.Host.Desktop.DesktopPaths.Of(new Topogenia.Host.Composition.DesktopOptions { Folder = Path.Combine(Path.GetTempPath(), "video-voice-data") });

        var options = VideoSpeechOptions.Of(paths);

        var voice = Path.Combine(AppContext.BaseDirectory, "voice");
        Assert.Equal(Path.Combine(voice, "voicevox"), options.Locations.EnginesFolder);
        Assert.Equal(Path.Combine(voice, "engines"), options.RuntimeFolder);
        Assert.Equal([Path.Combine(voice, "packs"), Path.Combine(paths.Folder, "voices")], options.Locations.PackRoots);
        Assert.Null(options.Table);
    }

    [Fact]
    public async Task In_server_mode_the_list_is_empty()
    {
        var server = await hosts.OfAsync(EngineKind.SqlServer);
        using var reader = server.As(Logins.Reader);

        var reply = await reader.GetAsync(Route);

        Assert.Equal((200, "[]"), (reply.Status, reply.Body));
    }
}
