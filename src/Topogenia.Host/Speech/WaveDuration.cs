// WaveDuration.cs
// The duration of a WAV file of PCM read from its header (3.5, lot 13): the size of its data over its bytes per second, so that the image of a video waits for the voice.

using System.Buffers.Binary;

namespace Topogenia.Host.Speech;

/// <summary>
/// Reads the chunks of a RIFF file of the kind WAVE in their order: its `fmt ` chunk, which must be PCM (format 1) and
/// whose bytes per second must be its rate of samples times the size of one block of all its channels, then its `data`
/// chunk. A chunk that goes beyond the file, a `data` before its `fmt `, another format or no `data` at all is no WAV
/// file of PCM: no duration (null), never a guess.
/// </summary>
public static class WaveDuration
{
    /// <summary>The format tag of PCM in the `fmt ` chunk.</summary>
    private const ushort Pcm = 1;

    /// <summary>The size of the `fmt ` chunk of PCM without its extension.</summary>
    private const int FormatSize = 16;

    /// <summary>The duration in milliseconds, rounded to the nearest; null for a file that is no WAV file of PCM.</summary>
    public static int? Milliseconds(ReadOnlySpan<byte> wave)
    {
        if (wave.Length < 12 || !wave[..4].SequenceEqual("RIFF"u8) || !wave.Slice(8, 4).SequenceEqual("WAVE"u8))
            return null;
        uint? bytesPerSecond = null;
        var position = 12;
        while (position + 8 <= wave.Length)
        {
            var id = wave.Slice(position, 4);
            var size = BinaryPrimitives.ReadUInt32LittleEndian(wave.Slice(position + 4, 4));
            var body = position + 8;
            if (size > (uint)(wave.Length - body))
                return null;
            if (id.SequenceEqual("fmt "u8))
                bytesPerSecond = PcmBytesPerSecond(wave.Slice(body, (int)size));
            else if (id.SequenceEqual("data"u8))
                return bytesPerSecond is { } rate ? (int)Math.Round(size * 1000d / rate, MidpointRounding.AwayFromZero) : null;
            position = body + (int)size + (int)(size & 1);
        }
        return null;
    }

    /// <summary>The bytes per second of a `fmt ` chunk of PCM whose numbers agree, else null.</summary>
    private static uint? PcmBytesPerSecond(ReadOnlySpan<byte> format)
    {
        if (format.Length < FormatSize || BinaryPrimitives.ReadUInt16LittleEndian(format) != Pcm)
            return null;
        var samplesPerSecond = BinaryPrimitives.ReadUInt32LittleEndian(format[4..]);
        var bytesPerSecond = BinaryPrimitives.ReadUInt32LittleEndian(format[8..]);
        var blockAlign = BinaryPrimitives.ReadUInt16LittleEndian(format[12..]);
        return bytesPerSecond > 0 && (ulong)samplesPerSecond * blockAlign == bytesPerSecond ? bytesPerSecond : null;
    }
}
