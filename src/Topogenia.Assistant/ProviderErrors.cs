// ProviderErrors.cs
// The refusals of a provider turned into the codes the interface names: by the status, and by what its message says: the key, the ceiling of the reply, the account refused, the model, the credit (ADR 098; the account read on precise signatures, 3.7 lot D).

using System.Text.RegularExpressions;
using Topogenia.Application.Assistant;
using Topogenia.Application.Ports;

namespace Topogenia.Assistant;

/// <summary>
/// The code of a refusal. A request refused says why in its message only, and each provider words it in its way: a key
/// refused first (two makers answer 400 to a key that is none), then the ceiling (its message often names the model
/// too), then an account the provider refuses, then a model the provider does not have, then a credit spent. The word
/// `model` alone decides nothing: a provider names its model in many refusals (a context too long, a format or a
/// parameter it does not take). An account refused comes under any status (400, 401, 403, 404), and its message often
/// names the model it closes: it is read before the model, so that it is never said as a model unknown. It is read on
/// precise signatures, each within one sentence, and in doubt it is not said: the interface then sends the person to the
/// provider, which a right refused inside the organisation of the customer, a ceiling of spending it set itself, a
/// parameter refused or a content filtered do not ask for.
/// </summary>
internal static partial class ProviderErrors
{
    /// <summary>The most characters of a message that are read to class it.</summary>
    private const int Read = 4000;

    /// <summary>A message on the key: "Incorrect API key provided", "Please pass a valid API key", "Invalid Authentication".</summary>
    [GeneratedRegex(@"\bapi[ _-]?key\b|\binvalid authentication\b|\bauthentication fail", RegexOptions.IgnoreCase | RegexOptions.CultureInvariant)]
    private static partial Regex Key();

    /// <summary>
    /// A message on the ceiling of the reply: the name of its parameter (`max_tokens`, `max_completion_tokens`,
    /// `maxOutputTokens`, `num_predict`), "at most N completion tokens", "the maximum tokens you requested", or a
    /// context exceeded by the room kept for the completion.
    /// </summary>
    [GeneratedRegex(
        @"max_?(completion_?|output_?|new_?)?tokens|num_predict|\bat most [\d,. ]+(\w+ ){0,2}tokens\b|" +
        @"\bmaximum (allowed )?(number of )?((output|completion|generated|new) )?tokens\b|\bmaximum context length\b.{0,300}\bcompletion\b",
        RegexOptions.IgnoreCase | RegexOptions.CultureInvariant)]
    private static partial Regex Ceiling();

    /// <summary>
    /// A message that refuses a parameter itself, whatever its value ("Unsupported parameter: 'max_tokens' is not
    /// supported with this model"): the provider does not take that name, which lowering the ceiling would not mend.
    /// </summary>
    [GeneratedRegex(@"unsupported|not supported|unrecognized|unknown (parameter|argument|field)|extra inputs|extra_forbidden|not permitted", RegexOptions.IgnoreCase | RegexOptions.CultureInvariant)]
    private static partial Regex ParameterRefused();

    /// <summary>A message that says the provider does not have the model: "invalid model", "the model X does not exist", "model not found".</summary>
    [GeneratedRegex(
        @"\b(invalid|unknown|unsupported|unrecognized|no such)\s+model\b|\bmodel\b.{0,80}?(\bdoes not exist|\bdoesn't exist|\bnot exist|\bnot found|\bis not available)|" +
        @"\bnot found the model\b|model_not_found|invalid_model",
        RegexOptions.IgnoreCase | RegexOptions.CultureInvariant)]
    private static partial Regex UnknownModel();

    /// <summary>
    /// A message on what the account may still spend or ask: a credit (not a « credit card »), a balance (not one left
    /// unpaid), a quota, a ceiling of spending or of usage ("monthly spend limit", "API usage limits", "spending limit").
    /// A payment or a wait lifts it, or the customer who set the ceiling: it is a limit, under any status.
    /// </summary>
    [GeneratedRegex(
        @"\bcredits?\b(?!\s+cards?\b)|(?<!\b(unpaid|overdue|outstanding|past[ -]due)\s+)\bbalance\b|\bquota\b|" +
        @"\b(spend|spending|usage|billing|budget|hard)\s+limits?\b",
        RegexOptions.IgnoreCase | RegexOptions.CultureInvariant)]
    private static partial Regex Credit();

