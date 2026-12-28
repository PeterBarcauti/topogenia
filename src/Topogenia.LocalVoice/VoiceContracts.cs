// VoiceContracts.cs
// The contract of the local voice: the voices it offers, a text read aloud into a WAV file, and its refusals; what the host sees of the module.

namespace Topogenia.LocalVoice;

/// <summary>
/// The engines the product ships: Pocket TTS reads French and English, piper-plus reads Japanese; the library of
/// VOICEVOX reads the optional pack VOICEVOX Nemo, for the video only (<see cref="VoicevoxNemoFiles"/>).
/// </summary>
public enum VoiceEngineKind
{
    PocketTts,
    PiperPlus,
    VoicevoxCore,
}

/// <summary>A local voice that may read: its language (two letters), its engine, and the name of its voice in its pack.</summary>
public sealed record LocalVoice(string Language, VoiceEngineKind Engine, string VoiceName);

/// <summary>
/// The one start by which an engine was asked its version, to know whether it runs on this computer: the language of
/// the pack that asked, the exit code of the engine (none when Windows did not start it, or when it did not answer
/// within its bound; <see cref="Failure"/> then names the kind of the failure) and the time the start took.
/// </summary>
public sealed record VoiceEngineStart(string Language, VoiceEngineKind Engine, int? ExitCode, TimeSpan Elapsed, string? Failure = null);

/// <summary>
/// What a reading gave: the pace really applied (<see cref="Rate"/> is the pace asked brought within the bounds of the
/// voice), the time it took and the format of the WAV file written.
/// </summary>
public sealed record SynthesisResult(string Language, VoiceEngineKind Engine, double Rate, TimeSpan Elapsed, long ByteCount, int SampleRate, int Channels,
    int BitsPerSample)
{
    public double AudioDurationSeconds =>
        SampleRate > 0 && Channels > 0 && BitsPerSample > 0 && ByteCount > WavUtils.HeaderSize
            ? (ByteCount - WavUtils.HeaderSize) / (SampleRate * Channels * (BitsPerSample / 8d))
            : 0;
}

/// <summary>
/// The local voice. Nothing is started nor loaded that the table of the official files does not know
/// (<see cref="VoiceFileTable"/>): a voice whose engine or pack fails its check is not offered, and reads nothing.
/// </summary>
public interface ILocalVoiceSynthesizer : IAsyncDisposable
{
    /// <summary>The voices whose engine and pack pass the check, looked at again at each call: a pack dropped while the application runs is seen.</summary>
    IReadOnlyList<LocalVoice> AvailableVoices();

    /// <summary>
    /// <paramref name="text"/> read aloud by the voice of <paramref name="language"/> at <paramref name="rate"/> (1 is the
    /// normal pace, 2 twice as fast), written to <paramref name="destination"/> as one canonical WAV file of PCM.
    /// </summary>
    Task<SynthesisResult> SynthesizeAsync(string text, string language, double rate, Stream destination, CancellationToken cancellationToken);
}

/// <summary>
/// An engine or a pack that cannot be used. <see cref="Subject"/> is the language of the pack, or
/// <see cref="EnginesSubject"/> for the folder of the engines; the message names a file by its place in that folder,
/// never by a path of the computer.
/// </summary>
public class VoicePackException(string subject, string message) : Exception(message)
{
    public const string EnginesSubject = "engines";

    public string Subject { get; } = subject;
}

/// <summary>A file or a folder that the table expects is not there.</summary>
public sealed class VoicePackMissingFileException(string subject, string file)
    : VoicePackException(subject, $"The file '{file}' of '{subject}' is missing.")
{
    public string File { get; } = file;
}

/// <summary>A file that the table does not know stands in the folder of the engines or in a pack.</summary>
public sealed class VoicePackUnknownFileException(string subject, string file)
    : VoicePackException(subject, $"The file '{file}' of '{subject}' is not one of the official files.")
{
    public string File { get; } = file;
}

/// <summary>A file does not have the size or the SHA-256 digest that the table gives it.</summary>
public sealed class VoicePackIntegrityException(string subject, string file, string expectedSha256, string actualSha256)
    : VoicePackException(subject, $"The file '{file}' of '{subject}' is not the official one.")
{
    public string File { get; } = file;

    public string ExpectedSha256 { get; } = expectedSha256;

    public string ActualSha256 { get; } = actualSha256;
}

/// <summary>An engine that did not give the sound of a text; the message never holds the text.</summary>
public sealed class VoiceSynthesisException(string language, string message, Exception? inner = null) : Exception(message, inner)
{
    public string Language { get; } = language;
}
