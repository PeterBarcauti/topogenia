// AnthropicConnector.cs
// The connector « Claude par l'API Anthropic »: the official SDK of Anthropic, the key of the settings given for the call only; the test of the connection and the exchanges of the panel in a stream (spec 3.0 sections 4, 5).

using System.Diagnostics;
using System.Text;
using Anthropic;
using Anthropic.Exceptions;
using Anthropic.Models.Messages;
using Topogenia.Application.Assistant;
using Topogenia.Application.Ports;

namespace Topogenia.Assistant;

/// <summary>
/// Claude by the API of Anthropic (`api.anthropic.com`), the connector of the tests of the owner of the product. A client
/// is made for each call with the key unprotected for it, never kept; the requests go out by the proxy of the system,
/// and no redirection is followed: the request and the key go to the API and nowhere else. The tests give their own
/// HTTP client, or the address of a service of the loopback in the place of the API, so that no test reaches the real
/// service.
/// </summary>
public sealed class AnthropicConnector(HttpClient? http = null, Uri? address = null) : IAssistantConnector
{
    /// <summary>The longest exchange: a large proposal written at a high effort takes minutes.</summary>
    public static readonly TimeSpan ExchangeLimit = TimeSpan.FromMinutes(15);

    /// <summary>The most bytes read of a reply stream before decoding: matches <see cref="OpenAiCompatibleConnector.ReplyBytesMax"/>.</summary>
    public const int ReplyBytesMax = OpenAiCompatibleConnector.ReplyBytesMax;

    /// <summary>The time between two reports of progress while the model writes.</summary>
    private static readonly TimeSpan ReportEvery = TimeSpan.FromMilliseconds(400);

    public AssistantConnector Kind => AssistantConnector.Anthropic;

    public async Task<AssistantTestOutcome> TestAsync(AssistantConnection connection, CancellationToken cancellationToken)
    {
        ArgumentNullException.ThrowIfNull(connection);
        var model = connection.Settings.Model ?? AssistantRules.DefaultAnthropicModel;
        using var transport = ReplyLimit.Create(AssistantConnector.Anthropic, http, ReplyBytesMax);
        return await ConnectionTest.RunAsync(
            token => Client(transport, connection.Secret, ConnectionTest.TimeLimit, 0).Messages.Create(ConnectionTest.Question(model), token),
            connection.Secret, cancellationToken);
    }

    /// <summary>
    /// One exchange of the panel, in a stream: the common instruction with the documentation of the formats, then the
    /// schema of the project, each cached (prompt caching, five minutes renewed at each read), then the former turns
    /// (cached up to the last), then the message; the reply constrained to the schema of the reply; adaptive thinking whose
    /// summary is told as it comes, the effort set by the practice. A refusal of the model and a reply cut by its ceiling
    /// are failures said in clear. A format refused by the API is asked once again without it, the schema told (F-164):
    /// its outcome is said as it is, with the tokens of both attempts, the first refusal only when it refuses the format
    /// too; both attempts share the bound of the exchange.
    /// </summary>
    public async Task<AssistantExchangeOutcome> ExchangeAsync(AssistantConnection connection, AssistantPrompt prompt, IProgress<AssistantProgress> progress,
        CancellationToken cancellationToken)
    {
        ArgumentNullException.ThrowIfNull(connection);
        ArgumentNullException.ThrowIfNull(prompt);
        ArgumentNullException.ThrowIfNull(progress);
        var model = connection.Settings.Model ?? AssistantRules.DefaultAnthropicModel;
        var clock = Stopwatch.StartNew();
        var reporter = new Reporter(progress);
        using var limit = CancellationTokenSource.CreateLinkedTokenSource(cancellationToken);
        limit.CancelAfter(ExchangeLimit);
        using var transport = ReplyLimit.Create(AssistantConnector.Anthropic, http, ReplyBytesMax);
        reporter.Phase(AssistantPhase.Waiting);
        var attempt = new Attempt(Client(transport, connection.Secret, ExchangeLimit, 2), connection.Secret, reporter, clock, limit.Token, cancellationToken);
        var (first, refused) = await StreamAsync(attempt, Parameters(model, prompt));
        // Instructions of their own impose no format: there is none to ask again without.
        if (!refused || prompt.RawSystem is not null)
            return first;
        var (told, toldRefused) = await StreamAsync(attempt, Parameters(model, prompt, imposed: false));
        return ProviderErrors.AfterSecondAttempt(first, told, toldRefused);
    }