    /// <summary>
    /// A message that refuses the account itself, or closes the model to it, each signature within one sentence (no span
    /// crosses a full stop, a colon nor a semicolon): an account, an organisation, a subscription or a workspace said
    /// closed ("This organization has been disabled", "Your account has been terminated") or to verify ("Your account is
    /// currently being verified"), or named closed ("Inactive subscription"); a thing not allowed to it ("Access to
    /// Bedrock models is not allowed for this account", "unavailable for AWS Marketplace channel program accounts"); an
    /// API never opened in a project of Google; and the sentences of AWS that name no account: "Operation not allowed"
    /// when it is the whole message, "Model use case details have not been submitted", "Model access is denied", "You
    /// don't have access to the model", a payment instrument refused. A project alone decides nothing: its messages are
    /// most often a choice of the customer (a parameter, the models it allows, a content filtered).
    /// </summary>
    [GeneratedRegex(
        @"\b(accounts?|organi[sz]ations?|subscriptions?|workspaces?)\b[^.;:!?]{0,60}?\b((is|are|was|were|been)\s+(currently\s+|now\s+|permanently\s+)?" +
        @"(disabled|deactivated|suspended|terminated|banned|closed|blocked)|must be verified|being verified|(is|are) not (yet )?verified)\b|" +
        @"\b(inactive|disabled|deactivated|suspended|terminated|banned|closed|unverified)\s+(account|organi[sz]ation|subscription|workspace)\b|" +
        @"\bnot (allowed|available|enabled|permitted)\s+(for|in|on|to)\s+(this|your|the)\s+(account|organi[sz]ation|subscription|workspace)\b|" +
        @"\b(not available|unavailable)\s+for\b[^.;:!?]{0,60}?\baccounts?\b|\bhas not been used in project\b|" +
        @"^\s*(error\s+\d+:\s*)?operation not allowed\.?\s*$|\buse case details\b|\bmodel access is denied\b|" +
        @"\b(don't|do not|does not) have access to ((the|this)\s+)?model\b|\bpayment[ _]instrument\b",
        RegexOptions.IgnoreCase | RegexOptions.CultureInvariant)]
    private static partial Regex Account();

    /// <summary>
    /// The signature of a refusal that is not the provider's to lift, whatever else the message names: a right the
    /// organisation of the customer refuses to its own identity (a policy of IAM, a service control policy: "is not
    /// authorized to perform", "explicit deny"), or a content its filter stopped ("content management policy", "safety
    /// filters").
    /// </summary>
    [GeneratedRegex(
        @"\bnot authorized to perform\b|\bexplicit deny\b|\bservice control policy\b|\b(identity|resource)-based policy\b|\bpermissions boundary\b|\bsession policy\b|" +
        @"\bcontent (management|filter(s|ed|ing)?)\b|\bsafety filters?\b|\bwas filtered\b",
        RegexOptions.IgnoreCase | RegexOptions.CultureInvariant)]
    private static partial Regex NotTheProviders();

    /// <summary>A message on a place the provider does not serve: "Country, region, or territory not supported", "User location is not supported".</summary>
    [GeneratedRegex(@"\b(country|region|territory|location)\b[^.;:!?]{0,40}?\bnot (supported|allowed|available)\b", RegexOptions.IgnoreCase | RegexOptions.CultureInvariant)]
    private static partial Regex Place();

    /// <summary>A message that names a model or a deployment, as a thing not found does when the address is right.</summary>
    [GeneratedRegex(@"(?<![a-z])(models?|deployments?)(?![a-z])", RegexOptions.IgnoreCase | RegexOptions.CultureInvariant)]
    private static partial Regex NamesModel();

    /// <summary>
    /// A message of Bedrock that says the model is none it can call: its identifier is invalid or cannot be resolved, or
    /// it is a base identifier where the identifier of an inference profile is expected.
    /// </summary>
    [GeneratedRegex(@"\bmodel (identifier|id)\b|\binference profile\b|\bon-demand throughput\b|\bfoundation model\b", RegexOptions.IgnoreCase | RegexOptions.CultureInvariant)]
    private static partial Regex BedrockModel();

    /// <summary>
    /// A message on the format imposed on the reply (F-164): its schema, the parameter that carries it (`response_format`,
    /// `outputConfig.textFormat`, `output_config`), structured outputs, a grammar compiled from the schema ("The compiled
    /// grammar is too large", Anthropic, 12/11/2026).
    /// </summary>
    [GeneratedRegex(
        @"\bschemas?\b|json_?schema|json_?object|response_?(format|schema|mime_?type)|structured[ _-]?outputs?|output_?config|output_?format|text_?format|\bgrammar\b",
        RegexOptions.IgnoreCase | RegexOptions.CultureInvariant)]
    private static partial Regex Format();

    /// <summary>What is said of a redirection, which no connector follows: its status, in the place of the message of the provider.</summary>
    public static string Redirection(int status) => $"HTTP {status}: the provider answered with a redirection, which is never followed.";

