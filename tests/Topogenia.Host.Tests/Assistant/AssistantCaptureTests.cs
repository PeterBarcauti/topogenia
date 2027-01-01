// AssistantCaptureTests.cs
// The direct way of the capture of a whiteboard through the whole host on both databases: its state and why it is closed, the photos sent under neutral names with the prompt of the host, the text of the model given back as it is, the refusals before the stream (the photos too many, too heavy, too large by their header, unreadable, or that carry metadata), the right of the administrator, the audit without any text; the call to the provider stopped with the request of the person and past the bound of a capture; the failure of a model that reads no image; the prompt embedded, the same as the one of the page; the three connectors asked with the prompt alone and no schema of the reply (3.6, lot 13).

using System.Net;
using System.Security.Cryptography;
using System.Text;
using System.Text.Json;
using Microsoft.Extensions.DependencyInjection;
using Microsoft.Extensions.DependencyInjection.Extensions;
using Topogenia.Application.Assistant;
using Topogenia.Application.Ports;
using Topogenia.Assistant;
using Topogenia.Host.Tests.Infrastructure;
using Topogenia.Persistence.Tests.Infrastructure;

namespace Topogenia.Host.Tests.Assistant;

public sealed class AssistantCaptureTests(ApiHosts hosts) : IClassFixture<ApiHosts>
{
    private const string Route = "/api/assistant/capture";

    /// <summary>What a model answers to the prompt of the capture: a text the host gives back without reading it.</summary>
    private const string Written = "Voici le fichier.\n```json\n{\"format\":\"topogenia\",\"version\":\"1.7\"}\n```";

    /// <summary>A whole JPEG as the page writes one: its dimensions in its header, a colour profile as the canvas of a browser writes one, nothing else.</summary>
    private static readonly byte[] Jpeg = CapturePhotos.Jpeg(2048, 1536, before: CapturePhotos.Profile());

    private static readonly byte[] Png = CapturePhotos.Png(800, 600);

    /// <summary>The first bytes of a JPEG and nothing else: it says no dimensions.</summary>
    private static readonly byte[] Headless = [0xFF, 0xD8, 0xFF, 0xE0, 0x00, 0x10, 0x4A, 0x46, 0x49, 0x46, 0x00, 0x01];

    /// <summary>A file that starts as a JPEG, of the weight given.</summary>
    private static byte[] Heavy(int bytes)
    {
        var content = new byte[bytes];
        content[0] = 0xFF;
        content[1] = 0xD8;
        content[2] = 0xFF;
        return content;
    }

    private static readonly byte[] Gif = [.. "GIF89a"u8, 0x01, 0x00, 0x01, 0x00];

    /// <summary>The first bytes of a HEIC photo: the box `ftyp` and its brand.</summary>
    private static readonly byte[] Heic = [0x00, 0x00, 0x00, 0x18, .. "ftypheic"u8, 0x00, 0x00, 0x00, 0x00];

    private static CancellationToken Token => TestContext.Current.CancellationToken;

    private static object Photo(string name, byte[] content) => new { name, data = Convert.ToBase64String(content) };

    private static object Photos(params object[] files) => new { files };

    private static TestConnector Anthropic(ApiHost host) =>
        host.Services.GetServices<IAssistantConnector>().OfType<TestConnector>().Single(item => item.Kind == AssistantConnector.Anthropic);

    private static async Task SetAsync(ApiHost host, object settings)
    {
        using var admin = host.As(Logins.Admin);
        var version = (await admin.GetAsync("/api/admin/assistant")).Ok().GetProperty("version").GetInt32();
        (await admin.PutAsync("/api/admin/assistant", settings, version)).Ok();
    }

    private static Task UseAnthropicAsync(ApiHost host, string[]? allowed = null) =>
        SetAsync(host, new { connector = "anthropic", secret = "sk-ant-test-capture-0123456789", allowed_classifications = allowed ?? ["internal"] });

