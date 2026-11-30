// FormatRefusalTests.cs
// The second attempt of an exchange when the provider refuses the format imposed on the reply (F-164), on HTTP handlers of the tests for the three families of connectors: once, without the format, the schema told in the instructions; the reply read; the first refusal said when the second refuses the format too, a redirection said as it is; no attempt more on any other refusal, nor after a redirection, nor for a test.

using System.Net;
using System.Text;
using System.Text.Json;
using System.Text.Json.Nodes;
using Amazon.Runtime;
using Topogenia.Application.Assistant;
using Topogenia.Application.Ports;
using Topogenia.Assistant;

namespace Topogenia.Host.Tests.Assistant;

public sealed class FormatRefusalTests
{
    private const string Key = "sk-test-second-0456";

    private const string Envelope = """{"form":"answer","message":"OK","cited":[],"questions":[],"findings":[],"pmap":null}""";

    /// <summary>The heading of the schema told in the instructions, as DeepSeek and Qwen already receive it.</summary>
    private const string Told = "# The schema of your reply";

    /// <summary>A refusal of the schema by a provider of the Chat Completions API (the words of a strict schema refused).</summary>
    private const string SchemaRefused = """{"error":{"message":"Invalid schema for response_format 'reply': In context=(), 'additionalProperties' is required to be supplied and to be false.","type":"invalid_request_error"}}""";

    /// <summary>The refusal of Anthropic seen at the essay J6 of the 3.2 (F-161): a grammar compiled from the schema, too large.</summary>
    private const string GrammarRefused = """{"type":"error","error":{"type":"invalid_request_error","message":"The compiled grammar is too large, which would cause performance issues. Simplify your tool schemas or reduce the number of strict tools."}}""";

    private const string BedrockModel = "global.anthropic.claude-sonnet-5-5";

    private const string BedrockReply = """
        {"output":{"message":{"role":"assistant","content":[{"text":"{\"form\":\"answer\",\"message\":\"OK\",\"cited\":[],\"questions\":[],\"findings\":[],\"pmap\":null}"}]}},
         "stopReason":"end_turn","usage":{"inputTokens":21,"outputTokens":4,"totalTokens":25},"metrics":{"latencyMs":300}}
        """;

    private static CancellationToken Token => TestContext.Current.CancellationToken;

    /// <summary>A reply of a handler: its status, its body, its type of content, the type of error of AWS and the address of a redirection.</summary>
    private sealed record Answer(HttpStatusCode Status, string Body, string MediaType = "application/json", string? ErrorType = null, Uri? Location = null);

    /// <summary>A handler that answers each request with the next of its answers (the last one again), and keeps the requests with their bodies.</summary>
    private sealed class Answering(params Answer[] answers) : HttpMessageHandler
    {
        public List<(Uri Address, string Body)> Requests { get; } = [];

        protected override async Task<HttpResponseMessage> SendAsync(HttpRequestMessage request, CancellationToken cancellationToken)
        {
            Requests.Add((request.RequestUri!, request.Content is null ? "" : await request.Content.ReadAsStringAsync(cancellationToken)));
            var answer = answers[Math.Min(Requests.Count - 1, answers.Length - 1)];
            var response = new HttpResponseMessage(answer.Status) { Content = new StringContent(answer.Body, Encoding.UTF8, answer.MediaType) };
            if (answer.ErrorType is not null)
                response.Headers.Add("x-amzn-ErrorType", answer.ErrorType);
            if (answer.Location is not null)
                response.Headers.Location = answer.Location;
            return response;
        }
    }

    private sealed class SilentProgress : IProgress<AssistantProgress>
    {
        public void Report(AssistantProgress value)
        {
        }
    }

    /// <summary>The HTTP clients of the SDK of AWS, made on the handler of the test.</summary>
    private sealed class Factory(HttpMessageHandler handler) : HttpClientFactory
    {
        public override HttpClient CreateHttpClient(IClientConfig clientConfig) => new(handler, disposeHandler: false);

        public override bool UseSDKHttpClientCaching(IClientConfig clientConfig) => false;

        public override bool DisposeHttpClientsAfterUse(IClientConfig clientConfig) => true;
    }

    private static AssistantPrompt Prompt() =>
        new(AssistantIntent.Ask, AssistantScope.Map, [AssistantForm.Answer], "=== project.json ===\n{}", AssistantSchemaFormat.Package, [], "Facturation",
            """{"format":"topogenia"}""", ["FAC-E004"], "Combien d'étapes ?", 16000);

