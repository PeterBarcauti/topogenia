// FakePocketEngines.cs
// A double of the engine of Pocket TTS kept loaded: no process, a small HTTP server on the loopback port the command names, which records what it is asked and answers a short sound.

using System.Net;
using System.Net.Sockets;
using System.Text;

namespace Topogenia.LocalVoice.Tests;

/// <summary>
/// Every start is kept with the configuration file as it was when the engine started, and every text asked. A start
/// tells how many engines were running then: the rule is one at a time.
/// </summary>
public sealed class FakePocketEngines : IEngineProcesses
{
    private readonly Lock guard = new();
    private readonly List<Started> starts = [];
    private readonly List<string> texts = [];
    private int running;

    /// <summary>When set, an engine started never listens: it has ended at once.</summary>
    public bool EndsAtOnce { get; set; }

    /// <summary>How many of the next starts end at once, as an engine that found its port taken.</summary>
    public int EndingStarts { get; set; }

    /// <summary>
    /// The number of the process that an engine started says to be. By default the one of the tests, which does own
    /// the listening end; another number is an engine whose port is answered by another program.
    /// </summary>
    public int ProcessId { get; set; } = Environment.ProcessId;

    /// <summary>The status of the route of health.</summary>
    public int HealthStatus { get; set; } = 200;

    /// <summary>What a request of reading waits for before it answers, none by default; a test holds a reading with it.</summary>
    public Func<CancellationToken, Task> BeforeAnswer { get; set; } = _ => Task.CompletedTask;

    /// <summary>How many connections the engines received, whatever was asked on them.</summary>
    public int Connections => Volatile.Read(ref connections);

    private int connections;

    public IReadOnlyList<Started> Starts
    {
        get
        {
            lock (guard)
                return [.. starts];
        }
    }

    /// <summary>The bodies of the requests of reading, as sent.</summary>
    public IReadOnlyList<string> Texts
    {
        get
        {
            lock (guard)
                return [.. texts];
        }
    }

    public int Running => Volatile.Read(ref running);

    public Task<EngineOutput> RunAsync(EngineCommand command, CancellationToken cancellationToken) => Task.FromResult(new EngineOutput(0, []));

    public IRunningEngine Start(EngineCommand command)
    {
        ArgumentNullException.ThrowIfNull(command);
        var configuration = FakeEngines.Value(command, "--config");
        lock (guard)
            starts.Add(new Started(command, configuration, File.ReadAllText(configuration), Running, Writable(configuration)));
        if (EndsAtOnce || EndingStarts-- > 0)
            return new Server(this, null);
        Interlocked.Increment(ref running);
        return new Server(this, new TcpListener(IPAddress.Parse(FakeEngines.Value(command, "--host")), int.Parse(FakeEngines.Value(command, "--port"), System.Globalization.CultureInfo.InvariantCulture)));
    }

    public sealed record Started(EngineCommand Command, string ConfigurationPath, string Configuration, int RunningBefore, bool ConfigurationWritable);

    /// <summary>Whether another program could write the configuration at the moment the engine starts.</summary>
    private static bool Writable(string configuration)
    {
        try
        {
            using var written = new FileStream(configuration, FileMode.Open, FileAccess.Write, FileShare.ReadWrite);
            return true;
        }
        catch (IOException)
        {
            return false;
        }
    }

    private sealed class Server : IRunningEngine
    {
        private readonly FakePocketEngines owner;
        private readonly TcpListener? listener;
        private readonly CancellationTokenSource stop = new();
        private int stopped;

        public Server(FakePocketEngines owner, TcpListener? listener)
        {
            this.owner = owner;
            this.listener = listener;
            if (listener is null)
            {
                stopped = 1;
                return;
            }
            listener.Start();
            _ = AcceptAsync(listener);
        }

        public bool HasExited => Volatile.Read(ref stopped) != 0;

        public int ProcessId => owner.ProcessId;

        private async Task AcceptAsync(TcpListener accepting)
        {
            try
            {
                while (true)
                {
                    var client = await accepting.AcceptTcpClientAsync(stop.Token);
                    Interlocked.Increment(ref owner.connections);
                    _ = AnswerAsync(client);
                }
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
                    var health = request.StartsWith("GET /health", StringComparison.Ordinal);
                    var body = health ? "ok"u8.ToArray() : FakeEngines.Wave;
                    if (request.StartsWith("POST /tts", StringComparison.Ordinal))
                    {
                        lock (owner.guard)
                            owner.texts.Add(request);
                        await owner.BeforeAnswer(stop.Token);
                    }
                    var status = health ? owner.HealthStatus : 200;
                    var head = Encoding.ASCII.GetBytes($"HTTP/1.1 {status} Answer\r\nContent-Length: {body.Length}\r\nConnection: close\r\n\r\n");
                    await stream.WriteAsync(head);
                    await stream.WriteAsync(body);
                }
                catch (Exception failure) when (failure is IOException or OperationCanceledException or ObjectDisposedException)
                {
                    // The client left, or the engine was stopped.
                }
            }
        }

        /// <summary>The whole request, its body with it, read as UTF-8.</summary>
        private static async Task<string> ReadRequestAsync(NetworkStream stream)
        {
            using var bytes = new MemoryStream();
            var buffer = new byte[8192];
            while (true)
            {
                var text = Encoding.UTF8.GetString(bytes.GetBuffer(), 0, (int)bytes.Length);
                var end = text.IndexOf("\r\n\r\n", StringComparison.Ordinal);
                if (end >= 0)
                {
                    var length = 0;
                    foreach (var line in text[..end].Split("\r\n"))
                    {
                        if (line.StartsWith("Content-Length:", StringComparison.OrdinalIgnoreCase))
                            length = int.Parse(line[15..].Trim(), System.Globalization.CultureInfo.InvariantCulture);
                    }
                    if (bytes.Length >= Encoding.UTF8.GetByteCount(text[..(end + 4)]) + length)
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
                listener?.Stop();
                Interlocked.Decrement(ref owner.running);
            }
            stop.Dispose();
            return ValueTask.CompletedTask;
        }
    }
}
