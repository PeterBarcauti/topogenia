// SpeechVoices.cs
// The voice of the computer that a name of the browser designates (3.5, lot 13): the browser lists a local voice under the description Windows gives it, « Microsoft Hortense - French (France) », or under the name of SAPI, « Microsoft Hortense Desktop - French ».

namespace Topogenia.Host.Speech;

/// <summary>
/// The name the browser gives a voice of the computer is the description of that voice in Windows (seen in Edge and in a
/// desktop Chrome under Windows 11: the six voices of the computer, each under its description). The name is first looked
/// for as it is written; else its part before « - » is looked for among the short names, and kept when one voice alone has
/// it (a browser that would write the language otherwise); else, when that part ends with « Desktop », the name SAPI gives
/// the same voice (« Microsoft Hortense Desktop - French », which a Chrome that reads the voices through SAPI lists), the
/// part without that word, kept on the same condition. A voice read online by the browser (« ... Online (Natural) - ... »)
/// is no voice of the computer: none.
/// </summary>
public static class SpeechVoices
{
    private const string Separator = " - ";

    /// <summary>The word SAPI writes after the short name of a voice of the computer.</summary>
    private const string Desktop = " Desktop";

    /// <summary>The installed voice of the name, or null.</summary>
    public static InstalledVoice? Find(IReadOnlyList<InstalledVoice> voices, string name)
    {
        ArgumentNullException.ThrowIfNull(voices);
        ArgumentNullException.ThrowIfNull(name);
        if (voices.FirstOrDefault(voice => string.Equals(voice.Name, name, StringComparison.Ordinal)) is { } written)
            return written;
        var cut = name.IndexOf(Separator, StringComparison.Ordinal);
        if (cut <= 0)
            return null;
        var shortName = name[..cut];
        return OneOf(voices, shortName)
            ?? (shortName.EndsWith(Desktop, StringComparison.Ordinal) && shortName.Length > Desktop.Length ? OneOf(voices, shortName[..^Desktop.Length]) : null);
    }

    /// <summary>The voice whose short name is <paramref name="shortName"/> when it is the only one, else null.</summary>
    private static InstalledVoice? OneOf(IReadOnlyList<InstalledVoice> voices, string shortName)
    {
        var same = voices.Where(voice => string.Equals(voice.DisplayName, shortName, StringComparison.Ordinal)).Take(2).ToList();
        return same.Count == 1 ? same[0] : null;
    }
}
