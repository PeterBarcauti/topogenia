// ProviderRefusalSignaturesTests.cs
// The refusals of a provider decided on precise signatures (3.7, lot D, after its review): a right inside the organisation of the customer, a ceiling of spending the customer set, a parameter refused and a content filtered are never the refusal of the account; a credit spent is a limit under any status; a wrong address and a place not served are neither the model nor the key. Each sentence says how sure it is: true, plausible or from memory, as the review gave it.

using System.Net;
using System.Text;
using System.Text.Json;
using Amazon.Runtime;
using Topogenia.Application.Assistant;
using Topogenia.Application.Ports;
using Topogenia.Assistant;

namespace Topogenia.Host.Tests.Assistant;

public sealed class ProviderRefusalSignaturesTests
{
    // A key that holds no word of the messages below: a word that holds a part of the key is taken out of what is relayed.
    private const string Key = "zq-7781-0123456";

    private static CancellationToken Token => TestContext.Current.CancellationToken;

    /// <summary>A handler that answers each request with the status and the body given, with the type of error of AWS when one is given.</summary>
    private sealed class Answering(HttpStatusCode status, string body, string? errorType = null, string media = "application/json") : HttpMessageHandler
    {
        protected override Task<HttpResponseMessage> SendAsync(HttpRequestMessage request, CancellationToken cancellationToken)
        {
            var response = new HttpResponseMessage(status) { Content = new StringContent(body, Encoding.UTF8, media) };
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

    private static async Task<(string? Failure, string? Detail)> BedrockAsync(HttpStatusCode status, string errorType, string message)
    {
        var connector = new BedrockConnector(new Factory(new Answering(status, JsonSerializer.Serialize(new { message }), errorType)), _ => new BasicAWSCredentials("TESTACCESSKEY", "test-secret-key"));
        var connection = new AssistantConnection(
            AssistantSettings.Default with { Connector = AssistantConnector.Bedrock, Model = "global.anthropic.claude-sonnet-5-5", Region = "eu-central-1", AwsProfile = "profil-fictif" }, null);
        var tested = await connector.TestAsync(connection, Token);
        Assert.False(tested.Succeeded);
        return (tested.Failure, tested.Detail);
    }

    private static async Task<(string? Failure, string? Detail)> CompatibleAsync(int status, string body, string media = "application/json")
    {
        var connection = new AssistantConnection(AssistantSettings.Default with { Connector = AssistantConnector.OpenAi, Model = "gpt-5.6-sol" }, Key);
        var tested = await new OpenAiCompatibleConnector(AssistantConnector.OpenAi, new Answering((HttpStatusCode)status, body, null, media)).TestAsync(connection, Token);
        Assert.False(tested.Succeeded);
        return (tested.Failure, tested.Detail);
    }

    private static string Error(string message) => JsonSerializer.Serialize(new { error = new { message } });

    /// <summary>
    /// A right the organisation of the customer refuses to its own identity (a policy of IAM, a service control policy)
    /// names an account, an organisation or a role beside « not authorized »: it stays an identity refused, which the
    /// customer mends, never an account the provider closed.
    /// </summary>
    [Theory]
    // The form of IAM is true; its end « in this organization » is the example of the review (plausible).
    [InlineData("User: arn:aws:sts::000000000000:assumed-role/dev/exemple is not authorized to perform: bedrock:InvokeModel on resource: " +
        "arn:aws:bedrock:eu-central-1::foundation-model/exemple with an explicit deny in a service control policy in this organization")]
    // Plausible (review: « any message that says in account N is not authorized to perform »).
    [InlineData("User: arn:aws:iam::000000000000:user/exemple in account 000000000000 is not authorized to perform: bedrock:InvokeModel")]
    // The sentence of IAM is true; the name of the role, which holds the word « account », is made for this test.
    [InlineData("User: arn:aws:sts::000000000000:assumed-role/account-admin/exemple is not authorized to perform: bedrock:InvokeModel on resource: " +
        "arn:aws:bedrock:eu-central-1::foundation-model/exemple because no identity-based policy allows the bedrock:InvokeModel action")]
    // Made for this test: the signature of IAM beside a sentence that alone would be the account refused.
    [InlineData("User: arn:aws:iam::000000000000:user/exemple is not authorized to perform: bedrock:InvokeModel. Model access is denied by an explicit deny in a service control policy.")]
    public async Task A_right_refused_inside_the_organisation_of_the_customer_is_an_identity_refused_never_the_account(string message)
    {
        Assert.Equal((AssistantFailures.Refused, message), await BedrockAsync(HttpStatusCode.Forbidden, "AccessDeniedException", message));
    }

    /// <summary>What AWS says of an account or of a way of payment it refuses, and of a request it refuses for another reason.</summary>
    [Theory]
    // First sentence true (review); the two that follow are from memory.
    [InlineData(HttpStatusCode.Forbidden, "AccessDeniedException",
        "Model access is denied due to INVALID_PAYMENT_INSTRUMENT:A valid payment instrument must be provided. Your AWS Marketplace subscription for this model cannot be completed at this time. " +
        "If you recently fixed this issue, try again after 15 minutes.", ProviderFailures.AccountRefused)]
    // Plausible: the review says such a refusal may name a « credit card »; the sentence is made for this test.
    [InlineData(HttpStatusCode.Forbidden, "AccessDeniedException", "Model access is denied due to INVALID_PAYMENT_INSTRUMENT: the credit card on file was declined.", ProviderFailures.AccountRefused)]
    // Plausible (review: what AWS answers to the accounts of a reseller).
    [InlineData(HttpStatusCode.Forbidden, "AccessDeniedException", "This model is unavailable for AWS Marketplace channel program accounts.", ProviderFailures.AccountRefused)]
    // Plausible (review: the true sentence without its article).
    [InlineData(HttpStatusCode.Forbidden, "AccessDeniedException", "You don't have access to model anthropic.claude-sonnet-5-5.", ProviderFailures.AccountRefused)]
    // True without its full stop (review); the full stop is added here.
    [InlineData(HttpStatusCode.BadRequest, "ValidationException", "Operation not allowed.", ProviderFailures.AccountRefused)]
    // Made for this test: the words of the account frozen, followed by a parameter refused.
    [InlineData(HttpStatusCode.BadRequest, "ValidationException", "Operation not allowed for this request: the system role is not supported.", AssistantFailures.Other)]
    public async Task Bedrock_reads_the_account_on_its_own_sentences_only(HttpStatusCode status, string errorType, string message, string failure)
    {
        Assert.Equal((failure, message), await BedrockAsync(status, errorType, message));
    }

    /// <summary>
    /// A ceiling of spending the customer set, a credit spent and a quota are a limit under any status, never the account
    /// refused nor the key refused; an account closed for a payment not made is the account refused, never the key.
    /// </summary>
    [Theory]
    // Plausible (review, Anthropic).
    [InlineData(400, "Your workspace has reached its monthly spend limit and API access is temporarily disabled.", AssistantFailures.Limited)]
    // True (review, Anthropic); the date is an example.
    [InlineData(400, "You have reached your specified workspace API usage limits. You will regain access on 2027-01-01 at 00:00 UTC.", AssistantFailures.Limited)]
    // Plausible (review, OpenAI).
    [InlineData(403, "You reached your organization's monthly spending limit. Billing is restricted until increased.", AssistantFailures.Limited)]
    // Plausible (review, Mistral and OpenRouter).
    [InlineData(403, "Workspace spend limit exceeded; requests are temporarily blocked.", AssistantFailures.Limited)]
    // From memory (lot D): two causes in one message; in doubt it is the limit, which never sends to the provider for nothing.
    [InlineData(403, "Inactive subscription or usage limit reached.", AssistantFailures.Limited)]
    // Plausible (review: a compatible provider that answers 403 to a credit spent).
    [InlineData(403, "Insufficient credit balance", AssistantFailures.Limited)]
    // Made around the words of the review « (quota set to 0) ».
    [InlineData(403, "Access denied for this account (quota set to 0).", AssistantFailures.Limited)]
    // Plausible (review: an account suspended for an « unpaid balance »).
    [InlineData(403, "Your account is suspended because of an unpaid balance.", ProviderFailures.AccountRefused)]
    // Plausible (review, OpenAI and compatible providers).
    [InlineData(401, "Your account has been terminated.", ProviderFailures.AccountRefused)]
    [InlineData(401, "This account has been banned", ProviderFailures.AccountRefused)]
    // From memory (lot D), without its second cause.
    [InlineData(403, "Inactive subscription.", ProviderFailures.AccountRefused)]
    public async Task A_ceiling_of_spending_is_a_limit_and_an_account_closed_is_never_the_key(int status, string message, string failure)
    {
        Assert.Equal((failure, message), await CompatibleAsync(status, Error(message)));
    }

    /// <summary>A parameter refused, a content filtered and the models a project of the customer allows are not the account refused.</summary>
    [Theory]
    // Plausible (review).
    [InlineData(400, "Operation not allowed for model o1-mini: system role is not supported", AssistantFailures.Other)]
    [InlineData(400, "Invalid argument: Operation not allowed when tools are empty", AssistantFailures.Other)]
    // Given as true by the review (the content filter of Azure OpenAI).
    [InlineData(400, "The response was filtered due to the prompt triggering Azure OpenAI's content management policy. Your subscription is subject to content filtering; " +
        "modify your prompt and retry. (blocked)", AssistantFailures.Other)]
    // Made for this test: the signature of a content filtered beside a sentence that alone would be the account refused.
    [InlineData(400, "Model access is denied for this request: it was filtered by the content management policy.", AssistantFailures.Other)]
    // Plausible (review); the name of the project is an example.
    [InlineData(400, "In this project, reasoning_effort is not allowed with temperature", AssistantFailures.Other)]
    [InlineData(400, "Image input is not enabled for this model in your project", AssistantFailures.Other)]
    [InlineData(400, "Your request in project 'conges' was blocked by safety filters", AssistantFailures.Other)]
    // Plausible (review): the list of models the administrator of the customer ticked for the project.
    [InlineData(403, "Project proj_123 is not allowed to use model o3", AssistantFailures.Refused)]
    public async Task A_parameter_refused_a_content_filtered_and_a_choice_of_the_customer_are_not_the_account_refused(int status, string message, string failure)
    {
        Assert.Equal((failure, message), await CompatibleAsync(status, Error(message)));
    }

    /// <summary>
    /// The address of a compatible provider is typed by the administrator: a thing not found whose message names no model
    /// is the address, said as another failure with the words of the server, never a model unknown. A place the provider
    /// does not serve is neither the key nor the account.
    /// </summary>
    [Theory]
    // True (a Go server, the address without its /v1), as plain text.
    [InlineData(404, "404 page not found", "text/plain", AssistantFailures.Other)]
    // True (an Express server), as plain text.
    [InlineData(404, "Cannot POST /chat/completions", "text/plain", AssistantFailures.Other)]
    // True (Azure OpenAI names its deployment): the model stays unknown.
    [InlineData(404, """{"error":{"message":"The API deployment for this resource does not exist."}}""", "application/json", AssistantFailures.ModelUnknown)]
    // True (Ollama).
    [InlineData(404, """{"error":{"message":"model 'llama9' not found, try pulling it first"}}""", "application/json", AssistantFailures.ModelUnknown)]
    // True (review, OpenAI).
    [InlineData(403, """{"error":{"message":"Country, region, or territory not supported"}}""", "application/json", AssistantFailures.Other)]
    // True for its words (review, Gemini); the status 403 is the one the review gives.
    [InlineData(403, """{"error":{"message":"User location is not supported for the API use."}}""", "application/json", AssistantFailures.Other)]
    public async Task A_wrong_address_is_not_a_model_unknown_and_a_place_not_served_is_not_a_key_refused(int status, string body, string media, string failure)
    {
        var (said, detail) = await CompatibleAsync(status, body, media);
        Assert.Equal(failure, said);
        Assert.False(string.IsNullOrWhiteSpace(detail));
    }
}
