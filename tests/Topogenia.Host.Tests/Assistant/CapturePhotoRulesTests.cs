// CapturePhotoRulesTests.cs
// What the host holds of a photo of the capture of a whiteboard, on pictures written in the test: the dimensions read in the header of a JPEG, a PNG and the three writings of a WebP, their bounds, a header that does not say them refused, the thumbnail of a segment EXIF never taken for the photo, each part a picture needs admitted one by one and any other refused (the carriers of metadata, the second picture of a device, a date, a part unknown), a picture as a canvas writes it accepted (3.6, lot 13).

using Topogenia.Application.Assistant;
using Topogenia.Domain.Errors;
using Topogenia.Host.Tests.Infrastructure;

namespace Topogenia.Host.Tests.Assistant;

public sealed class CapturePhotoRulesTests
{
    private const string Jpeg = "image/jpeg";
    private const string Png = "image/png";
    private const string Webp = "image/webp";

    /// <summary>The code of the refusal of a photo, or null when it is accepted.</summary>
    private static string? Refusal(string mediaType, byte[] content)
    {
        try
        {
            CapturePhotoRules.Check("photo", mediaType, content);
            return null;
        }
        catch (DomainException refusal)
        {
            return refusal.Code;
        }
    }

    [Fact]
    public void A_picture_as_a_canvas_writes_it_is_accepted_in_each_format()
    {
        Assert.Null(Refusal(Jpeg, CapturePhotos.Jpeg(2048, 1536)));
        // A progressive JPEG, and one with a colour profile, which says nothing of the person.
        Assert.Null(Refusal(Jpeg, CapturePhotos.Jpeg(2048, 1536, frame: 0xC2)));
        Assert.Null(Refusal(Jpeg, CapturePhotos.Jpeg(2048, 1536, before: CapturePhotos.Profile())));
        Assert.Null(Refusal(Png, CapturePhotos.Png(2048, 1536)));
        Assert.Null(Refusal(Png, CapturePhotos.Png(2048, 1536, chunks: CapturePhotos.Chunk("iCCP", 1, 2, 3))));
        Assert.Null(Refusal(Webp, CapturePhotos.Webp(CapturePhotos.Lossy(2048, 1536))));
        Assert.Null(Refusal(Webp, CapturePhotos.Webp(CapturePhotos.Lossless(2048, 1536))));
        Assert.Null(Refusal(Webp, CapturePhotos.Webp([.. CapturePhotos.Extended(2048, 1536), .. CapturePhotos.Riff("ICCP", 1, 2, 3), .. CapturePhotos.Riff("VP8 ", 0, 0, 0)])));
    }

    [Fact]
    public void The_bounds_of_the_page_are_held_on_what_the_header_announces()
    {
        Assert.Equal((16_384, 100_000_000L), (CapturePhotoRules.SideMax, CapturePhotoRules.PixelsMax));
        // At the bounds: a side of 16 384 pixels, a hundred million pixels, the sensor of 64 megapixels of a phone.
        Assert.Null(Refusal(Jpeg, CapturePhotos.Jpeg(16_384, 100)));
        Assert.Null(Refusal(Jpeg, CapturePhotos.Jpeg(10_000, 10_000)));
        Assert.Null(Refusal(Jpeg, CapturePhotos.Jpeg(9248, 6936)));
        // One pixel past the side, one row past the pixels.
        Assert.Equal(AssistantErrors.PhotoTooLarge, Refusal(Jpeg, CapturePhotos.Jpeg(16_385, 100)));
        Assert.Equal(AssistantErrors.PhotoTooLarge, Refusal(Jpeg, CapturePhotos.Jpeg(10_000, 10_001)));
        // A file of a few bytes that announces seven thousand million pixels, in each format that can say so.
        Assert.Equal(AssistantErrors.PhotoTooLarge, Refusal(Png, CapturePhotos.Png(100_000, 70_000)));
        Assert.Equal(AssistantErrors.PhotoTooLarge, Refusal(Webp, CapturePhotos.Webp(CapturePhotos.Extended(16_000_000, 9))));
        Assert.Equal(AssistantErrors.PhotoTooLarge, Refusal(Webp, CapturePhotos.Webp(CapturePhotos.Lossless(16_384, 16_384))));
    }

