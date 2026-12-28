// WindowsNames.cs
// The rules of Windows on a name of a file or of a folder, on its text alone: the characters not shown as written, the signs it forbids, the names of its devices, the names it would read as another (ADR 104, moved here by ADR 148 point 5; the interface holds its copy, fileNames.ts).

using System.Globalization;
using System.Text;

namespace Topogenia.Interchange.Files;

/// <summary>
/// The pure rules of a name as Windows reads it, shared by the port of « Open the folder » (`FolderPaths`) and by the
/// name of an exported file (<see cref="ExportFileName"/>). Nothing here reaches the disk: the text alone is read. The
/// interface holds a copy of these rules (`web/src/shared/fileNames.ts`), kept equal by the table of cases
/// `web/src/test/oracle/file-names.json`.
/// </summary>
public static class WindowsNames
{
    /// <summary>The digits that end the name of a serial or parallel port: Windows reads the three superscript digits as digits too.</summary>
    private const string PortDigits = "0123456789\u00B9\u00B2\u00B3";

    /// <summary>
    /// The characters Unicode says are not to be drawn (`Default_Ignorable_Code_Point`, `DerivedCoreProperties.txt`), as
    /// ranges of code points: the fillers of the Korean script, the selectors of a variant, the marks and the vowels
    /// never drawn that no category of the framework tells, and the code points kept for such characters.
    /// </summary>
    private static readonly (int First, int Last)[] Undrawn =
    [
        (0x00AD, 0x00AD), (0x034F, 0x034F), (0x061C, 0x061C), (0x115F, 0x1160), (0x17B4, 0x17B5), (0x180B, 0x180F), (0x200B, 0x200F),
        (0x202A, 0x202E), (0x2060, 0x206F), (0x3164, 0x3164), (0xFE00, 0xFE0F), (0xFEFF, 0xFEFF), (0xFFA0, 0xFFA0), (0xFFF0, 0xFFF8),
        (0x1BCA0, 0x1BCA3), (0x1D173, 0x1D17A), (0xE0000, 0xE0FFF),
    ];

    /// <summary>The devices of Windows that a name reaches in any folder, whatever its extension; the ports come besides (<see cref="PortDigits"/>).</summary>
    private static readonly string[] Devices = ["CON", "PRN", "AUX", "NUL", "CONIN$", "CONOUT$"];

    /// <summary>The two kinds of ports named by three letters and a digit.</summary>
    private static readonly string[] Ports = ["COM", "LPT"];

    /// <summary>The characters Windows forbids in any file or folder name, besides the colon and the separators.</summary>
    private static readonly char[] InvalidNameCharacters = ['"', '<', '>', '|', '?', '*'];

    /// <summary>
    /// A character that is not shown as it is written: a control character, a separator of lines or of paragraphs, a
    /// character Unicode says is not to be drawn (<see cref="Undrawn"/>), and the format characters of every plane,
    /// which hide or reorder a text (the override that writes a name backwards, a space of no width, a mark of byte
    /// order, a tag). The two joiners that the letters of several scripts need are kept.
    /// </summary>
    public static bool Hidden(Rune character) => character.Value is not (0x200C or 0x200D)
        && (Rune.IsControl(character) || Undrawn.Any(range => character.Value >= range.First && character.Value <= range.Last)
            || Rune.GetUnicodeCategory(character) is UnicodeCategory.LineSeparator or UnicodeCategory.ParagraphSeparator or UnicodeCategory.Format);

    /// <summary>A sign Windows forbids in a name: the colon (a stream of a file), the two separators of a path, and <see cref="InvalidNameCharacters"/>.</summary>
    public static bool Forbidden(Rune character) =>
        character.Value is ':' or '\\' or '/' || (character.IsAscii && InvalidNameCharacters.Contains((char)character.Value));

    /// <summary>The name of a device of Windows: what stands before the first dot, its final spaces left out, whatever the case.</summary>
    public static bool Device(string name)
    {
        ArgumentNullException.ThrowIfNull(name);
        var dot = name.IndexOf('.', StringComparison.Ordinal);
        var stem = (dot < 0 ? name : name[..dot]).TrimEnd(' ');
        return Devices.Contains(stem, StringComparer.OrdinalIgnoreCase)
            || (stem.Length == 4 && Ports.Contains(stem[..3], StringComparer.OrdinalIgnoreCase) && PortDigits.Contains(stem[3], StringComparison.Ordinal));
    }

    /// <summary>
    /// A name Windows would read as another or forbids: an empty one, one that climbs or stays (`..`, `.`), one it would
    /// cut (a final dot or space), a sign it forbids (<see cref="Forbidden"/>), a device (`NUL`, `COM1`, with or without
    /// an extension), a name that holds the mark of an object of Windows (`name.{identifier}`, wherever the mark stands),
    /// which the Explorer would show in the place of the content of the folder. A name that ends with any other space (a
    /// no-break space, the space of the scripts of Asia) is refused with them: Windows keeps it, and nobody sees it there.
    /// Inside a name such a space is drawn as a space, and kept.
    /// </summary>
    public static bool Refused(string name)
    {
        ArgumentNullException.ThrowIfNull(name);
        return name.Length == 0 || name is "." or ".." || name[^1] == '.' || char.GetUnicodeCategory(name[^1]) == UnicodeCategory.SpaceSeparator
            || name.EnumerateRunes().Any(Forbidden) || Device(name) || name.Contains(".{", StringComparison.Ordinal);
    }
}
