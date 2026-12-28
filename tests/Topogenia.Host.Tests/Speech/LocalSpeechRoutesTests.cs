// LocalSpeechRoutesTests.cs
// The local voices through the whole host (3.6, lot 12): the list of `GET /api/speech/voices` in both modes, a sentence read by a local voice, its pace, and every failure of a local voice answered as a voice unavailable; engines that start nothing.

using Microsoft.Extensions.DependencyInjection;
using Topogenia.Host.Speech;
using Topogenia.Host.Tests.Infrastructure;
using Topogenia.LocalVoice;
using Topogenia.Persistence.Tests.Infrastructure;

namespace Topogenia.Host.Tests.Speech;

/// <summary>
/// A desktop host on SQLite whose local voices are those of a <see cref="LocalVoiceFolder"/> read by
/// <see cref="FakeLocalEngines"/>, with the voices of Windows of <see cref="FakeSpeech"/>; and a second one whose
/// processor is said to have no AVX2.
/// </summary>
public sealed class LocalSpeechHost : IAsyncLifetime
{
    private ApiHost? host;
    private ApiHost? withoutAvx2;
    private ApiHost? localAlone;

    public LocalVoiceFolder Folder { get; } = new();

    public FakeLocalEngines Engines { get; } = new();

    public FakeSpeech Windows { get; } = new();

    public ApiHost Host => host ?? throw new InvalidOperationException("The host of the local voices is not started.");

    public ApiHost WithoutAvx2 => withoutAvx2 ?? throw new InvalidOperationException("The host without AVX2 is not started.");

    /// <summary>A desktop host without the synthesis of Windows: the local voices alone.</summary>
    public ApiHost LocalAlone => localAlone ?? throw new InvalidOperationException("The host of the local voices alone is not started.");

    public async ValueTask InitializeAsync()
    {
        host = await ApiHost.StartAsync(EngineKind.Sqlite, services =>
        {
            services.AddSingleton<ISpeechSynthesis>(Windows);
            Give(services, avx2: true);
        });
        withoutAvx2 = await ApiHost.StartAsync(EngineKind.Sqlite, services =>
        {
            services.AddSingleton<ISpeechSynthesis>(Windows);
            Give(services, avx2: false);
        });
        localAlone = await ApiHost.StartAsync(EngineKind.Sqlite, services => Give(services, avx2: true));
    }

    /// <summary>The places, the table and the engines of the tests, in place of those the desktop mode registered.</summary>
    private void Give(IServiceCollection services, bool avx2)
    {
        foreach (var type in new[] { typeof(LocalSpeechOptions), typeof(VoiceFileTable), typeof(IEngineProcesses) })
        {
            foreach (var registered in services.Where(service => service.ServiceType == type).ToList())
                services.Remove(registered);
        }
        services.AddSingleton(Folder.Options(avx2));
        services.AddSingleton(Folder.Table);
        services.AddSingleton<IEngineProcesses>(Engines);
    }

    public async ValueTask DisposeAsync()
    {
        foreach (var started in new[] { host, withoutAvx2, localAlone })
        {
            if (started is not null)
                await started.DisposeAsync();
        }
        Folder.Dispose();
    }
}

public sealed class LocalSpeechRoutesTests : IClassFixture<LocalSpeechHost>, IClassFixture<ApiHosts>
{
    private const string Route = "/api/speech/voices";

    private const string JapaneseName = "Topogenia local voice (ja)";

    private const string Sentence = "上長は 2 日以内に承認します。";

    private readonly LocalSpeechHost local;
    private readonly ApiHosts hosts;

    public LocalSpeechRoutesTests(LocalSpeechHost local, ApiHosts hosts)
    {
        ArgumentNullException.ThrowIfNull(local);
        this.local = local;
        this.hosts = hosts;
        local.Folder.Restore();
        local.Engines.Reset();
        local.Windows.Reset();
    }

    private static object Body(string voice = JapaneseName, double rate = 1) => new { text = Sentence, voice, rate };

    [Fact]
    public async Task In_desktop_mode_every_authenticated_user_reads_the_names_and_the_languages_of_the_local_voices_and_nothing_else()
    {
        using var anonymous = local.Host.As(null);
        using var stranger = local.Host.As(Logins.Stranger);
        using var admin = local.Host.As(Logins.Admin);

        Assert.Equal(401, (await anonymous.GetAsync(Route)).Status);
        var reply = await stranger.GetAsync(Route);

        Assert.Equal("""[{"name":"Topogenia local voice (ja)","language":"ja-JP"},{"name":"Topogenia local voice (fr)","language":"fr-FR"}]""", reply.Body);
        Assert.Equal(reply.Body, (await admin.GetAsync(Route)).Body);
        Assert.DoesNotContain(local.Folder.Root, reply.Body, StringComparison.OrdinalIgnoreCase);
        Assert.Empty(local.Engines.Readings);
    }

