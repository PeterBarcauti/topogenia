// AnthropicConnectorTests.cs
// The connector of the API of Anthropic on an HTTP client of the tests: the request it sends, the reply it reads, each failure of the provider turned into its code; no request leaves the machine (spec 3.0 sections 4, 8).

using System.Net;
using System.Text;
using System.Text.Json;
using Topogenia.Application.Assistant;
using Topogenia.Application.Ports;
using Topogenia.Assistant;

namespace Topogenia.Host.Tests.Assistant;

public sealed class AnthropicConnectorTests
{
    private const string Key = "sk-ant-test-0123";

    private static CancellationToken Token => TestContext.Current.CancellationToken;

    private const string Reply = """
        {"id":"msg_test","type":"message","role":"assistant","model":"claude-opus-5-5","content":[{"type":"text","text":"OK"}],
         "stop_reason":"end_turn","stop_sequence":null,"usage":{"input_tokens":12,"output_tokens":4}}
        """;

    /// <summary>A handler that answers each request with the status and the body given, and keeps the requests.</summary>
    private sealed class Answering(HttpStatusCode status, string body) : HttpMessageHandler
    {
        public List<(HttpRequestMessage Request, string Body)> Requests { get; } = [];

        protected override async Task<HttpResponseMessage> SendAsync(HttpRequestMessage request, CancellationToken cancellationToken)
        {
            Requests.Add((request, request.Content is null ? "" : await request.Content.ReadAsStringAsync(cancellationToken)));
            return new HttpResponseMessage(status) { Content = new StringContent(body, Encoding.UTF8, "application/json") };
        }
    }

    private sealed class Unreachable : HttpMessageHandler
    {
        protected override Task<HttpResponseMessage> SendAsync(HttpRequestMessage request, CancellationToken cancellationToken) =>
            throw new HttpRequestException("No such host is known.");
    }

    private static AssistantConnection Connection(string? model = null) =>
        new(AssistantSettings.Default with { Connector = AssistantConnector.Anthropic, Model = model ?? "claude-opus-5-5" }, Key);

    private static Task<AssistantTestOutcome> TestAsync(HttpMessageHandler handler, string? model = null) =>
        new AnthropicConnector(new HttpClient(handler)).TestAsync(Connection(model), Token);

    [Fact]
    public async Task A_test_sends_one_short_question_with_the_key_at_a_low_effort_and_reads_the_model_and_the_tokens()
    {
        var handler = new Answering(HttpStatusCode.OK, Reply);
        var outcome = await TestAsync(handler);
        Assert.Equal((true, "claude-opus-5-5", 12, 4, (string?)null), (outcome.Succeeded, outcome.Model, outcome.InputTokens, outcome.OutputTokens, outcome.Failure));
        var (request, body) = Assert.Single(handler.Requests);
        // The SDK sends the key of the API as a bearer token (its documentation of `ApiKey`).
        Assert.Equal(("/v1/messages", "Bearer", Key), (request.RequestUri!.AbsolutePath, request.Headers.Authorization?.Scheme, request.Headers.Authorization?.Parameter));
        using var sent = JsonDocument.Parse(body);
        Assert.Equal(("claude-opus-5-5", 1024, "low"), (sent.RootElement.GetProperty("model").GetString(), sent.RootElement.GetProperty("max_tokens").GetInt32(),
            sent.RootElement.GetProperty("output_config").GetProperty("effort").GetString()));
    }

