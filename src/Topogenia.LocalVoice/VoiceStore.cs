// VoiceStore.cs
// The check of the files of the local voice before anything is started or loaded: the folder of the engines and the pack of a language hold the official files and nothing else, each with the digest of the table, none reached through a link.

namespace Topogenia.LocalVoice;

/// <summary>
/// A voice whose files passed the check, each held open for reading until the voice is disposed of: nobody can write,
/// replace nor remove one of them between its check and its use by the engine, and a folder that holds an open file can
/// be neither renamed nor replaced.
/// </summary>
internal sealed class VerifiedVoice(VoicePackEntry pack, string enginesFolder, string enginePath, string packFolder, IReadOnlyDictionary<string, FileStream> held)
    : IDisposable
{
    public VoicePackEntry Pack { get; } = pack;

    public string EnginesFolder { get; } = enginesFolder;

    public string EnginePath { get; } = enginePath;

    /// <summary>The full path of the file of the pack that has <paramref name="role"/>.</summary>
    public string PathOf(string role) => VoiceStore.Under(packFolder, FileOf(role).RelativePath);

    public VoiceFileEntry FileOf(string role) => Pack.Files.First(file => string.Equals(file.Role, role, StringComparison.Ordinal));

    /// <summary>The checked file of the pack itself, as it is held: what is read from it is what was checked.</summary>
    public FileStream HeldFile(VoiceFileEntry file)
    {
        ArgumentNullException.ThrowIfNull(file);
        return held[VoiceStore.Under(packFolder, file.RelativePath)];
    }

    public void Dispose()
    {
        foreach (var file in held.Values)
            file.Dispose();
    }
}

/// <summary>Libraries of the folder of the engines that passed the check, by their full paths in the order of the table, each held open until disposed of.</summary>
internal sealed class HeldLibraries(IReadOnlyList<string> paths, IReadOnlyDictionary<string, FileStream> held) : IDisposable
{
    public IReadOnlyList<string> Paths { get; } = paths;

    public void Dispose()
    {
        foreach (var file in held.Values)
            file.Dispose();
    }
}

/// <summary>
/// The rule of safety of the local voice. An engine is started from the folder of the engines alone, and that folder
/// holds the files of the table and nothing else: no sub-folder, no library that Windows would load beside the
/// executable. A pack holds the data files of its entry, its description and nothing else: no executable, no dictionary
/// that the engine would pick up beside its model, no file that an engine left there. No folder and no file is a
/// symbolic link, a junction nor any other reparse point: what is checked is what stands there, never what a link leads
/// to. A file that is missing, unknown, linked, of another size or of another digest refuses the whole: nothing is
/// started, nothing is loaded.
/// </summary>
/// <remarks>
/// The folders are looked at, the files opened and held, then the folders looked at again: once a file is held in a
/// folder, Windows refuses to rename or to replace that folder, so that the second look tells what the engine will
/// find. A program of the same account that swapped a link in and out twice, between these steps, is not seen by
/// attributes read on a path; such a program can also write in the memory of the host, which no check of a file
/// prevents.
/// </remarks>
internal sealed class VoiceStore(VoiceFileTable table, VoiceLocations locations)
{
    /// <summary>A pack or a folder of engines with more entries than this is not looked at further.</summary>
    private const int MaxEntries = 64;

    private static readonly EnumerationOptions Everything = new()
    {
        AttributesToSkip = FileAttributes.None, RecurseSubdirectories = true, MaxRecursionDepth = 4, ReturnSpecialDirectories = false, IgnoreInaccessible = false,
    };

    private readonly FileDigests digests = new();

    public VoiceFileTable Table => table;

    public FileDigests Digests => digests;

    public string WorkFolder => locations.WorkFolder;

    /// <summary>The full path of <paramref name="relative"/> (written with `/`) under <paramref name="folder"/>.</summary>
    public static string Under(string folder, string relative) => Path.Combine(folder, relative.Replace('/', Path.DirectorySeparatorChar));

    /// <summary>Whether <paramref name="entry"/> is a symbolic link, a junction or any other reparse point.</summary>
    public static bool IsLink(FileSystemInfo entry)
    {
        ArgumentNullException.ThrowIfNull(entry);
        return (entry.Attributes & FileAttributes.ReparsePoint) != 0 || entry.LinkTarget is not null;
    }

