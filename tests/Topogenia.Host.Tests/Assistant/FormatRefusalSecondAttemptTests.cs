// FormatRefusalSecondAttemptTests.cs
// The outcome of the second attempt of an exchange after a refusal of the format (F-164, review of lot 10): what that attempt really gave (a reply cut by its ceiling, a refusal of the model) is said with the tokens of both attempts, for the three families of connectors; one bound of time for the whole exchange, both attempts included.

using System.Net;
using System.Text;
using System.Text.Json;
using Amazon.Runtime;
using Topogenia.Application.Assistant;
using Topogenia.Application.Ports;
using Topogenia.Assistant;

namespace Topogenia.Host.Tests.Assistant;

public sealed class FormatRefusalSecondAttemptTests
{
    private const string Key = "sk-test-second-0789";

    private const string SchemaRefused = """{"error":{"message":"Invalid schema for response_format 'reply': In context=(), 'additionalProperties' is required to be supplied and to be false.","type":"invalid_request_error"}}""";

    private const string GrammarRefused = """{"type":"error","error":{"type":"invalid_request_error","message":"The compiled grammar is too large, which would cause performance issues. Simplify your tool schemas or reduce the number of strict tools."}}""";

    private const string BedrockRefused = """{"message":"The JSON schema of outputConfig.textFormat is not supported for this model."}""";

    private const string BedrockModel = "global.anthropic.claude-sonnet-5-5";

    private const string BedrockCut = """
        {"output":{"message":{"role":"assistant","content":[{"text":"{\"form\":\"answer\",\"message\":\"Le d"}]}},
         "stopReason":"max_tokens","usage":{"inputTokens":900,"outputTokens":4000,"totalTokens":4900},"metrics":{"latencyMs":300}}
        """;

    private static CancellationToken Token => TestContext.Current.CancellationToken;

    private sealed record Answer(HttpStatusCode Status, string Body, string MediaType = "application/json", string? ErrorType = null);

    /// <summary>A handler that answers each request with the next of its answers, after a step of the time of the test when one is given.</summary>
    private sealed class Answering(ManualTime? time, TimeSpan step, params Answer[] answers) : HttpMessageHandler
    {
        public int Count { get; private set; }

        public Answering(params Answer[] answers)
            : this(null, TimeSpan.Zero, answers)
        {
        }

        protected override Task<HttpResponseMessage> SendAsync(HttpRequestMessage request, CancellationToken cancellationToken)
        {
            var answer = answers[Math.Min(Count, answers.Length - 1)];
            Count++;
            time?.Advance(step);
            cancellationToken.ThrowIfCancellationRequested();
            var response = new HttpResponseMessage(answer.Status) { Content = new StringContent(answer.Body, Encoding.UTF8, answer.MediaType) };
            if (answer.ErrorType is not null)
                response.Headers.Add("x-amzn-ErrorType", answer.ErrorType);
            return Task.FromResult(response);
        }
    }

    /// <summary>A clock of the test, moved by hand: its timers fire when it passes their time.</summary>
    private sealed class ManualTime : TimeProvider
    {
        private readonly List<Alarm> alarms = [];
        private readonly Lock gate = new();

        public DateTimeOffset Now { get; private set; } = new(2026, 11, 29, 8, 0, 0, TimeSpan.Zero);

        public override DateTimeOffset GetUtcNow() => Now;

        public override ITimer CreateTimer(TimerCallback callback, object? state, TimeSpan dueTime, TimeSpan period)
        {
            var alarm = new Alarm(this, callback, state);
            lock (gate)
                alarms.Add(alarm);
            alarm.Change(dueTime, period);
            return alarm;
        }

        public void Advance(TimeSpan by)
        {
            Alarm[] armed;
            lock (gate)
            {
                Now += by;
                armed = [.. alarms];
            }
            foreach (var alarm in armed)
                alarm.FireIfDue(Now);
        }

        private void Remove(Alarm alarm)
        {
            lock (gate)
                alarms.Remove(alarm);
        }