    [Theory]
    [InlineData(HttpStatusCode.Unauthorized, """{"type":"error","error":{"type":"authentication_error","message":"invalid x-api-key"}}""", AssistantFailures.Refused)]
    [InlineData(HttpStatusCode.Forbidden, """{"type":"error","error":{"type":"permission_error","message":"not allowed"}}""", AssistantFailures.Refused)]
    [InlineData(HttpStatusCode.NotFound, """{"type":"error","error":{"type":"not_found_error","message":"model: claude-unknown"}}""", AssistantFailures.ModelUnknown)]
    [InlineData(HttpStatusCode.TooManyRequests, """{"type":"error","error":{"type":"rate_limit_error","message":"slow down"}}""", AssistantFailures.Limited)]
    [InlineData(HttpStatusCode.BadRequest, """{"type":"error","error":{"type":"invalid_request_error","message":"Your credit balance is too low"}}""", AssistantFailures.Limited)]
    [InlineData(HttpStatusCode.BadRequest, """{"type":"error","error":{"type":"invalid_request_error","message":"max_tokens: 128000 > 64000, which is the maximum allowed number of output tokens for claude-opus-5-5"}}""", ProviderFailures.CeilingRefused)]
    [InlineData(HttpStatusCode.BadRequest, """{"type":"error","error":{"type":"invalid_request_error","message":"thinking: this model does not support it"}}""", AssistantFailures.Other)]
    public async Task A_refusal_of_the_provider_is_an_outcome_with_its_code_and_its_message_after_one_request_only(HttpStatusCode status, string body, string failure)
    {
        var handler = new Answering(status, body);
        var outcome = await TestAsync(handler);
        Assert.Equal((false, failure), (outcome.Succeeded, outcome.Failure));
        // The test of a connection says the first failure: the SDK makes no new attempt, even on a limit.
        Assert.Single(handler.Requests);
        Assert.DoesNotContain(Key, outcome.Detail ?? "", StringComparison.Ordinal);
    }

    [Fact]
    public async Task The_message_of_a_refused_key_is_relayed_without_the_key_it_repeats()
    {
        var outcome = await TestAsync(new Answering(HttpStatusCode.Unauthorized,
            """{"type":"error","error":{"type":"authentication_error","message":"invalid x-api-key (""" + Key + """)"}}"""));
        Assert.Equal((false, AssistantFailures.Refused), (outcome.Succeeded, outcome.Failure));
        Assert.Contains("invalid x-api-key", outcome.Detail, StringComparison.Ordinal);
        Assert.DoesNotContain(Key, outcome.Detail, StringComparison.Ordinal);
    }

    [Theory]
    [InlineData(HttpStatusCode.MovedPermanently)]
    [InlineData(HttpStatusCode.Found)]
    [InlineData(HttpStatusCode.TemporaryRedirect)]
    [InlineData(HttpStatusCode.PermanentRedirect)]
    public async Task A_redirection_is_said_as_a_provider_that_was_not_reached_with_its_status_after_one_request(HttpStatusCode status)
    {
        var handler = new Answering(status, "");
        var outcome = await TestAsync(handler);
        Assert.Equal((false, AssistantFailures.Unreachable), (outcome.Succeeded, outcome.Failure));
        Assert.Contains(((int)status).ToString(System.Globalization.CultureInfo.InvariantCulture), outcome.Detail, StringComparison.Ordinal);
        Assert.Single(handler.Requests);
    }

    [Fact]
    public async Task A_provider_that_cannot_be_reached_is_said_unreachable()
    {
        var outcome = await TestAsync(new Unreachable());
        Assert.Equal((false, AssistantFailures.Unreachable), (outcome.Succeeded, outcome.Failure));
    }

    private sealed class SilentProgress : IProgress<AssistantProgress>
    {
        public void Report(AssistantProgress value)
        {
        }
    }

    /// <summary>An SSE stream of Anthropic text deltas generated on demand, counting every byte read from the wire.</summary>
    private sealed class ChunkedAnthropicStream(int chunkCount, string chunkText) : Stream
    {
        private static readonly byte[] Head = Encoding.UTF8.GetBytes(
            "event: message_start\ndata: {\"type\":\"message_start\",\"message\":{\"id\":\"msg_1\",\"type\":\"message\",\"role\":\"assistant\",\"model\":\"claude-opus-5-5\",\"content\":[],\"stop_reason\":null,\"stop_sequence\":null,\"usage\":{\"input_tokens\":10,\"output_tokens\":1}}}\n\n"
            + "event: content_block_start\ndata: {\"type\":\"content_block_start\",\"index\":0,\"content_block\":{\"type\":\"text\",\"text\":\"\"}}\n\n");
        private static readonly byte[] Tail = Encoding.UTF8.GetBytes(
            "event: content_block_stop\ndata: {\"type\":\"content_block_stop\",\"index\":0}\n\n"
            + "event: message_delta\ndata: {\"type\":\"message_delta\",\"delta\":{\"stop_reason\":\"end_turn\",\"stop_sequence\":null},\"usage\":{\"output_tokens\":42}}\n\n"
            + "event: message_stop\ndata: {\"type\":\"message_stop\"}\n\n");
        private readonly byte[] chunkEvent = Encoding.UTF8.GetBytes(
            "event: content_block_delta\ndata: {\"type\":\"content_block_delta\",\"index\":0,\"delta\":{\"type\":\"text_delta\",\"text\":\""
            + chunkText + "\"}}\n\n");

