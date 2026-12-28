// PiperWorkCopy.cs
// The folder of the account where the engine of piper-plus works: a copy of its checked model that this process made and holds, the optimised model that the engine writes beside it, and the files of one run; never the folder of a pack nor of the application.

using System.Security.Cryptography;
using System.Text;

namespace Topogenia.LocalVoice;

/// <summary>
/// piper-plus writes `&lt;model&gt;.cpu.opt.onnx` and a marker beside the model it is given, and loads that file in place
/// of the model at its next start, without any check of its own. That file depends on the processor: no table can hold
/// its digest. So the engine is never given the model of a pack. It is given a copy that stands in a folder made by
/// this process for itself, under <see cref="VoiceLocations.WorkFolder"/>:
/// `&lt;language&gt;/&lt;first figures of the digest of the model&gt;/&lt;a name drawn at random&gt;/`.
/// <list type="bullet">
/// <item>The folder is new: nothing that was on the disk before this process is ever given to the engine. A second
/// instance of the product has its own folder: neither waits for the other nor removes its files.</item>
/// <item>The copy is written from the files held by the check of the pack, read again whole and compared with the
/// table, then held open, kept from every writer, until the folder is given up.</item>
/// <item>Before each run the folder is looked at: it holds the copy, what the engine wrote and this process then held,
/// and nothing else. A file of the family of the optimised model that is not held (a run that was stopped) is removed;
/// anything else, or a link, refuses the run and the folder is given up.</item>
/// <item>After the first run that gives its sound, what the engine wrote is opened and held in its turn: from then on
/// nobody can write it either, and the engine loads it at each start.</item>
/// </list>
/// The text of a run is a file that Windows removes when its handle closes, whatever happens to the host; the sounds
/// of a run are removed with the folder of the run. A folder left by an instance that was killed is removed by the
/// next one: each instance holds a lock file beside its folder for as long as it lives.
/// </summary>
internal sealed class PiperWorkCopy : IDisposable
{
    private const string OptimisedSuffix = ".cpu.opt.onnx";

    private const string LockSuffix = ".lock";

    private const string RunName = "run";

    private const string LinesName = "lines.txt";

    private const string SoundsName = "out";

    /// <summary>The sounds of one text weigh far less: beyond this the run is no sentence.</summary>
    private const long MaxSoundBytes = 64L * 1024 * 1024;

    private static readonly UTF8Encoding Utf8 = new(encoderShouldEmitUTF8Identifier: false);

    private readonly string language;
    private readonly string folder;
    private readonly FileStream alive;
    private readonly Dictionary<string, FileStream> held = new(StringComparer.OrdinalIgnoreCase);
    private readonly string optimised;

    private PiperWorkCopy(string language, string folder, FileStream alive, string model, string config)
    {
        this.language = language;
        this.folder = folder;
        this.alive = alive;
        ModelPath = model;
        ConfigPath = config;
        optimised = Path.ChangeExtension(model, null) + OptimisedSuffix;
    }

    public string ModelPath { get; }

    public string ConfigPath { get; }

    /// <summary>The file of the lines of the run in progress, and the folder where the engine writes their sounds.</summary>
    public string LinesPath => Path.Combine(folder, RunName, LinesName);

    public string SoundsFolder => Path.Combine(folder, RunName, SoundsName);