    /// <summary>What one attempt of an exchange needs: its client, the key to keep out of a message, the progress, the clock, the bound of the exchange and the token of the caller.</summary>
    private sealed record Attempt(AnthropicClient Client, string? Secret, Reporter Reporter, Stopwatch Clock, CancellationToken Limit, CancellationToken Caller);

    /// <summary>
    /// One attempt: the stream read as it comes, every failure of the provider turned into an outcome, and whether it was a
    /// refusal of the format imposed (F-164).
    /// </summary>
    private static async Task<(AssistantExchangeOutcome Outcome, bool FormatRefused)> StreamAsync(Attempt attempt, MessageCreateParams parameters)
    {
        var text = new StringBuilder();
        string? model = null;
        int input = 0, cacheRead = 0, cacheWrite = 0, output = 0;
        string? stop = null;
        string? category = null;
        var (reporter, clock) = (attempt.Reporter, attempt.Clock);
        try
        {
            await foreach (var streamEvent in attempt.Client.Messages.CreateStreaming(parameters, attempt.Limit))
            {
                if (streamEvent.TryPickStart(out var start))
                {
                    model = start.Message.Model;
                    input = (int)start.Message.Usage.InputTokens;
                    cacheRead = (int)(start.Message.Usage.CacheReadInputTokens ?? 0);
                    cacheWrite = (int)(start.Message.Usage.CacheCreationInputTokens ?? 0);
                }
                else if (streamEvent.TryPickContentBlockStart(out var block))
                {
                    if (block.ContentBlock.TryPickThinking(out _))
                        reporter.Phase(AssistantPhase.Thinking);
                    else if (block.ContentBlock.TryPickText(out _))
                        reporter.Phase(AssistantPhase.Writing);
                }
                else if (streamEvent.TryPickContentBlockDelta(out var delta))
                {
                    if (delta.Delta.TryPickThinking(out var thinking))
                        reporter.Thought(thinking.Thinking);
                    else if (delta.Delta.TryPickText(out var written))
                    {
                        text.Append(written.Text);
                        reporter.Written(text.Length);
                    }
                }
                else if (streamEvent.TryPickDelta(out var ending))
                {
                    // The raw codes of the API (`refusal`, `max_tokens`, `cyber`): the enumerations of the SDK name them otherwise.
                    stop = ending.Delta.StopReason?.Raw();
                    category = ending.Delta.StopDetails?.Category?.Raw();
                    output = (int)ending.Usage.OutputTokens;
                    if (ending.Usage.InputTokens is { } counted)
                        input = (int)counted;
                }
            }
        }
        catch (OperationCanceledException) when (!attempt.Caller.IsCancellationRequested)
        {
            return (AssistantExchangeOutcome.Failed(AssistantFailures.Unreachable, ConnectionTest.Elapsed(clock), Usage()), false);
        }
        catch (Exception failure) when (ReplyLimit.IsExceeded(failure))
        {
            return (AssistantExchangeOutcome.Failed(AssistantFailures.InvalidReply, ConnectionTest.Elapsed(clock), Usage(), ReplyLimit.DetailOf(failure)) with { Model = model }, false);
        }
        catch (Exception failure) when (ConnectionTest.Failure(failure) is { } code)
        {
            var refused = failure is AnthropicApiException api && ProviderErrors.RefusesFormat((int)api.StatusCode, api.Message);
            return (AssistantExchangeOutcome.Failed(code, ConnectionTest.Elapsed(clock), Usage(), ConnectionTest.Detail(failure, attempt.Secret)), refused);
        }
        return (stop switch
        {
            "refusal" => AssistantExchangeOutcome.Failed(AssistantFailures.Declined, ConnectionTest.Elapsed(clock), Usage(), category),
            "max_tokens" => AssistantExchangeOutcome.Failed(AssistantFailures.Truncated, ConnectionTest.Elapsed(clock), Usage()) with { Model = model },
            _ => new AssistantExchangeOutcome(true, model, text.ToString(), Usage(), ConnectionTest.Elapsed(clock), null, null),
        }, false);

        AssistantUsage Usage() => new(input, cacheRead, cacheWrite, output);
    }

