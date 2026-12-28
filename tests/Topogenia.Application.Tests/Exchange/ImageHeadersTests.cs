// ImageHeadersTests.cs
// The header of an image read on its first bytes (lot 13, format 2.6): the three kinds of WebP with the size their first chunk announces, a lossless one shorter than 30 bytes, no header for a width or a height of zero.

using System.Buffers.Binary;
using Topogenia.Application.Exchange;
using Topogenia.Domain.Values;

namespace Topogenia.Application.Tests.Exchange;

public sealed class ImageHeadersTests
{
    private static byte[] Riff(string chunk, uint chunkSize, byte[] payload, int padding = 0)
    {
        var bytes = new byte[20 + payload.Length + padding];
        "RIFF"u8.CopyTo(bytes);
        BinaryPrimitives.WriteUInt32LittleEndian(bytes.AsSpan(4), (uint)(bytes.Length - 8));
        "WEBP"u8.CopyTo(bytes.AsSpan(8));
        System.Text.Encoding.ASCII.GetBytes(chunk).CopyTo(bytes.AsSpan(12));
        BinaryPrimitives.WriteUInt32LittleEndian(bytes.AsSpan(16), chunkSize);
        payload.CopyTo(bytes.AsSpan(20));
        return bytes;
    }

    /// <summary>A lossless image: the signature, then 14 bits of width less one and 14 bits of height less one.</summary>
    private static byte[] Lossless(int width, int height, int entropy = 2, byte signature = 0x2F, uint? chunkSize = null)
    {
        var payload = new byte[5 + entropy];
        payload[0] = signature;
        BinaryPrimitives.WriteUInt32LittleEndian(payload.AsSpan(1), (uint)(width - 1) | ((uint)(height - 1) << 14));
        return Riff("VP8L", chunkSize ?? (uint)payload.Length, payload);
    }

    /// <summary>A lossy image: the three bytes of the frame (bit 0 at 0 for a key frame), its start code, the width and the height.</summary>
    private static byte[] Lossy(int width, int height, byte frame = 0x00, uint chunkSize = 10)
    {
        byte[] payload = [frame, 0x00, 0x00, 0x9D, 0x01, 0x2A, 0, 0, 0, 0];
        BinaryPrimitives.WriteUInt16LittleEndian(payload.AsSpan(6), (ushort)width);
        BinaryPrimitives.WriteUInt16LittleEndian(payload.AsSpan(8), (ushort)height);
        return Riff("VP8 ", chunkSize, payload);
    }

    /// <summary>An extended image: four bytes of flags, then the width and the height less one on 24 bits each.</summary>
    private static byte[] Extended(int width, int height, uint chunkSize = 10)
    {
        var payload = new byte[10];
        payload[4] = (byte)(width - 1);
        payload[5] = (byte)((width - 1) >> 8);
        payload[6] = (byte)((width - 1) >> 16);
        payload[7] = (byte)(height - 1);
        payload[8] = (byte)((height - 1) >> 8);
        payload[9] = (byte)((height - 1) >> 16);
        return Riff("VP8X", chunkSize, payload);
    }

    private static byte[] Png(uint width, uint height)
    {
        var bytes = new byte[64];
        ReadOnlySpan<byte> signature = [0x89, 0x50, 0x4E, 0x47, 0x0D, 0x0A, 0x1A, 0x0A];
        signature.CopyTo(bytes);
        BinaryPrimitives.WriteUInt32BigEndian(bytes.AsSpan(8), 13);
        "IHDR"u8.CopyTo(bytes.AsSpan(12));
        BinaryPrimitives.WriteUInt32BigEndian(bytes.AsSpan(16), width);
        BinaryPrimitives.WriteUInt32BigEndian(bytes.AsSpan(20), height);
        return bytes;
    }

    [Fact]
    public void The_three_kinds_of_webp_give_their_type_and_their_size()
    {
        Assert.Equal(new ImageHeader(AttachmentMediaType.Webp, 640, 480), ImageHeaders.Read(Lossy(640, 480)));
        Assert.Equal(new ImageHeader(AttachmentMediaType.Webp, 640, 480), ImageHeaders.Read(Lossless(640, 480)));
        Assert.Equal(new ImageHeader(AttachmentMediaType.Webp, 16_384, 1), ImageHeaders.Read(Lossless(16_384, 1)));
        Assert.Equal(new ImageHeader(AttachmentMediaType.Webp, 70_000, 3), ImageHeaders.Read(Extended(70_000, 3)));
    }

    /// <summary>Constat M2 of the review: a lossless image of one pixel is 27 to 29 bytes long, its header ends at the 25th.</summary>
    [Theory]
    [InlineData(0, 25)]
    [InlineData(2, 27)]
    [InlineData(4, 29)]
    public void A_lossless_webp_shorter_than_30_bytes_is_read(int entropy, int length)
    {
        var image = Lossless(1, 1, entropy);

        Assert.Equal(length, image.Length);
        Assert.Equal(new ImageHeader(AttachmentMediaType.Webp, 1, 1), ImageHeaders.Read(image));
        Assert.Null(ImageHeaders.Read(image.AsSpan(0, 24)));
    }

    [Fact]
    public void A_webp_whose_first_chunk_does_not_hold_its_header_or_is_no_key_frame_has_no_header()
    {
        Assert.Null(ImageHeaders.Read(Extended(640, 480, chunkSize: 2)));
        Assert.Null(ImageHeaders.Read(Extended(640, 480, chunkSize: 11)));
        Assert.Null(ImageHeaders.Read(Lossy(640, 480, chunkSize: 9)));
        Assert.Null(ImageHeaders.Read(Lossy(640, 480, frame: 0x01)));
        Assert.Null(ImageHeaders.Read(Lossless(640, 480, chunkSize: 4)));
        Assert.Null(ImageHeaders.Read(Lossless(640, 480, signature: 0x2E)));
        Assert.Null(ImageHeaders.Read(Riff("ALPH", 10, new byte[10])));
        Assert.Null(ImageHeaders.Read(Lossy(640, 480).AsSpan(0, 29)));
    }

    [Fact]
    public void A_width_or_a_height_of_zero_gives_no_header()
    {
        Assert.Equal(new ImageHeader(AttachmentMediaType.Png, 1, 1), ImageHeaders.Read(Png(1, 1)));
        Assert.Null(ImageHeaders.Read(Png(0, 480)));
        Assert.Null(ImageHeaders.Read(Png(640, 0)));
        Assert.Null(ImageHeaders.Read(Png(0, 0)));
        Assert.Null(ImageHeaders.Read(Lossy(0, 480)));
        Assert.Null(ImageHeaders.Read(Lossy(640, 0)));
    }
}
