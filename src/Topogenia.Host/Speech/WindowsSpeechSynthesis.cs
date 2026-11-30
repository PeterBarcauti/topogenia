// WindowsSpeechSynthesis.cs
// The voices of the computer by the synthesis of Windows, Windows.Media.SpeechSynthesis (3.5, lot 13, ADR 133): the voices of the account that the browser lists, and one text read aloud into the WAV file Windows gives; the only class of the shipped code that reaches WinRT.

using System.Runtime.Versioning;
using Windows.Media.SpeechSynthesis;
using Windows.Storage.Streams;

namespace Topogenia.Host.Speech;

/// <summary>
/// The synthesis of Windows 10 1709 and later (the pace, `SpeakingRate`, came with it), registered in desktop mode only
/// (`DesktopServices`). The voices are those of the account, each under its description, the name the browser gives it
/// (Edge under Windows 11: « Microsoft Hortense - French (France) »). A reading gives the WAV file of the engine untouched
/// (PCM, mono, 16,000 samples of 16 bits a second for the voices of Windows, measured by the proof of the lot). The text is
/// plain text, never SSML: nothing in it is read as markup. Nothing leaves the computer: the engine runs in the process.
/// </summary>
/// <remarks>
/// The engine is made at each call, for the voices as for a reading, and released after it, never at the start nor by the
/// constructor: a Windows without the voices of OneCore (an edition N, a LTSC) starts as any other, and the route alone
/// answers that no voice is available. The token of the request and of the bound cancels the operations of Windows
/// themselves, the synthesis and the reading of its stream. The WAV file is read from the stream of WinRT by its reader of
/// data, never through a stream of `System.IO`: the class opens no file.
/// </remarks>
[SupportedOSPlatform("windows10.0.16299.0")]
public sealed class WindowsSpeechSynthesis : ISpeechSynthesis
{
    public IReadOnlyList<InstalledVoice> Voices()
    {
        using var engine = new SpeechSynthesizer();
        return [.. SpeechSynthesizer.AllVoices.Select(voice => new InstalledVoice(voice.Id, voice.Description, voice.DisplayName, voice.Language))];
    }

    public async Task<byte[]> ReadAloudAsync(string text, InstalledVoice voice, double rate, CancellationToken cancellationToken)
    {
        ArgumentNullException.ThrowIfNull(voice);
        var chosen = SpeechSynthesizer.AllVoices.FirstOrDefault(candidate => string.Equals(candidate.Id, voice.Id, StringComparison.Ordinal))
            ?? throw new InvalidOperationException("The voice is no longer installed.");
        using var synthesizer = new SpeechSynthesizer { Voice = chosen };
        synthesizer.Options.SpeakingRate = rate;
        using var stream = await synthesizer.SynthesizeTextToStreamAsync(text).AsTask(cancellationToken);
        var size = checked((uint)stream.Size);
        using var input = stream.GetInputStreamAt(0);
        using var reader = new DataReader(input);
        if (await reader.LoadAsync(size).AsTask(cancellationToken) != size)
            throw new InvalidOperationException("The WAV file of Windows was not read whole.");
        var wave = new byte[size];
        reader.ReadBytes(wave);
        return wave;
    }
}
