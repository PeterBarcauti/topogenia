// BedrockConnectorTests.cs
// The connector of AWS Bedrock on an HTTP factory and credentials of the tests: the request it signs and sends, the reply it reads, each failure of Bedrock or of the credentials turned into its code; no request leaves the machine and no profile of the machine is read (spec 3.0 sections 4, 8).

using System.Net;
using System.Text;
using System.Text.Json;
using Amazon.Runtime;
using Topogenia.Application.Assistant;
using Topogenia.Application.Ports;
using Topogenia.Assistant;

namespace Topogenia.Host.Tests.Assistant;

public sealed class BedrockConnectorTests
{
    /// <summary>Fictitious credentials: the signature is computed, nothing is sent out.</summary>
    private const string AccessKey = "TESTACCESSKEY";

    private const string Model = "global.anthropic.claude-sonnet-5-5";

    private const string Profile = "profil-fictif";

    private static CancellationToken Token => TestContext.Current.CancellationToken;

    private const string Reply = """
        {"output":{"message":{"role":"assistant","content":[{"text":"OK"}]}},"stopReason":"end_turn",
         "usage":{"inputTokens":21,"outputTokens":4,"totalTokens":25},"metrics":{"latencyMs":300}}
        """;

    /// <summary>A handler that answers each request with the status, the type of error and the body given, and keeps the requests.</summary>
    private sealed class Answering(HttpStatusCode status, string body, string? errorType = null) : HttpMessageHandler
    {
        public List<(HttpRequestMessage Request, string Body)> Requests { get; } = [];

        protected override async Task<HttpResponseMessage> SendAsync(HttpRequestMessage request, CancellationToken cancellationToken)
        {
            Requests.Add((request, request.Content is null ? "" : await request.Content.ReadAsStringAsync(cancellationToken)));
            var response = new HttpResponseMessage(status) { Content = new StringContent(body, Encoding.UTF8, "application/json") };
            if (errorType is not null)
                response.Headers.Add("x-amzn-ErrorType", errorType);
            return response;
        }
    }

    private sealed class Unreachable : HttpMessageHandler
    {
        protected override Task<HttpResponseMessage> SendAsync(HttpRequestMessage request, CancellationToken cancellationToken) =>
            throw new HttpRequestException("No such host is known.");
    }

    /// <summary>The HTTP clients of the SDK, made on the handler of the test.</summary>
    private sealed class Factory(HttpMessageHandler handler) : HttpClientFactory
    {
        public override HttpClient CreateHttpClient(IClientConfig clientConfig) => new(handler, disposeHandler: false);

        public override bool UseSDKHttpClientCaching(IClientConfig clientConfig) => false;

        public override bool DisposeHttpClientsAfterUse(IClientConfig clientConfig) => true;
    }

    /// <summary>The credentials of a profile whose SSO session expired: the SDK cannot have them.</summary>
    private sealed class Expired : AWSCredentials
    {
        public override ImmutableCredentials GetCredentials() => throw new AmazonClientException("The SSO session associated with this profile has expired.");

        public override Task<ImmutableCredentials> GetCredentialsAsync() => throw new AmazonClientException("The SSO session associated with this profile has expired.");
    }

    private static AssistantConnection Connection(string? profile = Profile, string? region = "eu-central-1") =>
        new(AssistantSettings.Default with { Connector = AssistantConnector.Bedrock, Model = Model, Region = region, AwsProfile = profile }, null);

    private static Task<AssistantTestOutcome> TestAsync(HttpMessageHandler handler, Func<string?, AWSCredentials?>? credentials = null, AssistantConnection? connection = null) =>
        new BedrockConnector(new Factory(handler), credentials ?? (_ => new BasicAWSCredentials(AccessKey, "test-secret-key")))
            .TestAsync(connection ?? Connection(), Token);

