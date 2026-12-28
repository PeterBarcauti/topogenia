// WavTimeStretchTests.cs
// The pace applied to the sound of a voice whose engine has none: the length divided by the pace, the pitch kept (a pure tone stays the same tone, a voiced sound keeps its fundamental), never louder, the normal pace byte for byte, a pace out of 0.75 to 1.5 refused.

using System.Buffers.Binary;

namespace Topogenia.LocalVoice.Tests;

public sealed class WavTimeStretchTests
{
    private const int SampleRate = 24000;

    /// <summary>A WAV file of <paramref name="seconds"/> whose sample at the time t is <paramref name="shape"/>(t), from -1 to 1.</summary>
    private static byte[] Wave(double seconds, Func<double, double> shape, double peak = 20000)
    {
        var count = (int)Math.Round(seconds * SampleRate);
        var bytes = new byte[count * 2];
        for (var index = 0; index < count; index++)
            BinaryPrimitives.WriteInt16LittleEndian(bytes.AsSpan(index * 2, 2), (short)Math.Round(shape(index / (double)SampleRate) * peak));
        return WavUtils.BuildCanonicalWav(bytes, SampleRate, 1, 16);
    }

    private static byte[] Tone(double seconds, double hertz) => Wave(seconds, time => Math.Sin(2 * Math.PI * hertz * time));

    /// <summary>A voiced sound: a fundamental and two harmonics, louder and softer three and a half times a second.</summary>
    private static byte[] Voiced(double seconds, double hertz, double peak = 20000) => Wave(seconds, time =>
        (0.65 + 0.35 * Math.Sin(2 * Math.PI * 3.5 * time))
        * (0.55 * Math.Sin(2 * Math.PI * hertz * time) + 0.30 * Math.Sin(4 * Math.PI * hertz * time + 0.4) + 0.15 * Math.Sin(6 * Math.PI * hertz * time + 0.9)), peak);

    private static short[] Samples(byte[] wave)
    {
        var info = WavUtils.ParseHeader(wave);
        Assert.Equal((SampleRate, 1, 16), (info.SampleRate, info.Channels, info.BitsPerSample));
        var samples = new short[info.DataLength / 2];
        for (var index = 0; index < samples.Length; index++)
            samples[index] = BinaryPrimitives.ReadInt16LittleEndian(wave.AsSpan(info.DataOffset + index * 2, 2));
        return samples;
    }

    /// <summary>The power of the sound at one frequency, over one second taken in its middle.</summary>
    private static double PowerAt(short[] samples, double hertz)
    {
        var start = (samples.Length - SampleRate) / 2;
        var (real, imaginary) = (0d, 0d);
        for (var index = 0; index < SampleRate; index++)
        {
            var angle = 2 * Math.PI * hertz * index / SampleRate;
            real += samples[start + index] * Math.Cos(angle);
            imaginary += samples[start + index] * Math.Sin(angle);
        }
        // The mean square of the tone of that frequency held in the sound.
        return 2 * (real * real + imaginary * imaginary) / ((double)SampleRate * SampleRate);
    }

    /// <summary>The frequency, hertz by hertz from 60 to 1,000, at which the sound is the strongest.</summary>
    private static int Dominant(short[] samples) => Enumerable.Range(60, 941).MaxBy(hertz => PowerAt(samples, hertz));

    private static double MeanSquare(short[] samples)
    {
        var start = (samples.Length - SampleRate) / 2;
        return samples.Skip(start).Take(SampleRate).Sum(sample => (double)sample * sample) / SampleRate;
    }

    [Theory]
    [InlineData(0.75)]
    [InlineData(0.9)]
    [InlineData(1.1)]
    [InlineData(1.25)]
    [InlineData(1.5)]
    public void The_sound_lasts_its_length_divided_by_the_pace_in_the_same_format(double rate)
    {
        var given = Samples(Voiced(3, 175));

        var made = Samples(WavTimeStretch.Stretch(Voiced(3, 175), rate));

        Assert.Equal(given.Length / rate, made.Length, 1d);
    }

    [Theory]
    [InlineData(0.75, 220)]
    [InlineData(0.9, 220)]
    [InlineData(1.1, 220)]
    [InlineData(1.25, 220)]
    [InlineData(1.5, 220)]
    [InlineData(0.75, 110)]
    [InlineData(1.5, 110)]
    [InlineData(0.75, 440)]
    [InlineData(1.5, 440)]
    public void A_pure_tone_stays_the_same_tone_and_nearly_nothing_else(double rate, int hertz)
    {
        var made = Samples(WavTimeStretch.Stretch(Tone(3, hertz), rate));

        Assert.Equal(hertz, Dominant(made));
        // The windows are joined where they continue one another, to the sample: the tone may move by a fraction of a hertz, which the 5 hertz on
        // each side hold; what is not the tone (a click at a joint, a warble at the step of the windows) stays under a hundredth of the sound.
        var tone = Enumerable.Range(hertz - 5, 11).Sum(near => PowerAt(made, near));
        Assert.True(tone > 0.99 * MeanSquare(made), $"The tone holds {tone / MeanSquare(made):P2} of the sound.");
    }