    /// <summary>A text of a reply, or null when the reply has none or a null there.</summary>
    private static string? Text(JsonElement reply, string name) =>
        reply.TryGetProperty(name, out var value) && value.ValueKind == JsonValueKind.String ? value.GetString() : null;

    private static List<JsonElement> Lines(ApiResponse response)
    {
        Assert.Equal(200, response.Status);
        return [.. response.Body.Split('\n', StringSplitOptions.RemoveEmptyEntries).Select(line => JsonDocument.Parse(line).RootElement.Clone())];
    }

    [Theory]
    [MemberData(nameof(Engines.All), MemberType = typeof(Engines))]
    public async Task The_state_says_whether_the_way_is_open_why_not_where_the_photos_go_and_their_bounds(EngineKind kind)
    {
        var host = await hosts.OfAsync(kind);
        using var admin = host.As(Logins.Admin);
        await SetAsync(host, new { connector = "copy_paste" });
        var none = (await admin.GetAsync(Route)).Ok();
        Assert.Equal((false, "no_provider"), (none.GetProperty("available").GetBoolean(), none.GetProperty("reason").GetString()));
        await SetAsync(host, new { connector = "ollama", model = "llama3.1:8b", allowed_classifications = new[] { "internal" } });
        var blind = (await admin.GetAsync(Route)).Ok();
        Assert.Equal((false, "no_images"), (blind.GetProperty("available").GetBoolean(), blind.GetProperty("reason").GetString()));
        await UseAnthropicAsync(host, allowed: []);
        var closed = (await admin.GetAsync(Route)).Ok();
        Assert.Equal((false, "classification_refused"), (closed.GetProperty("available").GetBoolean(), closed.GetProperty("reason").GetString()));
        await UseAnthropicAsync(host);
        var open = (await admin.GetAsync(Route)).Ok();
        Assert.Equal((true, (string?)null, "anthropic", "claude-opus-5-5", 4, 7L * 1024 * 1024, 20L * 1024 * 1024, 64000),
            (open.GetProperty("available").GetBoolean(), Text(open, "reason"), open.GetProperty("connector").GetString(),
                open.GetProperty("model").GetString(), open.GetProperty("max_images").GetInt32(), open.GetProperty("image_bytes").GetInt64(),
                open.GetProperty("total_bytes").GetInt64(), open.GetProperty("max_output_tokens").GetInt32()));
        // The host of the tests on SQL Server runs in server mode, the one on SQLite in desktop mode.
        Assert.Equal(kind == EngineKind.SqlServer, open.GetProperty("via_server").GetBoolean());
    }