        private int stage = -1;
        private int offset;

        public long BytesServed { get; private set; }

        public static int FixedBytes => Head.Length + Tail.Length;

        public static int EventOverheadBytes => Encoding.UTF8.GetByteCount(
            "event: content_block_delta\ndata: {\"type\":\"content_block_delta\",\"index\":0,\"delta\":{\"type\":\"text_delta\",\"text\":\"\"}}\n\n");

        public override bool CanRead => true;
        public override bool CanSeek => false;
        public override bool CanWrite => false;
        public override long Length => throw new NotSupportedException();
        public override long Position { get => BytesServed; set => throw new NotSupportedException(); }

        public override int Read(byte[] buffer, int index, int count)
        {
            while (true)
            {
                var current = stage < 0 ? Head : stage < chunkCount ? chunkEvent : stage == chunkCount ? Tail : null;
                if (current is null)
                    return 0;
                if (offset < current.Length)
                {
                    var take = Math.Min(count, current.Length - offset);
                    Buffer.BlockCopy(current, offset, buffer, index, take);
                    offset += take;
                    BytesServed += take;
                    return take;
                }
                stage++;
                offset = 0;
            }
        }

        public override void Flush() { }
        public override long Seek(long offset, SeekOrigin origin) => throw new NotSupportedException();
        public override void SetLength(long value) => throw new NotSupportedException();
        public override void Write(byte[] buffer, int offset, int count) => throw new NotSupportedException();
    }

    /// <summary>A single giant SSE event generated lazily without allocating a multi-megabyte string in the test.</summary>
    private sealed class GiantSingleEventStream(long textRepeats, string unit) : Stream
    {
        private static readonly byte[] Prefix = Encoding.UTF8.GetBytes(
            "event: message_start\ndata: {\"type\":\"message_start\",\"message\":{\"id\":\"msg_1\",\"type\":\"message\",\"role\":\"assistant\",\"model\":\"claude-opus-5-5\",\"content\":[],\"stop_reason\":null,\"stop_sequence\":null,\"usage\":{\"input_tokens\":10,\"output_tokens\":1}}}\n\n"
            + "event: content_block_start\ndata: {\"type\":\"content_block_start\",\"index\":0,\"content_block\":{\"type\":\"text\",\"text\":\"\"}}\n\n"
            + "event: content_block_delta\ndata: {\"type\":\"content_block_delta\",\"index\":0,\"delta\":{\"type\":\"text_delta\",\"text\":\"");
        private static readonly byte[] Suffix = Encoding.UTF8.GetBytes("\"}}\n\nevent: message_stop\ndata: {\"type\":\"message_stop\"}\n\n");
        private readonly byte[] unitBytes = Encoding.UTF8.GetBytes(unit);

        private long position;

        public long BytesServed => position;

        private long TotalLength => Prefix.Length + textRepeats * unitBytes.Length + Suffix.Length;

        public override bool CanRead => true;
        public override bool CanSeek => false;
        public override bool CanWrite => false;
        public override long Length => TotalLength;
        public override long Position { get => position; set => throw new NotSupportedException(); }

