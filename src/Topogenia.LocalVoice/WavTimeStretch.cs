// WavTimeStretch.cs
// The pace of a voice whose engine has no setting for it (3.6, lot 12): a WAV file of PCM, mono, 16 bits, made shorter or longer without its pitch moving (WSOLA, no package), from 0.75 to 1.5; at the normal pace the sound is left byte for byte.

using System.Buffers.Binary;

namespace Topogenia.LocalVoice;

/// <summary>
/// The stretching of a voice in time (waveform similarity overlap-add): windows of the sound are laid one over the
/// other at a constant step, each taken in the sound where the pace says, moved by a few milliseconds to where it best
/// continues the window before it. The periods of the voice are kept whole, so that its pitch does not move; some are
/// said twice (a slower pace) or left out (a faster one). The weights of two windows that overlap add up to one at
/// every sample: the sound is never louder than the one given. The sound made has the length of the one given divided
/// by the pace, to the sample.
/// </summary>
public static class WavTimeStretch
{
    /// <summary>The slowest pace: under it the repeated periods are heard as a grain.</summary>
    public const double RateMin = 0.75;

    /// <summary>The fastest pace: past it the consonants are cut short.</summary>
    public const double RateMax = 1.5;

    /// <summary>A window of 32 ms holds three to eight periods of the voice of an adult.</summary>
    private const double WindowSeconds = 0.032;

    /// <summary>A window is looked for within 12 ms of its place: a whole period down to 83 Hz.</summary>
    private const double SearchSeconds = 0.012;

    /// <summary>Two paces closer than this are one: the normal pace is told apart from 1.0000001 by no ear.</summary>
    private const double SamePace = 1e-9;

    /// <summary>Under this energy a stretch of sound is silence: nothing is compared with it.</summary>
    private const double SilenceEnergy = 1e-6;

    /// <summary>
    /// The sounds of the segments of one text at <paramref name="rate"/>, brought within <see cref="RateMin"/> and
    /// <see cref="RateMax"/>, and the pace really applied. At the normal pace the list given is given back, untouched.
    /// Sounds that are not mono of 16 bits are given back as they are, at the normal pace: a voice at its own pace is
    /// better than no voice.
    /// </summary>
    public static (List<byte[]> Waves, double Applied) Paced(List<byte[]> waves, double rate)
    {
        ArgumentNullException.ThrowIfNull(waves);
        if (!double.IsFinite(rate))
            throw new ArgumentOutOfRangeException(nameof(rate));
        var pace = Math.Clamp(rate, RateMin, RateMax);
        if (Math.Abs(pace - 1) <= SamePace || !waves.TrueForAll(Stretchable))
            return (waves, 1d);
        return (waves.ConvertAll(wave => Stretch(wave, pace)), pace);
    }

    private static bool Stretchable(byte[] wave)
    {
        var info = WavUtils.ParseHeader(wave);
        return info.Channels == 1 && info.BitsPerSample == 16 && (info.DataLength & 1) == 0;
    }

    /// <summary>
    /// The WAV file <paramref name="wave"/> (PCM, mono, 16 bits) said at <paramref name="rate"/> (above 1 faster, under 1
    /// slower), its pitch kept, as a canonical WAV file. At the pace 1 the bytes given are given back, a copy of them.
    /// A pace out of <see cref="RateMin"/> to <see cref="RateMax"/> is refused.
    /// </summary>
    public static byte[] Stretch(ReadOnlySpan<byte> wave, double rate)
    {
        Bounded(rate);
        var info = WavUtils.ParseHeader(wave);
        if (info.Channels != 1 || info.BitsPerSample != 16)
            throw new InvalidDataException("The pace is applied to a mono WAV file of 16 bits only.");
        if ((info.DataLength & 1) != 0)
            throw new InvalidDataException("The samples of 16 bits are cut short.");
        if (Math.Abs(rate - 1) <= SamePace)
            return wave.ToArray();
        var given = wave.Slice(info.DataOffset, info.DataLength);
        var samples = new short[given.Length / 2];
        for (var index = 0; index < samples.Length; index++)
            samples[index] = BinaryPrimitives.ReadInt16LittleEndian(given.Slice(index * 2, 2));
        var stretched = StretchSamples(samples, info.SampleRate, rate);
        var bytes = new byte[stretched.Length * 2];
        for (var index = 0; index < stretched.Length; index++)
            BinaryPrimitives.WriteInt16LittleEndian(bytes.AsSpan(index * 2, 2), stretched[index]);
        return WavUtils.BuildCanonicalWav(bytes, info.SampleRate, 1, 16);
    }

