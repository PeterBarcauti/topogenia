// ISpeechSynthesis.cs
// The port of the voices installed on the computer (3.5, lot 13): the voices of this account, and one text read aloud by one of them into the WAV file Windows gives; registered in desktop mode only, nothing leaves the computer.

namespace Topogenia.Host.Speech;

/// <summary>
/// A voice installed on the computer: the identifier the engine knows it by, its name as the browser lists it (« Microsoft
/// Hortense - French (France) »), its short name (« Microsoft Hortense ») and its language (« fr-FR »).
/// </summary>
public sealed record InstalledVoice(string Id, string Name, string DisplayName, string Language);

/// <summary>
/// The synthesis of the voices of the computer. The desktop mode registers it under Windows only; the server mode never
/// does, so that its route can only answer that no voice is available. A test host replaces it by a fake: no test of
/// the host reaches the voices of the machine.
/// </summary>
public interface ISpeechSynthesis
{
    /// <summary>The voices installed for the account of the process, read at each call: a voice added while the application runs is seen.</summary>
    IReadOnlyList<InstalledVoice> Voices();

    /// <summary>
    /// <paramref name="text"/> read aloud by <paramref name="voice"/> at <paramref name="rate"/> (1 is the normal pace,
    /// 2 twice as fast), as the WAV file the engine gives, untouched.
    /// </summary>
    Task<byte[]> ReadAloudAsync(string text, InstalledVoice voice, double rate, CancellationToken cancellationToken);
}