        public override int Read(byte[] buffer, int offset, int count)
        {
            var remaining = TotalLength - position;
            if (remaining <= 0)
                return 0;
            var take = (int)Math.Min(count, remaining);
            var bodyEnd = Prefix.Length + textRepeats * unitBytes.Length;
            for (var i = 0; i < take; i++)
            {
                var at = position + i;
                buffer[offset + i] = at < Prefix.Length ? Prefix[at]
                    : at < bodyEnd ? unitBytes[(at - Prefix.Length) % unitBytes.Length]
                    : Suffix[at - bodyEnd];
            }
            position += take;
            return take;
        }

        public override void Flush() { }
        public override long Seek(long offset, SeekOrigin origin) => throw new NotSupportedException();
        public override void SetLength(long value) => throw new NotSupportedException();
        public override void Write(byte[] buffer, int offset, int count) => throw new NotSupportedException();
    }

    private sealed class StreamingHandler(Func<Stream> makeBody, HttpStatusCode status = HttpStatusCode.OK, string mediaType = "text/event-stream") : HttpMessageHandler
    {
        protected override Task<HttpResponseMessage> SendAsync(HttpRequestMessage request, CancellationToken cancellationToken)
        {
            var content = new StreamContent(makeBody());
            content.Headers.ContentType = new System.Net.Http.Headers.MediaTypeHeaderValue(mediaType);
            return Task.FromResult(new HttpResponseMessage(status) { Content = content });
        }
    }

    private sealed class PaddedJsonStream(byte[] head, long padding, byte[] tail) : Stream
    {
        private long position;

        public long BytesServed => position;

        private long TotalLength => head.Length + padding + tail.Length;

        public override bool CanRead => true;
        public override bool CanSeek => false;
        public override bool CanWrite => false;
        public override long Length => TotalLength;
        public override long Position { get => position; set => throw new NotSupportedException(); }

        public override int Read(byte[] buffer, int offset, int count)
        {
            var take = (int)Math.Min(count, TotalLength - position);
            var padEnd = head.Length + padding;
            for (var i = 0; i < take; i++)
            {
                var at = position + i;
                buffer[offset + i] = at < head.Length ? head[at]
                    : at < padEnd ? (byte)'a'
                    : tail[at - padEnd];
            }
            position += take;
            return take;
        }

        public override void Flush() { }
        public override long Seek(long offset, SeekOrigin origin) => throw new NotSupportedException();
        public override void SetLength(long value) => throw new NotSupportedException();
        public override void Write(byte[] buffer, int offset, int count) => throw new NotSupportedException();
    }

    private static AssistantPrompt SimplePrompt() =>
        new(AssistantIntent.Ask, AssistantScope.Map, [AssistantForm.Answer], "=== project.json ===\n{}", AssistantSchemaFormat.Package, [], "Facturation",
            """{"format":"topogenia"}""", [], "Combien d'etapes ?", 16000);

    [Fact]
    public async Task A_reply_stream_is_bounded_in_bytes_before_decoding_even_on_a_single_giant_or_multibyte_event()
    {
        Assert.Equal(OpenAiCompatibleConnector.ReplyBytesMax, AnthropicConnector.ReplyBytesMax);
        var exactTextLength = AnthropicConnector.ReplyBytesMax - ChunkedAnthropicStream.FixedBytes - ChunkedAnthropicStream.EventOverheadBytes;
        var within = new ChunkedAnthropicStream(1, new string('a', exactTextLength));
        var ok = await new AnthropicConnector(new HttpClient(new StreamingHandler(() => within)))
            .ExchangeAsync(Connection(), SimplePrompt(), new SilentProgress(), Token);
        Assert.Equal((true, exactTextLength, (long)AnthropicConnector.ReplyBytesMax), (ok.Succeeded, ok.Text?.Length, within.BytesServed));

        // Single giant event of 40 million ASCII bytes: stopped at ReplyBytesMax + 1 (8 192 001 bytes) on the wire before decoding.
        var giant = new GiantSingleEventStream(40_000_000, "a");
        var failedGiant = await new AnthropicConnector(new HttpClient(new StreamingHandler(() => giant)))
            .ExchangeAsync(Connection(), SimplePrompt(), new SilentProgress(), Token);
        Assert.Equal((false, AssistantFailures.InvalidReply, (string?)null), (failedGiant.Succeeded, failedGiant.Failure, failedGiant.Text));
        Assert.Equal($"The reply is longer than {AnthropicConnector.ReplyBytesMax} bytes: it was not read further.", failedGiant.Detail);
        Assert.Equal(AnthropicConnector.ReplyBytesMax + 1, giant.BytesServed);

        // 4 million Japanese characters (12 MB UTF-8, below 8 192 000 chars): refused at the byte bound, matching OpenAiCompatibleConnector.
        var multibyte = new GiantSingleEventStream(4_000_000, "あ");
        var failedMultibyte = await new AnthropicConnector(new HttpClient(new StreamingHandler(() => multibyte)))
            .ExchangeAsync(Connection(), SimplePrompt(), new SilentProgress(), Token);
        Assert.Equal((false, AssistantFailures.InvalidReply, (long)(AnthropicConnector.ReplyBytesMax + 1)),
            (failedMultibyte.Succeeded, failedMultibyte.Failure, multibyte.BytesServed));
    }