    [Theory]
    [MemberData(nameof(Engines.All), MemberType = typeof(Engines))]
    public async Task A_capture_sends_the_prompt_of_the_host_and_the_photos_under_neutral_names_and_gives_the_text_of_the_model_back(EngineKind kind)
    {
        var host = await hosts.OfAsync(kind);
        await UseAnthropicAsync(host);
        var connector = Anthropic(host);
        using var admin = host.As(Logins.Admin);
        connector.Next(Written);
        var lines = Lines(await admin.PostAsync(Route, Photos(Photo("Atelier Lyon - Camille Martin.jpg", Jpeg), Photo("C:\\Photos\\suite.PNG", Png))));
        Assert.Equal(("started", "anthropic", "new_project", "internal"), (lines[0].GetProperty("type").GetString(),
            lines[0].GetProperty("destination").GetProperty("connector").GetString(), lines[0].GetProperty("destination").GetProperty("scope").GetString(),
            lines[0].GetProperty("destination").GetProperty("classification").GetString()));
        Assert.Contains(lines, line => line.GetProperty("type").GetString() == "progress");
        var reply = lines[^1];
        // The text of the model as it wrote it, the words around the file included: the page reads it, the host does not.
        Assert.Equal(("reply", Written), (reply.GetProperty("type").GetString(), reply.GetProperty("raw_text").GetString()));
        Assert.Null(Text(reply, "failure"));
        Assert.Equal(80000, reply.GetProperty("cost").GetProperty("cache_write_tokens").GetInt32());
        var prompt = connector.Prompts[^1];
        Assert.Equal((CaptureInstructions.PromptV7, AssistantScope.NewProject, (string?)null, (string?)null, 0),
            (prompt.RawSystem, prompt.Scope, prompt.Schema, prompt.OpenMap, prompt.History.Count));
        // The names of the files of the person never reach the provider: a place, a name of a person, a folder.
        Assert.Equal(new[] { ("photo-1.jpg", AttachmentKind.Image, "image/jpeg"), ("photo-2.png", AttachmentKind.Image, "image/png") },
            prompt.Attachments.Select(photo => (photo.Name, photo.Kind, photo.MediaType)).ToArray());
        // The bytes the connector receives are those of the clean pictures, unchanged.
        Assert.Equal(new[] { Jpeg, Png }, prompt.Attachments.Select(photo => photo.Content!).ToArray());
        Assert.Contains("2 photos", prompt.Request, StringComparison.Ordinal);
        Assert.DoesNotContain("Camille", prompt.Request + prompt.RawSystem + string.Concat(prompt.Attachments.Select(photo => photo.Name)), StringComparison.Ordinal);
        var details = (await admin.GetAsync("/api/admin/audit?kind=assistant.exchanged")).Ok().EnumerateArray().First().GetProperty("details").GetString()!;
        Assert.Contains("\"intent\":\"capture\"", details, StringComparison.Ordinal);
        Assert.Contains("\"scope\":\"new_project\"", details, StringComparison.Ordinal);
        Assert.Contains("\"succeeded\":true", details, StringComparison.Ordinal);
        Assert.Contains("\"files\":2,\"file_kinds\":[\"image\"]", details, StringComparison.Ordinal);
        Assert.DoesNotContain("Camille", details, StringComparison.Ordinal);
        Assert.DoesNotContain("topogenia", details, StringComparison.Ordinal);
    }

