// PiperPlusEngine.cs
// The Japanese voice by the engine of piper-plus: one run of its executable for all the segments of a text, read from a file of lines in the work folder of the account, one WAV file written there for each; the text is never an argument.

using System.Globalization;

namespace Topogenia.LocalVoice;

/// <summary>
/// One process for all the segments of a text: the engine loads its model once, reads the segments from a file of
/// lines and writes one WAV file for each (its mode `--batch`), so that a long text costs one start, not one for each
/// segment. The text is never an argument: a command line can be read by the other programs of the computer. The model
/// is the copy of <see cref="PiperWorkCopy"/>, never the file of a pack. The pace divides the scale of the lengths of
/// the pack (a pace of 2 halves every phoneme) and the silence between two sentences. The engine is told to use the
/// processor, to stay silent, and is kept from the network by its environment.
/// </summary>
internal sealed class PiperPlusEngine(IEngineProcesses processes)
{
    /// <summary>The middle dot of katakana, which is not said.</summary>
    private const char KanaHint = '\u30FB';

    /// <summary>The sounds of <paramref name="segments"/>, in their order, read at <paramref name="rate"/> in one run of the engine.</summary>
    public async Task<List<byte[]>> SynthesizeAsync(VerifiedVoice voice, PiperWorkCopy copy, IReadOnlyList<string> segments, double rate,
        CancellationToken cancellationToken)
    {
        var language = voice.Pack.Language;
        copy.Admit();
        try
        {
            EngineOutput output;
            using (copy.WriteLines([.. segments.Select(WithKanaHint)]))
                output = await processes.RunAsync(Command(voice, copy, rate), cancellationToken);
            if (output.ExitCode != 0)
                throw new VoiceSynthesisException(language, string.Create(CultureInfo.InvariantCulture, $"The engine ended with the code {output.ExitCode}."));
            copy.Record();
            try
            {
                return [.. copy.ReadSounds(segments.Count).Select(sound => WavUtils.NormalizeWav(sound, out _))];
            }
            catch (Exception failure) when (failure is InvalidDataException or IOException or UnauthorizedAccessException)
            {
                throw new VoiceSynthesisException(language, "The engine gave no WAV file of PCM.", failure);
            }
        }
        finally
        {
            copy.EndRun();
        }
    }

    private static EngineCommand Command(VerifiedVoice voice, PiperWorkCopy copy, double rate)
    {
        var pack = voice.Pack;
        string[] arguments =
        [
            "--quiet", "--model", copy.ModelPath, "--config", copy.ConfigPath, "--language", pack.Language, "--device", "cpu",
            "--length-scale", Number(pack.LengthScale / rate), "--sentence-silence", Number(pack.SentenceSilenceSeconds / rate), "--no-warmup",
            "--batch", copy.LinesPath, "--output-dir", copy.SoundsFolder,
        ];
        return new EngineCommand(voice.EnginePath, arguments, Offline, voice.EnginesFolder);
    }

    private static string Number(double value) => value.ToString("0.###", CultureInfo.InvariantCulture);

    /// <summary>No notice of a model to download, no call to a hub of models, and a proxy that answers nothing for whatever would still try.</summary>
    internal static readonly Dictionary<string, string> Offline = new(StringComparer.Ordinal)
    {
        ["PIPER_PLUS_DISABLE_MODEL_NOTICE"] = "1", ["HF_HUB_OFFLINE"] = "1", ["HTTP_PROXY"] = "http://127.0.0.1:1", ["HTTPS_PROXY"] = "http://127.0.0.1:1",
        ["ALL_PROXY"] = "http://127.0.0.1:1",
    };

    /// <summary>
    /// piper-plus 2.1.0 sends a segment made of kanji alone (no hiragana, no katakana) to its Chinese phonemizer on the
    /// model of six languages, even when told the language, and fails. A middle dot of katakana at its end, which is not
    /// said, keeps the segment Japanese.
    /// </summary>
    private static string WithKanaHint(string text)
    {
        var kanji = false;
        foreach (var character in text)
        {
            if (character is (>= '\u3040' and <= '\u30FF') or (>= '\u31F0' and <= '\u31FF'))
                return text;
            kanji |= character is (>= '\u4E00' and <= '\u9FFF') or (>= '\u3400' and <= '\u4DBF');
        }
        return kanji ? text + KanaHint : text;
    }
}
