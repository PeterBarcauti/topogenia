// PlaceIdentity.cs
// The identity of a folder or of a file on its volume, read by its path with the right to read its attributes alone: two paths of one place, whatever their text (a substituted drive, a volume mounted in a folder, a short name).

using System.Globalization;
using System.Runtime.InteropServices;
using Microsoft.Win32.SafeHandles;

namespace Topogenia.Persistence.Sqlite.Files;

/// <summary>
/// What Windows opens behind a path, as a text that two paths of one place share: the volume and the index of the place on
/// it (<see cref="FileIdentity"/>). The text of a path cannot tell it: a drive made by `subst`, a volume mounted in a
/// folder, a junction or a short name lead to a folder under another text. The place is opened without any right on its
/// content (its attributes alone), with every sharing, a folder as well as a file; nothing is read, listed nor created.
/// The guard of a trial build compares these identities (<see cref="ProtectedPlaces"/>).
/// </summary>
internal static class PlaceIdentity
{
    /// <summary>`FILE_READ_ATTRIBUTES`: the only right asked, which opens neither the content of a file nor the list of a folder.</summary>
    private const uint ReadAttributes = 0x0080;

    /// <summary>`FILE_SHARE_READ | FILE_SHARE_WRITE | FILE_SHARE_DELETE`: the place may be open elsewhere, and stays free.</summary>
    private const uint EverySharing = 0x0007;

    /// <summary>`OPEN_EXISTING`: nothing is ever created.</summary>
    private const uint OpenExisting = 3;

    /// <summary>`FILE_FLAG_BACKUP_SEMANTICS`: without it Windows opens no folder.</summary>
    private const uint BackupSemantics = 0x02000000;

    /// <summary>
    /// The identity of the place at <paramref name="path"/>, the links on the way followed (the place they lead to);
    /// null when nothing is there, when the place does not open, or when Windows gives no identity for it.
    /// </summary>
    public static string? Of(string path)
    {
        if (!OperatingSystem.IsWindows() || string.IsNullOrWhiteSpace(path))
            return null;
        using var handle = NativeMethods.CreateFileW(path, ReadAttributes, EverySharing, IntPtr.Zero, OpenExisting, BackupSemantics, IntPtr.Zero);
        if (handle.IsInvalid)
            return null;
        return FileIdentity.Of(handle) is { } identity
            ? string.Create(CultureInfo.InvariantCulture, $"{identity.Volume:X8}:{identity.Index:X16}")
            : null;
    }

    private static class NativeMethods
    {
        [DllImport("kernel32.dll", CharSet = CharSet.Unicode, ExactSpelling = true, SetLastError = true)]
        [DefaultDllImportSearchPaths(DllImportSearchPath.System32)]
        public static extern SafeFileHandle CreateFileW(string path, uint access, uint sharing, IntPtr security, uint creation, uint flags, IntPtr template);
    }
}
