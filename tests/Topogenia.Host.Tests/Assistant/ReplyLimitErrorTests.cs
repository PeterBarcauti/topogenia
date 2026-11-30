// ReplyLimitErrorTests.cs
// The bound in bytes of the replies of the connectors of Anthropic and of AWS Bedrock holds for a refusal of the service too (3xx, 4xx, 5xx): a giant body of error is read up to the bound of the errors and no further, never whole, and never again on a new attempt.

using System.Net;
using System.Text;
using Amazon.Runtime;
using Topogenia.Application.Assistant;
using Topogenia.Application.Ports;
using Topogenia.Assistant;

namespace Topogenia.Host.Tests.Assistant;

public sealed class ReplyLimitErrorTests
{
    /// <summary>A body of error five times the bound: read whole, it would take gigabytes of memory in the SDK.</summary>
    private const long Giant = 5L * OpenAiCompatibleConnector.ReplyBytesMax;

    private static CancellationToken Token => TestContext.Current.CancellationToken;

    private static readonly AssistantPrompt Prompt = new(AssistantIntent.Ask, AssistantScope.Map, [AssistantForm.Answer], "=== project.json ===\n{}",
        AssistantSchemaFormat.Package, [], "Facturation", """{"format":"topogenia"}""", [], "Combien d'etapes ?", 16000);

    private static AssistantConnection Anthropic() =>
        new(AssistantSettings.Default with { Connector = AssistantConnector.Anthropic, Model = "claude-opus-5-5" }, "sk-ant-test-0123");

    private static AssistantConnection Bedrock() =>
        new(AssistantSettings.Default with { Connector = AssistantConnector.Bedrock, Model = "global.anthropic.claude-sonnet-5-5", Region = "eu-central-1", AwsProfile = "profil-fictif" },
            null);

    private static readonly BasicAWSCredentials Credentials = new("TESTACCESSKEY", "test-secret-key");

    /// <summary>A body of error made on demand: a head, a letter repeated, a tail; the bytes read are counted.</summary>
    private sealed class ErrorBody(string head, long letters, string tail) : Stream
    {
        private readonly byte[] start = Encoding.UTF8.GetBytes(head);
        private readonly byte[] end = Encoding.UTF8.GetBytes(tail);
        private long position;

        public long Served => position;

        public override bool CanRead => true;
        public override bool CanSeek => false;
        public override bool CanWrite => false;
        public override long Length => start.Length + letters + end.Length;
        public override long Position { get => position; set => throw new NotSupportedException(); }

        public override int Read(byte[] buffer, int offset, int count) => Read(buffer.AsSpan(offset, count));

        public override int Read(Span<byte> buffer)
        {
            var take = (int)Math.Min(buffer.Length, Length - position);
            for (var i = 0; i < take; i++)
            {
                var at = position + i;
                buffer[i] = at < start.Length ? start[at] : at < start.Length + letters ? (byte)'a' : end[at - start.Length - letters];
            }
            position += take;
            return take;
        }

        public override void Flush() { }
        public override long Seek(long offset, SeekOrigin origin) => throw new NotSupportedException();
        public override void SetLength(long value) => throw new NotSupportedException();
        public override void Write(byte[] buffer, int offset, int count) => throw new NotSupportedException();
    }

    /// <summary>A service that answers each request with the status given and a new giant body, counting the requests and the bytes read.</summary>
    private sealed class Refusing(HttpStatusCode status, string head, string tail, string? errorType = null) : HttpMessageHandler
    {
        private readonly List<ErrorBody> bodies = [];

        public int Requests => bodies.Count;

        public long Served => bodies.Sum(body => body.Served);