    [Theory]
    [InlineData(0.75)]
    [InlineData(1.25)]
    [InlineData(1.5)]
    public void A_voiced_sound_keeps_its_fundamental_and_the_weight_of_its_harmonics(double rate)
    {
        var given = Samples(Voiced(3, 180));

        var made = Samples(WavTimeStretch.Stretch(Voiced(3, 180), rate));

        Assert.Equal(180, Dominant(made));
        Assert.Equal(PowerAt(given, 360) / PowerAt(given, 180), PowerAt(made, 360) / PowerAt(made, 180), 0.05);
    }

    [Theory]
    [InlineData(0.75)]
    [InlineData(1.25)]
    [InlineData(1.5)]
    public void The_sound_made_is_never_louder_than_the_one_given_and_is_no_silence(double rate)
    {
        var loud = Voiced(2.5, 210, peak: 31500);

        var made = WavTimeStretch.Stretch(loud, rate);

        Assert.True(Samples(made).Max(sample => Math.Abs((int)sample)) <= Samples(loud).Max(sample => Math.Abs((int)sample)) + 1);
        Assert.Equal(WavUtils.ComputeRms16(loud), WavUtils.ComputeRms16(made), 0.02);
    }

    [Fact]
    public void At_the_normal_pace_the_bytes_given_are_given_back()
    {
        var given = Voiced(1.5, 185);
        // As an engine that streams leaves it: the sizes open.
        var streamed = (byte[])given.Clone();
        BinaryPrimitives.WriteUInt32LittleEndian(streamed.AsSpan(40, 4), 0xFFFFFFFFu);

        Assert.Equal(given, WavTimeStretch.Stretch(given, 1));
        Assert.Equal(streamed, WavTimeStretch.Stretch(streamed, 1));
        Assert.Equal(Samples(given), WavTimeStretch.StretchSamples(Samples(given), SampleRate, 1));
    }

    [Theory]
    [InlineData(0)]
    [InlineData(-1)]
    [InlineData(0.5)]
    [InlineData(0.74)]
    [InlineData(1.51)]
    [InlineData(2)]
    [InlineData(double.NaN)]
    [InlineData(double.PositiveInfinity)]
    public void A_pace_out_of_its_bounds_is_refused(double rate)
    {
        var wave = Tone(0.5, 220);

        Assert.Throws<ArgumentOutOfRangeException>(() => WavTimeStretch.Stretch(wave, rate));
        Assert.Throws<ArgumentOutOfRangeException>(() => WavTimeStretch.StretchSamples(Samples(wave), SampleRate, rate));
    }

    [Fact]
    public void A_sound_that_is_not_mono_of_16_bits_is_refused_at_every_pace()
    {
        var stereo = WavUtils.BuildCanonicalWav(new byte[4800], SampleRate, 2, 16);
        var eightBits = WavUtils.BuildCanonicalWav(new byte[2400], SampleRate, 1, 8);

        Assert.Throws<InvalidDataException>(() => WavTimeStretch.Stretch(stereo, 1));
        Assert.Throws<InvalidDataException>(() => WavTimeStretch.Stretch(stereo, 1.25));
        Assert.Throws<InvalidDataException>(() => WavTimeStretch.Stretch(eightBits, 0.75));
    }

    [Fact]
    public void A_sound_shorter_than_a_window_is_given_back_and_a_silence_is_stretched_into_a_silence()
    {
        var tiny = Tone(0.02, 220);
        var silence = WavUtils.BuildCanonicalWav(new byte[SampleRate * 2], SampleRate, 1, 16);

        Assert.Equal(Samples(tiny), Samples(WavTimeStretch.Stretch(tiny, 1.25)));
        var made = Samples(WavTimeStretch.Stretch(silence, 1.25));
        Assert.Equal(SampleRate * 4 / 5, made.Length);
        Assert.All(made, sample => Assert.Equal(0, sample));
    }

    [Theory]
    [InlineData(0.5, 0.75)]
    [InlineData(0.75, 0.75)]
    [InlineData(1.25, 1.25)]
    [InlineData(1.5, 1.5)]
    [InlineData(2, 1.5)]
    public void The_segments_of_a_text_are_each_said_at_the_pace_brought_within_its_bounds(double rate, double applied)
    {
        List<byte[]> segments = [Tone(1, 220), Tone(2, 220)];

        var (waves, pace) = WavTimeStretch.Paced(segments, rate);

        Assert.Equal(applied, pace);
        Assert.Equal([SampleRate / applied, 2 * SampleRate / applied], waves.Select(wave => (double)Samples(wave).Length));
    }

    [Fact]
    public void At_the_normal_pace_and_for_a_sound_it_cannot_stretch_the_segments_are_left_as_they_are()
    {
        List<byte[]> segments = [Tone(1, 220), Tone(2, 220)];
        List<byte[]> stereo = [Tone(1, 220), WavUtils.BuildCanonicalWav(new byte[4800], SampleRate, 2, 16)];

        Assert.Equal((segments, 1d), WavTimeStretch.Paced(segments, 1));
        Assert.Equal((stereo, 1d), WavTimeStretch.Paced(stereo, 1.25));
        Assert.Throws<ArgumentOutOfRangeException>(() => WavTimeStretch.Paced(segments, double.NaN));
    }
}