        private sealed class Alarm(ManualTime time, TimerCallback callback, object? state) : ITimer
        {
            private DateTimeOffset? due;

            public bool Change(TimeSpan dueTime, TimeSpan period)
            {
                due = dueTime == Timeout.InfiniteTimeSpan ? null : time.Now + dueTime;
                return true;
            }

            public void FireIfDue(DateTimeOffset at)
            {
                if (due is not { } when || when > at)
                    return;
                due = null;
                callback(state);
            }

            public void Dispose() => time.Remove(this);

            public ValueTask DisposeAsync()
            {
                Dispose();
                return ValueTask.CompletedTask;
            }
        }
    }

    private sealed class SilentProgress : IProgress<AssistantProgress>
    {
        public void Report(AssistantProgress value)
        {
        }
    }

    private sealed class Factory(HttpMessageHandler handler) : HttpClientFactory
    {
        public override HttpClient CreateHttpClient(IClientConfig clientConfig) => new(handler, disposeHandler: false);

        public override bool UseSDKHttpClientCaching(IClientConfig clientConfig) => false;

        public override bool DisposeHttpClientsAfterUse(IClientConfig clientConfig) => true;
    }

    private static AssistantPrompt Prompt() =>
        new(AssistantIntent.Ask, AssistantScope.Map, [AssistantForm.Answer], "=== project.json ===\n{}", AssistantSchemaFormat.Package, [], "Facturation",
            """{"format":"topogenia"}""", ["FAC-E004"], "Combien d'étapes ?", 16000);

    /// <summary>A completion of the Chat Completions API that stopped for <paramref name="reason"/>, 900 tokens read and 4 000 written.</summary>
    private static string Completion(string reason, object? refusal = null) => JsonSerializer.Serialize(new
    {
        id = "chatcmpl-1", model = "gpt-5.6-sol",
        choices = new[] { new { index = 0, message = new { role = "assistant", content = "{\"form\":\"answer\",\"message\":\"Le d", refusal }, finish_reason = reason } },
        usage = new { prompt_tokens = 900, completion_tokens = 4000 },
    });

    /// <summary>The stream of Anthropic of a reply cut by its ceiling, 900 tokens read and 4 000 written.</summary>
    private static string CutStream() =>
        "event: message_start\ndata: {\"type\":\"message_start\",\"message\":{\"id\":\"msg_1\",\"type\":\"message\",\"role\":\"assistant\",\"model\":\"claude-opus-5-5\",\"content\":[],\"stop_reason\":null,\"stop_sequence\":null,\"usage\":{\"input_tokens\":900,\"output_tokens\":1}}}\n\n"
        + "event: content_block_start\ndata: {\"type\":\"content_block_start\",\"index\":0,\"content_block\":{\"type\":\"text\",\"text\":\"\"}}\n\n"
        + "event: content_block_delta\ndata: {\"type\":\"content_block_delta\",\"index\":0,\"delta\":{\"type\":\"text_delta\",\"text\":\"{\\\"form\\\":\\\"answer\\\"\"}}\n\n"
        + "event: content_block_stop\ndata: {\"type\":\"content_block_stop\",\"index\":0}\n\n"
        + "event: message_delta\ndata: {\"type\":\"message_delta\",\"delta\":{\"stop_reason\":\"max_tokens\",\"stop_sequence\":null},\"usage\":{\"output_tokens\":4000}}\n\n"
        + "event: message_stop\ndata: {\"type\":\"message_stop\"}\n\n";

    private static Task<AssistantExchangeOutcome> OpenAiAsync(Answering handler, TimeProvider? time = null) =>
        new OpenAiCompatibleConnector(AssistantConnector.OpenAi, handler, time).ExchangeAsync(
            new AssistantConnection(AssistantSettings.Default with { Connector = AssistantConnector.OpenAi, Model = "gpt-5.6-sol" }, Key), Prompt(), new SilentProgress(), Token);