    [Theory]
    [MemberData(nameof(Engines.All), MemberType = typeof(Engines))]
    public async Task The_refusals_come_before_the_stream_and_nothing_is_sent(EngineKind kind)
    {
        var host = await hosts.OfAsync(kind);
        var connector = Anthropic(host);
        using var admin = host.As(Logins.Admin);
        using var facilitator = host.As(Logins.Facilitator);
        var photo = Photo("tableau.jpg", Jpeg);
        var one = Photos(photo);
        await UseAnthropicAsync(host);
        var before = connector.Prompts.Count;
        // A project yet to create is the administrator's, the state of the way included.
        (await facilitator.GetAsync(Route)).Refused(403, "ACCES_REFUSE");
        (await facilitator.PostAsync(Route, one)).Refused(403, "ACCES_REFUSE");
        (await admin.PostAsync(Route, Photos())).Refused(400, "CHAMP_OBLIGATOIRE");
        (await admin.PostAsync(Route, new { })).Refused(400, "CHAMP_OBLIGATOIRE");
        (await admin.PostAsync(Route, Photos(Enumerable.Range(1, 5).Select(index => Photo($"vue-{index}.jpg", Jpeg)).ToArray()))).Refused(400, AssistantErrors.TooManyFiles);
        // A photo is a JPEG, a PNG or a WebP: no other image, no document the panel reads.
        (await admin.PostAsync(Route, Photos(Photo("tableau.gif", Gif)))).Refused(400, AssistantErrors.FileFormat);
        (await admin.PostAsync(Route, Photos(Photo("tableau.heic", Heic)))).Refused(400, AssistantErrors.FileFormat);
        // A HEIC photo renamed is not what its name says.
        (await admin.PostAsync(Route, Photos(Photo("tableau.jpg", Heic)))).Refused(400, AssistantErrors.UnreadableFile);
        (await admin.PostAsync(Route, Photos(Photo("tableau.jpg", [])))).Refused(400, AssistantErrors.UnreadableFile);
        (await admin.PostAsync(Route, Photos(new { name = "tableau.jpg", data = "pas du base64 !" }))).Refused(400, "VALEUR_INVALIDE");
        // The weight of a photo is read before its content: one byte past the bound of an image of the connector.
        (await admin.PostAsync(Route, Photos(Photo("tableau.jpg", Heavy((7 * 1024 * 1024) + 1))))).Refused(400, AssistantErrors.FileTooLarge);
        // Three photos at the bound of one are together past the bound of all (20 MB).
        var heavy = Photo("tableau.jpg", Heavy(7 * 1024 * 1024));
        (await admin.PostAsync(Route, Photos(heavy, heavy, heavy))).Refused(400, AssistantErrors.FilesTooLarge);
        // What the page refuses, the host refuses for a client that calls the route itself: a header that says no
        // dimensions, a picture cut, one that announces more than the bounds, in a few bytes.
        (await admin.PostAsync(Route, Photos(Photo("tableau.jpg", Headless)))).Refused(400, AssistantErrors.UnreadableFile);
        (await admin.PostAsync(Route, Photos(Photo("tableau.jpg", Jpeg[..^4])))).Refused(400, AssistantErrors.UnreadableFile);
        (await admin.PostAsync(Route, Photos(Photo("tableau.png", CapturePhotos.Png(100_000, 70_000))))).Refused(400, AssistantErrors.PhotoTooLarge);
        (await admin.PostAsync(Route, Photos(Photo("tableau.jpg", CapturePhotos.Jpeg(16_385, 100))))).Refused(400, AssistantErrors.PhotoTooLarge);
        (await admin.PostAsync(Route, Photos(Photo("tableau.webp", CapturePhotos.Webp(CapturePhotos.Extended(16_000_000, 9)))))).Refused(400, AssistantErrors.PhotoTooLarge);
        // The metadata of a device never leave: the photo that carries some is refused, whole, and a clean one beside it does not leave either.
        (await admin.PostAsync(Route, Photos(Photo("tableau.jpg", CapturePhotos.Jpeg(2048, 1536, before: CapturePhotos.Exif()))))).Refused(400, AssistantErrors.PhotoMetadata);
        (await admin.PostAsync(Route, Photos(Photo("tableau.jpg", CapturePhotos.Jpeg(2048, 1536, before: CapturePhotos.Comment()))))).Refused(400, AssistantErrors.PhotoMetadata);
        // The second picture of a device, in the segment that also holds the colour profile, does not pass as one.
        (await admin.PostAsync(Route, Photos(Photo("tableau.jpg", CapturePhotos.Jpeg(2048, 1536, before: CapturePhotos.Segment(0xE2, [.. "MPF\0"u8, 1, 2]))))))
            .Refused(400, AssistantErrors.PhotoMetadata);
        (await admin.PostAsync(Route, Photos(Photo("tableau.png", CapturePhotos.Png(800, 600, chunks: CapturePhotos.Chunk("tEXt", 1, 2, 3)))))).Refused(400, AssistantErrors.PhotoMetadata);
        (await admin.PostAsync(Route, Photos(photo, Photo("suite.webp", CapturePhotos.Webp([.. CapturePhotos.Extended(800, 600), .. CapturePhotos.Riff("EXIF", 1, 2)]))))).Refused(400, AssistantErrors.PhotoMetadata);
        await UseAnthropicAsync(host, allowed: []);
        (await admin.PostAsync(Route, one)).Refused(403, AssistantErrors.ClassificationRefused);
        await SetAsync(host, new { connector = "ollama", model = "llama3.1:8b", allowed_classifications = new[] { "internal" } });
        (await admin.PostAsync(Route, one)).Refused(400, AssistantErrors.Unavailable);
        await SetAsync(host, new { connector = "copy_paste" });
        (await admin.PostAsync(Route, one)).Refused(400, AssistantErrors.Unavailable);
        Assert.Equal(before, connector.Prompts.Count);
    }

