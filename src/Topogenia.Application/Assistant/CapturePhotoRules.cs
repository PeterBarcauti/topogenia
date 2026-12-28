// CapturePhotoRules.cs
// What the host itself holds of a photo of the capture of a whiteboard before it goes to the provider, whoever calls the route: its dimensions read in its header and bounded as the page bounds them, and nothing but the parts a picture needs to be drawn, each named here: whatever else it carries (EXIF, XMP, comments, texts, a second picture, a date, a part unknown) may say the place, the date or the device, which the screen says do not leave; such a photo is refused, never rewritten (3.6, lot 13).

using System.Buffers.Binary;
using Topogenia.Application.Exchange;
using Topogenia.Domain.Errors;

namespace Topogenia.Application.Assistant;

/// <summary>The dimensions a picture announces in its header.</summary>
public readonly record struct PhotoSize(long Width, long Height);

/// <summary>
/// The rules of a photo of the capture, read on its bytes alone and without decoding it. The page brings every photo down
/// and writes it again as a JPEG that keeps none of its metadata; the host trusts none of that: a client that calls the
/// route itself gets nothing more than the page. The picture is walked whole, from its first byte to its end:
/// <list type="bullet">
/// <item>its header says its dimensions (the first frame of a JPEG, the chunk `IHDR` of a PNG, the chunk `VP8 `, `VP8L`
/// or `VP8X` of a WebP), each side at most <see cref="SideMax"/> and all at most <see cref="PixelsMax"/>, the bounds of
/// `captureImage.ts`; a header that does not say them, or says none, is IA_FICHIER_ILLISIBLE;</item>
/// <item>it is made of the parts named here and of no other (IA_PHOTO_METADONNEES otherwise): a list of what is
/// admitted, not of what is refused, so that a carrier nobody thought of does not pass. In a JPEG: the segment APP0 that
/// says `JFIF` (not `JFXX`, which may hold a thumbnail), the segment APP2 that is a piece of a colour profile, its numbering
/// and its signature read (the same segment also holds the second picture of a device, `MPF`, which is refused), the segment APP14 that says `Adobe` (how the colours are written), the tables (DQT,
/// DHT), the restart interval (DRI), the frame, the scans with their data and their restart markers, the end. In a PNG:
/// `IHDR`, `PLTE`, `IDAT`, `IEND`, `tRNS`, `gAMA`, `cHRM`, `sRGB`, `iCCP`, `sBIT`, `bKGD`, `pHYs`. In a WebP: `VP8 `,
/// `VP8L`, `VP8X`, `ALPH`, `ICCP`. Nothing follows its end;</item>
/// <item>a picture cut before its end, or whose parts do not follow one another, is IA_FICHIER_ILLISIBLE.</item>
/// </list>
/// The colour profile is admitted because a browser writes one in the picture it draws; it may name a maker of screens
/// or of devices, never a place, a date nor a person: the screen says what is taken away, not that nothing is left.
/// An image kept with a project is held to the same parts, joined to a map or brought by a package
/// (<see cref="EnsurePictureAlone"/>, task 13.22), under the bounds of the attachments instead of those of the capture.
/// </summary>
public static class CapturePhotoRules
{
    /// <summary>The longest side a photo may announce, in pixels: the bound of the page.</summary>
    public const int SideMax = 16_384;

    /// <summary>The most pixels a photo may announce: the bound of the page.</summary>
    public const long PixelsMax = 100_000_000;

    /// <summary>
    /// Checks a photo whose format was told by its first bytes (`image/jpeg`, `image/png`, `image/webp`); the refusals name
    /// the file as the request named it.
    /// </summary>
    public static void Check(string name, string mediaType, byte[] content)
    {
        var (size, metadata) = Walk(mediaType, content);
        if (size is not { Width: >= 1, Height: >= 1 } said)
            throw Refusal(AssistantErrors.UnreadableFile, ("name", name));
        if (Math.Max(said.Width, said.Height) > SideMax || said.Width * said.Height > PixelsMax)
            throw Refusal(AssistantErrors.PhotoTooLarge, ("name", name), ("side", SideMax), ("megapixels", PixelsMax / 1_000_000));
        if (metadata)
            throw Refusal(AssistantErrors.PhotoMetadata, ("name", name));
    }

