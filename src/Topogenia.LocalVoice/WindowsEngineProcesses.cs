// WindowsEngineProcesses.cs
// The engines of the local voice started as processes of Windows: no shell, no window, arguments one by one, each process held by the Job object that ends it with the host.

using System.Diagnostics;

namespace Topogenia.LocalVoice;

/// <summary>
/// The only class of the module that starts a process, and only the executable it is given, which the check of the
/// digests names. The process gets no window, its three standard streams are pipes of this class (it inherits no
/// console and reads no input), and it enters the Job object of the host as soon as it is started: a process that
/// cannot be put in the job is stopped at once. What the engine writes to its error stream is read and dropped, never
/// kept nor logged: it may hold the text read.
/// </summary>
public sealed class WindowsEngineProcesses : IEngineProcesses
{
    /// <summary>A reply larger than this is no sentence: the engine is stopped.</summary>
    private const int MaxOutputBytes = 64 * 1024 * 1024;

    private static readonly TimeSpan StopBound = TimeSpan.FromSeconds(5);

    public async Task<EngineOutput> RunAsync(EngineCommand command, CancellationToken cancellationToken)
    {
        using var process = Started(command);
        try
        {
            var errors = DrainAsync(process.StandardError.BaseStream);
            using var output = new MemoryStream();
            var buffer = new byte[81920];
            int read;
            while ((read = await process.StandardOutput.BaseStream.ReadAsync(buffer, cancellationToken)) > 0)
            {
                if (output.Length + read > MaxOutputBytes)
                    throw new InvalidDataException("The engine wrote more than a sentence holds.");
                output.Write(buffer, 0, read);
            }
            await errors;
            await process.WaitForExitAsync(cancellationToken);
            return new EngineOutput(process.ExitCode, output.ToArray());
        }
        finally
        {
            await StopAsync(process);
        }
    }

    public IRunningEngine Start(EngineCommand command)
    {
        var process = Started(command);
        _ = DrainAsync(process.StandardOutput.BaseStream);
        _ = DrainAsync(process.StandardError.BaseStream);
        return new Running(process);
    }

    private static Process Started(EngineCommand command)
    {
        ArgumentNullException.ThrowIfNull(command);
        var start = new ProcessStartInfo
        {
            FileName = command.FileName, WorkingDirectory = command.WorkingFolder, UseShellExecute = false, CreateNoWindow = true, RedirectStandardInput = true,
            RedirectStandardOutput = true, RedirectStandardError = true,
        };
        foreach (var argument in command.Arguments)
            start.ArgumentList.Add(argument);
        foreach (var (name, value) in command.Environment)
            start.Environment[name] = value;
        var process = Process.Start(start) ?? throw new InvalidOperationException("The engine did not start.");
        try
        {
            if (!ProcessJob.Hold(process.SafeHandle) && !process.HasExited)
                throw new InvalidOperationException("The engine could not be held by the job of the host.");
            process.StandardInput.Close();
            return process;
        }
        catch
        {
            using (process)
                Kill(process);
            throw;
        }
    }

    private static async Task DrainAsync(Stream stream)
    {
        try
        {
            await stream.CopyToAsync(Stream.Null);
        }
        catch (Exception failure) when (failure is IOException or ObjectDisposedException or InvalidOperationException)
        {
            // The process ended or was disposed of: nothing more to read.
        }
    }

    private static void Kill(Process process)
    {
        try
        {
            if (!process.HasExited)
                process.Kill(entireProcessTree: true);
        }
        catch (SystemException)
        {
            // Already ended, or Windows refuses: the job of the host ends it at the latest with the host.
        }
    }

    /// <summary>The process stopped if it still runs, and waited for within a bound, whatever the token of the caller.</summary>
    private static async Task StopAsync(Process process)
    {
        Kill(process);
        using var bound = new CancellationTokenSource(StopBound);
        try
        {
            await process.WaitForExitAsync(bound.Token);
        }
        catch (OperationCanceledException)
        {
            // The job of the host ends it at the latest with the host.
        }
    }

    private sealed class Running(Process process) : IRunningEngine
    {
        private int disposed;

        public int ProcessId { get; } = process.Id;

        public bool HasExited
        {
            get
            {
                try
                {
                    return Volatile.Read(ref disposed) != 0 || process.HasExited;
                }
                catch (InvalidOperationException)
                {
                    return true;
                }
            }
        }

        public async ValueTask DisposeAsync()
        {
            if (Interlocked.Exchange(ref disposed, 1) != 0)
                return;
            using (process)
                await StopAsync(process);
        }
    }
}
