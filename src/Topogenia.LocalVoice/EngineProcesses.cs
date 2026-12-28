// EngineProcesses.cs
// The port by which the local voice starts an engine: a command given as a list of arguments, run to its end for its output or left running as a server; a test replaces it by a fake that starts nothing.

namespace Topogenia.LocalVoice;

/// <summary>
/// An engine to start: the full path of its executable (checked by its digest before), its arguments one by one, never a
/// command line, the variables added to its environment and its working folder.
/// </summary>
public sealed record EngineCommand(string FileName, IReadOnlyList<string> Arguments, IReadOnlyDictionary<string, string> Environment, string WorkingFolder);

/// <summary>What an engine run to its end gave: its exit code and the bytes of its standard output.</summary>
public sealed record EngineOutput(int ExitCode, byte[] StandardOutput);

/// <summary>An engine left running; disposing of it stops it.</summary>
public interface IRunningEngine : IAsyncDisposable
{
    bool HasExited { get; }

    /// <summary>The number of its process: who must own the other end of a connection opened to it.</summary>
    int ProcessId { get; }
}

/// <summary>
/// The processes of the engines. Whatever the realisation, a process it starts must not outlive the one that started it,
/// and a run that is cancelled must stop its process.
/// </summary>
public interface IEngineProcesses
{
    /// <summary>Runs <paramref name="command"/> to its end and gives its standard output.</summary>
    Task<EngineOutput> RunAsync(EngineCommand command, CancellationToken cancellationToken);

    /// <summary>Starts <paramref name="command"/> and leaves it running.</summary>
    IRunningEngine Start(EngineCommand command);
}