    /// <summary>
    /// Refuses an image that carries anything beside its picture and its colour profile (PIECE_METADONNEES), or that
    /// cannot be walked to its end, what it carries then being unknown (IA_FICHIER_ILLISIBLE). Its dimensions are not
    /// judged here: an image joined to a map has bounds of its own, held by the core.
    /// </summary>
    public static void EnsurePictureAlone(string name, string mediaType, byte[] content)
    {
        var (size, metadata) = Walk(mediaType, content);
        if (size is not { Width: >= 1, Height: >= 1 })
            throw Refusal(AssistantErrors.UnreadableFile, ("name", name));
        if (metadata)
            throw Refusal(AttachmentErrors.Metadata, ("name", name));
    }

    /// <summary>The picture walked whole by its format: the dimensions it says, null for one that is not walked to its end, and whether it carries a part that is not admitted.</summary>
    private static (PhotoSize? Size, bool Metadata) Walk(string mediaType, byte[] content)
    {
        ArgumentNullException.ThrowIfNull(content);
        return mediaType switch
        {
            "image/jpeg" => Jpeg(content),
            "image/png" => Png(content),
            "image/webp" => Webp(content),
            _ => (null, false),
        };
    }

    /// <summary>
    /// A JPEG walked from marker to marker, each segment jumped by the length it says and never read into (the thumbnail
    /// of a segment EXIF has a frame of its own), the compressed data of each scan passed over, up to the marker of its end:
    /// the dimensions of its first frame, and whether it carries a segment that is not admitted or anything after its end. No
    /// dimensions for a file cut, without frame, with more than one frame, or without end.
    /// </summary>
    private static (PhotoSize? Size, bool Metadata) Jpeg(ReadOnlySpan<byte> bytes)
    {
        PhotoSize? size = null;
        var metadata = false;
        var at = 2;
        while (at + 1 < bytes.Length)
        {
            if (bytes[at] != 0xFF)
                return (null, metadata);
            var marker = bytes[at + 1];
            if (marker == 0xFF)
            {
                // A fill byte before a marker.
                at++;
                continue;
            }
            if (marker == 0xD9)
                return (size, metadata || at + 2 < bytes.Length);
            if (marker is 0x01 or (>= 0xD0 and <= 0xD8))
            {
                // A marker without length: a restart marker is admitted, any other (a second start among them) is not.
                metadata |= marker is 0x01 or 0xD8;
                at += 2;
                continue;
            }
            if (at + 3 >= bytes.Length)
                return (null, metadata);
            var length = BinaryPrimitives.ReadUInt16BigEndian(bytes[(at + 2)..]);
            if (length < 2 || at + 2 + length > bytes.Length)
                return (null, metadata);
            if (!AdmittedInJpeg(marker, bytes.Slice(at + 4, length - 2)))
                metadata = true;
            if (marker is >= 0xC0 and <= 0xCF and not (0xC4 or 0xC8 or 0xCC))
            {
                // One frame: a second one could announce a picture larger than the first, which alone is held to the bounds.
                if (size is not null || length < 7)
                    return (null, metadata);
                size = new PhotoSize(BinaryPrimitives.ReadUInt16BigEndian(bytes[(at + 7)..]), BinaryPrimitives.ReadUInt16BigEndian(bytes[(at + 5)..]));
            }
            at += 2 + length;
            if (marker != 0xDA)
                continue;
            // A scan without a frame before it is no picture.
            if (size is null)
                return (null, metadata);
            // The compressed data of the scan: a byte FF there is followed by 00 or by a restart marker; any other marker ends it.
            while (at + 1 < bytes.Length && !(bytes[at] == 0xFF && bytes[at + 1] is not (0x00 or (>= 0xD0 and <= 0xD7))))
                at++;
        }
        return (null, metadata);
    }