    /// <summary>
    /// A new folder for this process under <paramref name="workFolder"/>, with the copy of the model and of the
    /// configuration of <paramref name="voice"/>, checked and held. The folders left by instances that ended are removed
    /// first.
    /// </summary>
    public static PiperWorkCopy Create(string workFolder, VerifiedVoice voice, FileDigests digests)
    {
        ArgumentNullException.ThrowIfNull(voice);
        ArgumentNullException.ThrowIfNull(digests);
        ArgumentException.ThrowIfNullOrWhiteSpace(workFolder);
        // The path as Windows writes it: the files held are found again by the names that the folder gives when it is
        // looked at, and a folder named with `/` or with `..` would make every one of them a stranger.
        workFolder = Path.GetFullPath(workFolder);
        var language = voice.Pack.Language;
        var model = voice.FileOf(VoiceFileRoles.Model);
        var config = voice.FileOf(VoiceFileRoles.Config);
        var versions = Path.Combine(workFolder, language);
        var version = Path.Combine(versions, model.Sha256[..12]);
        try
        {
            // Each folder on the way is made, then looked at, before the next: nothing is ever made through a link.
            foreach (var level in new[] { workFolder, versions, version })
            {
                Directory.CreateDirectory(level);
                RefuseLinks(language, level);
            }
            RemoveLeft(versions);
            // A name that nobody can foresee, and no identifier of the product: the folder lives as long as this process.
            var name = RandomNumberGenerator.GetHexString(32, lowercase: true);
            var folder = Path.Combine(version, name);
            var alive = new FileStream(folder + LockSuffix, FileMode.CreateNew, FileAccess.ReadWrite, FileShare.None, 1, FileOptions.DeleteOnClose);
            PiperWorkCopy? copy = null;
            try
            {
                Directory.CreateDirectory(folder);
                copy = new PiperWorkCopy(language, folder, alive, VoiceStore.Under(folder, model.RelativePath), VoiceStore.Under(folder, config.RelativePath));
                copy.Take(voice, model, copy.ModelPath, digests);
                copy.Take(voice, config, copy.ConfigPath, digests);
                RefuseLinks(language, workFolder, versions, version, folder);
                copy.Admit();
                return copy;
            }
            catch
            {
                if (copy is null)
                    alive.Dispose();
                else
                    copy.Dispose();
                throw;
            }
        }
        catch (Exception failure) when (failure is IOException or UnauthorizedAccessException)
        {
            // A folder of the account that cannot be written (a full disk, a quota, a policy): no voice by this engine.
            throw new VoicePackMissingFileException(language, "work");
        }
    }

    private static void RefuseLinks(string language, params string[] folders)
    {
        foreach (var path in folders)
        {
            if (VoiceStore.IsLink(new DirectoryInfo(path)))
                throw new VoicePackUnknownFileException(language, "work");
        }
    }

    /// <summary>The file of the pack copied from the handle that its check holds, then read whole from the copy and held.</summary>
    private void Take(VerifiedVoice voice, VoiceFileEntry file, string destination, FileDigests digests)
    {
        Directory.CreateDirectory(Path.GetDirectoryName(destination)!);
        var source = voice.HeldFile(file);
        using (var written = new FileStream(destination, FileMode.CreateNew, FileAccess.Write, FileShare.None))
        {
            source.Position = 0;
            source.CopyTo(written);
        }
        var opened = new FileStream(destination, FileMode.Open, FileAccess.Read, FileShare.Read);
        held.Add(destination, opened);
        var digest = opened.Length == file.Size ? digests.Fresh(opened) : string.Empty;
        if (!string.Equals(digest, file.Sha256, StringComparison.Ordinal))
            throw new VoicePackIntegrityException(language, file.RelativePath, file.Sha256, digest);
    }

    /// <summary>
    /// Before a run: the folder holds the files held by this process and nothing else. What a run that was stopped left
    /// (its lines, its sounds, an optimised model not yet held) is removed; a stranger or a link refuses the run.
    /// </summary>
    public void Admit()
    {
        try
        {
            var run = new DirectoryInfo(Path.Combine(folder, RunName));
            if (run.Exists)
            {
                if (VoiceStore.IsLink(run))
                    throw Stranger();
                run.Delete(recursive: true);
            }
            foreach (var entry in new DirectoryInfo(folder).EnumerateFileSystemInfos("*", SearchOption.AllDirectories))
            {
                if (VoiceStore.IsLink(entry))
                    throw Stranger();
                if ((entry.Attributes & FileAttributes.Directory) != 0)
                {
                    if (!held.Keys.Any(path => path.StartsWith(entry.FullName + Path.DirectorySeparatorChar, StringComparison.OrdinalIgnoreCase)))
                        throw Stranger();
                }
                else if (!held.ContainsKey(entry.FullName))
                {
                    if (!entry.FullName.StartsWith(optimised, StringComparison.OrdinalIgnoreCase))
                        throw Stranger();
                    entry.Delete();
                }
            }
        }
        catch (Exception failure) when (failure is IOException or UnauthorizedAccessException)
        {
            throw Stranger();
        }
    }

