// AccountRefusalTests.cs
// The refusal of the account told apart from the model unknown, the key refused and the quota, by each of the three connectors, on answers of the providers played by the tests: no request leaves the machine (3.7, lot D).

using System.Net;
using System.Text;
using System.Text.Json;
using Amazon.Runtime;
using Topogenia.Application.Assistant;
using Topogenia.Application.Ports;
using Topogenia.Assistant;

namespace Topogenia.Host.Tests.Assistant;

public sealed class AccountRefusalTests
{
    // A key that holds no word of the messages below: a word that holds a part of the key is taken out of what is relayed.
    private const string Key = "sk-test-d3-0123456";

    private const string BedrockModel = "global.anthropic.claude-sonnet-5-5";

    private static CancellationToken Token => TestContext.Current.CancellationToken;

    /// <summary>A handler that answers each request with the status and the body given, with the type of error of AWS when one is given.</summary>
    private sealed class Answering(HttpStatusCode status, string body, string? errorType = null) : HttpMessageHandler
    {
        public int Requests { get; private set; }

        protected override Task<HttpResponseMessage> SendAsync(HttpRequestMessage request, CancellationToken cancellationToken)
        {
            Requests++;
            var response = new HttpResponseMessage(status) { Content = new StringContent(body, Encoding.UTF8, "application/json") };
            if (errorType is not null)
                response.Headers.Add("x-amzn-ErrorType", errorType);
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

    private static AssistantPrompt Prompt() =>
        new(AssistantIntent.Ask, AssistantScope.Map, [AssistantForm.Answer], "=== project.json ===\n{}", AssistantSchemaFormat.Package, [], "Facturation",
            """{"format":"topogenia"}""", [], "Combien d'etapes ?", 16000);

    private static BedrockConnector Bedrock(HttpMessageHandler handler) =>
        new(new Factory(handler), _ => new BasicAWSCredentials("TESTACCESSKEY", "test-secret-key"));

    private static AssistantConnection BedrockConnection() =>
        new(AssistantSettings.Default with { Connector = AssistantConnector.Bedrock, Model = BedrockModel, Region = "eu-central-1", AwsProfile = "profil-fictif" }, null);

    /// <summary>
    /// What AWS answers when it closes Bedrock to an account, or a model to it, comes under three types of error (a
    /// validation, a resource not found, an access denied): each is the refusal of the account, never a model unknown nor a
    /// key refused, and the sentence of AWS is relayed under it. A model that is none, an identity without the right and a
    /// request refused for another reason keep their own codes.
    /// </summary>
    [Theory]
    // The certainty of each sentence is the one the review of the lot gives. True word for word (read on 28/12).
    [InlineData(HttpStatusCode.BadRequest, "ValidationException", "Error 002: Access to Bedrock models is not allowed for this account.", ProviderFailures.AccountRefused)]
    // True word for word, without a full stop.
    [InlineData(HttpStatusCode.BadRequest, "ValidationException", "Operation not allowed", ProviderFailures.AccountRefused)]
    // Doubtful, from memory: AWS rather answers an access denied on the payment instrument.
    [InlineData(HttpStatusCode.BadRequest, "ValidationException", "This model is not available for this account. Please contact AWS Sales.", ProviderFailures.AccountRefused)]
    // The first sentence is true word for word; the second is not the one of AWS.
    [InlineData(HttpStatusCode.BadRequest, "ValidationException", "Your account is currently being verified. Please try again later.", ProviderFailures.AccountRefused)]
    // True (a variant says « If you have not already done so, please fill out »).
    [InlineData(HttpStatusCode.NotFound, "ResourceNotFoundException",
        "Model use case details have not been submitted for this account. Fill out the Anthropic use case details form before using the model.", ProviderFailures.AccountRefused)]
    // True word for word.
    [InlineData(HttpStatusCode.Forbidden, "AccessDeniedException", "You don't have access to the model with the specified model ID.", ProviderFailures.AccountRefused)]
    // A sentence from memory, which the review of the lot holds very doubtful (IAM always names its principal): in doubt, an identity refused.
    [InlineData(HttpStatusCode.Forbidden, "AccessDeniedException", "Your account is not authorized to invoke this API operation.", AssistantFailures.Refused)]
    // The seven sentences that follow are true (IAM, the signature, the runtime of Bedrock); the last one has « for this account » added for the test.
    [InlineData(HttpStatusCode.Forbidden, "AccessDeniedException",
        "User: arn:aws:iam::000000000000:user/exemple is not authorized to perform: bedrock:InvokeModel because no identity-based policy allows the bedrock:InvokeModel action",
        AssistantFailures.Refused)]
    [InlineData(HttpStatusCode.Forbidden, "InvalidSignatureException", "The request signature we calculated does not match the signature you provided.", AssistantFailures.Refused)]
    [InlineData(HttpStatusCode.BadRequest, "ValidationException", "The provided model identifier is invalid.", AssistantFailures.ModelUnknown)]
    [InlineData(HttpStatusCode.BadRequest, "ValidationException",
        "Invocation of model ID anthropic.claude-sonnet-5-5 with on-demand throughput isn't supported. Retry your request with the ID or ARN of an inference profile that contains this model.",
        AssistantFailures.ModelUnknown)]
    [InlineData(HttpStatusCode.NotFound, "ResourceNotFoundException", "Could not resolve the foundation model from the provided model identifier.", AssistantFailures.ModelUnknown)]
    [InlineData(HttpStatusCode.BadRequest, "ValidationException", "Input is too long for requested model.", AssistantFailures.Other)]
    [InlineData(HttpStatusCode.TooManyRequests, "ThrottlingException", "Too many requests for this account, please wait before trying again.", AssistantFailures.Limited)]
    public async Task Bedrock_tells_the_refusal_of_the_account_from_a_model_unknown_with_the_sentence_of_aws(HttpStatusCode status, string errorType, string message, string failure)
    {
        var body = JsonSerializer.Serialize(new { message });
        var tested = await Bedrock(new Answering(status, body, errorType)).TestAsync(BedrockConnection(), Token);
        Assert.Equal((false, failure, message), (tested.Succeeded, tested.Failure, tested.Detail));
        // An exchange of the panel says the same, after its own attempts on a limit.
        var exchanged = await Bedrock(new Answering(status, body, errorType)).ExchangeAsync(BedrockConnection(), Prompt(), new Silent(), Token);
        Assert.Equal((false, failure, message), (exchanged.Succeeded, exchanged.Failure, exchanged.Detail));
    }

    [Fact]
    public async Task The_refusal_of_the_account_by_bedrock_is_said_after_one_request_of_a_test()
    {
        var handler = new Answering(HttpStatusCode.BadRequest, """{"message":"Error 002: Access to Bedrock models is not allowed for this account."}""", "ValidationException");
        var tested = await Bedrock(handler).TestAsync(BedrockConnection(), Token);
        Assert.Equal(ProviderFailures.AccountRefused, tested.Failure);
        Assert.Equal(1, handler.Requests);
    }

    /// <summary>
    /// The API of Anthropic: an organisation disabled is the refusal of the account, under a request refused (400) as under
    /// a permission refused (403); a key without the permission stays a key refused, a credit spent a limit, a model that
    /// is none a model unknown.
    /// </summary>
    [Theory]
    [InlineData(HttpStatusCode.BadRequest, "invalid_request_error", "This organization has been disabled.", ProviderFailures.AccountRefused)]
    [InlineData(HttpStatusCode.Forbidden, "permission_error", "This organization has been disabled.", ProviderFailures.AccountRefused)]
    [InlineData(HttpStatusCode.Forbidden, "permission_error", "Your API key does not have permission to use the specified resource.", AssistantFailures.Refused)]
    [InlineData(HttpStatusCode.Unauthorized, "authentication_error", "invalid x-api-key", AssistantFailures.Refused)]
    [InlineData(HttpStatusCode.BadRequest, "invalid_request_error", "Your credit balance is too low to access the Anthropic API.",
        AssistantFailures.Limited)]
    [InlineData(HttpStatusCode.NotFound, "not_found_error", "model: claude-unknown", AssistantFailures.ModelUnknown)]
    public async Task Anthropic_tells_the_refusal_of_the_account_from_a_key_refused_a_credit_spent_and_a_model_unknown(HttpStatusCode status, string type, string message, string failure)
    {
        var body = JsonSerializer.Serialize(new { type = "error", error = new { type, message } });
        var connection = new AssistantConnection(AssistantSettings.Default with { Connector = AssistantConnector.Anthropic, Model = "claude-opus-5-5" }, Key);
        var tested = await new AnthropicConnector(new HttpClient(new Answering(status, body))).TestAsync(connection, Token);
        Assert.Equal((false, failure), (tested.Succeeded, tested.Failure));
        Assert.Contains(message, tested.Detail, StringComparison.Ordinal);
    }

    /// <summary>
    /// The providers of the Chat Completions API: an account, an organisation, a project or a subscription closed, not
    /// verified or not allowed is the refusal of the account, whatever the status it comes under; a key refused stays one
    /// even when its message names the page of the account, a model that is none a model unknown, a quota a limit.
    /// </summary>
    [Theory]
    [InlineData(403, "Your organization must be verified to use the model `gpt-9`.", ProviderFailures.AccountRefused)]
    [InlineData(401, "This account has been deactivated.", ProviderFailures.AccountRefused)]
    [InlineData(403, "Generative Language API has not been used in project 987654 before or it is disabled.", ProviderFailures.AccountRefused)]
    // From memory; with its second cause (« or usage limit reached ») it is a limit: ProviderRefusalSignaturesTests.
    [InlineData(403, "Inactive subscription.", ProviderFailures.AccountRefused)]
    [InlineData(400, "This organization has been disabled.", ProviderFailures.AccountRefused)]
    [InlineData(404, "The model `gpt-9` is not available for your organization.", ProviderFailures.AccountRefused)]
    [InlineData(401, "Incorrect API key provided. You can find your API key on the page of your account, which is not disabled.", AssistantFailures.Refused)]
    [InlineData(403, "Forbidden", AssistantFailures.Refused)]
    [InlineData(404, "The model `gpt-9` does not exist or you do not have access to it.", AssistantFailures.ModelUnknown)]
    [InlineData(429, "You exceeded your current quota, please check your plan and billing details.", AssistantFailures.Limited)]
    [InlineData(400, "Your account has no credit left: it is suspended until a payment.", AssistantFailures.Limited)]
    public async Task A_provider_of_the_chat_completions_tells_the_refusal_of_the_account_from_the_key_the_model_and_the_quota(int status, string message, string failure)
    {
        var body = JsonSerializer.Serialize(new { error = new { message } });
        var connection = new AssistantConnection(AssistantSettings.Default with { Connector = AssistantConnector.OpenAi, Model = "gpt-5.6-sol" }, Key);
        var tested = await new OpenAiCompatibleConnector(AssistantConnector.OpenAi, new Answering((HttpStatusCode)status, body)).TestAsync(connection, Token);
        Assert.Equal((false, failure, message), (tested.Succeeded, tested.Failure, tested.Detail));
    }
}