    [Theory]
    [MemberData(nameof(Engines.All), MemberType = typeof(Engines))]
    public async Task A_failure_of_the_provider_is_a_line_of_the_stream_and_is_audited(EngineKind kind)
    {
        var host = await hosts.OfAsync(kind);
        await SetAsync(host, new { connector = "anthropic", secret = "sk-ant-test-capture-0123456789", model = TestConnector.RefusedModel, allowed_classifications = new[] { "internal" } });
        using var admin = host.As(Logins.Admin);
        var failure = Lines(await admin.PostAsync(Route, Photos(Photo("tableau.jpg", Jpeg))))[^1];
        Assert.Equal(("failure", "refused", (string?)null), (failure.GetProperty("type").GetString(), failure.GetProperty("failure").GetString(), Text(failure, "raw_text")));
        var details = (await admin.GetAsync("/api/admin/audit?kind=assistant.exchanged")).Ok().EnumerateArray().First().GetProperty("details").GetString()!;
        Assert.Contains("\"intent\":\"capture\"", details, StringComparison.Ordinal);
        Assert.Contains("\"succeeded\":false,\"failure\":\"refused\"", details, StringComparison.Ordinal);
    }

    /// <summary>A connector that waits until its call is stopped, and says that it was: the token of the capture reached it.</summary>
    private sealed class Waiting : IAssistantConnector
    {
        /// <summary>Set once the call has begun: a person who gives up before it would stop no call.</summary>
        public TaskCompletionSource Called { get; } = new(TaskCreationOptions.RunContinuationsAsynchronously);

        public TaskCompletionSource Stopped { get; } = new(TaskCreationOptions.RunContinuationsAsynchronously);

        public AssistantConnector Kind => AssistantConnector.Anthropic;

        public Task<AssistantTestOutcome> TestAsync(AssistantConnection connection, CancellationToken cancellationToken) =>
            Task.FromResult(AssistantTestOutcome.Failed(AssistantFailures.Other, 0));

        public async Task<AssistantExchangeOutcome> ExchangeAsync(AssistantConnection connection, AssistantPrompt prompt, IProgress<AssistantProgress> progress,
            CancellationToken cancellationToken)
        {
            ArgumentNullException.ThrowIfNull(progress);
            progress.Report(new AssistantProgress(AssistantPhase.Thinking, null, 0));
            Called.TrySetResult();
            try
            {
                await Task.Delay(Timeout.InfiniteTimeSpan, cancellationToken);
            }
            catch (OperationCanceledException)
            {
                Stopped.TrySetResult();
                throw;
            }
            return AssistantExchangeOutcome.Failed(AssistantFailures.Other, 0);
        }
    }

    /// <summary>The details of a capture audited with the failure given, awaited: the event is written once the run has ended. Empty when none comes.</summary>
    private static async Task<string> AuditedAsync(ApiClient admin, string failure)
    {
        for (var attempt = 0; attempt < 100; attempt++)
        {
            var found = (await admin.GetAsync("/api/admin/audit?kind=assistant.exchanged")).Ok().EnumerateArray()
                .Select(item => item.GetProperty("details").GetString() ?? "")
                .FirstOrDefault(details => details.Contains("\"intent\":\"capture\"", StringComparison.Ordinal)
                    && details.Contains($"\"failure\":\"{failure}\"", StringComparison.Ordinal));
            if (found is not null)
                return found;
            await Task.Delay(TimeSpan.FromMilliseconds(200), Token);
        }
        return "";
    }

    [Theory]
    [MemberData(nameof(Engines.All), MemberType = typeof(Engines))]
    public async Task A_capture_given_up_by_the_person_stops_the_call_to_the_provider_and_is_audited_as_cancelled(EngineKind kind)
    {
        var host = await hosts.OfAsync(kind);
        await UseAnthropicAsync(host);
        var connector = new Waiting();
        await host.WithVariantAsync(services =>
        {
            services.RemoveAll<IAssistantConnector>();
            services.AddSingleton<IAssistantConnector>(connector);
        }, async clientOf =>
        {
            // The person gives up once the capture has started, its line `started` read, and the call to the model has begun.
            using var admin = clientOf(Logins.Admin);
            Assert.True(await admin.AbandonAsync(Route, Photos(Photo("tableau.jpg", Jpeg)), connector.Called.Task));
            // The call itself is stopped: the token of the request reached the connector, which waited without end.
            await connector.Stopped.Task.WaitAsync(TimeSpan.FromSeconds(30), Token);
            var details = await AuditedAsync(admin, "cancelled");
            Assert.Contains("\"intent\":\"capture\"", details, StringComparison.Ordinal);
            Assert.Contains("\"succeeded\":false,\"failure\":\"cancelled\"", details, StringComparison.Ordinal);
        });
    }

