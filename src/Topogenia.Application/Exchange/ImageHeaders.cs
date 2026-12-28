// ImageHeaders.cs
// The header of an image read from its first bytes, without any decoder (3.6, lot 13 cadrage 2.10, 5.2): PNG, JPEG or WebP, and its size in pixels.

using System.Buffers.Binary;
using Topogenia.Domain.Attachments;
using Topogenia.Domain.Values;

namespace Topogenia.Application.Exchange;

/// <summary>What the first bytes of an image say: its type and its size in pixels.</summary>
public sealed record ImageHeader(AttachmentMediaType MediaType, int WidthPx, int HeightPx)
{
    /// <summary>Whether both sides are within the bounds of an attachment: from 1 to <see cref="AttachmentRules.DimensionMax"/> pixels.</summary>
    public bool IsWithinBounds => WidthPx is >= 1 and <= AttachmentRules.DimensionMax && HeightPx is >= 1 and <= AttachmentRules.DimensionMax;
}

/// <summary>
/// The pure reader of the header of an image (lot 13): it reads the signature and the size the file declares, never a
/// pixel, and calls no native code. A content whose first bytes are not those of a PNG, of a JPEG or of a WebP, or whose
/// header stops before its size, gives null: the caller refuses it (a program renamed as an image, a truncated file). The
/// package 2.6 checks each binary entry with it; the command that attaches an image shares it, so that a content the
/// application accepts is one its own package reads again.
/// </summary>
public static class ImageHeaders
{
    private static ReadOnlySpan<byte> PngSignature => [0x89, 0x50, 0x4E, 0x47, 0x0D, 0x0A, 0x1A, 0x0A];

    /// <summary>The markers of JPEG that are read at most before the size is found: a file that hides its frame beyond is refused.</summary>
    private const int MaxSegments = 4096;

    /// <summary>The header of the image, or null when the bytes are not those of a PNG, a JPEG or a WebP whose size reads.</summary>
    public static ImageHeader? Read(ReadOnlySpan<byte> content) => Png(content) ?? Jpeg(content) ?? Webp(content);

    /// <summary>The signature, then the chunk IHDR first, of thirteen bytes: width and height on four bytes each, most significant first.</summary>
    private static ImageHeader? Png(ReadOnlySpan<byte> content)
    {
        if (content.Length < 24 || !content.StartsWith(PngSignature))
            return null;
        if (BinaryPrimitives.ReadUInt32BigEndian(content[8..]) != 13 || !content.Slice(12, 4).SequenceEqual("IHDR"u8))
            return null;
        return Sized(AttachmentMediaType.Png, BinaryPrimitives.ReadUInt32BigEndian(content[16..]), BinaryPrimitives.ReadUInt32BigEndian(content[20..]));
    }

    /// <summary>
    /// The start of image, then the segments one after the other up to the first frame header (SOF0 to SOF15, but the
    /// tables DHT, JPG and DAC that share their range): precision on one byte, then height and width on two bytes each.
    /// </summary>
    private static ImageHeader? Jpeg(ReadOnlySpan<byte> content)
    {
        if (content.Length < 4 || content[0] != 0xFF || content[1] != 0xD8 || content[2] != 0xFF)
            return null;
        var at = 2;
        for (var segment = 0; segment < MaxSegments; segment++)
        {
            // A marker is 0xFF then its code; 0xFF may be repeated as padding before the code.
            if (at >= content.Length || content[at] != 0xFF)
                return null;
            while (at < content.Length && content[at] == 0xFF)
                at++;
            if (at >= content.Length)
                return null;
            var marker = content[at++];
            if (marker is 0xD8 or 0x01 or (>= 0xD0 and <= 0xD7))
                continue;
            if (marker is 0xD9 or 0xDA || at + 2 > content.Length)
                return null;
            var length = BinaryPrimitives.ReadUInt16BigEndian(content[at..]);
            if (length < 2)
                return null;
            if (marker is >= 0xC0 and <= 0xCF and not (0xC4 or 0xC8 or 0xCC))
            {
                if (length < 7 || at + 7 > content.Length)
                    return null;
                return Sized(AttachmentMediaType.Jpeg, BinaryPrimitives.ReadUInt16BigEndian(content[(at + 5)..]), BinaryPrimitives.ReadUInt16BigEndian(content[(at + 3)..]));
            }
            at += length;
        }
        return null;
    }

    /// <summary>
    /// The container RIFF of type WEBP, then its first chunk: VP8 (lossy, the size on fourteen bits each after its start
    /// code), VP8L (lossless, the size less one on fourteen bits each after its signature) or VP8X (extended, the size of
    /// the canvas less one on three bytes each).
    /// </summary>
    private static ImageHeader? Webp(ReadOnlySpan<byte> content)
    {
        // The header of a lossless image ends at its 25th byte: a valid one of 1 x 1 is shorter than 30 bytes.
        if (content.Length < 25 || !content.StartsWith("RIFF"u8) || !content.Slice(8, 4).SequenceEqual("WEBP"u8))
            return null;
        var chunk = content.Slice(12, 4);
        // The size its first chunk announces holds the bytes read here (RFC 9649, 2.5 to 2.7), so that none is read in the next one.
        var chunkSize = BinaryPrimitives.ReadUInt32LittleEndian(content[16..]);
        if (chunk.SequenceEqual("VP8 "u8))
        {
            // A key frame only (RFC 6386, 9.1): the bit 0 of its first byte is 0, then its start code.
            if (chunkSize < 10 || content.Length < 30 || (content[20] & 1) != 0 || content[23] != 0x9D || content[24] != 0x01 || content[25] != 0x2A)
                return null;
            return Sized(AttachmentMediaType.Webp, (uint)(BinaryPrimitives.ReadUInt16LittleEndian(content[26..]) & 0x3FFF),
                (uint)(BinaryPrimitives.ReadUInt16LittleEndian(content[28..]) & 0x3FFF));
        }
        if (chunk.SequenceEqual("VP8L"u8))
        {
            if (chunkSize < 5 || content[20] != 0x2F)
                return null;
            var bits = BinaryPrimitives.ReadUInt32LittleEndian(content[21..]);
            return Sized(AttachmentMediaType.Webp, (bits & 0x3FFF) + 1, ((bits >> 14) & 0x3FFF) + 1);
        }
        if (chunk.SequenceEqual("VP8X"u8))
        {
            if (chunkSize != 10 || content.Length < 30)
                return null;
            var width = (uint)(content[24] | (content[25] << 8) | (content[26] << 16)) + 1;
            var height = (uint)(content[27] | (content[28] << 8) | (content[29] << 16)) + 1;
            return Sized(AttachmentMediaType.Webp, width, height);
        }
        return null;
    }

    /// <summary>No header for a width or a height of zero, which the three formats can write and none admits.</summary>
    private static ImageHeader? Sized(AttachmentMediaType type, uint width, uint height) =>
        width is 0 or > int.MaxValue || height is 0 or > int.MaxValue ? null : new ImageHeader(type, (int)width, (int)height);
}