    /// <summary>
    /// The segments of a JPEG a picture needs to be drawn, each by its marker, and by its first bytes where a marker holds
    /// several things: any other segment (EXIF, XMP, IPTC, a comment, a second picture, a part of an application) is not.
    /// </summary>
    private static bool AdmittedInJpeg(byte marker, ReadOnlySpan<byte> data) => marker switch
    {
        // The segment `JFXX` is not admitted: it may hold a thumbnail, a second picture nobody reads here.
        0xE0 => data.StartsWith("JFIF\0"u8),
        0xE2 => ColourProfile(data),
        0xEE => data.StartsWith("Adobe"u8),
        // The tables of quantization and of Huffman, the restart interval, a scan.
        0xDB or 0xC4 or 0xDD or 0xDA => true,
        // A frame; C8 is reserved and CC conditions an arithmetic coding no browser reads.
        >= 0xC0 and <= 0xCF => marker is not (0xC8 or 0xCC),
        _ => false,
    };

    /// <summary>
    /// Whether a segment APP2 is a piece of a colour profile and nothing else that borrows its name: after `ICC_PROFILE`,
    /// the number of the piece and the count of the pieces, which must agree (a count that is not zero, a number from one
    /// to it); and, in the first piece, the signature `acsp` every profile holds at its byte 36.
    /// </summary>
    private static bool ColourProfile(ReadOnlySpan<byte> data)
    {
        const int Head = 14;
        const int Signature = 36;
        if (!data.StartsWith("ICC_PROFILE\0"u8) || data.Length < Head)
            return false;
        var (number, count) = (data[12], data[13]);
        if (count == 0 || number == 0 || number > count)
            return false;
        return number != 1 || (data.Length >= Head + Signature + 4 && data.Slice(Head + Signature, 4).SequenceEqual("acsp"u8));
    }

    /// <summary>Whether a type of four letters is one of those written one after the other in <paramref name="admitted"/>.</summary>
    private static bool Named(ReadOnlySpan<byte> type, ReadOnlySpan<byte> admitted)
    {
        for (var at = 0; at + 4 <= admitted.Length; at += 4)
        {
            if (type.SequenceEqual(admitted.Slice(at, 4)))
                return true;
        }
        return false;
    }

    private static ReadOnlySpan<byte> PngChunks => "IHDRPLTEIDATIENDtRNSgAMAcHRMsRGBiCCPsBITbKGDpHYs"u8;

    private static ReadOnlySpan<byte> WebpChunks => "VP8 VP8LVP8XALPHICCP"u8;

    private static ReadOnlySpan<byte> PngSignature => [0x89, 0x50, 0x4E, 0x47, 0x0D, 0x0A, 0x1A, 0x0A];

    /// <summary>
    /// A PNG walked from chunk to chunk up to `IEND`: the dimensions of its first chunk, which must be `IHDR`, and whether
    /// it carries a chunk that is not admitted or anything after its end. No dimensions for a file cut or without end.
    /// </summary>
    private static (PhotoSize? Size, bool Metadata) Png(ReadOnlySpan<byte> bytes)
    {
        if (!bytes.StartsWith(PngSignature))
            return (null, false);
        PhotoSize? size = null;
        var metadata = false;
        long at = 8;
        while (at + 12 <= bytes.Length)
        {
            var start = (int)at;
            long length = BinaryPrimitives.ReadUInt32BigEndian(bytes[start..]);
            var type = bytes.Slice(start + 4, 4);
            // The length, the type, the data and the checksum.
            var next = at + 12 + length;
            if (next > bytes.Length)
                return (null, metadata);
            if (at == 8)
            {
                if (!type.SequenceEqual("IHDR"u8) || length < 8)
                    return (null, metadata);
                size = new PhotoSize(BinaryPrimitives.ReadUInt32BigEndian(bytes[(start + 8)..]), BinaryPrimitives.ReadUInt32BigEndian(bytes[(start + 12)..]));
            }
            if (!Named(type, PngChunks))
                metadata = true;
            if (type.SequenceEqual("IEND"u8))
                return (size, metadata || next < bytes.Length);
            at = next;
        }
        return (null, metadata);
    }

