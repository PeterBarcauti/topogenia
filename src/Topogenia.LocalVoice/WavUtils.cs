// WavUtils.cs
// The WAV files of PCM that the engines of the local voice give: their header read, the sizes a stream leaves open repaired, several segments joined with a short silence.

using System.Buffers.Binary;

namespace Topogenia.LocalVoice;

/// <summary>What the header of a WAV file of PCM says, and where its samples are.</summary>
public readonly record struct WavInfo(int SampleRate, int Channels, int BitsPerSample, int DataOffset, int DataLength);

/// <summary>
/// Reads the header of a WAV file of PCM, writes the canonical file (a header of 44 bytes, then the samples) and joins
/// segments of one format. An engine that streams its reply leaves the sizes of the header at 0xFFFFFFFF: the samples are
/// then everything that follows the header.
/// </summary>
public static class WavUtils
{
    /// <summary>The size of the canonical header.</summary>
    public const int HeaderSize = 44;

    private const uint OpenSize = 0xFFFFFFFFu;

    public static WavInfo ParseHeader(ReadOnlySpan<byte> wave)
    {
        if (wave.Length < HeaderSize)
            throw new InvalidDataException("The WAV file is shorter than its header.");
        if (!wave[..4].SequenceEqual("RIFF"u8) || !wave[8..12].SequenceEqual("WAVE"u8))
            throw new InvalidDataException("The file is no RIFF file of the kind WAVE.");
        var position = 12;
        var (sampleRate, channels, bits) = (0, 0, 0);
        var (dataOffset, dataLength) = (-1, 0);
        while (position + 8 <= wave.Length)
        {
            var id = wave.Slice(position, 4);
            var size = BinaryPrimitives.ReadUInt32LittleEndian(wave.Slice(position + 4, 4));
            var body = position + 8;
            if (id.SequenceEqual("data"u8))
            {
                var available = wave.Length - body;
                dataOffset = body;
                dataLength = size == OpenSize || size > (uint)available ? available : (int)size;
                break;
            }
            if (size > (uint)(wave.Length - body))
                break;
            if (id.SequenceEqual("fmt "u8))
                (sampleRate, channels, bits) = ReadFormat(wave.Slice(body, (int)size));
            position = body + (int)size + (int)(size & 1);
        }
        if (sampleRate <= 0 || channels <= 0 || bits <= 0 || dataOffset < 0 || dataLength <= 0)
            throw new InvalidDataException("The WAV file has no format or no samples.");
        return new WavInfo(sampleRate, channels, bits, dataOffset, dataLength);
    }

    private static (int SampleRate, int Channels, int Bits) ReadFormat(ReadOnlySpan<byte> format)
    {
        if (format.Length < 16)
            throw new InvalidDataException("The format of the WAV file is cut short.");
        if (BinaryPrimitives.ReadUInt16LittleEndian(format) != 1)
            throw new InvalidDataException("The WAV file is not PCM.");
        return ((int)BinaryPrimitives.ReadUInt32LittleEndian(format[4..]), BinaryPrimitives.ReadUInt16LittleEndian(format[2..]),
            BinaryPrimitives.ReadUInt16LittleEndian(format[14..]));
    }

    /// <summary>The canonical WAV file of the samples of <paramref name="wave"/>.</summary>
    public static byte[] NormalizeWav(ReadOnlySpan<byte> wave, out WavInfo info)
    {
        var parsed = ParseHeader(wave);
        var samples = wave.Slice(parsed.DataOffset, parsed.DataLength);
        info = parsed with { DataOffset = HeaderSize, DataLength = samples.Length };
        return BuildCanonicalWav(samples, parsed.SampleRate, parsed.Channels, parsed.BitsPerSample);
    }

    /// <summary>Several WAV files of one format as one, <paramref name="silenceMs"/> of silence between two of them.</summary>
    public static byte[] ConcatenateWavs(IReadOnlyList<byte[]> segments, int silenceMs, out WavInfo info)
    {
        ArgumentNullException.ThrowIfNull(segments);
        if (segments.Count == 0)
            throw new InvalidDataException("No WAV segment to join.");
        if (segments.Count == 1)
            return NormalizeWav(segments[0], out info);
        var first = ParseHeader(segments[0]);
        var blockAlign = first.Channels * (first.BitsPerSample / 8);
        var silence = new byte[Math.Max(0, (int)((long)first.SampleRate * silenceMs / 1000L)) * blockAlign];
        using var samples = new MemoryStream();
        for (var index = 0; index < segments.Count; index++)
        {
            var segment = ParseHeader(segments[index]);
            if (segment.SampleRate != first.SampleRate || segment.Channels != first.Channels || segment.BitsPerSample != first.BitsPerSample)
                throw new InvalidDataException("The WAV segments do not share one format.");
            samples.Write(segments[index], segment.DataOffset, segment.DataLength);
            if (index + 1 < segments.Count)
                samples.Write(silence);
        }
        var all = samples.ToArray();
        info = new WavInfo(first.SampleRate, first.Channels, first.BitsPerSample, HeaderSize, all.Length);
        return BuildCanonicalWav(all, first.SampleRate, first.Channels, first.BitsPerSample);
    }

    public static byte[] BuildCanonicalWav(ReadOnlySpan<byte> samples, int sampleRate, int channels, int bitsPerSample)
    {
        var blockAlign = channels * (bitsPerSample / 8);
        var wave = new byte[HeaderSize + samples.Length];
        "RIFF"u8.CopyTo(wave);
        BinaryPrimitives.WriteUInt32LittleEndian(wave.AsSpan(4), (uint)(36 + samples.Length));
        "WAVE"u8.CopyTo(wave.AsSpan(8));
        "fmt "u8.CopyTo(wave.AsSpan(12));
        BinaryPrimitives.WriteUInt32LittleEndian(wave.AsSpan(16), 16u);
        BinaryPrimitives.WriteUInt16LittleEndian(wave.AsSpan(20), 1);
        BinaryPrimitives.WriteUInt16LittleEndian(wave.AsSpan(22), (ushort)channels);
        BinaryPrimitives.WriteUInt32LittleEndian(wave.AsSpan(24), (uint)sampleRate);
        BinaryPrimitives.WriteUInt32LittleEndian(wave.AsSpan(28), (uint)(sampleRate * blockAlign));
        BinaryPrimitives.WriteUInt16LittleEndian(wave.AsSpan(32), (ushort)blockAlign);
        BinaryPrimitives.WriteUInt16LittleEndian(wave.AsSpan(34), (ushort)bitsPerSample);
        "data"u8.CopyTo(wave.AsSpan(36));
        BinaryPrimitives.WriteUInt32LittleEndian(wave.AsSpan(40), (uint)samples.Length);
        samples.CopyTo(wave.AsSpan(HeaderSize));
        return wave;
    }

    /// <summary>The RMS amplitude of the samples of 16 bits, from 0 to 1: whether a real sound comes out.</summary>
    public static double ComputeRms16(ReadOnlySpan<byte> wave)
    {
        var info = ParseHeader(wave);
        if (info.BitsPerSample != 16)
            throw new InvalidDataException("The RMS amplitude is computed on samples of 16 bits only.");
        var samples = wave.Slice(info.DataOffset, info.DataLength);
        var count = samples.Length / 2;
        if (count == 0)
            return 0;
        var squares = 0d;
        for (var index = 0; index < count; index++)
        {
            var sample = BinaryPrimitives.ReadInt16LittleEndian(samples.Slice(index * 2, 2)) / 32768d;
            squares += sample * sample;
        }
        return Math.Sqrt(squares / count);
    }
}
