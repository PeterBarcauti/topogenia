// WindowsSpeechTests.cs
// The synthesis of Windows itself (3.5, lot 13, ADR 133), on a computer that has the voice Hortense: a French sentence read aloud into a WAV file of PCM whose header and duration are right and whose duration follows the pace, and a reading given up that ends the operation of Windows.

using System.Buffers.Binary;
using System.Diagnostics;
using Topogenia.Host.Speech;

namespace Topogenia.Host.Tests.Speech;

/// <summary>Windows only: skipped before Windows 10 1709, and on a computer without the voice Hortense (its name as the browser lists it).</summary>
public sealed class WindowsSpeechTests
{
    private const string Hortense = "Microsoft Hortense - French (France)";

    private const string Sentence = "Bonjour. Voici la demande de congés, étape par étape.";

    [Fact]
    public async Task Hortense_reads_a_french_sentence_into_a_wave_of_pcm_whose_duration_follows_the_pace()
    {
        Assert.SkipUnless(OperatingSystem.IsWindowsVersionAtLeast(10, 0, 16299), "The synthesis of Windows 10 1709 or later.");
        var synthesis = new WindowsSpeechSynthesis();
        var voice = SpeechVoices.Find(synthesis.Voices(), Hortense);
        Assert.SkipWhen(voice is null, "The voice Hortense is not installed on this computer.");

        var normal = await synthesis.ReadAloudAsync(Sentence, voice!, 1, TestContext.Current.CancellationToken);
        var twice = await synthesis.ReadAloudAsync(Sentence, voice!, 2, TestContext.Current.CancellationToken);

        // The header as Windows writes it: RIFF of the size of the file, WAVE, then `fmt ` of PCM, mono, 16 bits.
        Assert.Equal("RIFF"u8.ToArray(), normal[..4]);
        Assert.Equal((uint)(normal.Length - 8), BinaryPrimitives.ReadUInt32LittleEndian(normal.AsSpan(4)));
        Assert.Equal("WAVEfmt "u8.ToArray(), normal[8..16]);
        Assert.Equal((1, 1, 16), (BinaryPrimitives.ReadUInt16LittleEndian(normal.AsSpan(20)), BinaryPrimitives.ReadUInt16LittleEndian(normal.AsSpan(22)),
            BinaryPrimitives.ReadUInt16LittleEndian(normal.AsSpan(34))));
        var duration = WaveDuration.Milliseconds(normal);
        var faster = WaveDuration.Milliseconds(twice);
        Assert.True(duration is > 1000 and < 30000, $"The sentence lasts {duration} ms.");
        Assert.True(faster > 0 && faster < duration * 0.75, $"At twice the pace: {faster} ms against {duration} ms.");
    }

    /// <summary>
    /// The token reaches the operation of Windows (contre-visite of the auditor): a long reading given up after 50 ms ends
    /// well before the time the same reading takes whole, so the bound of the gate stops the synthesis itself.
    /// </summary>
    [Fact]
    public async Task A_reading_given_up_ends_the_operation_of_windows_long_before_its_end()
    {
        Assert.SkipUnless(OperatingSystem.IsWindowsVersionAtLeast(10, 0, 16299), "The synthesis of Windows 10 1709 or later.");
        var synthesis = new WindowsSpeechSynthesis();
        var voice = SpeechVoices.Find(synthesis.Voices(), Hortense);
        Assert.SkipWhen(voice is null, "The voice Hortense is not installed on this computer.");
        var text = string.Join(' ', Enumerable.Repeat(Sentence, 30));
        var clock = Stopwatch.StartNew();
        Assert.True(WaveDuration.Milliseconds(await synthesis.ReadAloudAsync(text, voice!, 0.5, TestContext.Current.CancellationToken)) > 0);
        var whole = clock.Elapsed;
        using var giveUp = CancellationTokenSource.CreateLinkedTokenSource(TestContext.Current.CancellationToken);
        giveUp.CancelAfter(TimeSpan.FromMilliseconds(50));
        clock.Restart();

        await Assert.ThrowsAnyAsync<OperationCanceledException>(() => synthesis.ReadAloudAsync(text, voice!, 0.5, giveUp.Token));

        Assert.True(clock.Elapsed < whole / 2, $"Given up after {clock.Elapsed.TotalMilliseconds} ms; the whole reading takes {whole.TotalMilliseconds} ms.");
    }
}