    [Fact]
    public async Task A_refusal_up_to_sixty_four_kilobytes_keeps_its_code_and_an_error_below_eight_megabytes_stops_at_the_error_bound()
    {
        var refusalHead = Encoding.UTF8.GetBytes("""{"type":"error","error":{"type":"authentication_error","message":"invalid x-api-key","pad":""" + "\"");
        var refusalTail = Encoding.UTF8.GetBytes("\"}}");
        var exactRefusal = new PaddedJsonStream(refusalHead, OpenAiCompatibleConnector.ErrorBytesMax - refusalHead.Length - refusalTail.Length, refusalTail);
        var kept = await TestAsync(new StreamingHandler(() => exactRefusal, HttpStatusCode.Unauthorized, "application/json"));
        Assert.Equal((false, AssistantFailures.Refused, (long)OpenAiCompatibleConnector.ErrorBytesMax),
            (kept.Succeeded, kept.Failure, exactRefusal.BytesServed));
        Assert.Contains("invalid x-api-key", kept.Detail, StringComparison.Ordinal);

        // An error of 8 000 000 bytes (below ReplyBytesMax = 8 192 000) stops at ErrorBytesMax + 1 (65 537 bytes) on both exchange and test.
        var serverErrorHead = Encoding.UTF8.GetBytes("""{"type":"error","error":{"type":"api_error","message":"upstream gateway dump","pad":""" + "\"");
        var exchangeError = new PaddedJsonStream(serverErrorHead, 8_000_000 - serverErrorHead.Length - refusalTail.Length, refusalTail);
        var failedExchange = await new AnthropicConnector(new HttpClient(new StreamingHandler(() => exchangeError, HttpStatusCode.InternalServerError, "application/json")))
            .ExchangeAsync(Connection(), SimplePrompt(), new SilentProgress(), Token);
        Assert.Equal((false, AssistantFailures.InvalidReply, (long)(OpenAiCompatibleConnector.ErrorBytesMax + 1)),
            (failedExchange.Succeeded, failedExchange.Failure, exchangeError.BytesServed));
        Assert.Equal($"The reply is longer than {OpenAiCompatibleConnector.ErrorBytesMax} bytes: it was not read further.", failedExchange.Detail);

        var testError = new PaddedJsonStream(serverErrorHead, 8_000_000 - serverErrorHead.Length - refusalTail.Length, refusalTail);
        var failedTest = await TestAsync(new StreamingHandler(() => testError, HttpStatusCode.BadRequest, "application/json"));
        Assert.Equal((false, AssistantFailures.InvalidReply, (long)(OpenAiCompatibleConnector.ErrorBytesMax + 1)),
            (failedTest.Succeeded, failedTest.Failure, testError.BytesServed));
        Assert.Equal($"The reply is longer than {OpenAiCompatibleConnector.ErrorBytesMax} bytes: it was not read further.", failedTest.Detail);
    }
}