    [Fact]
    public async Task A_test_sends_one_short_question_to_the_model_of_the_region_signed_by_the_credentials_of_the_profile_and_reads_the_tokens()
    {
        var handler = new Answering(HttpStatusCode.OK, Reply);
        var asked = new List<string?>();
        var outcome = await TestAsync(handler, profile =>
        {
            asked.Add(profile);
            return new BasicAWSCredentials(AccessKey, "test-secret-key");
        });
        Assert.Equal((true, Model, 21, 4, (string?)null), (outcome.Succeeded, outcome.Model, outcome.InputTokens, outcome.OutputTokens, outcome.Failure));
        Assert.Equal([Profile], asked);
        var (request, body) = Assert.Single(handler.Requests);
        Assert.Equal(("bedrock-runtime.eu-central-1.amazonaws.com", $"/model/{Model}/converse"), (request.RequestUri!.Host, Uri.UnescapeDataString(request.RequestUri.AbsolutePath)));
        // The signature of AWS, with the access key of the credentials given (the SDK writes it without the typed header).
        Assert.StartsWith($"AWS4-HMAC-SHA256 Credential={AccessKey}/", string.Join(",", request.Headers.GetValues("Authorization")), StringComparison.Ordinal);
        using var sent = JsonDocument.Parse(body);
        Assert.Equal(("Réponds seulement par le mot OK.", 1024),
            (sent.RootElement.GetProperty("messages")[0].GetProperty("content")[0].GetProperty("text").GetString(),
                sent.RootElement.GetProperty("inferenceConfig").GetProperty("maxTokens").GetInt32()));
    }

    [Theory]
    [InlineData(HttpStatusCode.Unauthorized, "UnrecognizedClientException", AssistantFailures.SessionExpired)]
    [InlineData(HttpStatusCode.Forbidden, "AccessDeniedException", AssistantFailures.Refused)]
    [InlineData(HttpStatusCode.Forbidden, "ExpiredTokenException", AssistantFailures.SessionExpired)]
    [InlineData(HttpStatusCode.Forbidden, "UnrecognizedClientException", AssistantFailures.SessionExpired)]
    // A validation whose message names no model is another failure, said with its message: a model unknown is said only when AWS says so (3.7, lot D; AccountRefusalTests).
    [InlineData(HttpStatusCode.BadRequest, "ValidationException", AssistantFailures.Other)]
    [InlineData(HttpStatusCode.NotFound, "ResourceNotFoundException", AssistantFailures.ModelUnknown)]
    [InlineData(HttpStatusCode.TooManyRequests, "ThrottlingException", AssistantFailures.Limited)]
    [InlineData(HttpStatusCode.BadRequest, "ServiceQuotaExceededException", AssistantFailures.Limited)]
    [InlineData(HttpStatusCode.InternalServerError, "InternalServerException", AssistantFailures.Other)]
    public async Task A_refusal_of_bedrock_is_an_outcome_with_its_code_and_its_message_after_one_request_only(HttpStatusCode status, string errorType, string failure)
    {
        var handler = new Answering(status, """{"message":"Refused by the test."}""", errorType);
        var outcome = await TestAsync(handler);
        Assert.Equal((false, failure), (outcome.Succeeded, outcome.Failure));
        Assert.Contains("Refused by the test.", outcome.Detail, StringComparison.Ordinal);
        Assert.DoesNotContain("test-secret-key", outcome.Detail ?? "", StringComparison.Ordinal);
        // The test of a connection says the first failure: the SDK makes no new attempt, even on a limit.
        Assert.Single(handler.Requests);
    }

    [Fact]
    public async Task A_ceiling_above_what_the_model_writes_is_said_as_a_ceiling_refused_not_as_a_model_unknown()
    {
        var handler = new Answering(HttpStatusCode.BadRequest,
            """{"message":"The maximum tokens you requested exceeds the model limit of 64000. Try again with a maximum tokens value that is lower than 64000."}""", "ValidationException");
        var outcome = await TestAsync(handler);
        Assert.Equal((false, ProviderFailures.CeilingRefused), (outcome.Succeeded, outcome.Failure));
        Assert.Contains("exceeds the model limit", outcome.Detail, StringComparison.Ordinal);
    }