    /// <summary>A completion of the Chat Completions API whose message is the envelope.</summary>
    private static string Completion() => JsonSerializer.Serialize(new
    {
        id = "chatcmpl-1", model = "gpt-5.6-sol",
        choices = new[] { new { index = 0, message = new { role = "assistant", content = Envelope }, finish_reason = "stop" } },
        usage = new { prompt_tokens = 100, completion_tokens = 10 },
    });

    /// <summary>The stream of Anthropic of a reply whose text is the envelope.</summary>
    private static string Stream()
    {
        var text = JsonSerializer.Serialize(Envelope);
        return "event: message_start\ndata: {\"type\":\"message_start\",\"message\":{\"id\":\"msg_1\",\"type\":\"message\",\"role\":\"assistant\",\"model\":\"claude-opus-5-5\",\"content\":[],\"stop_reason\":null,\"stop_sequence\":null,\"usage\":{\"input_tokens\":10,\"output_tokens\":1}}}\n\n"
            + "event: content_block_start\ndata: {\"type\":\"content_block_start\",\"index\":0,\"content_block\":{\"type\":\"text\",\"text\":\"\"}}\n\n"
            + "event: content_block_delta\ndata: {\"type\":\"content_block_delta\",\"index\":0,\"delta\":{\"type\":\"text_delta\",\"text\":" + text + "}}\n\n"
            + "event: content_block_stop\ndata: {\"type\":\"content_block_stop\",\"index\":0}\n\n"
            + "event: message_delta\ndata: {\"type\":\"message_delta\",\"delta\":{\"stop_reason\":\"end_turn\",\"stop_sequence\":null},\"usage\":{\"output_tokens\":42}}\n\n"
            + "event: message_stop\ndata: {\"type\":\"message_stop\"}\n\n";
    }

    private static Task<AssistantExchangeOutcome> OpenAiAsync(Answering handler, AssistantConnector kind = AssistantConnector.OpenAi) =>
        new OpenAiCompatibleConnector(kind, handler).ExchangeAsync(
            new AssistantConnection(AssistantSettings.Default with { Connector = kind, Model = "gpt-5.6-sol" }, Key), Prompt(), new SilentProgress(), Token);

    private static Task<AssistantExchangeOutcome> AnthropicAsync(Answering handler) =>
        new AnthropicConnector(new HttpClient(handler)).ExchangeAsync(
            new AssistantConnection(AssistantSettings.Default with { Connector = AssistantConnector.Anthropic, Model = "claude-opus-5-5" }, Key), Prompt(), new SilentProgress(), Token);

    private static Task<AssistantExchangeOutcome> BedrockAsync(Answering handler) =>
        new BedrockConnector(new Factory(handler), _ => new BasicAWSCredentials("TESTACCESSKEY", "test-secret-key")).ExchangeAsync(
            new AssistantConnection(AssistantSettings.Default with { Connector = AssistantConnector.Bedrock, Model = BedrockModel, Region = "eu-central-1", AwsProfile = "profil-fictif" }, null),
            Prompt(), new SilentProgress(), Token);

    private static JsonNode Body(string text) => JsonNode.Parse(text)!;

    /// <summary>What a connector says of a redirection (`ProviderErrors.Redirection`, internal to the connectors), written here as the person reads it.</summary>
    private static string RedirectionSaid(int status) => $"HTTP {status}: the provider answered with a redirection, which is never followed.";

    [Theory]
    [InlineData(AssistantConnector.OpenAi)]
    [InlineData(AssistantConnector.DeepSeek)]
    public async Task A_format_refused_by_a_chat_completions_api_is_asked_once_again_without_a_format_the_schema_told_and_the_reply_read(AssistantConnector kind)
    {
        var handler = new Answering(new Answer(HttpStatusCode.BadRequest, SchemaRefused), new Answer(HttpStatusCode.OK, Completion()));

        var outcome = await OpenAiAsync(handler, kind);

        Assert.Equal((true, Envelope), (outcome.Succeeded, outcome.Text));
        Assert.Equal(2, handler.Requests.Count);
        var (first, second) = (Body(handler.Requests[0].Body), Body(handler.Requests[1].Body));
        Assert.NotNull(first["response_format"]);
        Assert.Null(second["response_format"]);
        var system = second["messages"]![0]!["content"]!.GetValue<string>();
        Assert.Contains(Told, system, StringComparison.Ordinal);
        Assert.Contains("\"form\"", system[system.IndexOf(Told, StringComparison.Ordinal)..], StringComparison.Ordinal);
        Assert.Equal(1, system.Split(Told).Length - 1);
        Assert.Equal(handler.Requests[0].Address, handler.Requests[1].Address);
    }

