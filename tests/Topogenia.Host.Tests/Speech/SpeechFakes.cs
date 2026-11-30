// SpeechFakes.cs
// The doubles of the voices of the computer for the tests of the host (3.5, lot 13): a synthesis in memory that records what it is given, and WAV files of PCM written as Windows writes them.

using System.Buffers.Binary;
using System.Text;
using Topogenia.Host.Speech;

namespace Topogenia.Host.Tests.Speech;

/// <summary>What the synthesis was given: the text, the voice and the pace, and nothing else.</summary>
public sealed record SpeechCall(string Text, InstalledVoice Voice, double Rate);

/// <summary>
/// A synthesis in memory: three voices installed (two French, one English), each reading answered by
/// <see cref="Answer"/> (by default one second of silence in the format of Windows); the readings it was given are kept.
/// </summary>
public sealed class FakeSpeech : ISpeechSynthesis
{
    public static readonly InstalledVoice Hortense = new("VOICE_frFR_Hortense", "Microsoft Hortense - French (France)", "Microsoft Hortense", "fr-FR");

    public static readonly InstalledVoice Julie = new("VOICE_frFR_Julie", "Microsoft Julie - French (France)", "Microsoft Julie", "fr-FR");

    public static readonly InstalledVoice David = new("VOICE_enUS_David", "Microsoft David - English (United States)", "Microsoft David", "en-US");

    /// <summary>One second of the format Windows gives: PCM, mono, 16,000 samples of 16 bits a second.</summary>
    public static readonly byte[] OneSecond = TestWaves.Pcm(16000, 1, 16, 32000);

    private readonly Lock guard = new();
    private readonly List<SpeechCall> calls = [];

    public IReadOnlyList<InstalledVoice> Installed { get; set; } = [Hortense, Julie, David];

    /// <summary>The failure the reading of the voices throws, none by default.</summary>
    public Exception? VoicesFailure { get; set; }

    /// <summary>How a reading answers.</summary>
    public Func<SpeechCall, CancellationToken, Task<byte[]>> Answer { get; set; } = (_, _) => Task.FromResult(OneSecond);

    public IReadOnlyList<SpeechCall> Calls
    {
        get
        {
            lock (guard)
                return [.. calls];
        }
    }

    /// <summary>Back to the three voices, the second of silence and no reading kept: each test starts from it.</summary>
    public void Reset()
    {
        lock (guard)
            calls.Clear();
        Installed = [Hortense, Julie, David];
        VoicesFailure = null;
        Answer = (_, _) => Task.FromResult(OneSecond);
    }

    public IReadOnlyList<InstalledVoice> Voices() => VoicesFailure is { } failure ? throw failure : Installed;

    public Task<byte[]> ReadAloudAsync(string text, InstalledVoice voice, double rate, CancellationToken cancellationToken)
    {
        var call = new SpeechCall(text, voice, rate);
        lock (guard)
            calls.Add(call);
        return Answer(call, cancellationToken);
    }
}

/// <summary>WAV files written as Windows writes them: `RIFF`, `WAVE`, a `fmt ` chunk of 18 bytes (PCM, no extension), the chunks given, then `data`.</summary>
public static class TestWaves
{
    /// <summary>A file of PCM of <paramref name="dataBytes"/> bytes of silence, with <paramref name="before"/> between `fmt ` and `data`.</summary>
    public static byte[] Pcm(int samplesPerSecond, int channels, int bits, int dataBytes, params (string Id, byte[] Body)[] before)
    {
        var blockAlign = channels * bits / 8;
        var format = new byte[18];
        BinaryPrimitives.WriteUInt16LittleEndian(format, 1);
        BinaryPrimitives.WriteUInt16LittleEndian(format.AsSpan(2), (ushort)channels);
        BinaryPrimitives.WriteUInt32LittleEndian(format.AsSpan(4), (uint)samplesPerSecond);
        BinaryPrimitives.WriteUInt32LittleEndian(format.AsSpan(8), (uint)(samplesPerSecond * blockAlign));
        BinaryPrimitives.WriteUInt16LittleEndian(format.AsSpan(12), (ushort)blockAlign);
        BinaryPrimitives.WriteUInt16LittleEndian(format.AsSpan(14), (ushort)bits);
        return Riff([("fmt ", format), .. before, ("data", new byte[dataBytes])]);
    }

    /// <summary>A RIFF file of the kind WAVE made of <paramref name="chunks"/> in their order, each odd chunk followed by its byte of padding.</summary>
    public static byte[] Riff(params (string Id, byte[] Body)[] chunks)
    {
        using var file = new MemoryStream();
        file.Write("RIFF"u8);
        file.Write(new byte[4]);
        file.Write("WAVE"u8);
        foreach (var (id, body) in chunks)
        {
            file.Write(Encoding.ASCII.GetBytes(id));
            var size = new byte[4];
            BinaryPrimitives.WriteUInt32LittleEndian(size, (uint)body.Length);
            file.Write(size);
            file.Write(body);
            if (body.Length % 2 == 1)
                file.WriteByte(0);
        }
        var bytes = file.ToArray();
        BinaryPrimitives.WriteUInt32LittleEndian(bytes.AsSpan(4), (uint)(bytes.Length - 8));
        return bytes;
    }
}