    /// <summary>A handler that answers the first request with a redirection to another host, any other with a reply, and keeps where each went.</summary>
    private sealed class Redirecting(HttpStatusCode status, string body = "", string mediaType = "application/json") : HttpMessageHandler
    {
        public List<Uri> Requests { get; } = [];

        protected override Task<HttpResponseMessage> SendAsync(HttpRequestMessage request, CancellationToken cancellationToken)
        {
            Requests.Add(request.RequestUri!);
            if (Requests.Count > 1)
                return Task.FromResult(new HttpResponseMessage(HttpStatusCode.OK) { Content = new StringContent(Reply, Encoding.UTF8, "application/json") });
            var response = new HttpResponseMessage(status) { Content = new StringContent(body, Encoding.UTF8, mediaType) };
            response.Headers.Location = new Uri("https://bedrock-runtime.eu-central-1.host.example/model/other/converse");
            return Task.FromResult(response);
        }
    }

    [Fact]
    public void The_client_of_bedrock_is_told_to_follow_no_redirection()
    {
        // What the connector gives the SDK for its own HTTP client, the one of the shipped code.
        var configuration = new BedrockConnector().Configuration("eu-central-1", TimeSpan.FromSeconds(90), 0);
        Assert.False(configuration.AllowAutoRedirect);
        Assert.Equal(("eu-central-1", 0), (configuration.RegionEndpoint.SystemName, configuration.MaxErrorRetry));
    }

    /// <summary>
    /// The SDK of AWS has its own handler of redirections, above the HTTP client, and decodes a 3xx body when it is JSON:
    /// a redirection that reaches it (the HTTP client follows none) is neither followed nor retried, and fails as unreachable
    /// with its status whether its body is empty, plain text or JSON, on both a test and an exchange.
    /// </summary>
    [Theory]
    [InlineData(HttpStatusCode.MovedPermanently, "", "application/json")]
    [InlineData(HttpStatusCode.Found, "<html>Moved</html>", "text/html")]
    [InlineData(HttpStatusCode.MovedPermanently, """{"message":"Moved elsewhere."}""", "application/json")]
    [InlineData(HttpStatusCode.Found, """{"message":"Moved elsewhere."}""", "application/json")]
    [InlineData(HttpStatusCode.TemporaryRedirect, "", "application/json")]
    [InlineData(HttpStatusCode.TemporaryRedirect, """{"message":"Moved elsewhere."}""", "application/json")]
    [InlineData(HttpStatusCode.PermanentRedirect, Reply, "application/json")]
    public async Task A_redirection_that_reaches_the_sdk_of_aws_is_not_sent_again_where_it_points(HttpStatusCode status, string body, string mediaType)
    {
        var expectedDetail = $"HTTP {(int)status}: the provider answered with a redirection, which is never followed.";
        var testHandler = new Redirecting(status, body, mediaType);
        var testOutcome = await TestAsync(testHandler);
        Assert.Equal("bedrock-runtime.eu-central-1.amazonaws.com", Assert.Single(testHandler.Requests).Host);
        Assert.Equal((false, AssistantFailures.Unreachable, expectedDetail), (testOutcome.Succeeded, testOutcome.Failure, testOutcome.Detail));

        var prompt = new AssistantPrompt(AssistantIntent.Ask, AssistantScope.Map, [AssistantForm.Answer], "=== project.json ===\n{}",
            AssistantSchemaFormat.Package, [], "Facturation", """{"format":"topogenia"}""", [], "Combien d'etapes ?", 16000);
        var exchangeHandler = new Redirecting(status, body, mediaType);
        var exchangeOutcome = await new BedrockConnector(new Factory(exchangeHandler), _ => new BasicAWSCredentials(AccessKey, "test-secret-key"))
            .ExchangeAsync(Connection(), prompt, new SilentProgress(), Token);
        Assert.Equal("bedrock-runtime.eu-central-1.amazonaws.com", Assert.Single(exchangeHandler.Requests).Host);
        Assert.Equal((false, AssistantFailures.Unreachable, (string?)null, expectedDetail),
            (exchangeOutcome.Succeeded, exchangeOutcome.Failure, exchangeOutcome.Text, exchangeOutcome.Detail));
    }

