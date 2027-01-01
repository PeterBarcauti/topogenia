// SpeechRoutesTests.cs
// The voice of a sentence of the presentation through the whole host (3.5, lot 13): the WAV file and its duration in desktop mode, what reaches the synthesis, its right, its refusals, its bound, nothing written; unavailable without the synthesis of Windows and in server mode.

using System.Diagnostics;
using Microsoft.AspNetCore.Hosting.Server;
using Microsoft.Extensions.DependencyInjection;
using Microsoft.Extensions.DependencyInjection.Extensions;
using Microsoft.Extensions.Logging.Abstractions;
using Microsoft.Extensions.Options;
using Topogenia.Application.Commands;
using Topogenia.Application.Ports;
using Topogenia.Domain.Errors;
using Topogenia.Host.Api.Presentation;
using Topogenia.Host.Composition;
using Topogenia.Host.Speech;
using Topogenia.Host.Tests.Api;
using Topogenia.Host.Tests.Dissolutions;
using Topogenia.Host.Tests.Infrastructure;
using Topogenia.Persistence.Tests.Infrastructure;

namespace Topogenia.Host.Tests.Speech;

/// <summary>
/// The desktop host of these tests, on SQLite, with the synthesis in memory of <see cref="FakeSpeech"/> and a bound of
/// <see cref="Bound"/>: no test reaches the voices of the machine.
/// </summary>
public sealed class SpeechHost : IAsyncLifetime
{
    public static readonly TimeSpan Bound = TimeSpan.FromSeconds(2);

    private ApiHost? host;

    public FakeSpeech Speech { get; } = new();

    public ApiHost Host => host ?? throw new InvalidOperationException("The host of the voice is not started.");

    public async ValueTask InitializeAsync() => host = await ApiHost.StartAsync(EngineKind.Sqlite, services =>
    {
        services.AddSingleton<ISpeechSynthesis>(Speech);
        services.RemoveAll<SpeechGate>();
        services.AddSingleton(_ => new SpeechGate(Bound));
    });

    public async ValueTask DisposeAsync()
    {
        if (host is not null)
            await host.DisposeAsync();
    }
}

public sealed class SpeechRoutesTests : IClassFixture<SpeechHost>, IClassFixture<ApiHosts>
{
    private readonly SpeechHost speech;
    private readonly ApiHosts hosts;

    public SpeechRoutesTests(SpeechHost speech, ApiHosts hosts)
    {
        ArgumentNullException.ThrowIfNull(speech);
        this.speech = speech;
        this.hosts = hosts;
        speech.Speech.Reset();
    }

    private ApiHost Host => speech.Host;

    private FakeSpeech Fake => speech.Speech;

    private const string Sentence = "Bonjour. Voici la demande de congés, étape par étape.";

    public static string Route(Guid mapId) => $"/api/maps/{mapId}/speech";

    /// <summary>A body with the fields given, a field null being absent from it.</summary>
    private static Dictionary<string, object> Body(string? text = Sentence, string? voice = "Microsoft Hortense - French (France)", double? rate = 1)
    {
        var body = new Dictionary<string, object>(StringComparer.Ordinal);
        if (text is not null)
            body["text"] = text;
        if (voice is not null)
            body["voice"] = voice;
        if (rate is { } pace)
            body["rate"] = pace;
        return body;
    }

