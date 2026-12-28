// LocalSpeechPaceTests.cs
// The pace of the French local voice through the whole host (3.6, lot 12): its engine has no setting for it, the sound it gives is stretched by the host; the duration answered follows the pace of each request, the next sentence takes the pace changed, the normal pace gives the sound of the engine as it is; an engine that starts no process.

using System.Buffers.Binary;
using System.Globalization;
using System.Net;
using System.Net.Sockets;
using System.Text;
using Microsoft.Extensions.DependencyInjection;
using Topogenia.Host.Speech;
using Topogenia.Host.Tests.Infrastructure;
using Topogenia.LocalVoice;
using Topogenia.Persistence.Tests.Infrastructure;

namespace Topogenia.Host.Tests.Speech;

/// <summary>
/// A double of the engine kept loaded of the French and English voices: no process, a small HTTP server on the
/// loopback port its command names, which answers every reading by <see cref="TwoSeconds"/>, whatever the text. A
/// command run to its end (the question of the version) answers 0.
/// </summary>
public sealed class FakeLoadedEngines : IEngineProcesses
{
    public const int SamplesPerSecond = 24000;

    /// <summary>Two seconds of a tone of 220 Hz as the engine gives its sound: PCM, mono, 24,000 samples of 16 bits a second.</summary>
    public static readonly byte[] TwoSeconds = Tone();

    private int readings;

    /// <summary>How many sentences the engines were asked.</summary>
    public int Readings => Volatile.Read(ref readings);

    private static byte[] Tone()
    {
        var samples = new byte[2 * SamplesPerSecond * 2];
        for (var index = 0; index < samples.Length / 2; index++)
            BinaryPrimitives.WriteInt16LittleEndian(samples.AsSpan(index * 2, 2), (short)Math.Round(12000 * Math.Sin(2 * Math.PI * 220 * index / SamplesPerSecond)));
        return WavUtils.BuildCanonicalWav(samples, SamplesPerSecond, 1, 16);
    }

    public Task<EngineOutput> RunAsync(EngineCommand command, CancellationToken cancellationToken) => Task.FromResult(new EngineOutput(0, []));

    public IRunningEngine Start(EngineCommand command)
    {
        ArgumentNullException.ThrowIfNull(command);
        var arguments = command.Arguments.ToList();
        var port = int.Parse(arguments[arguments.IndexOf("--port") + 1], CultureInfo.InvariantCulture);
        return new Server(this, new TcpListener(IPAddress.Loopback, port));
    }

    private sealed class Server : IRunningEngine
    {
        private readonly FakeLoadedEngines owner;
        private readonly TcpListener listener;
        private readonly CancellationTokenSource stop = new();
        private int stopped;

        public Server(FakeLoadedEngines owner, TcpListener listener)
        {
            this.owner = owner;
            this.listener = listener;
            listener.Start();
            _ = AcceptAsync();
        }

        public bool HasExited => Volatile.Read(ref stopped) != 0;

        /// <summary>The process of the tests owns the listening end: the host checks it before it sends a text.</summary>
        public int ProcessId => Environment.ProcessId;

        private async Task AcceptAsync()
        {
            try
            {
                while (true)
                    _ = AnswerAsync(await listener.AcceptTcpClientAsync(stop.Token));
            }
            catch (Exception failure) when (failure is OperationCanceledException or SocketException or ObjectDisposedException)
            {
                // Stopped.
            }
        }

        private async Task AnswerAsync(TcpClient client)
        {
            using (client)
            {
                try
                {
                    var stream = client.GetStream();
                    var request = await ReadRequestAsync(stream);
                    if (request.Length == 0)
                        return;
                    var reading = request.StartsWith("POST /tts", StringComparison.Ordinal);
                    if (reading)
                        Interlocked.Increment(ref owner.readings);
                    var body = reading ? TwoSeconds : "ok"u8.ToArray();
                    await stream.WriteAsync(Encoding.ASCII.GetBytes($"HTTP/1.1 200 Answer\r\nContent-Length: {body.Length}\r\nConnection: close\r\n\r\n"));
                    await stream.WriteAsync(body);
                }
                catch (Exception failure) when (failure is IOException or OperationCanceledException or ObjectDisposedException)
                {
                    // The client left, or the engine was stopped.
                }
            }
        }

        /// <summary>The whole request, its body with it.</summary>
        private static async Task<string> ReadRequestAsync(NetworkStream stream)
        {
            using var bytes = new MemoryStream();
            var buffer = new byte[8192];
            while (true)
            {
                var text = Encoding.Latin1.GetString(bytes.GetBuffer(), 0, (int)bytes.Length);
                var end = text.IndexOf("\r\n\r\n", StringComparison.Ordinal);
                if (end >= 0)
                {
                    var length = text[..end].Split("\r\n").Where(line => line.StartsWith("Content-Length:", StringComparison.OrdinalIgnoreCase))
                        .Select(line => int.Parse(line[15..].Trim(), CultureInfo.InvariantCulture)).FirstOrDefault();
                    if (text.Length >= end + 4 + length)
                        return text;
                }
                var read = await stream.ReadAsync(buffer);
                if (read == 0)
                    return text;
                bytes.Write(buffer, 0, read);
            }
        }

