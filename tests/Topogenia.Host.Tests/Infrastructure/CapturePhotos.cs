// CapturePhotos.cs
// Made-up pictures for the tests of the capture of a whiteboard: whole files written here byte by byte (header, parts, end), never a real photo; among them the carriers of metadata the host refuses.

using System.Text;

namespace Topogenia.Host.Tests.Infrastructure;

public static class CapturePhotos
{
    private static byte[] Be32(long value) => [(byte)(value >> 24), (byte)(value >> 16), (byte)(value >> 8), (byte)value];

    private static byte[] Le32(long value) => [(byte)value, (byte)(value >> 8), (byte)(value >> 16), (byte)(value >> 24)];

    /// <summary>A segment of a JPEG: its marker, its length (itself included), its data.</summary>
    public static byte[] Segment(byte marker, params byte[] data) => [0xFF, marker, (byte)((data.Length + 2) >> 8), (byte)(data.Length + 2), .. data];

    /// <summary>The frame of a JPEG that announces the dimensions given.</summary>
    private static byte[] Frame(byte marker, int width, int height) =>
        Segment(marker, 8, (byte)(height >> 8), (byte)height, (byte)(width >> 8), (byte)width, 3, 1, 0x22, 0, 2, 0x11, 1, 3, 0x11, 1);

    /// <summary>
    /// A whole JPEG as a canvas writes one: the segment JFIF, a table, the frame (baseline, or of the marker given), a scan
    /// with its compressed data (a stuffed byte and a restart marker among them), its end. <paramref name="before"/> is
    /// put between the segment JFIF and the frame, <paramref name="after"/> after the end.
    /// </summary>
    public static byte[] Jpeg(int width, int height, byte frame = 0xC0, byte[]? before = null, byte[]? after = null) =>
    [
        0xFF, 0xD8,
        .. Segment(0xE0, [.. "JFIF\0"u8, 1, 1, 0, 0, 1, 0, 1, 0, 0]),
        .. before ?? [],
        .. Segment(0xDB, [0, .. Enumerable.Repeat((byte)16, 64)]),
        .. Frame(frame, width, height),
        .. Segment(0xDA, 3, 1, 0, 2, 0x11, 3, 0x11, 0, 0x3F, 0),
        0x12, 0xFF, 0x00, 0x34, 0xFF, 0xD0, 0x56,
        0xFF, 0xD9,
        .. after ?? [],
    ];

    /// <summary>A segment EXIF as a phone writes one: its thumbnail is a JPEG with a frame of its own, 160 x 120.</summary>
    public static byte[] Exif() => Segment(0xE1, [.. "Exif\0\0"u8, 0xFF, 0xD8, .. Frame(0xC0, 160, 120), 0xFF, 0xD9]);

    /// <summary>
    /// A segment EXIF that says a place, as a phone writes it: a header TIFF, a first directory whose only entry leads to
    /// the directory GPS (0x8825), which says a latitude, 48 degrees 51 minutes 30 seconds north.
    /// </summary>
    public static byte[] Gps() => Segment(0xE1, [.. "Exif\0\0"u8, .. GpsDirectory()]);

    /// <summary>The same place as the content of a chunk `eXIf` of a PNG or `EXIF` of a WebP, which have no prefix.</summary>
    public static byte[] GpsDirectory() =>
    [
        .. "MM"u8, 0, 42, .. Be32(8),
        0, 1, 0x88, 0x25, 0, 4, .. Be32(1), .. Be32(26), .. Be32(0),
        0, 2, 0, 1, 0, 2, .. Be32(2), .. "N\0\0\0"u8, 0, 2, 0, 5, .. Be32(3), .. Be32(56), .. Be32(0),
        .. Be32(48), .. Be32(1), .. Be32(51), .. Be32(1), .. Be32(30), .. Be32(1),
    ];

    /// <summary>A segment XMP.</summary>
    public static byte[] Xmp() => Segment(0xE1, [.. "http://ns.adobe.com/xap/1.0/\0"u8, .. "<x:xmpmeta/>"u8]);

    /// <summary>A segment IPTC.</summary>
    public static byte[] Iptc() => Segment(0xED, [.. "Photoshop 3.0\0"u8, .. "8BIM"u8]);

    /// <summary>A comment.</summary>
    public static byte[] Comment() => Segment(0xFE, [.. "Atelier de Lyon"u8]);

    /// <summary>
    /// A colour profile shaped as the canvas of a browser writes one: one piece of one, a header of 128 bytes with the
    /// signature `acsp` at its byte 36. <paramref name="number"/> and <paramref name="count"/> say which piece of how many.
    /// </summary>
    public static byte[] Profile(byte number = 1, byte count = 1) =>
        Segment(0xE2, [.. "ICC_PROFILE\0"u8, number, count, 0, 0, 1, 0xC8, .. new byte[8], .. "mntrRGB XYZ "u8, .. new byte[12], .. "acsp"u8, .. new byte[88]]);

    /// <summary>A chunk of a PNG: its length, its type, its data, its checksum (not computed: nothing here reads it).</summary>
    public static byte[] Chunk(string type, params byte[] data) => [.. Be32(data.Length), .. Encoding.ASCII.GetBytes(type), .. data, 0, 0, 0, 0];

    /// <summary>A whole PNG that announces the dimensions given; <paramref name="chunks"/> are put after its header, <paramref name="after"/> after its end.</summary>
    public static byte[] Png(long width, long height, byte[]? chunks = null, byte[]? after = null) =>
    [
        0x89, .. "PNG\r\n"u8, 0x1A, 0x0A,
        .. Chunk("IHDR", [.. Be32(width), .. Be32(height), 8, 6, 0, 0, 0]),
        .. chunks ?? [],
        .. Chunk("IDAT", 0x78, 0x9C, 0x01),
        .. Chunk("IEND"),
        .. after ?? [],
    ];

    /// <summary>A chunk of a WebP: its type, its length, its data, one byte of padding after an odd length.</summary>
    public static byte[] Riff(string type, params byte[] data) => [.. Encoding.ASCII.GetBytes(type), .. Le32(data.Length), .. data, .. new byte[data.Length % 2]];

    /// <summary>A whole WebP made of the chunks given, the first of which says its dimensions; <paramref name="after"/> is put after its container.</summary>
    public static byte[] Webp(byte[] chunks, byte[]? after = null)
    {
        ArgumentNullException.ThrowIfNull(chunks);
        return [.. "RIFF"u8, .. Le32(chunks.Length + 4), .. "WEBP"u8, .. chunks, .. after ?? []];
    }

    /// <summary>The first chunk of a lossy WebP.</summary>
    public static byte[] Lossy(int width, int height) => Riff("VP8 ", 0, 0, 0, 0x9D, 0x01, 0x2A, (byte)width, (byte)(width >> 8), (byte)height, (byte)(height >> 8));

    /// <summary>The first chunk of a lossless WebP: fourteen bits for each dimension less one.</summary>
    public static byte[] Lossless(int width, int height) => Riff("VP8L", [0x2F, .. Le32((long)(uint)(width - 1) | ((long)(uint)(height - 1) << 14))]);

    /// <summary>The first chunk of an extended WebP: twenty-four bits for each dimension less one.</summary>
    public static byte[] Extended(int width, int height) =>
        Riff("VP8X", 0, 0, 0, 0, (byte)(width - 1), (byte)((width - 1) >> 8), (byte)((width - 1) >> 16), (byte)(height - 1), (byte)((height - 1) >> 8), (byte)((height - 1) >> 16));
}
