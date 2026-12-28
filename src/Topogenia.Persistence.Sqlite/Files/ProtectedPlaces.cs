// ProtectedPlaces.cs
// The places where a person keeps the data of the published version, which a trial build never opens: whether a path reaches them by its text, behind its links, or by the identity of its folders on their volume.

namespace Topogenia.Persistence.Sqlite.Files;

/// <summary>
/// The folder of the local data of the account (`%LOCALAPPDATA%`), the name of the folder of the product under it, and
/// the folders of the product that the host knows there (<see cref="Roots"/>: the one of the portable version, the one of
/// the package of the process if any). <see cref="Reaches"/> tells whether a path leads there, and answers yes whenever
/// it cannot tell: a trial build that is not sure of a path does not open it.
/// <list type="bullet">
/// <item>The path is read as Windows will open it (<see cref="DataFilePath"/>): `.` and `..` resolved, short names
/// expanded, each link followed, thirty-one at most. A share, a network drive, a volume named by its identifier or a
/// loop of links is refused, at any link of the way.</item>
/// <item>By its text, case ignored: the path is a protected folder or under one; a folder that holds one is refused too.</item>
/// <item>By the identity of its folders (<see cref="IdentityOf"/>): the folder of the local data always exists, the
/// folder of the product under it may not yet. Each folder of the path, from the path up to the root of its drive, is
/// compared with it: a drive made by `subst`, a volume mounted in a folder or a junction give the same identity under
/// another text, and what follows that folder in the path is then read as what follows `%LOCALAPPDATA%`. A folder that
/// is there and gives no identity is refused, never skipped.</item>
/// <item>What protects must be read as well: a protected folder that is no path of a drive, or a protected folder, its
/// data file or a folder above the local data that is there and gives no identity, and every path is refused. A second
/// name of the data file, or a junction to its folder, could not be told from it.</item>
/// </list>
/// The tests give fictitious identities and links; the host builds it from the machine.
/// </summary>
public sealed record ProtectedPlaces(string LocalApplicationData, string ProductFolderName, IReadOnlyList<string> Roots, DataFileEnvironment Files)
{
    /// <summary>The folder of the data of the packages of the Store under the local data of the account (ADR 088).</summary>
    private const string PackagesFolderName = "Packages";

    /// <summary>
    /// The identity of what Windows opens at a path, a text that two paths of one place share, or null when nothing
    /// opens there. By default <see cref="FileSystemIdentity"/>; the tests give fictitious identities (a substituted drive).
    /// </summary>
    public Func<string, string?> IdentityOf { get; init; } = FileSystemIdentity;

    /// <summary>Whether a folder or a file is at a path. By default <see cref="FileSystemExists"/>.</summary>
    public Func<string, bool> Exists { get; init; } = FileSystemExists;

    /// <summary>The identity of a place of the disk: its volume and its index there, read with the right to read its attributes alone.</summary>
    public static string? FileSystemIdentity(string path) => PlaceIdentity.Of(path);

    /// <summary>
    /// Whether a folder or a file of the disk is at a path: false only when Windows says that nothing is there. A place
    /// that cannot be looked at (a right refused, a name it does not take, a device that does not answer) is held there.
    /// </summary>
    public static bool FileSystemExists(string path)
    {
        try
        {
            _ = File.GetAttributes(path);
            return true;
        }
        catch (FileNotFoundException)
        {
            return false;
        }
        catch (DirectoryNotFoundException)
        {
            return false;
        }
        catch (Exception error) when (error is IOException or UnauthorizedAccessException or ArgumentException or NotSupportedException or System.Security.SecurityException)
        {
            return true;
        }
    }

    /// <summary>
    /// True when <paramref name="path"/>, an absolute path, is a protected place, leads to one, or cannot be told from
    /// one. <paramref name="folder"/>: the path is a folder that the application fills, so that a folder that holds a
    /// protected place is refused as well.
    /// </summary>
    public bool Reaches(string? path, bool folder)
    {
        try
        {
            return Reached(path, folder);
        }
        catch (Exception error) when (error is ArgumentException or NotSupportedException or IOException or UnauthorizedAccessException or System.Security.SecurityException)
        {
            // A character that no path may hold, a path too long, a place that Windows refuses to describe: not opened.
            return true;
        }
    }

    private bool Reached(string? path, bool folder)
    {
        if (string.IsNullOrWhiteSpace(path) || path.Contains(char.MinValue, StringComparison.Ordinal) || string.IsNullOrWhiteSpace(LocalApplicationData)
            || string.IsNullOrWhiteSpace(ProductFolderName))
            return true;
        var given = DataFilePath.Normalised(LocalApplicationData);
        if (given is null || !DataFilePath.IsDrivePath(given))
            return true;
        var local = DataFilePath.Expanded(given);
        if (IdentityOf(local) is not { } localIdentity || FormsOf(path) is not { } forms)
            return true;
        // What protects is read before anything is compared: a protected place that cannot be read protects nothing, so
        // every path is refused.
        var roots = new List<string>();
        foreach (var root in Roots)
        {
            if (string.IsNullOrWhiteSpace(root) || DataFilePath.Normalised(root) is not { } text || !DataFilePath.IsDrivePath(text))
                return true;
            roots.Add(DataFilePath.Expanded(text));
        }
        if (IdentitiesOf(StrictAncestorsOf(local)) is not { } above
            || IdentitiesOf(roots.SelectMany(root => new[] { root, DesktopDataFile.DefaultPathIn(root) })) is not { } kept)
            return true;
        var known = new KnownPlaces(local, localIdentity, above, roots, kept);
        return forms.Any(form => ReachesByText(form, known, folder) || ReachesByIdentity(form, known, folder));
    }