    [Fact]
    public async Task A_reader_gets_the_wave_of_windows_with_its_duration_and_only_the_text_the_voice_and_the_pace_reach_the_synthesis()
    {
        var wave = TestWaves.Pcm(16000, 1, 16, 304320);
        Fake.Answer = (_, _) => Task.FromResult(wave);
        var project = await ApiProject.CreateAsync(Host);
        using var reader = project.Reader;
        using var admin = project.Admin;
        var audit = (await admin.GetAsync($"/api/admin/audit?project_id={project.Id}")).Ok().GetArrayLength();

        var reply = await reader.PostAsync(Route(project.RootMapId), Body($"  {Sentence}  ", rate: 1.5));

        Assert.True(reply.Status == 200, reply.Body);
        Assert.Equal("audio/wav", reply.Headers["Content-Type"]);
        Assert.Equal("9510", reply.Headers["X-Speech-Duration-Ms"]);
        Assert.Equal(wave, reply.Bytes);
        Assert.Equal(new[] { new SpeechCall(Sentence, FakeSpeech.Hortense, 1.5) }, Fake.Calls);
        Assert.Equal(audit, (await admin.GetAsync($"/api/admin/audit?project_id={project.Id}")).Ok().GetArrayLength());
        var history = (await reader.GetAsync($"/api/maps/{project.RootMapId}/history")).Ok();
        Assert.Equal((0, 0), (history.GetProperty("undo").GetArrayLength(), history.GetProperty("redo").GetArrayLength()));
    }

    [Fact]
    public async Task Every_member_and_the_administrator_may_ask_a_stranger_finds_nothing_and_an_anonymous_caller_is_not_authenticated()
    {
        var project = await ApiProject.CreateAsync(Host, Logins.Owner);
        using var anonymous = Host.As(null);
        using var stranger = project.Stranger;

        Assert.Equal(401, (await anonymous.PostAsync(Route(project.RootMapId), Body())).Status);
        (await stranger.PostAsync(Route(project.RootMapId), Body())).Refused(404, "INTROUVABLE");
        Assert.Empty(Fake.Calls);
        foreach (var login in new[] { Logins.Reader, Logins.Contributor, Logins.Facilitator, Logins.Admin })
        {
            using var member = Host.As(login);
            var reply = await member.PostAsync(Route(project.RootMapId), Body());
            Assert.True(reply.Status == 200, $"{login}: {reply.Status} {reply.Body}");
        }
        Assert.Equal(4, Fake.Calls.Count);
    }

    [Fact]
    public async Task A_sub_map_may_be_read_aloud_and_a_map_unknown_removed_or_in_the_trash_is_not_found()
    {
        var project = await ApiProject.CreateAsync(Host);
        var row = await DetailedRow.CreateAsync(project);
        using var facilitator = project.Facilitator;

        Assert.Equal(200, (await facilitator.PostAsync(Route(row.SubMap), Body())).Status);
        (await facilitator.PostAsync(Route(Guid.CreateVersion7()), Body())).Refused(404, "INTROUVABLE");
        var version = (await project.MapAsync(row.SubMap)).GetProperty("version").GetInt32();
        (await facilitator.DeleteAsync($"/api/maps/{row.SubMap}", version)).Ok();
        (await facilitator.PostAsync(Route(row.SubMap), Body())).Refused(404, "INTROUVABLE");
        (await facilitator.DeleteAsync($"/api/projects/{project.Id}?confirmation={project.Code}", await project.ProjectVersionAsync())).Ok(204);
        (await facilitator.PostAsync(Route(project.RootMapId), Body())).Refused(404, "INTROUVABLE");

        Assert.Single(Fake.Calls);
    }

    public static TheoryData<string, string, string, int?> RefusedBodies() => new()
    {
        { "text absent", System.Text.Json.JsonSerializer.Serialize(Body(text: null)), "CHAMP_OBLIGATOIRE", null },
        { "text of spaces", System.Text.Json.JsonSerializer.Serialize(Body(text: "   ")), "CHAMP_OBLIGATOIRE", null },
        { "text too long", System.Text.Json.JsonSerializer.Serialize(Body(text: new string('a', 2001))), "TEXTE_TROP_LONG", 2000 },
        { "text with a tag", System.Text.Json.JsonSerializer.Serialize(Body(text: "<b>Bonjour</b>")), "TEXTE_HTML_INTERDIT", null },
        { "voice absent", System.Text.Json.JsonSerializer.Serialize(Body(voice: null)), "CHAMP_OBLIGATOIRE", null },
        { "voice too long", System.Text.Json.JsonSerializer.Serialize(Body(voice: new string('v', 201))), "TEXTE_TROP_LONG", 200 },
        { "rate absent", System.Text.Json.JsonSerializer.Serialize(Body(rate: null)), "CHAMP_OBLIGATOIRE", null },
        { "rate below", System.Text.Json.JsonSerializer.Serialize(Body(rate: 0.49)), "VALEUR_INVALIDE", null },
        { "rate above", System.Text.Json.JsonSerializer.Serialize(Body(rate: 2.01)), "VALEUR_INVALIDE", null },
        { "rate naught", System.Text.Json.JsonSerializer.Serialize(Body(rate: 0)), "VALEUR_INVALIDE", null },
        { "rate below naught", System.Text.Json.JsonSerializer.Serialize(Body(rate: -1)), "VALEUR_INVALIDE", null },
    };

