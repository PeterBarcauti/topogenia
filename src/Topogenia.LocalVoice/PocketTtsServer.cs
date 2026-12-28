// PocketTtsServer.cs
// The French and English voices by the engine of Pocket TTS, kept loaded between two sentences: its executable run as a server that listens on 127.0.0.1 alone and asked one segment at a time, on connections whose other end Windows tells to be that process.

using System.Globalization;
using System.Net;
using System.Net.Sockets;
using System.Text;

namespace Topogenia.LocalVoice;

/// <summary>
/// The engine loads its model once (some hundreds of megabytes) and then answers each segment in about a second. It
/// listens on the loopback address written here, `127.0.0.1`, never on a name nor on every address; the client of this
/// class calls that address alone, without any proxy. The engine of this version has no setting for the pace: a segment
/// is read at the normal pace.
/// </summary>
/// <remarks>
/// A port proves nothing. The engine cannot be told to take a port of its own choice and to say which, so it is given
/// one that was free a moment before; another program may take it meanwhile, or listen on it beside the engine. So
/// nothing is ever sent before Windows has told that the other end of the very connection just opened belongs to the
/// process this class started (<see cref="LoopbackOwners"/>): a connection that another process received is closed at
/// once, the start fails, and no text leaves. An engine that ends while it starts (the port was taken) is started once
/// more on another port. The engine is ready when it answers 200 on its route of health and still runs after that
/// answer. Its configuration is a file of the temporary folder of the engines (<see cref="EngineTemp"/>, under the
/// folder of the data of the account, never the temporary folder of the account nor the folder of the application),
/// held open against every writer from before the engine starts until it answers or fails, then removed.
/// </remarks>
internal sealed class PocketTtsServer : IAsyncDisposable
{
    private const string Loopback = "127.0.0.1";

    /// <summary>The engine answers within a few seconds on a slow disk; beyond this it is given up.</summary>
    private static readonly TimeSpan StartBound = TimeSpan.FromSeconds(45);

    /// <summary>Windows writes the row of a connection as it is made; a few looks cover the moment it takes.</summary>
    private const int OwnerLooks = 20;

    private readonly HttpClient client;
    private readonly IRunningEngine engine;
    private readonly int port;
    private int foreign;

    private PocketTtsServer(string language, IRunningEngine engine, int port)
    {
        Language = language;
        this.engine = engine;
        this.port = port;
        client = new HttpClient(new SocketsHttpHandler { UseProxy = false, AllowAutoRedirect = false, UseCookies = false, ConnectCallback = ConnectAsync }, disposeHandler: true)
        {
            Timeout = Timeout.InfiniteTimeSpan, MaxResponseContentBufferSize = 64 * 1024 * 1024,
        };
    }

    public string Language { get; }

    public bool HasExited => engine.HasExited;

    /// <summary>The engine started on the files of <paramref name="voice"/> and ready to answer, its configuration written under <paramref name="temporary"/>.</summary>
    public static async Task<PocketTtsServer> StartAsync(IEngineProcesses processes, VerifiedVoice voice, bool quantize, string temporary, CancellationToken cancellationToken)
    {
        var folder = Path.Combine(temporary, "pocket-" + Path.GetRandomFileName());
        Directory.CreateDirectory(folder);
        FileStream? configuration = null;
        try
        {
            configuration = await HeldConfigurationAsync(Path.Combine(folder, "config.yaml"), voice, cancellationToken);
            // An engine that ends while it starts, or a port that another program holds: once more, on another port.
            return await StartOnceAsync(processes, voice, quantize, configuration.Name, cancellationToken)
                ?? await StartOnceAsync(processes, voice, quantize, configuration.Name, cancellationToken)
                ?? throw new VoiceSynthesisException(voice.Pack.Language, "The engine ended while it started, or its port is held by another program.");
        }
        finally
        {
            if (configuration is not null)
                await configuration.DisposeAsync();
            Remove(folder);
        }
    }

    /// <summary>The configuration written, then opened again and held against every writer: what is held is what was written, or the start fails.</summary>
    private static async Task<FileStream> HeldConfigurationAsync(string path, VerifiedVoice voice, CancellationToken cancellationToken)
    {
        var written = new UTF8Encoding(encoderShouldEmitUTF8Identifier: false).GetBytes(PocketTtsConfig.Of(voice));
        await File.WriteAllBytesAsync(path, written, cancellationToken);
        var held = new FileStream(path, FileMode.Open, FileAccess.Read, FileShare.Read);
        try
        {
            var read = new byte[written.Length + 1];
            var count = await held.ReadAtLeastAsync(read, read.Length, throwOnEndOfStream: false, cancellationToken);
            if (!read.AsSpan(0, count).SequenceEqual(written))
                throw new VoiceSynthesisException(voice.Pack.Language, "The configuration of the engine was changed.");
            return held;
        }
        catch
        {
            await held.DisposeAsync();
            throw;
        }
    }

    /// <summary>One start; null when the engine ended before it answered, or when its port is held by another program.</summary>
    private static async Task<PocketTtsServer?> StartOnceAsync(IEngineProcesses processes, VerifiedVoice voice, bool quantize, string configuration,
        CancellationToken cancellationToken)
    {
        var port = FreePort();
        List<string> arguments =
        [
            "serve", "--host", Loopback, "--port", port.ToString(CultureInfo.InvariantCulture), "--config", configuration, "--default-voice",
            voice.PathOf(VoiceFileRoles.Voice),
        ];
        if (quantize)
            arguments.Add("--quantize");
        var server = new PocketTtsServer(voice.Pack.Language, processes.Start(new EngineCommand(voice.EnginePath, arguments, Offline, voice.EnginesFolder)), port);
        try
        {
            if (await server.WaitUntilReadyAsync(cancellationToken))
                return server;
        }
        catch
        {
            await server.DisposeAsync();
            throw;
        }
        await server.DisposeAsync();
        return null;
    }