    /// <summary>
    /// The identities of those of the places that are there; null when one of them is there and gives no identity: it
    /// could then not be told from another path of the same place.
    /// </summary>
    private HashSet<string>? IdentitiesOf(IEnumerable<string> places)
    {
        var identities = new HashSet<string>(StringComparer.Ordinal);
        foreach (var place in places)
        {
            if (IdentityOf(place) is { } identity)
                identities.Add(identity);
            else if (Exists(place))
                return null;
        }
        return identities;
    }

    /// <summary>
    /// What the check knows of the machine, read once for a path: the folder of the local data and its identity, the
    /// identities of the folders above it, the protected folders and the identities of those that exist, with their data file.
    /// </summary>
    private sealed record KnownPlaces(string Local, string LocalIdentity, HashSet<string> Above, List<string> Roots, HashSet<string> Kept);

    /// <summary>
    /// The path as Windows will open it, then behind each link it goes through; null when one of them is a share, is on
    /// a network drive, is no path of a drive (a volume by its identifier), or when the links do not end.
    /// </summary>
    private List<string>? FormsOf(string path)
    {
        var forms = new List<string>();
        var local = DataFilePath.Normalised(path);
        for (var links = 0; ; links++)
        {
            if (local is null || !DataFilePath.IsDrivePath(local) || Files.IsNetworkDrive(char.ToUpperInvariant(local[0])))
                return null;
            var full = DataFilePath.Expanded(local);
            forms.Add(full);
            if (DataFilePath.BehindFirstLink(full, Files.LinkTargetOf) is not { } target)
                return forms;
            if (links == DesktopDataFile.MaximumLinks)
                return null;
            local = DataFilePath.Normalised(target);
        }
    }

    /// <summary>The folders above a full path, up to the root of its drive.</summary>
    private static IEnumerable<string> StrictAncestorsOf(string full)
    {
        for (var above = Path.GetDirectoryName(full); above is not null; above = Path.GetDirectoryName(above))
            yield return above;
    }

    private bool ReachesByText(string form, KnownPlaces known, bool folder)
    {
        if (known.Roots.Exists(root => DataFilePath.IsUnder(form, root) || (folder && DataFilePath.IsUnder(root, form))))
            return true;
        if (DataFilePath.IsUnder(form, known.Local))
            return ReachesBelow(form.Length == known.Local.Length ? string.Empty : form[(known.Local.TrimEnd('\\').Length + 1)..], folder);
        return folder && DataFilePath.IsUnder(known.Local, form);
    }

    /// <summary>
    /// Each folder of <paramref name="form"/>, from the path itself up to the root of its drive, by its identity: the
    /// folder of the local data under another text (what follows it in the path is then read as under it), a protected
    /// folder or its data file that exists (a second name of the file among them), or, for a folder, one that holds the
    /// folder of the local data.
    /// </summary>
    private bool ReachesByIdentity(string form, KnownPlaces known, bool folder)
    {
        var below = string.Empty;
        for (var place = form; place is not null; place = Path.GetDirectoryName(place))
        {
            if (IdentityOf(place) is { } identity)
            {
                if (known.Kept.Contains(identity) || (identity == known.LocalIdentity && ReachesBelow(below, folder))
                    || (folder && below.Length == 0 && known.Above.Contains(identity)))
                    return true;
            }
            else if (Exists(place))
            {
                return true;
            }
            below = Path.Join(Path.GetFileName(place), below);
        }
        return false;
    }

    /// <summary>
    /// Whether a path under the folder of the local data, given by what follows that folder, is protected: the folder
    /// itself, the folder of the product, and under the folder of the packages any package whose name holds the name of
    /// the product (whoever published it, whether it exists yet or not); for a folder, the folder of the packages too.
    /// </summary>
    private bool ReachesBelow(string below, bool folder)
    {
        var names = below.Split('\\', StringSplitOptions.RemoveEmptyEntries).Select(NameOf).ToArray();
        if (names.Length == 0 || Same(names[0], ProductFolderName))
            return true;
        if (!Same(names[0], PackagesFolderName))
            return false;
        return names.Length == 1 ? folder : names[1].Contains(ProductFolderName, StringComparison.OrdinalIgnoreCase);
    }

    /// <summary>The name of a folder as Windows reads it: without the stream that a colon names, without final dots nor spaces.</summary>
    private static string NameOf(string segment) => segment.Split(':')[0].TrimEnd('.', ' ');

    private static bool Same(string name, string other) => string.Equals(name, other, StringComparison.OrdinalIgnoreCase);
}