    [Theory]
    [MemberData(nameof(RefusedBodies))]
    public async Task The_text_and_the_voice_follow_the_rules_of_an_entered_text_and_the_pace_its_bounds(string kind, string body, string code, int? max)
    {
        var project = await ApiProject.CreateAsync(Host);
        using var reader = project.Reader;

        var details = (await reader.PostAsync(Route(project.RootMapId), body)).Refused(400, code);

        var field = kind.Split(' ')[0];
        Assert.Equal(field, details.GetProperty("field").GetString());
        if (max is { } limit)
            Assert.Equal(limit, details.GetProperty("max").GetInt32());
        Assert.Empty(Fake.Calls);
    }

    [Theory]
    [InlineData(2000, 0.5)]
    [InlineData(1, 2.0)]
    [InlineData(7, 1.0)]
    public async Task The_bounds_of_the_text_and_of_the_pace_are_read_aloud(int length, double rate)
    {
        var project = await ApiProject.CreateAsync(Host);
        using var reader = project.Reader;

        var reply = await reader.PostAsync(Route(project.RootMapId), Body(new string('a', length), rate: rate));

        Assert.True(reply.Status == 200, reply.Body);
        Assert.Equal((length, rate), (Fake.Calls.Single().Text.Length, Fake.Calls.Single().Rate));
    }

    [Fact]
    public async Task A_voice_not_installed_is_not_found_and_a_name_whose_language_is_written_otherwise_finds_its_voice()
    {
        var project = await ApiProject.CreateAsync(Host);
        using var reader = project.Reader;
        var route = Route(project.RootMapId);

        (await reader.PostAsync(route, Body(voice: "Microsoft Denise Online (Natural) - French (France)"))).Refused(404, "VOIX_INTROUVABLE");
        (await reader.PostAsync(route, Body(voice: "Microsoft Hortense"))).Refused(404, "VOIX_INTROUVABLE");
        Assert.Empty(Fake.Calls);
        Assert.Equal(200, (await reader.PostAsync(route, Body(voice: "Microsoft Julie - Français (France)"))).Status);
        Assert.Equal(FakeSpeech.Julie, Fake.Calls.Single().Voice);
    }

    /// <summary>A Chrome that reads the voices through SAPI names Hortense « Microsoft Hortense Desktop - French »: the export keeps its voice.</summary>
    [Fact]
    public async Task The_name_a_chrome_reading_sapi_gives_reads_with_the_same_voice_of_windows()
    {
        var project = await ApiProject.CreateAsync(Host);
        using var reader = project.Reader;

        var reply = await reader.PostAsync(Route(project.RootMapId), Body(voice: "Microsoft Hortense Desktop - French"));

        Assert.True(reply.Status == 200, reply.Body);
        Assert.Equal(FakeSpeech.Hortense, Fake.Calls.Single().Voice);
    }

    /// <summary>A computer without a French voice: the French voice the presentation keeps is not found, an English one still reads.</summary>
    [Fact]
    public async Task On_a_computer_without_a_french_voice_the_french_voice_is_not_found()
    {
        Fake.Installed = [FakeSpeech.David];
        var project = await ApiProject.CreateAsync(Host);
        using var reader = project.Reader;

        var refused = (await reader.PostAsync(Route(project.RootMapId), Body())).Refused(404, "VOIX_INTROUVABLE");

        Assert.Empty(refused.EnumerateObject());
        Assert.Equal(200, (await reader.PostAsync(Route(project.RootMapId), Body("Hello.", "Microsoft David - English (United States)"))).Status);
    }

