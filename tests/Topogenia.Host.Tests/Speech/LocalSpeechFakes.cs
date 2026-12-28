// LocalSpeechFakes.cs
// The doubles of the local voices for the tests of the host (3.6, lot 12): engines that start nothing and record their commands, and a folder of fake engines and packs of a few bytes with the table of its own digests.

using System.Security.Cryptography;
using System.Text;
using Topogenia.Host.Speech;
using Topogenia.LocalVoice;

namespace Topogenia.Host.Tests.Speech;

/// <summary>
/// Engines in memory: a command that asks the version answers <see cref="VersionCode"/>, a reading answers <see cref="Answer"/>, which by
/// default does what the engine of the Japanese voice does: it reads the file of the lines it is given and writes one
/// sound for each (half a second) in the folder named. Every command and every line are kept. No engine is left
/// running: the tests of the host read by the Japanese voice, whose engine runs once for a sentence.
/// </summary>
public sealed class FakeLocalEngines : IEngineProcesses
{
    /// <summary>Half a second as the engine of the Japanese voice gives it: PCM, mono, 22,050 samples of 16 bits a second.</summary>
    public static readonly byte[] HalfSecond = TestWaves.Pcm(22050, 1, 16, 22050);

    private readonly Lock guard = new();
    private readonly List<EngineCommand> commands = [];
    private readonly List<string> lines = [];

    public FakeLocalEngines() => Answer = command => Play(command);

    public Func<EngineCommand, EngineOutput> Answer { get; set; }

    /// <summary>The exit code of an engine asked its version: 0, an engine that starts.</summary>
    public int VersionCode { get; set; }

    public IReadOnlyList<EngineCommand> Commands
    {
        get
        {
            lock (guard)
                return [.. commands];
        }
    }

    /// <summary>The commands that ask a reading, the questions of the version left aside.</summary>
    public IReadOnlyList<EngineCommand> Readings => [.. Commands.Where(command => command.Arguments is not ["--version"])];

    /// <summary>Every line that a reading read from its file of lines: the text as the engine gets it.</summary>
    public IReadOnlyList<string> Lines
    {
        get
        {
            lock (guard)
                return [.. lines];
        }
    }

    /// <summary>The value of the argument that follows <paramref name="name"/>.</summary>
    public static string Value(EngineCommand command, string name)
    {
        ArgumentNullException.ThrowIfNull(command);
        return command.Arguments[command.Arguments.ToList().IndexOf(name) + 1];
    }

    /// <summary>One run: the lines read beside the handle that holds their file, a sound written for each, numbered as the engine numbers them.</summary>
    public EngineOutput Play(EngineCommand command, byte[]? sound = null, int exitCode = 0)
    {
        string[] read;
        using (var file = new FileStream(Value(command, "--batch"), FileMode.Open, FileAccess.Read, FileShare.ReadWrite | FileShare.Delete))
        using (var reader = new StreamReader(file, new UTF8Encoding(false)))
            read = reader.ReadToEnd().Split('\n', StringSplitOptions.RemoveEmptyEntries);
        lock (guard)
            lines.AddRange(read);
        for (var index = 0; index < read.Length; index++)
            File.WriteAllBytes(Path.Combine(Value(command, "--output-dir"), $"{index + 1:0000}.wav"), sound ?? HalfSecond);
        return new EngineOutput(exitCode, []);
    }

    public void Reset()
    {
        lock (guard)
        {
            commands.Clear();
            lines.Clear();
        }
        VersionCode = 0;
        Answer = command => Play(command);
    }

    public Task<EngineOutput> RunAsync(EngineCommand command, CancellationToken cancellationToken)
    {
        ArgumentNullException.ThrowIfNull(command);
        lock (guard)
            commands.Add(command);
        cancellationToken.ThrowIfCancellationRequested();
        return Task.FromResult(command.Arguments is ["--version"] ? new EngineOutput(VersionCode, []) : Answer(command));
    }