    /// <summary>
    /// The request of an exchange, in the order of the cache; <paramref name="imposed"/> false, without the format of the
    /// reply, the schema told after the instructions (F-164).
    /// </summary>
    public static MessageCreateParams Parameters(string model, AssistantPrompt prompt, bool imposed = true)
    {
        ArgumentNullException.ThrowIfNull(prompt);
        if (prompt.RawSystem is { } raw)
            return RawParameters(model, prompt, raw);
        var system = new List<TextBlockParam> { new() { Text = AssistantInstructions.SystemOf(prompt), CacheControl = new CacheControlEphemeral() } };
        if (AssistantInstructions.SchemaOf(prompt) is { } schema)
            system.Add(new TextBlockParam { Text = schema, CacheControl = new CacheControlEphemeral() });
        if (!imposed)
            system.Add(new TextBlockParam { Text = OpenAiCompatibleConnector.SchemaTold(prompt) });
        var messages = new List<MessageParam>();
        for (var index = 0; index < prompt.History.Count; index++)
        {
            var turn = prompt.History[index];
            messages.Add(User(turn.Attachments, AssistantInstructions.TurnRequest(turn), cached: false));
            var reply = new TextBlockParam { Text = turn.Reply };
            if (index == prompt.History.Count - 1)
                reply = reply with { CacheControl = new CacheControlEphemeral() };
            messages.Add(new AssistantMessageParam { Content = new List<ContentBlockParam> { reply } });
        }
        messages.Add(User(prompt.Attachments, AssistantInstructions.MessageOf(prompt), cached: true));
        return new MessageCreateParams
        {
            Model = model,
            MaxTokens = prompt.MaxOutputTokens,
            System = system,
            Messages = messages,
            Thinking = new ThinkingConfigAdaptive { Display = Display.Summarized },
            OutputConfig = imposed
                ? new OutputConfig { Effort = EffortOf(prompt), Format = new JsonOutputFormat { Schema = ReplySchema.Properties(prompt) } }
                : new OutputConfig { Effort = EffortOf(prompt) },
        };
    }

    /// <summary>
    /// The request of an exchange with instructions of its own (<see cref="AssistantPrompt.RawSystem"/>): they alone as the
    /// system, cached, the request with its files, a high effort, and no format of the reply (the model writes the text asked).
    /// </summary>
    private static MessageCreateParams RawParameters(string model, AssistantPrompt prompt, string system) => new()
    {
        Model = model,
        MaxTokens = prompt.MaxOutputTokens,
        System = new List<TextBlockParam> { new() { Text = system, CacheControl = new CacheControlEphemeral() } },
        Messages = new List<MessageParam> { User(prompt.Attachments, prompt.Request, cached: true) },
        Thinking = new ThinkingConfigAdaptive { Display = Display.Summarized },
        OutputConfig = new OutputConfig { Effort = Effort.High },
    };

    private static Effort EffortOf(AssistantPrompt prompt) => AssistantInstructions.EffortOf(prompt) == "medium" ? Effort.Medium : Effort.High;

    /// <summary>A message of the person: its text alone, or its blocks when files are joined to it.</summary>
    private static UserMessageParam User(IReadOnlyList<AssistantAttachment> files, string text, bool cached) =>
        files.Count == 0 ? new UserMessageParam { Content = text } : new UserMessageParam { Content = Blocks(files, text, cached) };