    [Fact]
    public async Task A_format_refused_twice_by_a_chat_completions_api_says_the_first_refusal_and_asks_no_third_time()
    {
        var handler = new Answering(new Answer(HttpStatusCode.BadRequest, SchemaRefused),
            new Answer(HttpStatusCode.UnprocessableEntity, """{"error":{"message":"response_format is not supported by this endpoint"}}"""), new Answer(HttpStatusCode.OK, Completion()));

        var outcome = await OpenAiAsync(handler);

        Assert.Equal((false, AssistantFailures.Other), (outcome.Succeeded, outcome.Failure));
        Assert.Contains("Invalid schema for response_format", outcome.Detail, StringComparison.Ordinal);
        Assert.Equal(2, handler.Requests.Count);
    }

    /// <summary>
    /// A refusal that is not the one of the format: the key, the model, the ceiling, the credit, a request refused that
    /// names no format, a status that is no request refused. Each is said after one request, as before (F-164).
    /// </summary>
    [Theory]
    [InlineData(400, """{"error":{"message":"This model's maximum context length is 128000 tokens. However, your messages resulted in 200000 tokens."}}""")]
    [InlineData(400, """{"error":{"message":"Incorrect API key provided for response_format requests."}}""")]
    [InlineData(400, """{"error":{"message":"Invalid model: gpt-9 does not take a json_schema."}}""")]
    [InlineData(400, """{"error":{"message":"max_tokens is too large for a structured output: at most 4096 completion tokens."}}""")]
    [InlineData(400, """{"error":{"message":"Your credit balance is too low to use a schema."}}""")]
    [InlineData(401, """{"error":{"message":"The schema of this request is not allowed for your key."}}""")]
    [InlineData(404, """{"error":{"message":"No response_format here."}}""")]
    public async Task Any_other_refusal_is_said_after_one_request_only(int status, string body)
    {
        var handler = new Answering(new Answer((HttpStatusCode)status, body), new Answer(HttpStatusCode.OK, Completion()));

        var outcome = await OpenAiAsync(handler);

        Assert.False(outcome.Succeeded);
        Assert.Single(handler.Requests);
    }

    [Fact]
    public async Task A_redirection_answered_to_the_second_attempt_is_followed_by_nothing_and_said()
    {
        var elsewhere = new Uri("https://api.host.example/v1/chat/completions");
        var handler = new Answering(new Answer(HttpStatusCode.BadRequest, SchemaRefused), new Answer(HttpStatusCode.Found, "", Location: elsewhere),
            new Answer(HttpStatusCode.OK, Completion()));

        var outcome = await OpenAiAsync(handler);

        // What the second attempt gave is said (review of lot 10, defect 2): a redirection, never followed.
        Assert.Equal((false, AssistantFailures.Unreachable, RedirectionSaid(302)), (outcome.Succeeded, outcome.Failure, outcome.Detail));
        Assert.Equal(2, handler.Requests.Count);
        Assert.DoesNotContain(handler.Requests, request => request.Address == elsewhere);
    }

    [Fact]
    public async Task A_test_of_the_connection_imposes_no_format_and_is_never_tried_again()
    {
        var handler = new Answering(new Answer(HttpStatusCode.BadRequest, SchemaRefused), new Answer(HttpStatusCode.OK, Completion()));

        var outcome = await new OpenAiCompatibleConnector(AssistantConnector.OpenAi, handler)
            .TestAsync(new AssistantConnection(AssistantSettings.Default with { Connector = AssistantConnector.OpenAi, Model = "gpt-5.6-sol" }, Key), Token);

        Assert.Equal((false, AssistantFailures.Other), (outcome.Succeeded, outcome.Failure));
        Assert.Single(handler.Requests);
    }

    [Fact]
    public async Task A_grammar_refused_by_anthropic_is_asked_once_again_without_a_format_the_schema_told_and_the_stream_read()
    {
        var handler = new Answering(new Answer(HttpStatusCode.BadRequest, GrammarRefused), new Answer(HttpStatusCode.OK, Stream(), "text/event-stream"));

        var outcome = await AnthropicAsync(handler);

        Assert.Equal((true, Envelope), (outcome.Succeeded, outcome.Text));
        Assert.Equal(2, handler.Requests.Count);
        var (first, second) = (Body(handler.Requests[0].Body), Body(handler.Requests[1].Body));
        Assert.NotNull(first["output_config"]!["format"]);
        Assert.Null(second["output_config"]!["format"]);
        Assert.NotNull(second["output_config"]!["effort"]);
        Assert.Contains(second["system"]!.AsArray(), block => block!["text"]!.GetValue<string>().StartsWith(Told, StringComparison.Ordinal));
        Assert.DoesNotContain(first["system"]!.AsArray(), block => block!["text"]!.GetValue<string>().StartsWith(Told, StringComparison.Ordinal));
    }

