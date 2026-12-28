// RealImages.cs
// Small images for the tests, written here bit by bit, that any viewer opens: a JPEG and the three shapes of a WebP (lossy, lossless, extended), without any metadata, never a file taken from a disk.

using System.Text;

namespace Topogenia.Interchange.Tests.Support;

/// <summary>
/// Whole images with their pixels, not only the header an image announces: what a camera or a canvas hands to a map. The
/// content of an attachment is kept as it is, so that a package must give back each byte. <see cref="Files"/> pins the
/// mark of each one: these very bytes were opened by a decoder of images apart from this code.
/// </summary>
public static class RealImages
{
    /// <summary>The sides of the JPEG: twelve blocks of eight pixels by nine.</summary>
    public const int JpegWidth = 96, JpegHeight = 72;

    /// <summary>The sides of the lossless and of the extended WebP.</summary>
    public const int WebpWidth = 48, WebpHeight = 32;

    /// <summary>The side of the lossy WebP.</summary>
    public const int LossySide = 16;

    /// <summary>
    /// A baseline JPEG in shades of grey, one flat shade per block: its quantization table, its frame, two Huffman tables
    /// (nine codes of four bits for the shades, one code of one bit for « nothing more in this block »), its scan, its end.
    /// </summary>
    public static byte[] Jpeg { get; } =
    [
        0xFF, 0xD8,
        .. Segment(0xDB, [0, .. Enumerable.Repeat((byte)8, 64)]),
        .. Segment(0xC0, 8, 0, JpegHeight, 0, JpegWidth, 1, 1, 0x11, 0),
        .. Segment(0xC4, [0x00, 0, 0, 0, 9, .. new byte[12], 0, 1, 2, 3, 4, 5, 6, 7, 8]),
        .. Segment(0xC4, [0x10, 1, .. new byte[15], 0]),
        .. Segment(0xDA, 1, 1, 0x00, 0, 63, 0),
        .. Scan(JpegWidth / 8 * (JpegHeight / 8)),
        0xFF, 0xD9,
    ];

    /// <summary>A lossless WebP, a board of two colours: the picture a drawing gives.</summary>
    public static byte[] WebpLossless { get; } = Webp(Chunk("VP8L", Lossless()));

    /// <summary>The same picture in the extended container, which says the size of the canvas before it.</summary>
    public static byte[] WebpExtended { get; } =
        Webp([.. Chunk("VP8X", 0, 0, 0, 0, WebpWidth - 1, 0, 0, WebpHeight - 1, 0, 0), .. Chunk("VP8L", Lossless())]);

    /// <summary>
    /// A lossy WebP, the shape the canvas of a browser writes: a square of one grey. Its frame is compressed by an
    /// arithmetic coder, so its few bytes are written here as they are and not computed.
    /// </summary>
    public static byte[] WebpLossy { get; } = Webp(Chunk("VP8 ",
        0x30, 0x01, 0x00, 0x9D, 0x01, 0x2A, 0x10, 0x00, 0x10, 0x00, 0x07, 0x40, 0x96, 0x25, 0xA4, 0x00, 0x03, 0x70, 0x00, 0xFE, 0x68, 0x00, 0x00, 0x00));

    /// <summary>Each image with its size in pixels and the mark (SHA-256) of the bytes that a decoder opened.</summary>
    public static IReadOnlyList<(byte[] Content, int Width, int Height, string Mark)> Files { get; } =
    [
        (Jpeg, JpegWidth, JpegHeight, "859840d810deca27be1915d7d168fb73475e6f32152d05bfd5fcde6f91ab1011"),
        (WebpLossy, LossySide, LossySide, "7dadd7e9cdcef4fd6b18e17a3f31a77d2d3a732fa6ea93863124c2695b92cc0a"),
        (WebpLossless, WebpWidth, WebpHeight, "bab7bb55ff307a8c89dd38dcbadaf8515b765ca0de3c04d741593e4ad19c637c"),
        (WebpExtended, WebpWidth, WebpHeight, "2a2754a7ec1d8df79d277ad957f7658866c32a70ee0d7c5e6c59eec98a57076f"),
    ];

    private static byte[] Segment(byte marker, params byte[] data) => [0xFF, marker, (byte)((data.Length + 2) >> 8), (byte)(data.Length + 2), .. data];

    /// <summary>The compressed data of the JPEG: each block writes the gap of its shade from the one before, then its end.</summary>
    private static byte[] Scan(int blocks)
    {
        var bits = new List<bool>();
        void Put(int value, int length)
        {
            for (var bit = length - 1; bit >= 0; bit--)
                bits.Add((value >> bit & 1) == 1);
        }

        var before = 0;
        for (var block = 0; block < blocks; block++)
        {
            var shade = block * 37 % 200 - 100;
            var gap = shade - before;
            before = shade;
            var length = 32 - int.LeadingZeroCount(Math.Abs(gap));
            Put(length, 4);
            // A negative gap is written as its value less one, in the bits of its length.
            Put(gap >= 0 ? gap : gap + (1 << length) - 1, length);
            Put(0, 1);
        }
        while (bits.Count % 8 != 0)
            bits.Add(true);
        var bytes = new List<byte>();
        foreach (var group in bits.Chunk(8))
        {
            var value = (byte)group.Aggregate(0, (sum, bit) => (sum << 1) | (bit ? 1 : 0));
            bytes.Add(value);
            // A byte 0xFF of the data is followed by a zero, or it would begin a marker.
            if (value == 0xFF)
                bytes.Add(0);
        }
        return [.. bytes];
    }

    /// <summary>
    /// The data of a lossless WebP, the lowest bit first: its signature, its sides less one, no transform nor cache, five
    /// codes (two shades of green, one red, one blue, one alpha, no distance), then one bit per pixel.
    /// </summary>
    private static byte[] Lossless()
    {
        var bits = new List<bool>();
        void Put(int value, int length)
        {
            for (var bit = 0; bit < length; bit++)
                bits.Add((value >> bit & 1) == 1);
        }

        Put(0x2F, 8);
        Put(WebpWidth - 1, 14);
        Put(WebpHeight - 1, 14);
        // No alpha, version 0, then no transform, no cache of colours, no table of codes per region.
        Put(0, 1 + 3 + 3);
        // The simple code of two symbols of eight bits, then the simple codes of one symbol.
        Put(1, 1);
        Put(1, 1);
        Put(1, 1);
        Put(40, 8);
        Put(200, 8);
        foreach (var symbol in new[] { 120, 90, 255 })
        {
            Put(1, 1);
            Put(0, 1);
            Put(1, 1);
            Put(symbol, 8);
        }
        Put(1, 1);
        Put(0, 3);
        for (var y = 0; y < WebpHeight; y++)
        {
            for (var x = 0; x < WebpWidth; x++)
                Put((x / 8 + y / 8) % 2, 1);
        }
        while (bits.Count % 8 != 0)
            bits.Add(false);
        return [.. bits.Chunk(8).Select(group => (byte)group.Select((bit, rank) => bit ? 1 << rank : 0).Sum())];
    }

    private static byte[] Le32(int value) => [(byte)value, (byte)(value >> 8), (byte)(value >> 16), (byte)(value >> 24)];

    private static byte[] Chunk(string type, params byte[] data) => [.. Encoding.ASCII.GetBytes(type), .. Le32(data.Length), .. data, .. new byte[data.Length % 2]];

    private static byte[] Webp(byte[] chunks) => [.. "RIFF"u8, .. Le32(chunks.Length + 4), .. "WEBP"u8, .. chunks];
}