    public static TheoryData<string> Failures() => ["throws", "no wave", "floating point", "voices throw", "never answers"];

    /// <summary>Every failure of the synthesis is VOIX_INDISPONIBLE in the usual body (503), never an internal error; the next sentence is read.</summary>
    [Theory]
    [MemberData(nameof(Failures))]
    public async Task A_synthesis_that_fails_gives_no_wave_of_pcm_or_does_not_answer_within_its_bound_is_a_voice_unavailable(string failure)
    {
        var floating = FakeSpeech.OneSecond.ToArray();
        floating[20] = 3;
        switch (failure)
        {
            case "throws":
                Fake.Answer = (_, _) => Task.FromException<byte[]>(new InvalidOperationException("The engine stopped."));
                break;
            case "no wave":
                Fake.Answer = (_, _) => Task.FromResult<byte[]>([1, 2, 3]);
                break;
            case "floating point":
                Fake.Answer = (_, _) => Task.FromResult(floating);
                break;
            case "voices throw":
                Fake.VoicesFailure = new UnauthorizedAccessException("The voices cannot be read.");
                break;
            default:
                Fake.Answer = async (_, token) =>
                {
                    await Task.Delay(TimeSpan.FromSeconds(20), token);
                    return FakeSpeech.OneSecond;
                };
                break;
        }
        var project = await ApiProject.CreateAsync(Host);
        using var reader = project.Reader;
        var clock = Stopwatch.StartNew();

        var details = (await reader.PostAsync(Route(project.RootMapId), Body())).Refused(503, "VOIX_INDISPONIBLE");

        Assert.True(clock.Elapsed < TimeSpan.FromSeconds(15), $"{failure}: {clock.Elapsed}");
        Assert.Empty(details.EnumerateObject());
        Fake.Reset();
        Assert.Equal(200, (await reader.PostAsync(Route(project.RootMapId), Body())).Status);
    }

    /// <summary>
    /// The bound of the route grows with the length of the text (3.6, lot 12): a synthesis that takes longer than the
    /// bound of a short sentence is a voice unavailable for a short sentence, and is read for a long text.
    /// </summary>
    [Fact]
    public async Task A_lengthytext_is_given_more_time_than_a_short_sentence()
    {
        Fake.Answer = async (_, token) =>
        {
            await Task.Delay(SpeechHost.Bound + TimeSpan.FromSeconds(2), token);
            return FakeSpeech.OneSecond;
        };
        var project = await ApiProject.CreateAsync(Host);
        using var reader = project.Reader;

        var brief = await reader.PostAsync(Route(project.RootMapId), Body("Bonjour."));
        var lengthy = await reader.PostAsync(Route(project.RootMapId), Body(new string('a', 1000)));
        for (var attempt = 0; lengthy.Status == 429 && attempt < 20; attempt++)
            lengthy = await reader.PostAsync(Route(project.RootMapId), Body(new string('a', 1000)));

        Assert.Empty(brief.Refused(503, "VOIX_INDISPONIBLE").EnumerateObject());
        Assert.True(lengthy.Status == 200, lengthy.Body);
    }