    [Fact]
    public void The_thumbnail_of_a_segment_exif_is_never_taken_for_the_photo()
    {
        // The segment EXIF holds a JPEG of 160 x 120 with a frame of its own; the photo announces 30 000 x 30 000: read
        // into, the segment would say a small picture, and the photo would only be refused for its metadata.
        Assert.Equal(AssistantErrors.PhotoTooLarge, Refusal(Jpeg, CapturePhotos.Jpeg(30_000, 30_000, before: CapturePhotos.Exif())));
    }

    public static TheoryData<string, byte[]> Unreadable() => new()
    {
        // The first bytes of a JPEG and nothing else: no frame.
        { Jpeg, [0xFF, 0xD8, 0xFF, 0xE0, 0x00, 0x10, 0x4A, 0x46, 0x49, 0x46, 0x00, 0x01] },
        // Cut in its compressed data, before its end.
        { Jpeg, CapturePhotos.Jpeg(2048, 1536)[..^4] },
        // Cut in its frame.
        { Jpeg, CapturePhotos.Jpeg(2048, 1536)[..100] },
        { Jpeg, CapturePhotos.Jpeg(0, 1536) },
        { Png, CapturePhotos.Png(2048, 1536)[..20] },
        // Cut before its end.
        { Png, CapturePhotos.Png(2048, 1536)[..^12] },
        { Png, CapturePhotos.Png(0, 1536) },
        // Its first chunk is not its header.
        { Png, [0x89, .. "PNG\r\n"u8, 0x1A, 0x0A, .. CapturePhotos.Chunk("tEXt", 1, 2, 3, 4, 5, 6, 7, 8), .. CapturePhotos.Chunk("IEND")] },
        // Its first chunk says no dimensions; its container says more than the file holds.
        { Webp, CapturePhotos.Webp(CapturePhotos.Riff("ALPH", 1, 2, 3, 4, 5, 6, 7, 8, 9, 10)) },
        { Webp, CapturePhotos.Webp(CapturePhotos.Lossy(2048, 1536))[..^2] },
        // A canvas within the bounds and, further, a picture that is not: the bounds are held on the canvas alone.
        { Webp, CapturePhotos.Webp([.. CapturePhotos.Extended(2048, 1536), .. CapturePhotos.Lossy(16_000, 16_000)]) },
        { Webp, CapturePhotos.Webp([.. CapturePhotos.Extended(2048, 1536), .. CapturePhotos.Lossless(2049, 1536)]) },
        // A second frame, larger than the first.
        { Jpeg, CapturePhotos.Jpeg(2048, 1536, before: CapturePhotos.Segment(0xC0, 8, 0, 4, 0, 4, 1, 1, 0x11, 0)) },
        { "image/gif", "GIF89a"u8.ToArray() },
    };

    [Theory]
    [MemberData(nameof(Unreadable))]
    public void A_picture_whose_header_does_not_say_its_dimensions_or_that_is_cut_is_refused(string mediaType, byte[] content) =>
        Assert.Equal(AssistantErrors.UnreadableFile, Refusal(mediaType, content));