    [Theory]
    [MemberData(nameof(Engines.All), MemberType = typeof(Engines))]
    public async Task A_capture_past_its_bound_stops_the_call_and_ends_as_a_provider_that_does_not_answer(EngineKind kind)
    {
        var host = await hosts.OfAsync(kind);
        await UseAnthropicAsync(host);
        var connector = new Waiting();
        Assert.Equal(TimeSpan.FromMinutes(10), AssistantCaptureLimits.Default.Exchange);
        await host.WithVariantAsync(services =>
        {
            services.RemoveAll<IAssistantConnector>();
            services.AddSingleton<IAssistantConnector>(connector);
            services.RemoveAll<AssistantCaptureLimits>();
            services.AddSingleton(new AssistantCaptureLimits(TimeSpan.FromMilliseconds(300)));
        }, async clientOf =>
        {
            using var admin = clientOf(Logins.Admin);
            var failure = Lines(await admin.PostAsync(Route, Photos(Photo("tableau.jpg", Jpeg))))[^1];
            Assert.Equal(("failure", "unreachable"), (failure.GetProperty("type").GetString(), failure.GetProperty("failure").GetString()));
            Assert.True(connector.Stopped.Task.IsCompleted);
            var details = await AuditedAsync(admin, "unreachable");
            Assert.Contains("\"intent\":\"capture\"", details, StringComparison.Ordinal);
            Assert.Contains("\"succeeded\":false,\"failure\":\"unreachable\"", details, StringComparison.Ordinal);
        });
    }

    [Theory]
    [InlineData("other", "Invalid content type. image_url is only supported by certain models.", "model_no_images")]
    [InlineData("other", "This model does not support image input.", "model_no_images")]
    [InlineData("model_unknown", "The model mistral-small does not support images.\nChoose another one.", "model_no_images")]
    [InlineData("other", "Images are not supported by this deployment.", "model_no_images")]
    // Another refusal keeps its code: a photo too heavy, a context too long, a key refused whatever its message says.
    [InlineData("other", "image exceeds 5 MB maximum", "other")]
    [InlineData("other", "This model's maximum context length is 8192 tokens.", "other")]
    [InlineData("refused", "This key does not support image input.", "refused")]
    [InlineData("truncated", null, "truncated")]
    [InlineData(null, null, "other")]
    public void A_request_refused_because_the_model_reads_no_image_is_told_as_such(string? failure, string? detail, string expected) =>
        Assert.Equal(expected, AssistantCapture.FailureOf(failure, detail));

    [Fact]
    public void The_prompt_embedded_is_the_one_of_the_page_character_for_character()
    {
        var page = RepositoryPaths.Text("web", "src", "features", "project", "files", "PROMPT_capture_tableau_v7.md").Split('\n');
        Assert.StartsWith("<!--", page[0], StringComparison.Ordinal);
        Assert.StartsWith("<!--", page[1], StringComparison.Ordinal);
        Assert.Equal(string.Join('\n', page[3..]), CaptureInstructions.PromptV7);
        Assert.StartsWith("# Consigne : d'une photo de tableau blanc vers un fichier `.pmap` 1.7\n", CaptureInstructions.PromptV7, StringComparison.Ordinal);
        // The print of the version 7 as adopted, the one the tests of the page hold: a change of the prompt is a new version.
        Assert.Equal("36336466122e2deec8c86afdb97f7f39896d374b768bb7a60b4269a2d9a58b7f",
            Convert.ToHexStringLower(SHA256.HashData(Encoding.UTF8.GetBytes(CaptureInstructions.PromptV7))));
        Assert.Equal(CaptureInstructions.PromptV7, new CaptureInstructions().Prompt);
    }