    [Fact]
    public async Task A_profile_the_machine_does_not_have_is_said_missing_and_nothing_is_sent()
    {
        var handler = new Answering(HttpStatusCode.OK, Reply);
        var outcome = await TestAsync(handler, _ => null);
        Assert.Equal((false, AssistantFailures.ProfileMissing), (outcome.Succeeded, outcome.Failure));
        Assert.Empty(handler.Requests);
    }

    [Fact]
    public async Task Credentials_that_cannot_be_had_are_a_session_to_open_again_and_nothing_is_sent()
    {
        var handler = new Answering(HttpStatusCode.OK, Reply);
        var outcome = await TestAsync(handler, _ => new Expired());
        Assert.Equal((false, AssistantFailures.SessionExpired), (outcome.Succeeded, outcome.Failure));
        Assert.Empty(handler.Requests);
    }

    [Fact]
    public async Task Without_a_profile_the_identity_of_the_host_is_asked_and_without_a_region_nothing_is_asked()
    {
        var asked = new List<string?>();
        AWSCredentials Host(string? profile)
        {
            asked.Add(profile);
            return new BasicAWSCredentials(AccessKey, "test-secret-key");
        }
        Assert.True((await TestAsync(new Answering(HttpStatusCode.OK, Reply), Host, Connection(profile: null))).Succeeded);
        Assert.Equal([(string?)null], asked);
        var handler = new Answering(HttpStatusCode.OK, Reply);
        Assert.Equal(AssistantFailures.ModelUnknown, (await TestAsync(handler, Host, Connection(region: null))).Failure);
        Assert.Equal([(string?)null], asked);
        Assert.Empty(handler.Requests);
    }

    [Fact]
    public async Task Bedrock_that_cannot_be_reached_is_said_unreachable()
    {
        var outcome = await TestAsync(new Unreachable());
        Assert.Equal((false, AssistantFailures.Unreachable), (outcome.Succeeded, outcome.Failure));
    }

    /// <summary>
    /// A body of <paramref name="head"/>, then <paramref name="padding"/> bytes of <paramref name="fill"/>, then <paramref name="tail"/>,
    /// served as it is read: spaces before a JSON by default, or letters inside one of its strings.
    /// </summary>
    private sealed class PaddedReplyStream(long padding, byte[] tail, byte[]? head = null, byte fill = (byte)' ') : Stream
    {
        private readonly byte[] start = head ?? [];
        private long position;

        public long BytesServed => position;

        public override bool CanRead => true;
        public override bool CanSeek => false;
        public override bool CanWrite => false;
        public override long Length => start.Length + padding + tail.Length;
        public override long Position { get => position; set => throw new NotSupportedException(); }

        public override int Read(byte[] buffer, int offset, int count)
        {
            var read = (int)Math.Min(count, Length - position);
            for (var i = 0; i < read; i++)
            {
                var at = position + i;
                buffer[offset + i] = at < start.Length ? start[at] : at < start.Length + padding ? fill : tail[at - start.Length - padding];
            }
            position += read;
            return read;
        }

        public override void Flush() { }
        public override long Seek(long offset, SeekOrigin origin) => throw new NotSupportedException();
        public override void SetLength(long value) => throw new NotSupportedException();
        public override void Write(byte[] buffer, int offset, int count) => throw new NotSupportedException();
    }

