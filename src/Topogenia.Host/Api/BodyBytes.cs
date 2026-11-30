// BodyBytes.cs
// The body of a request read whole as raw bytes, once the limit of its route has refused a longer one: a file received as it was sent, never decoded as text.

namespace Topogenia.Host.Api;

/// <summary>
/// Reads the body of a request as its bytes: the limit of the route has already refused a longer body
/// (`BodySizeLimit`), before anything read it. A body of an announced length up to the limit given is read into a
/// buffer of that length, never copied; a body sent in chunks, without length, grows in a buffer as it comes. A body
/// shorter than its length is kept as it came, and judged by whoever reads it.
/// </summary>
public static class BodyBytes
{
    public static async Task<byte[]> ReadAsync(HttpRequest request, long limit, CancellationToken cancellationToken)
    {
        ArgumentNullException.ThrowIfNull(request);
        if (request.ContentLength is { } length && length <= limit)
        {
            var content = new byte[length];
            var read = await request.Body.ReadAtLeastAsync(content, content.Length, throwOnEndOfStream: false, cancellationToken);
            return read == content.Length ? content : content[..read];
        }
        using var buffer = new MemoryStream();
        await request.Body.CopyToAsync(buffer, cancellationToken);
        return buffer.ToArray();
    }
}