    /// <summary>
    /// The gate held by another reading (3.6, lot 12): a request whose bound passes while it waits read nothing, and is
    /// answered 429 with the code of the voice unavailable and `reason`: `busy`, never 503: the voice did not fail, the
    /// page may ask again. The reading that held the gate past its own bound is answered 503. Once it has ended, the next
    /// sentence is read.
    /// </summary>
    [Fact]
    public async Task A_request_that_only_waited_behind_another_reading_is_answered_busy_not_unavailable()
    {
        var started = new TaskCompletionSource(TaskCreationOptions.RunContinuationsAsynchronously);
        var ending = new TaskCompletionSource<byte[]>(TaskCreationOptions.RunContinuationsAsynchronously);
        Fake.Answer = (_, _) =>
        {
            started.TrySetResult();
            // A reading that ends on its own time, whatever its bound: its engine is slow to stop.
            return ending.Task;
        };
        var project = await ApiProject.CreateAsync(Host);
        using var reader = project.Reader;
        using var other = project.Reader;

        var holding = reader.PostAsync(Route(project.RootMapId), Body());
        await started.Task.WaitAsync(TimeSpan.FromSeconds(20), TestContext.Current.CancellationToken);
        var waiting = await other.PostAsync(Route(project.RootMapId), Body("Bonjour."));
        var held = await holding;
        Fake.Answer = (_, _) => Task.FromResult(FakeSpeech.OneSecond);
        ending.SetResult(FakeSpeech.OneSecond);

        var details = waiting.Refused(429, "VOIX_INDISPONIBLE");
        Assert.Equal("busy", details.GetProperty("reason").GetString());
        Assert.Single(details.EnumerateObject());
        Assert.Empty(held.Refused(503, "VOIX_INDISPONIBLE").EnumerateObject());
        Assert.Single(Fake.Calls);
        var next = await reader.PostAsync(Route(project.RootMapId), Body());
        for (var attempt = 0; next.Status == 429 && attempt < 20; attempt++)
            next = await reader.PostAsync(Route(project.RootMapId), Body());
        Assert.Equal(200, next.Status);
    }

    /// <summary>The checks of every write come first (`RequestGuard`): the anti-CSRF header, the origin, the site of the request.</summary>
    [Fact]
    public async Task The_route_is_a_write_for_the_guard_of_the_requests_and_a_request_it_refuses_reads_nothing()
    {
        var project = await ApiProject.CreateAsync(Host);
        using var reader = project.Reader;
        var server = (Microsoft.AspNetCore.TestHost.TestServer)Host.Services.GetRequiredService<IServer>();
        using var raw = ApiHost.Patient(server.CreateClient());
        raw.BaseAddress = new Uri($"http://127.0.0.1:{ApiHost.DesktopPort}");
        raw.DefaultRequestHeaders.Add(TestAuthentication.Header, Logins.Reader);
        using var content = new StringContent(System.Text.Json.JsonSerializer.Serialize(Body()), System.Text.Encoding.UTF8, "application/json");

        using var withoutHeader = await raw.PostAsync(new Uri(Route(project.RootMapId), UriKind.Relative), content, TestContext.Current.CancellationToken);
        Assert.Equal(400, (int)withoutHeader.StatusCode);
        Assert.Contains("EN_TETE_MANQUANT", await withoutHeader.Content.ReadAsStringAsync(TestContext.Current.CancellationToken), StringComparison.Ordinal);
        (await reader.SendAsync(HttpMethod.Post, Route(project.RootMapId), Body(), null, ("Origin", "http://127.0.0.1:1"))).Refused(403, "ACCES_REFUSE");
        (await reader.SendAsync(HttpMethod.Post, Route(project.RootMapId), Body(), null, ("Sec-Fetch-Site", "cross-site"))).Refused(403, "ACCES_REFUSE");

        Assert.Empty(Fake.Calls);
    }

    /// <summary>The desktop host of the tests holds no synthesis of Windows (`ApiHost`): the route can only answer that no voice is available.</summary>
    [Fact]
    public async Task Without_the_synthesis_of_windows_the_desktop_mode_answers_that_no_voice_is_available()
    {
        var host = await hosts.OfAsync(EngineKind.Sqlite);
        var project = await ApiProject.CreateAsync(host);
        using var reader = project.Reader;

        (await reader.PostAsync(Route(project.RootMapId), Body())).Refused(503, "VOIX_INDISPONIBLE");

        Assert.Null(host.Services.GetService<ISpeechSynthesis>());
        Assert.NotNull(host.Services.GetService<SpeechGate>());
    }