    /// <summary>
    /// The three names of the single lane of a board without bands are written twice: in the prompt, which the model
    /// reads, and in the matching of the lanes of a detail read on a photo (3.7, lot B), which the interchange holds and
    /// which may not reference the prompt. This test sees both: a prompt that names that lane otherwise fails it.
    /// </summary>
    [Fact]
    public void The_provisional_names_of_the_lane_matching_are_written_in_the_prompt_embedded()
    {
        Assert.Equal(3, Topogenia.Interchange.Pmap.PmapLaneMatch.ProvisionalNames.Count);
        Assert.All(Topogenia.Interchange.Pmap.PmapLaneMatch.ProvisionalNames, name => Assert.Contains(name, CaptureInstructions.PromptV7, StringComparison.Ordinal));
    }

    /// <summary>The prompt of a capture as the application builds it: the instructions of its own, two photos, the request.</summary>
    private static AssistantPrompt Capture() =>
        new(AssistantIntent.Create, AssistantScope.NewProject, [], null, AssistantSchemaFormat.None, [], null, null, [], "Voici 2 photos.", 64000)
        {
            RawSystem = "CONSIGNE DE CAPTURE",
            Attachments =
            [
                new AssistantAttachment("photo-1.jpg", AttachmentKind.Image, "image/jpeg", Jpeg.Length, Jpeg, null),
                new AssistantAttachment("photo-2.png", AttachmentKind.Image, "image/png", Png.Length, Png, null),
            ],
        };

    [Fact]
    public void A_provider_of_the_chat_completions_gets_the_prompt_alone_the_photos_and_a_json_object_without_schema()
    {
        var connector = new OpenAiCompatibleConnector(AssistantConnector.OpenAi);
        var body = connector.Body("gpt-5.6-sol", Capture());
        var messages = body["messages"]!.AsArray();
        Assert.Equal(2, messages.Count);
        Assert.Equal(("system", "CONSIGNE DE CAPTURE"), (messages[0]!["role"]!.GetValue<string>(), messages[0]!["content"]!.GetValue<string>()));
        var parts = messages[1]!["content"]!.AsArray();
        Assert.Equal(new[] { "text", "image_url", "text", "image_url", "text" }, parts.Select(part => part!["type"]!.GetValue<string>()).ToArray());
        Assert.Equal($"data:image/jpeg;base64,{Convert.ToBase64String(Jpeg)}", parts[1]!["image_url"]!["url"]!.GetValue<string>());
        Assert.Equal("Voici 2 photos.", parts[4]!["text"]!.GetValue<string>());
        Assert.Equal("""{"type":"json_object"}""", body["response_format"]!.ToJsonString());
        var text = body.ToJsonString();
        // Nothing of the panel: neither its instructions, nor the schema of its reply, nor the frame of its message.
        Assert.DoesNotContain("json_schema", text, StringComparison.Ordinal);
        Assert.DoesNotContain("<exchange", text, StringComparison.Ordinal);
        Assert.DoesNotContain("The schema of your reply", text, StringComparison.Ordinal);
        // The provider that refuses the JSON object is asked again with nothing imposed.
        Assert.Null(connector.Body("gpt-5.6-sol", Capture(), imposed: false)["response_format"]);
    }

    [Fact]
    public void Bedrock_gets_the_prompt_alone_cached_the_photos_and_no_format_of_the_reply()
    {
        var request = BedrockConnector.Request("global.anthropic.claude-sonnet-5-5", Capture());
        Assert.Equal(2, request.System.Count);
        Assert.Equal("CONSIGNE DE CAPTURE", request.System[0].Text);
        Assert.NotNull(request.System[1].CachePoint);
        var message = Assert.Single(request.Messages);
        Assert.Equal(2, message.Content.Count(block => block.Image is not null));
        Assert.Contains(message.Content, block => block.Text == "Voici 2 photos.");
        Assert.Equal("high", request.OutputConfig.Effort.ToString());
        Assert.Equal(64000, request.InferenceConfig.MaxTokens);
        Assert.Null(request.OutputConfig.TextFormat);
    }

