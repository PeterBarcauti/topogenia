// FileDigests.cs
// The SHA-256 digest of a file of the local voice: read whole whenever the file is about to be used, remembered by its size and its date only to list the voices.

using System.Collections.Concurrent;
using System.Security.Cryptography;

namespace Topogenia.LocalVoice;

/// <summary>
/// The digest of an open file, read through its handle. Two questions, two answers. Before an engine is started or a
/// file is given to it, the file is read whole (<see cref="Fresh"/>), wherever it stands: a size and a date prove
/// nothing in a folder that somebody may write, where both are set back at will. To list the voices, which starts
/// nothing and loads nothing, a file already digested whose size and date did not change is not read again
/// (<see cref="Remembered"/>): a list asked at each sentence does not read 600 MB each time, and a voice listed on that
/// memory is still checked whole before it reads. The memory lives with the synthesizer, never on the disk.
/// </summary>
internal sealed class FileDigests
{
    private sealed record Known(long Size, DateTime WrittenUtc, string Sha256);

    private readonly ConcurrentDictionary<string, Known> known = new(StringComparer.OrdinalIgnoreCase);

    private int computed;

    /// <summary>How many files were read whole to be digested: what a test counts.</summary>
    public int Computed => computed;

    /// <summary>The digest of <paramref name="opened"/> in lower-case hexadecimal, the file read whole now.</summary>
    public string Fresh(FileStream opened)
    {
        ArgumentNullException.ThrowIfNull(opened);
        var size = opened.Length;
        var written = File.GetLastWriteTimeUtc(opened.SafeFileHandle);
        opened.Position = 0;
        var digest = Convert.ToHexStringLower(SHA256.HashData(opened));
        Interlocked.Increment(ref computed);
        known[opened.Name] = new Known(size, written, digest);
        return digest;
    }

    /// <summary>The digest of <paramref name="opened"/>, the one remembered when its size and its date did not change: for a list of the voices only.</summary>
    public string Remembered(FileStream opened)
    {
        ArgumentNullException.ThrowIfNull(opened);
        return known.TryGetValue(opened.Name, out var before) && before.Size == opened.Length && before.WrittenUtc == File.GetLastWriteTimeUtc(opened.SafeFileHandle)
            ? before.Sha256
            : Fresh(opened);
    }
}