    [Fact]
    public async Task Anthropic_refusing_the_format_twice_says_the_first_refusal_and_any_other_refusal_is_said_after_one_request()
    {
        var twice = new Answering(new Answer(HttpStatusCode.BadRequest, GrammarRefused),
            new Answer(HttpStatusCode.BadRequest, """{"type":"error","error":{"type":"invalid_request_error","message":"output_config: unknown field"}}"""));
        var outcome = await AnthropicAsync(twice);
        Assert.Equal((false, AssistantFailures.Other), (outcome.Succeeded, outcome.Failure));
        Assert.Contains("compiled grammar is too large", outcome.Detail, StringComparison.Ordinal);
        Assert.Equal(2, twice.Requests.Count);

        var other = new Answering(new Answer(HttpStatusCode.BadRequest, """{"type":"error","error":{"type":"invalid_request_error","message":"thinking: this model does not support it"}}"""),
            new Answer(HttpStatusCode.OK, Stream(), "text/event-stream"));
        var refused = await AnthropicAsync(other);
        Assert.Equal((false, AssistantFailures.Other), (refused.Succeeded, refused.Failure));
        Assert.Single(other.Requests);
    }

    [Fact]
    public async Task A_format_refused_by_bedrock_is_asked_once_again_without_a_format_the_schema_told_and_the_reply_read()
    {
        var handler = new Answering(
            new Answer(HttpStatusCode.BadRequest, """{"message":"The JSON schema of outputConfig.textFormat is not supported for this model."}""", ErrorType: "ValidationException"),
            new Answer(HttpStatusCode.OK, BedrockReply));

        var outcome = await BedrockAsync(handler);

        Assert.Equal((true, Envelope), (outcome.Succeeded, outcome.Text));
        Assert.Equal(2, handler.Requests.Count);
        var (first, second) = (Body(handler.Requests[0].Body), Body(handler.Requests[1].Body));
        Assert.NotNull(first["outputConfig"]!["textFormat"]);
        Assert.Null(second["outputConfig"]?["textFormat"]);
        Assert.Contains(second["system"]!.AsArray(), block => block!["text"]?.GetValue<string>().StartsWith(Told, StringComparison.Ordinal) == true);
        Assert.All(handler.Requests, request => Assert.Equal("bedrock-runtime.eu-central-1.amazonaws.com", request.Address.Host));
    }

    /// <summary>
    /// The refusal of redirections by Bedrock (piece S4) holds on the second attempt too: a redirection answered to it,
    /// whatever its body, is not sent again where it points, and its body is never read as a reply.
    /// </summary>
    [Theory]
    [InlineData("")]
    [InlineData(BedrockReply)]
    public async Task A_redirection_answered_to_the_second_attempt_of_bedrock_is_not_followed_and_said(string body)
    {
        var elsewhere = new Uri("https://bedrock-runtime.eu-central-1.host.example/model/other/converse");
        var handler = new Answering(
            new Answer(HttpStatusCode.BadRequest, """{"message":"The JSON schema of outputConfig.textFormat is not supported for this model."}""", ErrorType: "ValidationException"),
            new Answer(HttpStatusCode.PermanentRedirect, body, Location: elsewhere), new Answer(HttpStatusCode.OK, BedrockReply));

        var outcome = await BedrockAsync(handler);

        Assert.False(outcome.Succeeded);
        Assert.Null(outcome.Text);
        Assert.Equal((AssistantFailures.Unreachable, RedirectionSaid(308)), (outcome.Failure, outcome.Detail));
        Assert.Equal(2, handler.Requests.Count);
        Assert.All(handler.Requests, request => Assert.Equal("bedrock-runtime.eu-central-1.amazonaws.com", request.Address.Host));
    }

    [Fact]
    public async Task Bedrock_refusing_another_way_says_it_after_one_request_only()
    {
        var handler = new Answering(new Answer(HttpStatusCode.BadRequest, """{"message":"The provided model identifier is invalid."}""", ErrorType: "ValidationException"),
            new Answer(HttpStatusCode.OK, BedrockReply));

        var outcome = await BedrockAsync(handler);

        Assert.Equal((false, AssistantFailures.ModelUnknown), (outcome.Succeeded, outcome.Failure));
        Assert.Single(handler.Requests);
    }
}