    private sealed class StreamingBedrock(Func<Stream> makeBody, HttpStatusCode status = HttpStatusCode.OK, string? errorType = null) : HttpMessageHandler
    {
        public int Requests { get; private set; }

        protected override Task<HttpResponseMessage> SendAsync(HttpRequestMessage request, CancellationToken cancellationToken)
        {
            Requests++;
            var content = new StreamContent(makeBody());
            content.Headers.ContentType = new System.Net.Http.Headers.MediaTypeHeaderValue("application/json");
            var response = new HttpResponseMessage(status) { Content = content };
            if (errorType is not null)
                response.Headers.Add("x-amzn-ErrorType", errorType);
            return Task.FromResult(response);
        }
    }

    private sealed class SilentProgress : IProgress<AssistantProgress>
    {
        public void Report(AssistantProgress value)
        {
        }
    }

    [Fact]
    public async Task A_reply_of_bedrock_is_bounded_in_bytes_before_decoding_and_stopped_after_one_request()
    {
        var tail = Encoding.UTF8.GetBytes(Reply);
        var prompt = new AssistantPrompt(AssistantIntent.Ask, AssistantScope.Map, [AssistantForm.Answer], "=== project.json ===\n{}",
            AssistantSchemaFormat.Package, [], "Facturation", """{"format":"topogenia"}""", [], "Combien d'etapes ?", 16000);
        var credentials = new BasicAWSCredentials(AccessKey, "test-secret-key");

        var within = new PaddedReplyStream(OpenAiCompatibleConnector.ReplyBytesMax - tail.Length, tail);
        var ok = await new BedrockConnector(new Factory(new StreamingBedrock(() => within)), _ => credentials)
            .ExchangeAsync(Connection(), prompt, new SilentProgress(), Token);
        Assert.Equal((true, "OK", (long)OpenAiCompatibleConnector.ReplyBytesMax), (ok.Succeeded, ok.Text, within.BytesServed));

        var beyond = new PaddedReplyStream(OpenAiCompatibleConnector.ReplyBytesMax + (1 << 20), tail);
        var beyondHandler = new StreamingBedrock(() => beyond);
        var failed = await new BedrockConnector(new Factory(beyondHandler), _ => credentials)
            .ExchangeAsync(Connection(), prompt, new SilentProgress(), Token);
        Assert.Equal((false, AssistantFailures.InvalidReply, (string?)null, 1), (failed.Succeeded, failed.Failure, failed.Text, beyondHandler.Requests));
        Assert.Equal($"The reply is longer than {OpenAiCompatibleConnector.ReplyBytesMax} bytes: it was not read further.", failed.Detail);
        Assert.Equal(OpenAiCompatibleConnector.ReplyBytesMax + 1, beyond.BytesServed);
    }