    public static TheoryData<string, string, byte[]> Admitted() => new()
    {
        // JPEG: the colour profile as a canvas writes it, and one in two pieces (the second holds no signature), how the
        // colours are written, the tables of Huffman, the restart interval.
        { "APP2 ICC_PROFILE", Jpeg, CapturePhotos.Jpeg(2048, 1536, before: CapturePhotos.Profile()) },
        { "APP2 ICC_PROFILE in two pieces", Jpeg, CapturePhotos.Jpeg(2048, 1536,
            before: [.. CapturePhotos.Profile(1, 2), .. CapturePhotos.Segment(0xE2, [.. "ICC_PROFILE\0"u8, 2, 2, 1, 2, 3])]) },
        { "APP14 Adobe", Jpeg, CapturePhotos.Jpeg(2048, 1536, before: CapturePhotos.Segment(0xEE, [.. "Adobe"u8, 0, 100, 0, 0, 0, 0, 1])) },
        { "DHT", Jpeg, CapturePhotos.Jpeg(2048, 1536, before: CapturePhotos.Segment(0xC4, 0, 1, 2, 3)) },
        { "DRI", Jpeg, CapturePhotos.Jpeg(2048, 1536, before: CapturePhotos.Segment(0xDD, 0, 8)) },
        { "progressive frame", Jpeg, CapturePhotos.Jpeg(2048, 1536, frame: 0xC2) },
        { "PLTE", Png, CapturePhotos.Png(2048, 1536, chunks: CapturePhotos.Chunk("PLTE", 1, 2, 3)) },
        { "tRNS", Png, CapturePhotos.Png(2048, 1536, chunks: CapturePhotos.Chunk("tRNS", 1)) },
        { "gAMA", Png, CapturePhotos.Png(2048, 1536, chunks: CapturePhotos.Chunk("gAMA", 0, 0, 0xB1, 0x8F)) },
        { "cHRM", Png, CapturePhotos.Png(2048, 1536, chunks: CapturePhotos.Chunk("cHRM", 1, 2, 3, 4)) },
        { "sRGB", Png, CapturePhotos.Png(2048, 1536, chunks: CapturePhotos.Chunk("sRGB", 0)) },
        { "iCCP", Png, CapturePhotos.Png(2048, 1536, chunks: CapturePhotos.Chunk("iCCP", 1, 2, 3)) },
        { "sBIT", Png, CapturePhotos.Png(2048, 1536, chunks: CapturePhotos.Chunk("sBIT", 8, 8, 8, 8)) },
        { "bKGD", Png, CapturePhotos.Png(2048, 1536, chunks: CapturePhotos.Chunk("bKGD", 0, 0)) },
        { "pHYs", Png, CapturePhotos.Png(2048, 1536, chunks: CapturePhotos.Chunk("pHYs", 0, 0, 0x0B, 0x13, 0, 0, 0x0B, 0x13, 1)) },
        { "ALPH", Webp, CapturePhotos.Webp([.. CapturePhotos.Extended(2048, 1536), .. CapturePhotos.Riff("ALPH", 1, 2), .. CapturePhotos.Riff("VP8 ", 0, 0, 0)]) },
        { "ICCP", Webp, CapturePhotos.Webp([.. CapturePhotos.Extended(2048, 1536), .. CapturePhotos.Riff("ICCP", 1, 2, 3), .. CapturePhotos.Riff("VP8L", 0x2F)]) },
    };

    [Theory]
    [MemberData(nameof(Admitted))]
    public void Each_part_a_picture_needs_to_be_drawn_is_admitted(string part, string mediaType, byte[] content)
    {
        Assert.NotNull(part);
        Assert.Null(Refusal(mediaType, content));
    }