    /// <summary>
    /// The content of a message of the person: the files joined first, each named by its line (a PDF as a document, an
    /// image as an image, a document read by the host as its text), then the text. The files of the request of the
    /// exchange end with a point of cache: given again with the next turn at the same place, they are read from the cache.
    /// </summary>
    private static List<ContentBlockParam> Blocks(IReadOnlyList<AssistantAttachment> files, string text, bool cached)
    {
        var blocks = new List<ContentBlockParam>();
        foreach (var file in files)
        {
            switch (file.Kind)
            {
                case AttachmentKind.Pdf:
                    blocks.Add(new TextBlockParam { Text = AssistantInstructions.FileHeading(file) });
                    blocks.Add(new DocumentBlockParam { Source = new Base64PdfSource { Data = Convert.ToBase64String(file.Content!) }, Title = file.Name });
                    break;
                case AttachmentKind.Image:
                    blocks.Add(new TextBlockParam { Text = AssistantInstructions.FileHeading(file) });
                    blocks.Add(new ImageBlockParam { Source = new Base64ImageSource { Data = Convert.ToBase64String(file.Content!), MediaType = MediaTypeOf(file.MediaType) } });
                    break;
                default:
                    blocks.Add(new TextBlockParam { Text = AssistantInstructions.FileText(file) });
                    break;
            }
        }
        if (cached && blocks.Count > 0)
            blocks[^1] = Cached(blocks[^1]);
        blocks.Add(new TextBlockParam { Text = text });
        return blocks;
    }

    private static ContentBlockParam Cached(ContentBlockParam block) =>
        block.TryPickDocument(out var document) ? document with { CacheControl = new CacheControlEphemeral() }
        : block.TryPickImage(out var image) ? image with { CacheControl = new CacheControlEphemeral() }
        : block.TryPickText(out var text) ? text with { CacheControl = new CacheControlEphemeral() }
        : block;

    private static MediaType MediaTypeOf(string mediaType) => mediaType switch
    {
        "image/png" => MediaType.ImagePng,
        "image/gif" => MediaType.ImageGif,
        "image/webp" => MediaType.ImageWebP,
        _ => MediaType.ImageJpeg,
    };

    /// <summary>
    /// The client of one call: the time it may take, its new attempts (none for a test, whose first failure is said; two for
    /// an exchange, which an overloaded service may refuse once); no span of the SDK (OpenTelemetry, which its variables of
    /// environment could set to carry the messages).
    /// </summary>
    private AnthropicClient Client(HttpClient transport, string? key, TimeSpan timeout, int retries) =>
        address is null
            ? new AnthropicClient { ApiKey = key ?? string.Empty, HttpClient = transport, MaxRetries = retries, Timeout = timeout, OpenTelemetry = false }
            : new AnthropicClient
            {
                ApiKey = key ?? string.Empty, BaseUrl = address.GetLeftPart(UriPartial.Authority), HttpClient = transport, MaxRetries = retries, Timeout = timeout,
                OpenTelemetry = false,
            };

    /// <summary>Tells the progress: each change of phase at once, the thought and the characters written at most every <see cref="ReportEvery"/>.</summary>
    private sealed class Reporter(IProgress<AssistantProgress> progress)
    {
        private readonly Stopwatch since = Stopwatch.StartNew();
        private readonly StringBuilder thought = new();
        private AssistantPhase phase = AssistantPhase.Waiting;
        private int characters;

        public void Phase(AssistantPhase next)
        {
            phase = next;
            Report();
        }

        public void Thought(string? text)
        {
            if (string.IsNullOrEmpty(text))
                return;
            thought.Append(text);
            if (thought.Length > 4000)
                thought.Remove(0, thought.Length - 2000);
            Maybe();
        }

        public void Written(int count)
        {
            characters = count;
            Maybe();
        }

        private void Maybe()
        {
            if (since.Elapsed >= ReportEvery)
                Report();
        }

        private void Report()
        {
            since.Restart();
            progress.Report(new AssistantProgress(phase, LastLine(thought.ToString()), characters));
        }

        /// <summary>
        /// The last line of the summary of the thinking, bounded: what the panel shows of what the model weighs. The line
        /// still being written is shown only while it is the first: a line cut in the middle of a word reads badly.
        /// </summary>
        private static string? LastLine(string text)
        {
            var lines = text.ReplaceLineEndings("\n").Split('\n');
            var complete = lines.Length > 1 ? lines[..^1] : lines;
            var line = complete.Select(candidate => candidate.Trim()).LastOrDefault(candidate => candidate.Length > 0);
            if (string.IsNullOrEmpty(line))
                return null;
            line = line.Trim('*', '#', ' ');
            return line.Length <= 200 ? line : string.Concat(line.AsSpan(0, 199), "…");
        }
    }
}
