// ContainedSpeech.cs
// The synthesis of the computer whose failure stays its own: when Windows cannot give its voices, the voices shipped with the product and those of the video go on reading.

namespace Topogenia.Host.Speech;

/// <summary>
/// <paramref name="computer"/> as it is, save that a failure of the list of its voices gives an empty list, is told to
/// <paramref name="failed"/> by its type and is remembered (<see cref="Failed"/>): the caller can then tell a voice that is
/// not installed from a computer whose voices could not be read. Made for one request, never kept.
/// </summary>
public sealed class ContainedSpeech(ISpeechSynthesis computer, Action<string> failed) : ISpeechSynthesis
{
    /// <summary>Whether the last list of the voices failed.</summary>
    public bool Failed { get; private set; }

    public IReadOnlyList<InstalledVoice> Voices()
    {
        try
        {
            Failed = false;
            return computer.Voices();
        }
        catch (Exception failure) when (failure is not OperationCanceledException)
        {
            Failed = true;
            failed(failure.GetType().Name);
            return [];
        }
    }

    public Task<byte[]> ReadAloudAsync(string text, InstalledVoice voice, double rate, CancellationToken cancellationToken) =>
        computer.ReadAloudAsync(text, voice, rate, cancellationToken);
}