    [Fact]
    public async Task In_server_mode_the_list_is_empty_and_the_host_holds_no_local_voice()
    {
        var server = await hosts.OfAsync(EngineKind.SqlServer);
        using var reader = server.As(Logins.Reader);
        using var anonymous = server.As(null);

        Assert.Equal("[]", (await reader.GetAsync(Route)).Body);
        Assert.Equal(401, (await anonymous.GetAsync(Route)).Status);
        Assert.Null(server.Services.GetService<LocalSpeech>());
        Assert.Null(server.Services.GetService<IEngineProcesses>());
    }

    [Fact]
    public async Task On_a_processor_without_avx2_the_list_is_empty_a_local_voice_is_not_found_and_nothing_starts()
    {
        var project = await ApiProject.CreateAsync(local.WithoutAvx2);
        using var reader = project.Reader;

        Assert.Equal("[]", (await reader.GetAsync(Route)).Body);
        (await reader.PostAsync(SpeechRoutesTests.Route(project.RootMapId), Body())).Refused(404, "VOIX_INTROUVABLE");
        Assert.Empty(local.Engines.Commands);
    }

    /// <summary>The desktop host of the tests has the places of the product, where no engine is: an empty list, and the voice of a sentence unavailable as before.</summary>
    [Fact]
    public async Task Without_the_engines_the_desktop_mode_lists_no_local_voice()
    {
        var desktop = await hosts.OfAsync(EngineKind.Sqlite);
        using var reader = desktop.As(Logins.Reader);

        Assert.Equal("[]", (await reader.GetAsync(Route)).Body);
        Assert.NotNull(desktop.Services.GetService<LocalSpeech>());
    }

    [Theory]
    [InlineData(1, "1.15")]
    [InlineData(1.5, "0.767")]
    [InlineData(2, "0.575")]
    public async Task A_sentence_is_read_by_the_local_voice_named_at_the_pace_given_and_the_voices_of_windows_are_left_alone(double rate, string scale)
    {
        var project = await ApiProject.CreateAsync(local.Host);
        using var reader = project.Reader;

        var reply = await reader.PostAsync(SpeechRoutesTests.Route(project.RootMapId), Body(rate: rate));

        Assert.True(reply.Status == 200, reply.Body);
        Assert.Equal(("audio/wav", "500"), (reply.Headers["Content-Type"], reply.Headers["X-Speech-Duration-Ms"]));
        var reading = Assert.Single(local.Engines.Readings);
        Assert.Equal(scale, FakeLocalEngines.Value(reading, "--length-scale"));
        Assert.Equal(["上長は2日以内に承認します。"], local.Engines.Lines);
        Assert.Empty(local.Windows.Calls);
    }

    [Fact]
    public async Task A_voice_of_windows_is_still_read_by_windows_and_a_stranger_starts_nothing()
    {
        var project = await ApiProject.CreateAsync(local.Host, Logins.Owner);
        using var reader = project.Reader;
        using var stranger = project.Stranger;

        var reply = await reader.PostAsync(SpeechRoutesTests.Route(project.RootMapId), Body("Microsoft Hortense - French (France)"));
        (await stranger.PostAsync(SpeechRoutesTests.Route(project.RootMapId), Body())).Refused(404, "INTROUVABLE");

        Assert.True(reply.Status == 200, reply.Body);
        Assert.Single(local.Windows.Calls);
        Assert.Empty(local.Engines.Readings);
    }

    [Fact]
    public async Task Without_the_synthesis_of_windows_a_local_voice_reads_alone()
    {
        var project = await ApiProject.CreateAsync(local.LocalAlone);
        using var reader = project.Reader;

        var reply = await reader.PostAsync(SpeechRoutesTests.Route(project.RootMapId), Body());
        (await reader.PostAsync(SpeechRoutesTests.Route(project.RootMapId), Body("Microsoft Hortense - French (France)"))).Refused(404, "VOIX_INTROUVABLE");

        Assert.True(reply.Status == 200, reply.Body);
        Assert.Single(local.Engines.Readings);
    }

