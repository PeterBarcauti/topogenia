// SilentLine.cs
// The sound of a line that holds nothing to say (a pictograph alone, a line of dashes): a second of silence, given without any engine, so that the presentation and its video go on to the next line.

using Topogenia.LocalVoice;

namespace Topogenia.Host.Speech;

/// <summary>
/// The local engines refuse a text without a word, and a refusal reads as a voice that failed: the page then went on
/// without any voice, and a whole video could lose its sound for one line. Such a line is skipped instead; the voices of
/// Windows, which take any text, are asked as before.
/// </summary>
internal static class SilentLine
{
    private const int SamplesPerSecond = 16000;

    private const int BytesPerSample = 2;

    /// <summary>One second of silence as a WAV file of PCM when <paramref name="text"/> has no word, else null.</summary>
    public static byte[]? Of(string text) =>
        TextNormalizer.HasWords(text) ? null : WavUtils.BuildCanonicalWav(new byte[SamplesPerSecond * BytesPerSample], SamplesPerSecond, 1, 8 * BytesPerSample);
}