    private static (bool, string?, int, int) Said(AssistantExchangeOutcome outcome) =>
        (outcome.Succeeded, outcome.Failure, outcome.Usage.InputTokens, outcome.Usage.OutputTokens);

    [Fact]
    public async Task A_second_attempt_cut_by_the_ceiling_says_it_and_keeps_its_tokens()
    {
        var handler = new Answering(new Answer(HttpStatusCode.BadRequest, SchemaRefused), new Answer(HttpStatusCode.OK, Completion("length")));

        var outcome = await OpenAiAsync(handler);

        Assert.Equal(2, handler.Count);
        Assert.Equal((false, AssistantFailures.Truncated, 900, 4000), Said(outcome));
    }

    [Fact]
    public async Task A_second_attempt_declined_by_the_model_says_it_with_its_words_and_its_tokens()
    {
        var handler = new Answering(new Answer(HttpStatusCode.BadRequest, SchemaRefused),
            new Answer(HttpStatusCode.OK, Completion("stop", "Je ne peux pas répondre à cette demande.")));

        var outcome = await OpenAiAsync(handler);

        Assert.Equal((false, AssistantFailures.Declined, 900, 4000), Said(outcome));
        Assert.Contains("Je ne peux pas répondre", outcome.Detail, StringComparison.Ordinal);
        Assert.DoesNotContain("Invalid schema", outcome.Detail, StringComparison.Ordinal);
    }

    [Fact]
    public async Task A_second_attempt_of_anthropic_cut_by_the_ceiling_says_it_and_keeps_its_tokens()
    {
        var handler = new Answering(new Answer(HttpStatusCode.BadRequest, GrammarRefused), new Answer(HttpStatusCode.OK, CutStream(), "text/event-stream"));

        var outcome = await new AnthropicConnector(new HttpClient(handler)).ExchangeAsync(
            new AssistantConnection(AssistantSettings.Default with { Connector = AssistantConnector.Anthropic, Model = "claude-opus-5-5" }, Key), Prompt(), new SilentProgress(), Token);

        Assert.Equal(2, handler.Count);
        Assert.Equal((false, AssistantFailures.Truncated, 900, 4000), Said(outcome));
    }

    [Fact]
    public async Task A_second_attempt_of_bedrock_cut_by_the_ceiling_says_it_and_keeps_its_tokens()
    {
        var handler = new Answering(new Answer(HttpStatusCode.BadRequest, BedrockRefused, ErrorType: "ValidationException"), new Answer(HttpStatusCode.OK, BedrockCut));

        var outcome = await new BedrockConnector(new Factory(handler), _ => new BasicAWSCredentials("TESTACCESSKEY", "test-secret-key")).ExchangeAsync(
            new AssistantConnection(AssistantSettings.Default with { Connector = AssistantConnector.Bedrock, Model = BedrockModel, Region = "eu-central-1", AwsProfile = "profil-fictif" }, null),
            Prompt(), new SilentProgress(), Token);

        Assert.Equal(2, handler.Count);
        Assert.Equal((false, AssistantFailures.Truncated, 900, 4000), Said(outcome));
    }

    /// <summary>
    /// Ten minutes for the refusal, ten more for the second attempt: twenty in all, past the bound of the exchange
    /// (fifteen), which the second attempt shares with the first instead of starting a new one.
    /// </summary>
    [Fact]
    public async Task Both_attempts_of_a_chat_completions_api_share_one_bound_of_time()
    {
        var time = new ManualTime();
        var handler = new Answering(time, TimeSpan.FromMinutes(10),
            new Answer(HttpStatusCode.BadRequest, SchemaRefused), new Answer(HttpStatusCode.OK, Completion("stop")));

        var outcome = await OpenAiAsync(handler, time);

        Assert.Equal(2, handler.Count);
        Assert.Equal((false, AssistantFailures.Unreachable), (outcome.Succeeded, outcome.Failure));
        Assert.Equal(TimeSpan.FromMinutes(15), AnthropicConnector.ExchangeLimit);
    }
}