    /// <summary>
    /// The samples of a mono sound of <paramref name="sampleRate"/> samples a second said at <paramref name="rate"/>. A
    /// sound shorter than one window and its search is given back as it is: there is nothing to lay over.
    /// </summary>
    public static short[] StretchSamples(ReadOnlySpan<short> samples, int sampleRate, double rate)
    {
        Bounded(rate);
        ArgumentOutOfRangeException.ThrowIfNegativeOrZero(sampleRate);
        var window = Math.Max(4, (int)Math.Round(sampleRate * WindowSeconds));
        window += window & 1;
        var search = Math.Max(1, (int)Math.Round(sampleRate * SearchSeconds));
        if (Math.Abs(rate - 1) <= SamePace || samples.Length <= window + search)
            return samples.ToArray();
        var sound = new double[samples.Length];
        // The sum of the squares up to each sample: the energy of any stretch by one subtraction.
        var squares = new double[samples.Length + 1];
        for (var index = 0; index < samples.Length; index++)
        {
            sound[index] = samples[index];
            squares[index + 1] = squares[index] + sound[index] * sound[index];
        }
        var made = Overlap(sound, squares, new Frame(window, search, rate));
        var result = new short[made.Length];
        for (var index = 0; index < made.Length; index++)
            result[index] = (short)Math.Clamp((int)Math.Round(made[index]), short.MinValue, short.MaxValue);
        return result;
    }

    /// <summary>The length of a window and of the search around its place, in samples, and the pace.</summary>
    private readonly record struct Frame(int Window, int Search, double Rate);

    /// <summary>
    /// The windows laid at half their length one after the other (a window of Hann: two halves that overlap weigh one
    /// together). The first window starts the sound and the last one ends it at their full weight.
    /// </summary>
    private static double[] Overlap(double[] sound, double[] squares, Frame frame)
    {
        var (window, search, rate) = frame;
        var step = window / 2;
        var length = Math.Max(window, (int)Math.Round(sound.Length / rate));
        var weights = new double[window];
        var turn = 2 * Math.PI / window;
        for (var index = 0; index < window; index++)
            weights[index] = 0.5 * (1 - Math.Cos(turn * index));
        var made = new double[length];
        var last = sound.Length - window;
        var taken = 0;
        for (var at = 0; at < length; at += step)
        {
            var first = at == 0;
            var final = at + window >= length;
            if (!first)
            {
                var place = (int)Math.Round(at * rate);
                var (low, high) = (Math.Clamp(place - search, 0, last), Math.Clamp(place + search, 0, last));
                // What would follow the window before had the pace been the normal one: the window taken is the one that looks most like it.
                var natural = Math.Min(taken + step, sound.Length - step);
                taken = BestMatch(sound, squares, natural, (low, high, Math.Clamp(place, low, high)), step);
            }
            var count = Math.Min(window, length - at);
            for (var index = 0; index < count; index++)
            {
                var whole = index < step ? first : final;
                made[at + index] += sound[taken + index] * (whole ? 1 : weights[index]);
            }
            if (final)
                break;
        }
        return made;
    }

    /// <summary>
    /// Where, from <c>Low</c> to <c>High</c>, the sound looks most like the <paramref name="length"/> samples that start at
    /// <paramref name="natural"/> (the correlation, each stretch brought to its energy); <c>Else</c> in a silence.
    /// </summary>
    private static int BestMatch(double[] sound, double[] squares, int natural, (int Low, int High, int Else) range, int length)
    {
        var energy = squares[natural + length] - squares[natural];
        if (range.Low >= range.High || energy <= SilenceEnergy)
            return range.Else;
        var (best, score) = (range.Else, double.NegativeInfinity);
        for (var candidate = range.Low; candidate <= range.High; candidate++)
        {
            var other = squares[candidate + length] - squares[candidate];
            if (other <= SilenceEnergy)
                continue;
            var product = 0d;
            for (var index = 0; index < length; index++)
                product += sound[natural + index] * sound[candidate + index];
            var likeness = product / Math.Sqrt(energy * other);
            if (likeness > score)
                (best, score) = (candidate, likeness);
        }
        return best;
    }

    private static void Bounded(double rate)
    {
        if (!double.IsFinite(rate) || rate < RateMin || rate > RateMax)
            throw new ArgumentOutOfRangeException(nameof(rate), rate, "The pace is out of its bounds.");
    }
}
