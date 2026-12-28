// WavUtilsTests.cs
// The WAV files of the engines of the local voice: the sizes a stream leaves open repaired, segments joined with their silence, what is no WAV file refused.

using System.Buffers.Binary;

namespace Topogenia.LocalVoice.Tests;

public sealed class WavUtilsTests
{
    [Fact]
    public void A_wave_whose_sizes_a_stream_left_open_is_written_with_its_real_sizes()
    {
        // A tenth of a second at 24,000 samples of 16 bits, mono.
        var samples = new byte[4800];
        for (var index = 0; index < samples.Length / 2; index++)
            BinaryPrimitives.WriteInt16LittleEndian(samples.AsSpan(index * 2, 2), (short)(Math.Sin(index * 0.1) * 12000));
        var streamed = WavUtils.BuildCanonicalWav(samples, 24000, 1, 16);
        BinaryPrimitives.WriteUInt32LittleEndian(streamed.AsSpan(4, 4), 0xFFFFFFFFu);
        BinaryPrimitives.WriteUInt32LittleEndian(streamed.AsSpan(40, 4), 0xFFFFFFFFu);

        var repaired = WavUtils.NormalizeWav(streamed, out var info);

        Assert.Equal((24000, 1, 16, samples.Length), (info.SampleRate, info.Channels, info.BitsPerSample, info.DataLength));
        Assert.Equal((uint)(36 + samples.Length), BinaryPrimitives.ReadUInt32LittleEndian(repaired.AsSpan(4, 4)));
        Assert.Equal((uint)samples.Length, BinaryPrimitives.ReadUInt32LittleEndian(repaired.AsSpan(40, 4)));
        Assert.True(WavUtils.ComputeRms16(repaired) > 0.1);
    }

    [Fact]
    public void Segments_are_joined_with_their_silence_in_one_format()
    {
        var segment = WavUtils.BuildCanonicalWav(new byte[2400], 24000, 1, 16);

        var joined = WavUtils.ConcatenateWavs([segment, segment], silenceMs: 100, out var info);

        // 100 ms at 24,000 samples of 2 bytes.
        Assert.Equal(2400 * 2 + 4800, info.DataLength);
        Assert.Equal(44 + info.DataLength, joined.Length);
        Assert.Throws<InvalidDataException>(() => WavUtils.ConcatenateWavs([segment, WavUtils.BuildCanonicalWav(new byte[2400], 16000, 1, 16)], 100, out _));
    }

    [Fact]
    public void What_is_no_wave_of_pcm_is_refused()
    {
        var floating = WavUtils.BuildCanonicalWav(new byte[64], 24000, 1, 16);
        floating[20] = 3;

        Assert.Throws<InvalidDataException>(() => WavUtils.ParseHeader(new byte[10]));
        Assert.Throws<InvalidDataException>(() => WavUtils.ParseHeader(new byte[64]));
        Assert.Throws<InvalidDataException>(() => WavUtils.ParseHeader(floating));
        Assert.Throws<InvalidDataException>(() => WavUtils.ParseHeader(WavUtils.BuildCanonicalWav([], 24000, 1, 16)));
    }
}
