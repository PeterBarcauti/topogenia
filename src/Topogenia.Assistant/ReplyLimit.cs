// ReplyLimit.cs
// Byte-level bounds enforced on the raw HTTP response stream before decoding across Anthropic and AWS Bedrock: ReplyBytesMax (8 192 000 bytes) on 2xx and ErrorBytesMax (65 536 bytes) on 3xx, 4xx and 5xx (P1-HOST-01).

using System.Runtime.CompilerServices;
using Amazon.Runtime;
using Topogenia.Application.Assistant;
using Topogenia.Application.Ports;

namespace Topogenia.Assistant;

/// <summary>
/// Bounds the bytes read from an HTTP reply stream before any SDK decodes SSE lines or JSON into memory: successful (2xx)
/// replies stop at <see cref="OpenAiCompatibleConnector.ReplyBytesMax"/> (8 192 000 bytes), and non-2xx error replies
/// (3xx, 4xx, 5xx) stop at <see cref="OpenAiCompatibleConnector.ErrorBytesMax"/> (65 536 bytes). At most one byte past the
/// applicable bound is ever read from the transport; exceeding it closes the stream at once, stops Bedrock retries, and
/// maps to <see cref="AssistantFailures.InvalidReply"/>.
/// </summary>
internal static class ReplyLimit
{
    public static string Detail => DetailOf(OpenAiCompatibleConnector.ReplyBytesMax);

    public static string ErrorDetail => DetailOf(OpenAiCompatibleConnector.ErrorBytesMax);

    public static string DetailOf(int maxBytes) => $"The reply is longer than {maxBytes} bytes: it was not read further.";

    public static string DetailOf(Exception failure) => FindExceeded(failure)?.Message ?? Detail;

    public static bool IsExceeded(Exception failure) => FindExceeded(failure) is not null;

    private static ReplyTooLongException? FindExceeded(Exception? failure)
    {
        for (var current = failure; current is not null; current = current.InnerException)
        {
            if (current is ReplyTooLongException found)
                return found;
            if (current is AggregateException aggregate)
            {
                foreach (var inner in aggregate.InnerExceptions)
                {
                    if (FindExceeded(inner) is { } nested)
                        return nested;
                }
            }
        }
        return null;
    }

    /// <summary>
    /// An HTTP client whose reply stream stops at <paramref name="maxBytes"/> bytes on 2xx and at
    /// <paramref name="errorMaxBytes"/> bytes on 3xx, 4xx and 5xx before decoding. Without a supplied client, builds the
    /// connector's own <see cref="SocketsHttpHandler"/> (<see cref="OpenAiCompatibleConnector.HandlerOf"/>): the default
    /// HTTP client of the SDK of Anthropic follows redirections, which would send the request, the project and the API key
    /// wherever a redirection points.
    /// </summary>
    public static HttpClient Create(AssistantConnector kind, HttpClient? supplied, int maxBytes = OpenAiCompatibleConnector.ReplyBytesMax,
        int errorMaxBytes = OpenAiCompatibleConnector.ErrorBytesMax) =>
        supplied is null
            ? new HttpClient(new DirectBoundedHandler(OpenAiCompatibleConnector.HandlerOf(kind), maxBytes, errorMaxBytes)) { Timeout = Timeout.InfiniteTimeSpan }
            : new HttpClient(new ForwardingBoundedHandler(supplied, maxBytes, errorMaxBytes)) { Timeout = Timeout.InfiniteTimeSpan };

    /// <summary>
    /// An AWS Bedrock HTTP client factory whose reply stream stops at <paramref name="maxBytes"/> bytes on 2xx and at
    /// <paramref name="errorMaxBytes"/> bytes on 3xx, 4xx and 5xx before unmarshalling, sharing one per-call retry stop
    /// flag across the clients the SDK opens for its retry attempts.
    /// </summary>
    public static HttpClientFactory BedrockFactory(HttpClientFactory? supplied, int maxBytes = OpenAiCompatibleConnector.ReplyBytesMax,
        int errorMaxBytes = OpenAiCompatibleConnector.ErrorBytesMax) =>
        new BoundedBedrockFactory(supplied, maxBytes, errorMaxBytes);

    private static int LimitOf(HttpResponseMessage response, int maxBytes, int errorMaxBytes) =>
        response.IsSuccessStatusCode ? maxBytes : Math.Min(maxBytes, errorMaxBytes);

    private static async Task<HttpResponseMessage> BoundAsync(HttpResponseMessage response, int limit, Action? markExceeded,
        CancellationToken cancellationToken)
    {
        if (response.Content is not { } original)
            return response;
        var stream = await original.ReadAsStreamAsync(cancellationToken);
        var wrapped = new StreamContent(new BoundedReplyStream(stream, original, limit, markExceeded));
        foreach (var header in original.Headers)
            wrapped.Headers.TryAddWithoutValidation(header.Key, header.Value);
        response.Content = wrapped;
        return response;
    }

    private sealed class ReplyTooLongException(int maxBytes) : Exception(DetailOf(maxBytes));