        public ValueTask DisposeAsync()
        {
            if (Interlocked.Exchange(ref stopped, 1) == 0)
            {
                stop.Cancel();
                listener.Stop();
                stop.Dispose();
            }
            return ValueTask.CompletedTask;
        }
    }
}

/// <summary>A desktop host on SQLite whose local voices are those of a <see cref="LocalVoiceFolder"/> read by <see cref="FakeLoadedEngines"/>, without the voices of Windows.</summary>
public sealed class LocalSpeechPaceHost : IAsyncLifetime
{
    private ApiHost? host;

    public LocalVoiceFolder Folder { get; } = new();

    public FakeLoadedEngines Engines { get; } = new();

    public ApiHost Host => host ?? throw new InvalidOperationException("The host of the pace of the local voices is not started.");

    public async ValueTask InitializeAsync() => host = await ApiHost.StartAsync(EngineKind.Sqlite, services =>
    {
        foreach (var type in new[] { typeof(LocalSpeechOptions), typeof(VoiceFileTable), typeof(IEngineProcesses) })
        {
            foreach (var registered in services.Where(service => service.ServiceType == type).ToList())
                services.Remove(registered);
        }
        services.AddSingleton(Folder.Options());
        services.AddSingleton(Folder.Table);
        services.AddSingleton<IEngineProcesses>(Engines);
    });

    public async ValueTask DisposeAsync()
    {
        if (host is not null)
            await host.DisposeAsync();
        Folder.Dispose();
    }
}

public sealed class LocalSpeechPaceTests(LocalSpeechPaceHost local) : IClassFixture<LocalSpeechPaceHost>
{
    private const string FrenchName = "Topogenia local voice (fr)";

    private static object Body(double rate) => new { text = "Le responsable valide la demande sous 2 jours.", voice = FrenchName, rate };

    /// <summary>How many times a second the sound crosses zero: twice its frequency for a tone.</summary>
    private static double Crossings(byte[] wave)
    {
        var info = WavUtils.ParseHeader(wave);
        var samples = Enumerable.Range(0, info.DataLength / 2).Select(index => BinaryPrimitives.ReadInt16LittleEndian(wave.AsSpan(info.DataOffset + index * 2, 2))).ToArray();
        return Enumerable.Range(1, samples.Length - 1).Count(index => samples[index - 1] < 0 != samples[index] < 0) / (samples.Length / (double)info.SampleRate);
    }

    /// <summary>
    /// What the presentation does when its speed is changed: the next sentence is asked at the new pace, of the same
    /// host. The two seconds of the engine last two seconds divided by the pace; out of 0.75 to 1.5 the pace of this
    /// voice is brought to its nearest bound, the route taking 0.5 to 2 for every voice.
    /// </summary>
    [Fact]
    public async Task The_sound_of_the_french_voice_lasts_its_length_divided_by_the_pace_of_each_request()
    {
        var project = await ApiProject.CreateAsync(local.Host);
        using var reader = project.Reader;
        var asked = local.Engines.Readings;
        var durations = new List<string>();

        foreach (var rate in new[] { 1, 0.75, 0.9, 1.1, 1.25, 1.5, 1, 0.5, 2 })
        {
            var reply = await reader.PostAsync(SpeechRoutesTests.Route(project.RootMapId), Body(rate));
            Assert.True(reply.Status == 200, reply.Body);
            durations.Add(reply.Headers["X-Speech-Duration-Ms"]);
            // The tone of the engine is still the same tone: the pitch does not follow the pace.
            Assert.Equal(440, Crossings(reply.Bytes), 2d);
            // At the normal pace, the sound of the engine byte for byte.
            Assert.Equal(rate == 1, reply.Bytes.AsSpan().SequenceEqual(FakeLoadedEngines.TwoSeconds));
        }

        Assert.Equal(["2000", "2667", "2222", "1818", "1600", "1333", "2000", "2667", "1333"], durations);
        Assert.Equal(9, local.Engines.Readings - asked);
    }

    [Fact]
    public async Task A_pace_out_of_the_bounds_of_the_route_is_refused_before_the_engine_is_asked()
    {
        var project = await ApiProject.CreateAsync(local.Host);
        using var reader = project.Reader;
        var asked = local.Engines.Readings;

        var slow = await reader.PostAsync(SpeechRoutesTests.Route(project.RootMapId), Body(0.49));
        var fast = await reader.PostAsync(SpeechRoutesTests.Route(project.RootMapId), Body(2.01));

        Assert.Equal((400, 400), (slow.Status, fast.Status));
        Assert.Equal(asked, local.Engines.Readings);
    }
}