    /// <summary>
    /// The code of a refusal of the provider by its status and by its message. An identity refused (401, 403) is the key,
    /// unless the message says a limit, a place not served (another failure, said with the words of the provider) or the
    /// account refused. A thing not found (404) is the model, unless the message refuses the account, or, for a
    /// provider whose address the administrator types (<paramref name="addressTyped"/>), names no model: the address is
    /// then the likely fault, said as another failure. A request refused (400, 422) is what its message says.
    /// </summary>
    public static string Of(int status, string? message, bool addressTyped = false) => status switch
    {
        401 or 403 => OfIdentityRefused(message),
        404 when RefusesAccount(message) => ProviderFailures.AccountRefused,
        404 => addressTyped && !NamesModel().IsMatch(Line(message)) ? AssistantFailures.Other : AssistantFailures.ModelUnknown,
        402 or 429 => AssistantFailures.Limited,
        400 or 422 => OfBadRequest(message),
        _ => AssistantFailures.Other,
    };

    /// <summary>
    /// The code of an identity refused (401, 403, an access denied of AWS), by what its message says: the key first, then
    /// a right refused inside the organisation of the customer (the identity still), a limit, a place not served, the
    /// account; the identity when the message says nothing of these.
    /// </summary>
    public static string OfIdentityRefused(string? message)
    {
        var said = Line(message);
        if (Key().IsMatch(said) || NotTheProviders().IsMatch(said))
            return AssistantFailures.Refused;
        if (Credit().IsMatch(said))
            return AssistantFailures.Limited;
        if (Place().IsMatch(said))
            return AssistantFailures.Other;
        return Account().IsMatch(said) ? ProviderFailures.AccountRefused : AssistantFailures.Refused;
    }

    /// <summary>The code of a request refused, by what its message says.</summary>
    public static string OfBadRequest(string? message)
    {
        var said = Line(message);
        if (Key().IsMatch(said))
            return AssistantFailures.Refused;
        if (MentionsCeiling(said))
            return ProviderFailures.CeilingRefused;
        if (RefusesAccount(said))
            return ProviderFailures.AccountRefused;
        if (UnknownModel().IsMatch(said))
            return AssistantFailures.ModelUnknown;
        return Credit().IsMatch(said) ? AssistantFailures.Limited : AssistantFailures.Other;
    }

    /// <summary>
    /// Whether a refusal is the one of the format imposed on the reply (F-164): a request refused (400, 422) that is
    /// neither the key, nor the ceiling, nor the model, nor the credit, and whose message names the format. Only such a
    /// refusal makes an exchange try once again, without the format; any other is said as it is.
    /// </summary>
    public static bool RefusesFormat(int status, string? message) =>
        status is 400 or 422 && OfBadRequest(message) == AssistantFailures.Other && Format().IsMatch(Line(message));

    /// <summary>
    /// The outcome of an exchange asked a second time without the format (F-164): what the second attempt gave (a reply, a
    /// reply cut by its ceiling, a refusal of the model, a redirection, a network that failed), said as it is; the first
    /// refusal only when the second attempt refused the format too, the cause of both. The tokens of both attempts are
    /// counted in either case, and the time is the one of the whole exchange.
    /// </summary>
    public static AssistantExchangeOutcome AfterSecondAttempt(AssistantExchangeOutcome first, AssistantExchangeOutcome second, bool secondRefusedFormat)
    {
        ArgumentNullException.ThrowIfNull(first);
        ArgumentNullException.ThrowIfNull(second);
        var said = secondRefusedFormat ? first with { DurationMilliseconds = second.DurationMilliseconds } : second;
        return said with { Usage = first.Usage.Plus(second.Usage) };
    }

    /// <summary>
    /// Whether a message refuses the account itself, or closes the model to it (3.7, lot D). A message on the credit, the
    /// quota or a ceiling of spending is not one: it is a limit, which a payment, a wait or the customer lifts. Nor is a
    /// message that carries the signature of a right of the customer or of a content filtered.
    /// </summary>
    public static bool RefusesAccount(string? message)
    {
        var said = Line(message);
        return Account().IsMatch(said) && !Credit().IsMatch(said) && !NotTheProviders().IsMatch(said);
    }

    /// <summary>
    /// The code of a validation refused by Bedrock that is neither the ceiling nor the account: a model unknown only when
    /// the message says so; any other validation (an input too long, a parameter the model does not take) is another
    /// failure, said with the sentence of AWS, never a model unknown.
    /// </summary>
    public static string OfBedrockValidation(string? message)
    {
        var said = Line(message);
        return BedrockModel().IsMatch(said) || UnknownModel().IsMatch(said) ? AssistantFailures.ModelUnknown : AssistantFailures.Other;
    }

    /// <summary>Whether a message refuses the value of the ceiling of the reply (not the name of its parameter).</summary>
    public static bool MentionsCeiling(string? message)
    {
        var said = Line(message);
        return Ceiling().IsMatch(said) && !ParameterRefused().IsMatch(said);
    }

    /// <summary>The message on one line, bounded; an end of line ends a sentence, as a full stop does.</summary>
    private static string Line(string? message)
    {
        var line = message?.ReplaceLineEndings(". ") ?? string.Empty;
        return line.Length <= Read ? line : line[..Read];
    }
}