    /// <summary>
    /// The voice of <paramref name="language"/>, checked and held: its engine, then the first of the roots whose pack
    /// passes the check. Without one, the refusal of the first pack found, else the pack is missing. With
    /// <paramref name="whole"/> every file is read whole to be digested, which is asked before anything is started or
    /// loaded; without it a digest remembered may answer, which is enough to list a voice.
    /// </summary>
    public VerifiedVoice Open(string language, bool whole)
    {
        var pack = table.Pack(language) ?? throw new VoicePackMissingFileException(language, language);
        var engine = table.Engine(pack.Engine) ?? throw new VoicePackMissingFileException(VoicePackException.EnginesSubject, pack.Engine.ToString());
        var held = new Dictionary<string, FileStream>(StringComparer.OrdinalIgnoreCase);
        try
        {
            VoiceFileEntry[] engineFiles = [.. table.Engines.SelectMany(known => known.Libraries.Prepend(known.Executable))];
            CheckFolder(VoicePackException.EnginesSubject, locations.EnginesFolder, engineFiles);
            foreach (var file in engine.Libraries.Prepend(engine.Executable))
                Hold(held, VoicePackException.EnginesSubject, locations.EnginesFolder, file, whole);
            CheckFolder(VoicePackException.EnginesSubject, locations.EnginesFolder, engineFiles);
            VoicePackException? first = null;
            foreach (var root in locations.PackRoots)
            {
                var folder = Path.Combine(root, pack.Language);
                if (!Directory.Exists(folder))
                    continue;
                List<string> taken = [];
                try
                {
                    if (IsLink(new DirectoryInfo(root)))
                        throw new VoicePackUnknownFileException(pack.Language, pack.Language);
                    CheckFolder(pack.Language, folder, pack.Files);
                    foreach (var file in pack.Files)
                        taken.Add(Hold(held, pack.Language, folder, file, whole));
                    CheckFolder(pack.Language, folder, pack.Files);
                    return new VerifiedVoice(pack, locations.EnginesFolder, Under(locations.EnginesFolder, engine.Executable.RelativePath), folder, held);
                }
                catch (VoicePackException refusal)
                {
                    first ??= refusal;
                    foreach (var path in taken)
                    {
                        held[path].Dispose();
                        held.Remove(path);
                    }
                }
            }
            throw first ?? new VoicePackMissingFileException(pack.Language, pack.Language);
        }
        catch
        {
            foreach (var file in held.Values)
                file.Dispose();
            throw;
        }
    }

    /// <summary>
    /// The libraries that stand beside the executable of <paramref name="kind"/> in the folder of the engines, checked as
    /// for a start of that engine (the folder holds the files of the table and nothing else, none a link, each library
    /// of its size and its digest) and held open, in the order of the table: what is loaded from them is what was
    /// checked. The executable itself is neither read nor needed.
    /// </summary>
    public HeldLibraries OpenLibraries(VoiceEngineKind kind, bool whole)
    {
        var engine = table.Engine(kind) ?? throw new VoicePackMissingFileException(VoicePackException.EnginesSubject, kind.ToString());
        VoiceFileEntry[] engineFiles = [.. table.Engines.SelectMany(known => known.Libraries.Prepend(known.Executable))];
        var held = new Dictionary<string, FileStream>(StringComparer.OrdinalIgnoreCase);
        try
        {
            CheckFolder(VoicePackException.EnginesSubject, locations.EnginesFolder, engineFiles);
            var paths = engine.Libraries.Select(file => Hold(held, VoicePackException.EnginesSubject, locations.EnginesFolder, file, whole)).ToList();
            CheckFolder(VoicePackException.EnginesSubject, locations.EnginesFolder, engineFiles);
            return new HeldLibraries(paths, held);
        }
        catch
        {
            foreach (var file in held.Values)
                file.Dispose();
            throw;
        }
    }

    /// <summary>
    /// <paramref name="folder"/> is a folder and no link, and every entry of it, hidden ones too, is a file of
    /// <paramref name="known"/>, the description of a pack at its root or a folder that leads to one of them; none is a
    /// link.
    /// </summary>
    private static void CheckFolder(string subject, string folder, IReadOnlyList<VoiceFileEntry> known)
    {
        var top = new DirectoryInfo(folder);
        if (!top.Exists)
            throw new VoicePackMissingFileException(subject, subject);
        if (IsLink(top))
            throw new VoicePackUnknownFileException(subject, subject);
        var count = 0;
        foreach (var entry in top.EnumerateFileSystemInfos("*", Everything))
        {
            var relative = Path.GetRelativePath(folder, entry.FullName).Replace(Path.DirectorySeparatorChar, '/');
            if (++count > MaxEntries || IsLink(entry))
                throw new VoicePackUnknownFileException(subject, relative);
            var isFolder = (entry.Attributes & FileAttributes.Directory) != 0;
            if (isFolder && known.Any(file => file.RelativePath.StartsWith(relative + "/", StringComparison.OrdinalIgnoreCase)))
                continue;
            if (!isFolder && (known.Any(file => string.Equals(file.RelativePath, relative, StringComparison.OrdinalIgnoreCase)) || IsDescription(subject, relative)))
                continue;
            throw new VoicePackUnknownFileException(subject, relative);
        }
    }

    private static bool IsDescription(string subject, string relative) =>
        subject != VoicePackException.EnginesSubject && string.Equals(relative, VoiceFileTable.DescriptionFileName, StringComparison.OrdinalIgnoreCase);

    /// <summary>The file opened for reading, kept from every writer, with the size and the digest of the table; its path is returned.</summary>
    private string Hold(Dictionary<string, FileStream> held, string subject, string folder, VoiceFileEntry file, bool whole)
    {
        var path = Under(folder, file.RelativePath);
        FileStream opened;
        try
        {
            opened = new FileStream(path, FileMode.Open, FileAccess.Read, FileShare.Read);
        }
        catch (Exception failure) when (failure is FileNotFoundException or DirectoryNotFoundException)
        {
            throw new VoicePackMissingFileException(subject, file.RelativePath);
        }
        try
        {
            var digest = opened.Length != file.Size ? string.Empty : whole ? digests.Fresh(opened) : digests.Remembered(opened);
            if (!string.Equals(digest, file.Sha256, StringComparison.Ordinal))
                throw new VoicePackIntegrityException(subject, file.RelativePath, file.Sha256, digest);
            held.Add(path, opened);
            return path;
        }
        catch
        {
            opened.Dispose();
            throw;
        }
    }
}