    /// <summary>A line without a word is skipped with a silence: a refusal here would take the voice away from the lines after it.</summary>
    [Theory]
    [InlineData("\u2705")]
    [InlineData("---")]
    public async Task A_line_with_nothing_to_say_is_answered_by_a_silence_and_the_next_one_is_read(string text)
    {
        var project = await ApiProject.CreateAsync(local.Host);
        using var reader = project.Reader;

        var skipped = await reader.PostAsync(SpeechRoutesTests.Route(project.RootMapId), new { text, voice = JapaneseName, rate = 1 });

        Assert.True(skipped.Status == 200, skipped.Body);
        Assert.Equal(("audio/wav", "1000"), (skipped.Headers["Content-Type"], skipped.Headers["X-Speech-Duration-Ms"]));
        Assert.Empty(local.Engines.Readings);
        Assert.Equal(200, (await reader.PostAsync(SpeechRoutesTests.Route(project.RootMapId), Body())).Status);
        Assert.Single(local.Engines.Readings);
    }

    /// <summary>Windows cannot give its voices: a local voice still reads, and a voice of Windows is unavailable, not unknown.</summary>
    [Fact]
    public async Task A_failure_of_the_voices_of_windows_does_not_take_the_local_voices_away()
    {
        local.Windows.VoicesFailure = new UnauthorizedAccessException("The voices cannot be read.");
        var project = await ApiProject.CreateAsync(local.Host);
        using var reader = project.Reader;

        var reply = await reader.PostAsync(SpeechRoutesTests.Route(project.RootMapId), Body());
        var windows = (await reader.PostAsync(SpeechRoutesTests.Route(project.RootMapId), Body("Microsoft Hortense - French (France)"))).Refused(503, "VOIX_INDISPONIBLE");

        Assert.True(reply.Status == 200, reply.Body);
        Assert.Single(local.Engines.Readings);
        Assert.Empty(windows.EnumerateObject());
        Assert.Empty(local.Windows.Calls);
    }

    /// <summary>Each test starts with voices of Windows that answer, whatever the test before it left.</summary>
    [Fact]
    public void A_failure_of_windows_left_by_a_test_does_not_reach_the_next_one()
    {
        local.Windows.VoicesFailure = new UnauthorizedAccessException("The voices cannot be read.");

        _ = new LocalSpeechRoutesTests(local, hosts);

        Assert.Equal(3, local.Windows.Voices().Count);
    }

    /// <summary>A file changed between the list and the reading, an engine that fails or gives no WAV file: a voice unavailable, never a failure of the host.</summary>
    [Theory]
    [InlineData("engine fails")]
    [InlineData("no wave")]
    [InlineData("no sound")]
    [InlineData("engine throws")]
    public async Task Every_failure_of_a_local_voice_is_a_voice_unavailable(string failure)
    {
        local.Engines.Answer = failure switch
        {
            "engine fails" => command => local.Engines.Play(command, exitCode: 3),
            "no wave" => command => local.Engines.Play(command, [1, 2, 3]),
            "no sound" => _ => new EngineOutput(0, []),
            _ => _ => throw new System.ComponentModel.Win32Exception(5),
        };
        var project = await ApiProject.CreateAsync(local.Host);
        using var reader = project.Reader;

        (await reader.PostAsync(SpeechRoutesTests.Route(project.RootMapId), Body())).Refused(503, "VOIX_INDISPONIBLE");

        local.Engines.Reset();
        Assert.Equal(200, (await reader.PostAsync(SpeechRoutesTests.Route(project.RootMapId), Body())).Status);
    }

    [Fact]
    public async Task A_pack_whose_file_changed_is_no_longer_listed_nor_read_and_the_other_voices_stay()
    {
        LocalVoiceFolder.Write(local.Folder.JapanesePack, "model/fake.onnx", "fake-MODEL");
        var project = await ApiProject.CreateAsync(local.Host);
        using var reader = project.Reader;

        var listed = (await reader.GetAsync(Route)).Body;
        (await reader.PostAsync(SpeechRoutesTests.Route(project.RootMapId), Body())).Refused(404, "VOIX_INTROUVABLE");

        Assert.Equal("""[{"name":"Topogenia local voice (fr)","language":"fr-FR"}]""", listed);
        Assert.Empty(local.Engines.Readings);
        Assert.Equal(200, (await reader.PostAsync(SpeechRoutesTests.Route(project.RootMapId), Body("Microsoft Hortense - French (France)"))).Status);
    }
}