    [Fact]
    public async Task A_refusal_of_bedrock_up_to_sixty_four_kilobytes_keeps_its_code_and_an_error_below_eight_megabytes_stops_after_one_request()
    {
        // The padding goes inside a string of the JSON: the reader of the SDK walks spaces before a JSON slowly (some
        // seconds for 64 KiB), which made this test fall on the real bound of the connection test under load.
        var errorHead = Encoding.UTF8.GetBytes("{\"pad\":\"");
        var errorTail = Encoding.UTF8.GetBytes("\",\"message\":\"Refused by the test.\"}");
        var errorFill = (byte)'x';
        var spacedTail = Encoding.UTF8.GetBytes("""{"message":"Refused by the test."}""");
        var prompt = new AssistantPrompt(AssistantIntent.Ask, AssistantScope.Map, [AssistantForm.Answer], "=== project.json ===\n{}",
            AssistantSchemaFormat.Package, [], "Facturation", """{"format":"topogenia"}""", [], "Combien d'etapes ?", 16000);
        var credentials = new BasicAWSCredentials(AccessKey, "test-secret-key");

        // A refusal whose JSON comes after spaces, a few kilobytes: read as any other.
        var spaced = new PaddedReplyStream(4096 - spacedTail.Length, spacedTail);
        var spacedOutcome = await TestAsync(new StreamingBedrock(() => spaced, HttpStatusCode.Forbidden, "AccessDeniedException"), _ => credentials);
        Assert.Equal((false, AssistantFailures.Refused, 4096L), (spacedOutcome.Succeeded, spacedOutcome.Failure, spaced.BytesServed));
        Assert.Contains("Refused by the test.", spacedOutcome.Detail, StringComparison.Ordinal);

        var exactRefusal = new PaddedReplyStream(OpenAiCompatibleConnector.ErrorBytesMax - errorHead.Length - errorTail.Length, errorTail, errorHead, errorFill);
        var kept = await TestAsync(new StreamingBedrock(() => exactRefusal, HttpStatusCode.Forbidden, "AccessDeniedException"), _ => credentials);
        Assert.Equal((false, AssistantFailures.Refused, (long)OpenAiCompatibleConnector.ErrorBytesMax),
            (kept.Succeeded, kept.Failure, exactRefusal.BytesServed));
        Assert.Contains("Refused by the test.", kept.Detail, StringComparison.Ordinal);

        // An error of 70 000 bytes (below ReplyBytesMax = 8 192 000, above ErrorBytesMax = 65 536) stops at 65 537 bytes after one request only.
        const int errorBytes = 70_000;
        long totalServed = 0;
        var exchangeHandler = new StreamingBedrock(() =>
        {
            var stream = new PaddedReplyStream(errorBytes - errorHead.Length - errorTail.Length, errorTail, errorHead, errorFill);
            return new CountingWrapper(stream, read => totalServed += read);
        }, HttpStatusCode.InternalServerError, "InternalServerException");
        var failedExchange = await new BedrockConnector(new Factory(exchangeHandler), _ => credentials)
            .ExchangeAsync(Connection(), prompt, new SilentProgress(), Token);
        Assert.Equal((false, AssistantFailures.InvalidReply, 1, (long)(OpenAiCompatibleConnector.ErrorBytesMax + 1)),
            (failedExchange.Succeeded, failedExchange.Failure, exchangeHandler.Requests, totalServed));
        Assert.Equal($"The reply is longer than {OpenAiCompatibleConnector.ErrorBytesMax} bytes: it was not read further.", failedExchange.Detail);

        var testError = new PaddedReplyStream(errorBytes - errorHead.Length - errorTail.Length, errorTail, errorHead, errorFill);
        var testHandler = new StreamingBedrock(() => testError, HttpStatusCode.Forbidden, "AccessDeniedException");
        var failedTest = await TestAsync(testHandler, _ => credentials);
        Assert.Equal((false, AssistantFailures.InvalidReply, 1, (long)(OpenAiCompatibleConnector.ErrorBytesMax + 1)),
            (failedTest.Succeeded, failedTest.Failure, testHandler.Requests, testError.BytesServed));
        Assert.Equal($"The reply is longer than {OpenAiCompatibleConnector.ErrorBytesMax} bytes: it was not read further.", failedTest.Detail);
    }

    private sealed class CountingWrapper(Stream inner, Action<int> onRead) : Stream
    {
        public override bool CanRead => true;
        public override bool CanSeek => false;
        public override bool CanWrite => false;
        public override long Length => inner.Length;
        public override long Position { get => inner.Position; set => throw new NotSupportedException(); }

        public override int Read(byte[] buffer, int offset, int count)
        {
            var got = inner.Read(buffer, offset, count);
            onRead(got);
            return got;
        }

        public override void Flush() { }
        public override long Seek(long offset, SeekOrigin origin) => throw new NotSupportedException();
        public override void SetLength(long value) => throw new NotSupportedException();
        public override void Write(byte[] buffer, int offset, int count) => throw new NotSupportedException();
    }
}
