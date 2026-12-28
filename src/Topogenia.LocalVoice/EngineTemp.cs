// EngineTemp.cs
// The temporary folder of the engines of the local voice (3.6, lot 12): a folder of this process under the work folder of the account (`voice-cache\temp\<name drawn at random>`), given to every engine as TEMP and TMP and holding the configuration of Pocket TTS; never the temporary folder of the account nor the folder of the application; held while an engine runs, removed when the last one stops; the folders left by the instances that ended removed when it is made.

using System.Security.Cryptography;

namespace Topogenia.LocalVoice;

/// <summary>
/// Made when an engine starts and none runs, the probe of its version included, so at the first look at the voices: the
/// folders that instances which ended left under `temp` are removed first. Each start takes a lease, given back when the
/// engine stops (a run to its end, a kept engine disposed of); the last lease given back removes the folder, and the
/// next start makes another. While it lives, the folder has a lock file beside it, as the work copy of piper-plus
/// (<see cref="PiperWorkCopy"/>): a second instance of the product keeps its folder, and the folder of an instance that
/// was killed is removed by the next one. A folder on the way that is a link refuses the start. Whatever the engines
/// write in their temporary folder stays in the folder of the data of the account, and goes with the engine.
/// </summary>
internal sealed class EngineTemp(string workFolder) : IDisposable
{
    /// <summary>The folder of the temporary folders of the instances, under the work folder.</summary>
    public const string FolderName = "temp";

    private const string LockSuffix = ".lock";

    private readonly Lock gate = new();
    private string? folder;
    private FileStream? alive;
    private int leases;

    /// <summary>The temporary folder, made when no lease holds it, held until the lease is disposed of.</summary>
    public Lease Take()
    {
        lock (gate)
        {
            folder ??= Make();
            leases++;
            return new Lease(this, folder);
        }
    }

    /// <summary>The processes of the engines started with TEMP and TMP set to the temporary folder, each one holding a lease while it runs; every other variable of their command kept.</summary>
    public IEngineProcesses Around(IEngineProcesses processes) => new WithTemp(processes, this);

    /// <summary>Gives everything back whatever the leases still out: the voice is disposed of, its engines stopped.</summary>
    public void Dispose()
    {
        lock (gate)
        {
            leases = 1;
            Give();
        }
    }

    private void Give()
    {
        lock (gate)
        {
            if (--leases > 0)
                return;
            leases = 0;
            try
            {
                if (folder is not null && Directory.Exists(folder))
                    Directory.Delete(folder, recursive: true);
            }
            catch (Exception failure) when (failure is IOException or UnauthorizedAccessException)
            {
                // Windows keeps a file for a moment after the process that wrote it: the folder, without its lock, is
                // removed at the next making, by this instance or another.
            }
            alive?.Dispose();
            (folder, alive) = (null, null);
        }
    }

    private static EngineCommand For(EngineCommand command, string temporary)
    {
        ArgumentNullException.ThrowIfNull(command);
        var environment = new Dictionary<string, string>(command.Environment, StringComparer.Ordinal) { ["TEMP"] = temporary, ["TMP"] = temporary };
        return command with { Environment = environment };
    }

    private string Make()
    {
        // The path as Windows writes it, each folder on the way made then looked at before the next: nothing through a link.
        var work = Path.GetFullPath(workFolder);
        var root = Path.Combine(work, FolderName);
        foreach (var level in new[] { work, root })
        {
            Directory.CreateDirectory(level);
            RefuseLink(level);
        }
        RemoveLeft(root);
        // A name that nobody can foresee, and no identifier of the product.
        var made = Path.Combine(root, RandomNumberGenerator.GetHexString(32, lowercase: true));
        var held = new FileStream(made + LockSuffix, FileMode.CreateNew, FileAccess.ReadWrite, FileShare.None, 1, FileOptions.DeleteOnClose);
        try
        {
            Directory.CreateDirectory(made);
            RefuseLink(made);
        }
        catch
        {
            held.Dispose();
            throw;
        }
        alive = held;
        return made;
    }

    private static void RefuseLink(string path)
    {
        if (VoiceStore.IsLink(new DirectoryInfo(path)))
            throw new IOException("A folder of the temporary folder of the engines is a link.");
    }

    /// <summary>The folders of the instances that ended: the lock file of a living instance cannot be opened, its folder is left alone.</summary>
    private static void RemoveLeft(string root)
    {
        foreach (var left in new DirectoryInfo(root).GetDirectories())
        {
            if (VoiceStore.IsLink(left))
                continue;
            try
            {
                using var free = new FileStream(left.FullName + LockSuffix, FileMode.OpenOrCreate, FileAccess.ReadWrite, FileShare.None, 1, FileOptions.DeleteOnClose);
                left.Delete(recursive: true);
            }
            catch (Exception failure) when (failure is IOException or UnauthorizedAccessException)
            {
                // It lives, or one of its files is still held: left for the next making.
            }
        }
    }

    /// <summary>The temporary folder held for one start; disposing of it gives it back once.</summary>
    public sealed class Lease(EngineTemp temp, string folder) : IDisposable
    {
        private int given;

        public string Folder { get; } = folder;

        public void Dispose()
        {
            if (Interlocked.Exchange(ref given, 1) == 0)
                temp.Give();
        }
    }

    private sealed class WithTemp(IEngineProcesses processes, EngineTemp temp) : IEngineProcesses
    {
        public async Task<EngineOutput> RunAsync(EngineCommand command, CancellationToken cancellationToken)
        {
            using var lease = temp.Take();
            return await processes.RunAsync(For(command, lease.Folder), cancellationToken);
        }

        public IRunningEngine Start(EngineCommand command)
        {
            var lease = temp.Take();
            try
            {
                return new Held(processes.Start(For(command, lease.Folder)), lease);
            }
            catch
            {
                lease.Dispose();
                throw;
            }
        }
    }

    /// <summary>A kept engine that gives its lease back once it is stopped.</summary>
    private sealed class Held(IRunningEngine engine, Lease lease) : IRunningEngine
    {
        public bool HasExited => engine.HasExited;

        public int ProcessId => engine.ProcessId;

        public async ValueTask DisposeAsync()
        {
            try
            {
                await engine.DisposeAsync();
            }
            finally
            {
                lease.Dispose();
            }
        }
    }
}