    private sealed class DirectBoundedHandler(HttpMessageHandler inner, int maxBytes, int errorMaxBytes, StrongBox<int>? sharedExceeded = null) : DelegatingHandler(inner)
    {
        protected override async Task<HttpResponseMessage> SendAsync(HttpRequestMessage request, CancellationToken cancellationToken)
        {
            if (sharedExceeded is not null && Volatile.Read(ref sharedExceeded.Value) is > 0 and var recorded)
                throw new ReplyTooLongException(recorded);
            var response = await base.SendAsync(request, cancellationToken);
            var limit = LimitOf(response, maxBytes, errorMaxBytes);
            return await BoundAsync(response, limit,
                sharedExceeded is null ? null : () => Interlocked.Exchange(ref sharedExceeded.Value, limit), cancellationToken);
        }
    }

    private sealed class ForwardingBoundedHandler(HttpClient inner, int maxBytes, int errorMaxBytes, bool disposeInner = false,
        StrongBox<int>? sharedExceeded = null) : HttpMessageHandler
    {
        protected override async Task<HttpResponseMessage> SendAsync(HttpRequestMessage request, CancellationToken cancellationToken)
        {
            if (sharedExceeded is not null && Volatile.Read(ref sharedExceeded.Value) is > 0 and var recorded)
                throw new ReplyTooLongException(recorded);
            using var forwarded = await CloneAsync(request, cancellationToken);
            var response = await inner.SendAsync(forwarded, HttpCompletionOption.ResponseHeadersRead, cancellationToken);
            var limit = LimitOf(response, maxBytes, errorMaxBytes);
            return await BoundAsync(response, limit,
                sharedExceeded is null ? null : () => Interlocked.Exchange(ref sharedExceeded.Value, limit), cancellationToken);
        }

        protected override void Dispose(bool disposing)
        {
            if (disposing && disposeInner)
                inner.Dispose();
            base.Dispose(disposing);
        }

        private static async Task<HttpRequestMessage> CloneAsync(HttpRequestMessage source, CancellationToken cancellationToken)
        {
            var copy = new HttpRequestMessage(source.Method, source.RequestUri) { Version = source.Version, VersionPolicy = source.VersionPolicy };
            foreach (var header in source.Headers)
                copy.Headers.TryAddWithoutValidation(header.Key, header.Value);
            if (source.Content is not null)
            {
                var bytes = await source.Content.ReadAsByteArrayAsync(cancellationToken);
                var content = new ByteArrayContent(bytes);
                foreach (var header in source.Content.Headers)
                    content.Headers.TryAddWithoutValidation(header.Key, header.Value);
                copy.Content = content;
            }
            return copy;
        }
    }

    private sealed class BoundedBedrockFactory(HttpClientFactory? supplied, int maxBytes, int errorMaxBytes) : HttpClientFactory
    {
        private readonly StrongBox<int> exceeded = new(0);

        public override HttpClient CreateHttpClient(IClientConfig clientConfig)
        {
            var timeout = clientConfig.Timeout ?? Timeout.InfiniteTimeSpan;
            if (supplied is null)
                return new HttpClient(new DirectBoundedHandler(OpenAiCompatibleConnector.HandlerOf(AssistantConnector.Bedrock), maxBytes, errorMaxBytes, exceeded)) { Timeout = timeout };
            var inner = supplied.CreateHttpClient(clientConfig);
            return new HttpClient(new ForwardingBoundedHandler(inner, maxBytes, errorMaxBytes, supplied.DisposeHttpClientsAfterUse(clientConfig), exceeded)) { Timeout = timeout };
        }

        public override bool UseSDKHttpClientCaching(IClientConfig clientConfig) => false;

        public override bool DisposeHttpClientsAfterUse(IClientConfig clientConfig) => true;
    }

    private sealed class BoundedReplyStream(Stream inner, HttpContent original, int maxBytes, Action? markExceeded) : Stream
    {
        private long total;

        public override bool CanRead => true;
        public override bool CanSeek => false;
        public override bool CanWrite => false;
        public override long Length => throw new NotSupportedException();
        public override long Position { get => total; set => throw new NotSupportedException(); }

        public override int Read(byte[] buffer, int offset, int count) => Read(buffer.AsSpan(offset, count));

        public override int Read(Span<byte> buffer)
        {
            if (buffer.Length == 0)
                return 0;
            var limit = (int)Math.Min(buffer.Length, maxBytes - total + 1);
            var got = inner.Read(buffer[..limit]);
            Account(got);
            return got;
        }

        public override Task<int> ReadAsync(byte[] buffer, int offset, int count, CancellationToken cancellationToken) =>
            ReadAsync(buffer.AsMemory(offset, count), cancellationToken).AsTask();

        public override async ValueTask<int> ReadAsync(Memory<byte> buffer, CancellationToken cancellationToken = default)
        {
            if (buffer.Length == 0)
                return 0;
            var limit = (int)Math.Min(buffer.Length, maxBytes - total + 1);
            var got = await inner.ReadAsync(buffer[..limit], cancellationToken);
            Account(got);
            return got;
        }

        public override void Flush() { }
        public override long Seek(long offset, SeekOrigin origin) => throw new NotSupportedException();
        public override void SetLength(long value) => throw new NotSupportedException();
        public override void Write(byte[] buffer, int offset, int count) => throw new NotSupportedException();

        protected override void Dispose(bool disposing)
        {
            if (disposing)
            {
                inner.Dispose();
                original.Dispose();
            }
            base.Dispose(disposing);
        }

        private void Account(int got)
        {
            total += got;
            if (total <= maxBytes)
                return;
            markExceeded?.Invoke();
            inner.Dispose();
            original.Dispose();
            throw new ReplyTooLongException(maxBytes);
        }
    }
}
