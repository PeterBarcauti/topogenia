// VoiceFakes.cs
// The doubles of the tests of the local voice: engines that start nothing and record what they are given, and a folder of engines and packs made of a few bytes with the table of its own digests.

using System.Security.Cryptography;

namespace Topogenia.LocalVoice.Tests;

/// <summary>
/// Engines in memory: every command is kept; a command that asks the version answers by <see cref="VersionCode"/>, any
/// other by <see cref="Answer"/>, which by default does what the engine of piper-plus does in its mode of lines: it
/// reads the file of the lines and writes one sound for each (a tenth of a second) in the folder named.
/// </summary>
public sealed class FakeEngines : IEngineProcesses
{
    public static readonly byte[] Wave = Sound(2205);

    private readonly Lock guard = new();
    private readonly List<EngineCommand> commands = [];
    private readonly List<string> lines = [];

    public FakeEngines() => Answer = (command, _) => Task.FromResult(Play(command));

    public int VersionCode { get; set; }

    public Func<EngineCommand, CancellationToken, Task<EngineOutput>> Answer { get; set; }

    /// <summary>Every command given, the questions of the version among them.</summary>
    public IReadOnlyList<EngineCommand> Commands
    {
        get
        {
            lock (guard)
                return [.. commands];
        }
    }

    /// <summary>The commands that ask a reading.</summary>
    public IReadOnlyList<EngineCommand> Readings => [.. Commands.Where(command => !IsVersion(command))];

    /// <summary>Every line that a run read from its file of lines, in their order.</summary>
    public IReadOnlyList<string> Lines
    {
        get
        {
            lock (guard)
                return [.. lines];
        }
    }

    private static bool IsVersion(EngineCommand command) => command.Arguments is ["--version"];

    /// <summary>The value of the argument that follows <paramref name="name"/> in a command.</summary>
    public static string Value(EngineCommand command, string name)
    {
        ArgumentNullException.ThrowIfNull(command);
        return command.Arguments[command.Arguments.ToList().IndexOf(name) + 1];
    }

    /// <summary>The lines of the file that <paramref name="command"/> names, read as the engine reads them: beside the handle that holds the file.</summary>
    public static IReadOnlyList<string> LinesOf(EngineCommand command)
    {
        using var file = new FileStream(Value(command, "--batch"), FileMode.Open, FileAccess.Read, FileShare.ReadWrite | FileShare.Delete);
        using var reader = new StreamReader(file, new System.Text.UTF8Encoding(false));
        return [.. reader.ReadToEnd().Split('\n', StringSplitOptions.RemoveEmptyEntries)];
    }

    /// <summary>One run in the mode of lines: a sound written for each line, numbered as the engine numbers them.</summary>
    public EngineOutput Play(EngineCommand command, byte[]? sound = null)
    {
        var read = LinesOf(command);
        lock (guard)
            lines.AddRange(read);
        for (var index = 0; index < read.Count; index++)
            File.WriteAllBytes(Path.Combine(Value(command, "--output-dir"), $"{index + 1:0000}.wav"), sound ?? Wave);
        return new EngineOutput(0, []);
    }

    public Task<EngineOutput> RunAsync(EngineCommand command, CancellationToken cancellationToken)
    {
        lock (guard)
            commands.Add(command);
        cancellationToken.ThrowIfCancellationRequested();
        return IsVersion(command) ? Task.FromResult(new EngineOutput(VersionCode, [])) : Answer(command, cancellationToken);
    }

    public IRunningEngine Start(EngineCommand command)
    {
        lock (guard)
            commands.Add(command);
        return new Stopped();
    }

    /// <summary>A WAV file of PCM (22,050 samples of 16 bits a second, mono) that is not silence.</summary>
    public static byte[] Sound(int samples)
    {
        var bytes = new byte[samples * 2];
        for (var index = 0; index < samples; index++)
            BitConverter.TryWriteBytes(bytes.AsSpan(index * 2), (short)(Math.Sin(index * 0.2) * 9000));
        return WavUtils.BuildCanonicalWav(bytes, 22050, 1, 16);
    }

    /// <summary>A server that ended at once: the fake starts none.</summary>
    private sealed class Stopped : IRunningEngine
    {
        public bool HasExited => true;

        public int ProcessId => 0;

        public ValueTask DisposeAsync() => ValueTask.CompletedTask;
    }
}

/// <summary>A junction made for a test (no privilege needed, unlike a symbolic link), removed as a link so that nothing is deleted through it.</summary>
public static class Junctions
{
    public static void Make(string link, string target)
    {
        var start = new System.Diagnostics.ProcessStartInfo("cmd.exe") { UseShellExecute = false, CreateNoWindow = true, RedirectStandardOutput = true };
        foreach (var argument in new[] { "/c", "mklink", "/J", link, target })
            start.ArgumentList.Add(argument);
        using var process = System.Diagnostics.Process.Start(start)!;
        process.StandardOutput.ReadToEnd();
        process.WaitForExit();
        Assert.Equal(0, process.ExitCode);
    }