    /// <summary>
    /// The composition of the desktop mode registers the synthesis of Windows (ADR 133), by its type alone, no instance nor
    /// factory: nothing of Windows is made at the start, and a Windows without its voices starts as any other (contre-visite
    /// of the auditor). The host of the tests keeps what the product registered before removing it.
    /// </summary>
    [Fact]
    public async Task The_desktop_mode_registers_the_synthesis_of_windows_by_its_type_alone()
    {
        Assert.SkipUnless(OperatingSystem.IsWindowsVersionAtLeast(10, 0, 16299), "The synthesis of Windows 10 1709 or later.");
        var host = await hosts.OfAsync(EngineKind.Sqlite);
        Assert.NotNull(host.Services.GetService<SpeechGate>());

        var registered = Assert.Single(host.ProductSpeech);

        Assert.Equal(typeof(WindowsSpeechSynthesis), registered.ImplementationType);
        Assert.Null(registered.ImplementationInstance);
        Assert.Null(registered.ImplementationFactory);
        Assert.Equal(ServiceLifetime.Singleton, registered.Lifetime);
    }

    /// <summary>The server mode registers neither the synthesis nor its gate: every member is told that no voice is available, a stranger too.</summary>
    [Fact]
    public async Task In_server_mode_no_voice_is_available_and_the_host_holds_nothing_that_reads_aloud()
    {
        var host = await hosts.OfAsync(EngineKind.SqlServer);
        var project = await ApiProject.CreateAsync(host);
        using var reader = project.Reader;
        using var admin = project.Admin;
        using var stranger = project.Stranger;

        (await reader.PostAsync(Route(project.RootMapId), Body())).Refused(503, "VOIX_INDISPONIBLE");
        (await admin.PostAsync(Route(project.RootMapId), Body())).Refused(503, "VOIX_INDISPONIBLE");
        (await stranger.PostAsync(Route(project.RootMapId), Body())).Refused(503, "VOIX_INDISPONIBLE");

        Assert.Empty(host.ProductSpeech);
        Assert.Null(host.Services.GetService<ISpeechSynthesis>());
        Assert.Null(host.Services.GetService<SpeechGate>());
    }

    /// <summary>The user of a request that the route must not ask: the check of the right asks him before anything else.</summary>
    private sealed class UnaskedUser : ICurrentUser
    {
        public int Asked { get; private set; }

        public CurrentUser? User
        {
            get
            {
                Asked++;
                return null;
            }
        }
    }

    /// <summary>
    /// Whether a voice may be read is decided before anything is read: outside the desktop mode, without the gate or without
    /// the synthesis, the handler answers VOIX_INDISPONIBLE without asking who calls, so without reading the map nor the
    /// voices; with all three, the check of the right begins (control).
    /// </summary>
    [Theory]
    [InlineData(HostMode.Server, true, true, "VOIX_INDISPONIBLE", 0)]
    [InlineData(HostMode.Desktop, false, true, "VOIX_INDISPONIBLE", 0)]
    [InlineData(HostMode.Desktop, true, false, "VOIX_INDISPONIBLE", 0)]
    [InlineData(HostMode.Desktop, true, true, "NON_AUTHENTIFIE", 1)]
    public async Task Whether_a_voice_may_be_read_is_decided_before_the_map_is_read(HostMode mode, bool withGate, bool withSynthesis, string code, int asked)
    {
        var user = new UnaskedUser();
        using var gate = new SpeechGate(SpeechHost.Bound);
        var fake = new FakeSpeech();
        var handler = new SpeechApi(new UserRunner(null!, null!, null!, user, null!, null!, null!, null!, null!, null!), Options.Create(new ProductOptions { Mode = mode }),
            NullLogger<SpeechApi>.Instance, withGate ? gate : null, withSynthesis ? fake : null);

        var refusal = await Assert.ThrowsAsync<DomainException>(() =>
            handler.SpeakAsync(Guid.CreateVersion7(), new SpeechBody(Sentence, FakeSpeech.Hortense.Name, 1), TestContext.Current.CancellationToken));

        Assert.Equal((code, asked), (refusal.Code, user.Asked));
        Assert.Empty(fake.Calls);
    }
}