        protected override Task<HttpResponseMessage> SendAsync(HttpRequestMessage request, CancellationToken cancellationToken)
        {
            var body = new ErrorBody(head, Giant, tail);
            bodies.Add(body);
            var content = new StreamContent(body);
            content.Headers.ContentType = new System.Net.Http.Headers.MediaTypeHeaderValue("application/json");
            var response = new HttpResponseMessage(status) { Content = content };
            if (errorType is not null)
                response.Headers.Add("x-amzn-ErrorType", errorType);
            if ((int)status is >= 300 and < 400)
                response.Headers.Location = new Uri("http://127.0.0.1:1/elsewhere");
            return Task.FromResult(response);
        }
    }

    private sealed class Factory(HttpMessageHandler handler) : HttpClientFactory
    {
        public override HttpClient CreateHttpClient(IClientConfig clientConfig) => new(handler, disposeHandler: false);

        public override bool UseSDKHttpClientCaching(IClientConfig clientConfig) => false;

        public override bool DisposeHttpClientsAfterUse(IClientConfig clientConfig) => true;
    }

    private sealed class Silent : IProgress<AssistantProgress>
    {
        public void Report(AssistantProgress value)
        {
        }
    }

    private static Refusing AnthropicRefusal(HttpStatusCode status) =>
        new(status, """{"type":"error","error":{"type":"api_error","message":" """, "\"}}");

    [Theory]
    [InlineData(HttpStatusCode.InternalServerError)]
    [InlineData(HttpStatusCode.TooManyRequests)]
    [InlineData(HttpStatusCode.BadRequest)]
    [InlineData(HttpStatusCode.Found)]
    public async Task A_giant_refusal_of_anthropic_is_read_up_to_the_bound_only(HttpStatusCode status)
    {
        var exchange = AnthropicRefusal(status);
        var exchanged = await new AnthropicConnector(new HttpClient(exchange)).ExchangeAsync(Anthropic(), Prompt, new Silent(), Token);
        Assert.Equal((false, AssistantFailures.InvalidReply), (exchanged.Succeeded, exchanged.Failure));
        Assert.Equal($"The reply is longer than {OpenAiCompatibleConnector.ErrorBytesMax} bytes: it was not read further.", exchanged.Detail);
        Assert.Equal(OpenAiCompatibleConnector.ErrorBytesMax + 1, exchange.Served);

        var test = AnthropicRefusal(status);
        var tested = await new AnthropicConnector(new HttpClient(test)).TestAsync(Anthropic(), Token);
        Assert.Equal((false, AssistantFailures.InvalidReply, 1), (tested.Succeeded, tested.Failure, test.Requests));
        Assert.Equal(OpenAiCompatibleConnector.ErrorBytesMax + 1, test.Served);
    }

    [Theory]
    [InlineData(HttpStatusCode.InternalServerError, "InternalServerException")]
    [InlineData(HttpStatusCode.ServiceUnavailable, "ServiceUnavailableException")]
    [InlineData(HttpStatusCode.BadRequest, "ValidationException")]
    [InlineData(HttpStatusCode.Forbidden, "AccessDeniedException")]
    public async Task A_giant_refusal_of_bedrock_is_read_up_to_the_bound_only_and_never_asked_again(HttpStatusCode status, string errorType)
    {
        var exchange = new Refusing(status, """{"message":" """, "\"}", errorType);
        var exchanged = await new BedrockConnector(new Factory(exchange), _ => Credentials).ExchangeAsync(Bedrock(), Prompt, new Silent(), Token);
        Assert.Equal((false, AssistantFailures.InvalidReply, 1), (exchanged.Succeeded, exchanged.Failure, exchange.Requests));
        Assert.Equal(OpenAiCompatibleConnector.ErrorBytesMax + 1, exchange.Served);

        var test = new Refusing(status, """{"message":" """, "\"}", errorType);
        var tested = await new BedrockConnector(new Factory(test), _ => Credentials).TestAsync(Bedrock(), Token);
        Assert.Equal((false, AssistantFailures.InvalidReply, 1), (tested.Succeeded, tested.Failure, test.Requests));
        Assert.Equal(OpenAiCompatibleConnector.ErrorBytesMax + 1, test.Served);
    }
}