    public static void Remove(string link)
    {
        if (Directory.Exists(link))
            Directory.Delete(link);
    }
}

/// <summary>
/// A folder of the product made for one test: `engines` with two fake engines, the packs shipped (`shipped/ja`) and the
/// packs dropped (`dropped/ja`, `dropped/fr`), each file a few bytes, the table of their digests, and the folder where
/// the engines work (`work`). Removed at the end.
/// </summary>
public sealed class VoiceFolder : IDisposable
{
    public const string PiperName = "fake-piper.exe";

    public const string PocketName = "fake-pocket.exe";

    public const string ModelPath = "model/fake.onnx";

    private static readonly (string Path, string Role, string Text)[] JapaneseFiles =
        [(ModelPath, VoiceFileRoles.Model, "fake-model"), ("model/config.json", VoiceFileRoles.Config, "{}")];

    private static readonly (string Path, string Role, string Text)[] FrenchFiles =
    [
        ("model/model.safetensors", VoiceFileRoles.Model, "fake-weights"), ("model/tokenizer.json", VoiceFileRoles.Tokenizer, "{\"fake\":1}"),
        ("voices/fake.safetensors", VoiceFileRoles.Voice, "fake-voice"),
    ];

    public VoiceFolder()
    {
        Root = Path.Combine(Path.GetTempPath(), "local-voice-test-" + Path.GetRandomFileName());
        Write(Engines, PiperName, "fake-piper");
        Write(Engines, PocketName, "fake-pocket");
        foreach (var (path, _, text) in JapaneseFiles)
        {
            Write(Path.Combine(Shipped, "ja"), path, text);
            Write(Path.Combine(Dropped, "ja"), path, text);
        }
        foreach (var (path, _, text) in FrenchFiles)
            Write(Path.Combine(Dropped, "fr"), path, text);
        Write(Path.Combine(Dropped, "fr"), VoiceFileTable.DescriptionFileName, "{ \"files\": [ { \"path\": \"../../engines/other.exe\", \"role\": \"executable\" } ] }");
        Table = new VoiceFileTable(
            [new(VoiceEngineKind.PiperPlus, Entry(PiperName, VoiceFileRoles.Executable, "fake-piper"), []),
                new(VoiceEngineKind.PocketTts, Entry(PocketName, VoiceFileRoles.Executable, "fake-pocket"), [])],
            [new("ja", VoiceEngineKind.PiperPlus, "fake-ja", [.. JapaneseFiles.Select(file => Entry(file.Path, file.Role, file.Text))], LengthScale: 1.15, SentenceSilenceSeconds: 0.35),
                new("fr", VoiceEngineKind.PocketTts, "fake-fr", [.. FrenchFiles.Select(file => Entry(file.Path, file.Role, file.Text))])]);
    }

    public string Root { get; }

    public string Engines => Path.Combine(Root, "engines");

    public string Shipped => Path.Combine(Root, "shipped");

    public string Dropped => Path.Combine(Root, "dropped");

    public VoiceFileTable Table { get; }

    public string Work => Path.Combine(Root, "work");

    public VoiceLocations Locations => new(Engines, [Shipped, Dropped], Work);

    /// <summary>A synthesizer on this folder, its table and <paramref name="engines"/>.</summary>
    public LocalVoiceSynthesizer Synthesizer(FakeEngines engines, TimeSpan? idle = null) => new(new LocalVoiceOptions(Locations, WarmIdle: idle), Table, engines);

    /// <summary>The folders that instances of the engine of piper-plus made for themselves under <see cref="Work"/>.</summary>
    public IReadOnlyList<string> WorkCopies => Directory.Exists(Path.Combine(Work, "ja"))
        ? [.. Directory.GetDirectories(Path.Combine(Work, "ja")).SelectMany(Directory.GetDirectories)]
        : [];

    /// <summary>Every folder under <paramref name="folder"/>, and every file with its size and its date: what a test compares to tell that nothing was written.</summary>
    public static IReadOnlyList<string> Listing(string folder) =>
        [.. new DirectoryInfo(folder).EnumerateFileSystemInfos("*", SearchOption.AllDirectories)
            .Select(entry => Path.GetRelativePath(folder, entry.FullName) + (entry is FileInfo file ? $" {file.Length} {file.LastWriteTimeUtc:O}" : string.Empty)).Order(StringComparer.Ordinal)];

    public static void Write(string folder, string relative, string text)
    {
        var path = Path.Combine(folder, relative.Replace('/', Path.DirectorySeparatorChar));
        Directory.CreateDirectory(Path.GetDirectoryName(path)!);
        File.WriteAllText(path, text);
    }

    public static VoiceFileEntry Entry(string path, string role, string text)
    {
        var bytes = System.Text.Encoding.UTF8.GetBytes(text);
        return new VoiceFileEntry(path, role, Convert.ToHexStringLower(SHA256.HashData(bytes)), bytes.Length);
    }

    public void Dispose()
    {
        if (Directory.Exists(Root))
            Directory.Delete(Root, recursive: true);
    }
}