    private VoicePackUnknownFileException Stranger() => new(language, "work");

    /// <summary>
    /// The lines of a run written to their file, one a line, and the folder of their sounds made. The file is held by
    /// the handle returned: nobody else can write it, and Windows removes it when that handle closes.
    /// </summary>
    public FileStream WriteLines(IReadOnlyList<string> lines)
    {
        ArgumentNullException.ThrowIfNull(lines);
        Directory.CreateDirectory(SoundsFolder);
        var file = new FileStream(LinesPath, FileMode.CreateNew, FileAccess.ReadWrite, FileShare.Read, 4096, FileOptions.DeleteOnClose);
        try
        {
            file.Write(Utf8.GetBytes(string.Concat(lines.Select(line => line.Replace('\r', ' ').Replace('\n', ' ') + "\n"))));
            file.Flush(flushToDisk: false);
            return file;
        }
        catch
        {
            file.Dispose();
            throw;
        }
    }

    /// <summary>The sounds that the engine wrote for the lines of the run, in the order of the lines.</summary>
    public List<byte[]> ReadSounds(int expected)
    {
        var files = new DirectoryInfo(SoundsFolder).GetFiles("*.wav");
        if (files.Length != expected || files.Any(VoiceStore.IsLink) || files.Sum(file => file.Length) > MaxSoundBytes)
            throw new InvalidDataException("The engine did not give one sound for each line.");
        return [.. files.OrderBy(file => file.Name, StringComparer.Ordinal).Select(file => File.ReadAllBytes(file.FullName))];
    }

    /// <summary>The lines and the sounds of the run removed.</summary>
    public void EndRun()
    {
        try
        {
            var run = new DirectoryInfo(Path.Combine(folder, RunName));
            if (run.Exists)
                run.Delete(recursive: true);
        }
        catch (Exception failure) when (failure is IOException or UnauthorizedAccessException)
        {
            // Still held for a moment by the engine that ends: removed before the next run, which is refused otherwise.
        }
    }

    /// <summary>
    /// After a run that gave its sound: the optimised model and its marker, when the engine wrote them, are opened and
    /// held from now on; the engine loads them at its next start and nobody can write them meanwhile.
    /// </summary>
    public void Record()
    {
        string[] written = [optimised, optimised + ".ok"];
        if (written.All(held.ContainsKey))
            return;
        List<FileStream> opened = [];
        try
        {
            foreach (var path in written)
                opened.Add(new FileStream(path, FileMode.Open, FileAccess.Read, FileShare.Read));
        }
        catch (Exception failure) when (failure is IOException or UnauthorizedAccessException)
        {
            // Not written, or not readable yet: none is held, so that both are removed before the next run.
            foreach (var file in opened)
                file.Dispose();
            return;
        }
        for (var index = 0; index < written.Length; index++)
            held.Add(written[index], opened[index]);
    }

    /// <summary>The folders of the instances that ended: the lock file of a living instance cannot be opened, its folder is left alone.</summary>
    private static void RemoveLeft(string versions)
    {
        foreach (var version in new DirectoryInfo(versions).GetDirectories())
        {
            if (VoiceStore.IsLink(version))
                continue;
            foreach (var left in version.GetDirectories())
            {
                try
                {
                    using var free = new FileStream(left.FullName + LockSuffix, FileMode.OpenOrCreate, FileAccess.ReadWrite, FileShare.None, 1, FileOptions.DeleteOnClose);
                    left.Delete(recursive: true);
                }
                catch (Exception failure) when (failure is IOException or UnauthorizedAccessException)
                {
                    // It lives, or one of its files is still held: left for the next start.
                }
            }
        }
    }

    public void Dispose()
    {
        foreach (var file in held.Values)
            file.Dispose();
        held.Clear();
        try
        {
            if (Directory.Exists(folder))
                Directory.Delete(folder, recursive: true);
        }
        catch (Exception failure) when (failure is IOException or UnauthorizedAccessException)
        {
            // Windows keeps a file for a moment after the process that read it: the next instance removes the folder.
        }
        alive.Dispose();
    }
}