    /// <summary>
    /// A WebP walked from chunk to chunk within the length its container says: the dimensions of its first chunk (lossy,
    /// lossless or extended), and whether it carries a chunk that is not admitted or anything after its container. No dimensions
    /// for a file cut, whose first chunk is none of the three, or that holds a picture larger than its canvas.
    /// </summary>
    private static (PhotoSize? Size, bool Metadata) Webp(ReadOnlySpan<byte> bytes)
    {
        if (bytes.Length < 20 || !bytes.StartsWith("RIFF"u8) || !bytes.Slice(8, 4).SequenceEqual("WEBP"u8))
            return (null, false);
        // The container says the length of what follows its first eight bytes.
        var end = 8 + (long)BinaryPrimitives.ReadUInt32LittleEndian(bytes[4..]);
        if (end > bytes.Length)
            return (null, false);
        PhotoSize? size = null;
        var metadata = end < bytes.Length;
        long at = 12;
        while (at + 8 <= end)
        {
            var start = (int)at;
            var type = bytes.Slice(start, 4);
            long length = BinaryPrimitives.ReadUInt32LittleEndian(bytes[(start + 4)..]);
            // A chunk of odd length is followed by one byte of padding.
            var next = at + 8 + length + (length & 1);
            if (at + 8 + length > end)
                return (null, metadata);
            if (at == 12)
            {
                size = FirstOfWebp(type, bytes.Slice(start + 8, (int)length));
                if (size is null)
                    return (null, metadata);
            }
            else if (FirstOfWebp(type, bytes.Slice(start + 8, (int)length)) is { } frame && size is { } canvas && (frame.Width > canvas.Width || frame.Height > canvas.Height))
            {
                // A picture larger than the canvas the first chunk announces, which alone is held to the bounds.
                return (null, metadata);
            }
            if (!Named(type, WebpChunks))
                metadata = true;
            at = next;
        }
        return (size, metadata);
    }

    /// <summary>The canvas of a WebP by its first chunk, in its three writings; null for any other chunk or one too short.</summary>
    private static PhotoSize? FirstOfWebp(ReadOnlySpan<byte> type, ReadOnlySpan<byte> data)
    {
        if (type.SequenceEqual("VP8 "u8) && data.Length >= 10)
            return new PhotoSize(BinaryPrimitives.ReadUInt16LittleEndian(data[6..]) & 0x3FFF, BinaryPrimitives.ReadUInt16LittleEndian(data[8..]) & 0x3FFF);
        if (type.SequenceEqual("VP8L"u8) && data.Length >= 5)
        {
            // After the byte of signature, fourteen bits for each dimension less one.
            var bits = BinaryPrimitives.ReadUInt32LittleEndian(data[1..]);
            return new PhotoSize(1 + (bits & 0x3FFF), 1 + ((bits >> 14) & 0x3FFF));
        }
        if (type.SequenceEqual("VP8X"u8) && data.Length >= 10)
            return new PhotoSize(1 + Int24(data[4..]), 1 + Int24(data[7..]));
        return null;
    }

    private static int Int24(ReadOnlySpan<byte> bytes) => bytes[0] | (bytes[1] << 8) | (bytes[2] << 16);

    private static DomainException Refusal(string code, params (string Key, object? Value)[] values) =>
        new(code, RefusalKind.Invalid, values.ToDictionary(value => value.Key, value => value.Value));
}