    public static TheoryData<string, string, byte[]> Carriers() => new()
    {
        // What a list of the carriers known would let pass: the second picture of a device in the segment of the colour
        // profile, a segment of an application, a segment APP0 that is not the one of the format, a marker unknown.
        { "APP2 MPF", Jpeg, CapturePhotos.Jpeg(2048, 1536, before: CapturePhotos.Segment(0xE2, [.. "MPF\0"u8, 0x49, 0x49, 0x2A, 0])) },
        // A thumbnail in the other writing of the segment APP0: a second picture, with what it may carry.
        { "APP0 JFXX", Jpeg, CapturePhotos.Jpeg(2048, 1536, before: CapturePhotos.Segment(0xE0, [.. "JFXX\0"u8, 0x10, .. CapturePhotos.Jpeg(160, 120, before: CapturePhotos.Exif())])) },
        // The name of a colour profile on something else: no profile after it, a numbering that does not agree.
        { "APP2 ICC_PROFILE on another content", Jpeg, CapturePhotos.Jpeg(2048, 1536, before: CapturePhotos.Segment(0xE2, [.. "ICC_PROFILE\0"u8, 1, 1, .. "Atelier de Lyon, le 3 mars, salle B, notes de la reunion"u8])) },
        { "APP2 ICC_PROFILE without numbering", Jpeg, CapturePhotos.Jpeg(2048, 1536, before: CapturePhotos.Segment(0xE2, [.. "ICC_PROFILE\0"u8])) },
        { "APP2 ICC_PROFILE piece 0", Jpeg, CapturePhotos.Jpeg(2048, 1536, before: CapturePhotos.Profile(0, 1)) },
        { "APP2 ICC_PROFILE piece 3 of 2", Jpeg, CapturePhotos.Jpeg(2048, 1536, before: CapturePhotos.Profile(3, 2)) },
        { "APP2 ICC_PROFILE of no piece", Jpeg, CapturePhotos.Jpeg(2048, 1536, before: CapturePhotos.Profile(1, 0)) },
        { "APP3", Jpeg, CapturePhotos.Jpeg(2048, 1536, before: CapturePhotos.Segment(0xE3, [.. "Meta\0"u8, 1, 2])) },
        { "APP0 of another format", Jpeg, CapturePhotos.Jpeg(2048, 1536, before: CapturePhotos.Segment(0xE0, [.. "AVI1\0"u8, 1, 2])) },
        { "APP14 of another format", Jpeg, CapturePhotos.Jpeg(2048, 1536, before: CapturePhotos.Segment(0xEE, [.. "Other"u8])) },
        { "marker unknown", Jpeg, CapturePhotos.Jpeg(2048, 1536, before: CapturePhotos.Segment(0xF7, 1, 2, 3)) },
        { "second start", Jpeg, CapturePhotos.Jpeg(2048, 1536, before: [0xFF, 0xD8]) },
        { "tIME", Png, CapturePhotos.Png(2048, 1536, chunks: CapturePhotos.Chunk("tIME", 0x07, 0xEA, 12, 23, 10, 0, 0)) },
        { "private chunk", Png, CapturePhotos.Png(2048, 1536, chunks: CapturePhotos.Chunk("prVt", 1, 2, 3)) },
        { "ANIM", Webp, CapturePhotos.Webp([.. CapturePhotos.Extended(2048, 1536), .. CapturePhotos.Riff("ANIM", 0, 0, 0, 0, 0, 0), .. CapturePhotos.Riff("ANMF", 1, 2)]) },
        { "chunk unknown", Webp, CapturePhotos.Webp([.. CapturePhotos.Extended(2048, 1536), .. CapturePhotos.Riff("VP8 ", 0, 0, 0), .. CapturePhotos.Riff("UNKN", 1, 2)]) },
        { "EXIF", Jpeg, CapturePhotos.Jpeg(2048, 1536, before: CapturePhotos.Exif()) },
        { "XMP", Jpeg, CapturePhotos.Jpeg(2048, 1536, before: CapturePhotos.Xmp()) },
        { "IPTC", Jpeg, CapturePhotos.Jpeg(2048, 1536, before: CapturePhotos.Iptc()) },
        { "comment", Jpeg, CapturePhotos.Jpeg(2048, 1536, before: CapturePhotos.Comment()) },
        { "after the end", Jpeg, CapturePhotos.Jpeg(2048, 1536, after: [.. "Atelier de Lyon"u8]) },
        { "eXIf", Png, CapturePhotos.Png(2048, 1536, chunks: CapturePhotos.Chunk("eXIf", 1, 2, 3)) },
        { "tEXt", Png, CapturePhotos.Png(2048, 1536, chunks: CapturePhotos.Chunk("tEXt", 1, 2, 3)) },
        { "iTXt", Png, CapturePhotos.Png(2048, 1536, chunks: CapturePhotos.Chunk("iTXt", 1, 2, 3)) },
        { "zTXt", Png, CapturePhotos.Png(2048, 1536, chunks: CapturePhotos.Chunk("zTXt", 1, 2, 3)) },
        { "after the end", Png, CapturePhotos.Png(2048, 1536, after: [1, 2, 3]) },
        { "EXIF", Webp, CapturePhotos.Webp([.. CapturePhotos.Extended(2048, 1536), .. CapturePhotos.Riff("VP8 ", 0, 0, 0), .. CapturePhotos.Riff("EXIF", 1, 2, 3)]) },
        { "XMP", Webp, CapturePhotos.Webp([.. CapturePhotos.Extended(2048, 1536), .. CapturePhotos.Riff("VP8 ", 0, 0, 0), .. CapturePhotos.Riff("XMP ", 1, 2, 3, 4)]) },
        { "after the container", Webp, CapturePhotos.Webp(CapturePhotos.Lossy(2048, 1536), after: [1, 2]) },
    };

    [Theory]
    [MemberData(nameof(Carriers))]
    public void Each_carrier_of_metadata_and_any_part_that_is_not_admitted_is_refused(string carrier, string mediaType, byte[] content)
    {
        Assert.NotNull(carrier);
        Assert.Equal(AssistantErrors.PhotoMetadata, Refusal(mediaType, content));
    }
}