    /// <summary>A handler that answers with the body and the type given, and keeps the requests.</summary>
    private sealed class Answering(string body, string type) : HttpMessageHandler
    {
        public List<string> Bodies { get; } = [];

        protected override async Task<HttpResponseMessage> SendAsync(HttpRequestMessage request, CancellationToken cancellationToken)
        {
            Bodies.Add(request.Content is null ? "" : await request.Content.ReadAsStringAsync(cancellationToken));
            return new HttpResponseMessage(HttpStatusCode.OK) { Content = new StringContent(body, Encoding.UTF8, type) };
        }
    }

    private sealed class Silent : IProgress<AssistantProgress>
    {
        public void Report(AssistantProgress value)
        {
        }
    }

    /// <summary>A stream of the API of Anthropic that writes one text and ends.</summary>
    private static string Stream(string text)
    {
        string Event(string name, object data) => $"event: {name}\ndata: {JsonSerializer.Serialize(data)}\n\n";
        return Event("message_start", new
        {
            type = "message_start",
            message = new
            {
                id = "msg_1", type = "message", role = "assistant", model = "claude-opus-5-5", content = Array.Empty<object>(), stop_reason = (string?)null,
                stop_sequence = (string?)null, usage = new { input_tokens = 900, cache_read_input_tokens = 0, cache_creation_input_tokens = 11000, output_tokens = 1 },
            },
        }) + Event("content_block_start", new { type = "content_block_start", index = 0, content_block = new { type = "text", text = "" } })
            + Event("content_block_delta", new { type = "content_block_delta", index = 0, delta = new { type = "text_delta", text } })
            + Event("content_block_stop", new { type = "content_block_stop", index = 0 })
            + Event("message_delta", new { type = "message_delta", delta = new { stop_reason = "end_turn", stop_sequence = (string?)null }, usage = new { output_tokens = 42 } })
            + Event("message_stop", new { type = "message_stop" });
    }

    [Fact]
    public async Task The_api_of_anthropic_gets_the_prompt_alone_cached_the_photos_and_no_format_of_the_reply()
    {
        var handler = new Answering(Stream(Written), "text/event-stream");
        var outcome = await new AnthropicConnector(new HttpClient(handler)).ExchangeAsync(
            new AssistantConnection(AssistantSettings.Default with { Connector = AssistantConnector.Anthropic, Model = "claude-opus-5-5" }, "sk-ant-test-capture-0123"),
            Capture(), new Silent(), Token);
        Assert.Equal((true, Written), (outcome.Succeeded, outcome.Text));
        using var sent = JsonDocument.Parse(Assert.Single(handler.Bodies));
        var system = sent.RootElement.GetProperty("system");
        Assert.Equal(1, system.GetArrayLength());
        Assert.Equal(("CONSIGNE DE CAPTURE", "ephemeral"), (system[0].GetProperty("text").GetString(), system[0].GetProperty("cache_control").GetProperty("type").GetString()));
        var message = Assert.Single(sent.RootElement.GetProperty("messages").EnumerateArray());
        var blocks = message.GetProperty("content").EnumerateArray().ToList();
        Assert.Equal(2, blocks.Count(block => block.GetProperty("type").GetString() == "image"));
        Assert.Contains(blocks, block => block.GetProperty("type").GetString() == "text" && block.GetProperty("text").GetString() == "Voici 2 photos.");
        Assert.Equal("high", sent.RootElement.GetProperty("output_config").GetProperty("effort").GetString());
        Assert.False(sent.RootElement.GetProperty("output_config").TryGetProperty("format", out _));
    }
}