    public IRunningEngine Start(EngineCommand command) => throw new NotSupportedException("The tests of the host leave no engine running.");
}

/// <summary>
/// A folder made for the tests: `engines` with two fake engines, `shipped/ja` (the Japanese pack) and `dropped/fr` (a
/// French pack), the table of the digests of these files, and `work`, where the engines work. Removed at the end.
/// </summary>
public sealed class LocalVoiceFolder : IDisposable
{
    public const string PiperName = "fake-piper.exe";

    public const string PocketName = "fake-pocket.exe";

    private static readonly (string Path, string Role, string Text)[] Japanese = [("model/fake.onnx", VoiceFileRoles.Model, "fake-model"), ("model/config.json", VoiceFileRoles.Config, "{}")];

    private static readonly (string Path, string Role, string Text)[] French =
    [
        ("model/model.safetensors", VoiceFileRoles.Model, "fake-weights"), ("model/tokenizer.json", VoiceFileRoles.Tokenizer, "{\"fake\":1}"),
        ("voices/fake.safetensors", VoiceFileRoles.Voice, "fake-voice"),
    ];

    public LocalVoiceFolder()
    {
        Root = Path.Combine(Path.GetTempPath(), "local-voice-host-" + Path.GetRandomFileName());
        Restore();
        Table = new VoiceFileTable(
            [new(VoiceEngineKind.PiperPlus, Entry(PiperName, VoiceFileRoles.Executable, "fake-piper"), []),
                new(VoiceEngineKind.PocketTts, Entry(PocketName, VoiceFileRoles.Executable, "fake-pocket"), [])],
            [new("ja", VoiceEngineKind.PiperPlus, "fake-ja", [.. Japanese.Select(file => Entry(file.Path, file.Role, file.Text))], LengthScale: 1.15, SentenceSilenceSeconds: 0.35),
                new("fr", VoiceEngineKind.PocketTts, "fake-fr", [.. French.Select(file => Entry(file.Path, file.Role, file.Text))])]);
    }

    public string Root { get; }

    public string Engines => Path.Combine(Root, "engines");

    public string JapanesePack => Path.Combine(Root, "shipped", "ja");

    public VoiceFileTable Table { get; }

    public VoiceLocations Locations => new(Engines, [Path.Combine(Root, "shipped"), Path.Combine(Root, "dropped")], Path.Combine(Root, "work"));

    /// <summary>
    /// The options of the host on this folder. Nothing is kept between two readings: each one starts from the check of
    /// the files, and a test may change or restore the folder between two requests.
    /// </summary>
    public LocalSpeechOptions Options(bool avx2 = true) => new(Locations, avx2, ShortOfMemory: false, WarmIdle: TimeSpan.Zero);

    /// <summary>Every file as the table knows it, whatever a test did to the folder.</summary>
    public void Restore()
    {
        if (Directory.Exists(Root))
            Directory.Delete(Root, recursive: true);
        Write(Engines, PiperName, "fake-piper");
        Write(Engines, PocketName, "fake-pocket");
        foreach (var (path, _, text) in Japanese)
            Write(JapanesePack, path, text);
        foreach (var (path, _, text) in French)
            Write(Path.Combine(Root, "dropped", "fr"), path, text);
    }

    public static void Write(string folder, string relative, string text)
    {
        var path = Path.Combine(folder, relative.Replace('/', Path.DirectorySeparatorChar));
        Directory.CreateDirectory(Path.GetDirectoryName(path)!);
        File.WriteAllText(path, text);
    }

    private static VoiceFileEntry Entry(string path, string role, string text)
    {
        var bytes = Encoding.UTF8.GetBytes(text);
        return new VoiceFileEntry(path, role, Convert.ToHexStringLower(SHA256.HashData(bytes)), bytes.Length);
    }

    public void Dispose()
    {
        if (Directory.Exists(Root))
            Directory.Delete(Root, recursive: true);
    }
}