    /// <summary>No call to a hub of models, and a proxy that answers nothing for whatever would still try; the loopback is never sent to a proxy.</summary>
    internal static readonly Dictionary<string, string> Offline = new(StringComparer.Ordinal)
    {
        ["HF_HUB_OFFLINE"] = "1", ["TRANSFORMERS_OFFLINE"] = "1", ["HTTP_PROXY"] = "http://127.0.0.1:1", ["HTTPS_PROXY"] = "http://127.0.0.1:1",
        ["ALL_PROXY"] = "http://127.0.0.1:1", ["NO_PROXY"] = "127.0.0.1,localhost",
    };

    private Uri Address(string path) => new(string.Create(CultureInfo.InvariantCulture, $"http://127.0.0.1:{port}/{path}"));

    /// <summary>
    /// Every connection of the client is opened here, to the loopback and the port of the engine whatever address is
    /// asked, and given back only when its other end belongs to the process of the engine.
    /// </summary>
    private async ValueTask<Stream> ConnectAsync(SocketsHttpConnectionContext context, CancellationToken cancellationToken)
    {
        var socket = new Socket(AddressFamily.InterNetwork, SocketType.Stream, ProtocolType.Tcp) { NoDelay = true };
        try
        {
            var listening = new IPEndPoint(IPAddress.Loopback, port);
            await socket.ConnectAsync(listening, cancellationToken);
            var mine = (IPEndPoint)socket.LocalEndPoint!;
            int? owner = null;
            for (var look = 0; look < OwnerLooks && owner is null; look++)
            {
                if (look > 0)
                    await Task.Delay(10, cancellationToken);
                owner = LoopbackOwners.ProcessOf(listening, mine);
            }
            if (owner != engine.ProcessId)
            {
                Volatile.Write(ref foreign, 1);
                throw new IOException("The other end of the connection is not the engine.");
            }
            return new NetworkStream(socket, ownsSocket: true);
        }
        catch
        {
            socket.Dispose();
            throw;
        }
    }

    private void RefuseForeign()
    {
        if (Volatile.Read(ref foreign) != 0)
            throw new VoiceSynthesisException(Language, "Another program answers on the port of the engine.");
    }

    /// <summary>True once the engine answers 200 on its route of health and still runs; false when it ended before, or when another program answers on its port.</summary>
    private async Task<bool> WaitUntilReadyAsync(CancellationToken cancellationToken)
    {
        using var bound = CancellationTokenSource.CreateLinkedTokenSource(cancellationToken);
        bound.CancelAfter(StartBound);
        try
        {
            while (true)
            {
                if (engine.HasExited)
                    return false;
                try
                {
                    using var reply = await client.GetAsync(Address("health"), bound.Token);
                    // The answer came from the engine (its connection was checked); an engine that ended since is none.
                    if (reply.StatusCode == HttpStatusCode.OK)
                        return !engine.HasExited;
                }
                catch (HttpRequestException)
                {
                    // The engine does not listen yet; or another program holds the port, and this start is lost.
                    if (Volatile.Read(ref foreign) != 0)
                        return false;
                }
                await Task.Delay(80, bound.Token);
            }
        }
        catch (OperationCanceledException) when (!cancellationToken.IsCancellationRequested)
        {
            throw new VoiceSynthesisException(Language, "The engine did not answer in time.");
        }
    }

    /// <summary>The WAV file of <paramref name="segment"/>, read at the normal pace.</summary>
    public async Task<byte[]> SynthesizeAsync(string segment, CancellationToken cancellationToken)
    {
        using var form = new MultipartFormDataContent { { new StringContent(segment, Encoding.UTF8), "text" } };
        try
        {
            using var reply = await client.PostAsync(Address("tts"), form, cancellationToken);
            if (!reply.IsSuccessStatusCode)
                throw new VoiceSynthesisException(Language, string.Create(CultureInfo.InvariantCulture, $"The engine answered {(int)reply.StatusCode}."));
            return WavUtils.NormalizeWav(await reply.Content.ReadAsByteArrayAsync(cancellationToken), out _);
        }
        catch (Exception failure) when (failure is HttpRequestException or InvalidDataException)
        {
            RefuseForeign();
            throw new VoiceSynthesisException(Language, "The engine gave no WAV file of PCM.", failure);
        }
    }

    /// <summary>A port of the loopback that is free now, for the engine to listen on.</summary>
    private static int FreePort()
    {
        using var listener = new TcpListener(IPAddress.Loopback, 0);
        listener.Start();
        return ((IPEndPoint)listener.LocalEndpoint).Port;
    }

    private static void Remove(string folder)
    {
        try
        {
            Directory.Delete(folder, recursive: true);
        }
        catch (Exception failure) when (failure is IOException or UnauthorizedAccessException)
        {
            // Removed with the temporary folder of the engines: it holds the paths of the pack, nothing of the text read.
        }
    }

    public async ValueTask DisposeAsync()
    {
        await engine.DisposeAsync();
        client.Dispose();
    }
}
