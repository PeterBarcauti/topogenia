// BatchTranslationLimitsRoutesTests.cs
// What a run by a model of a translation by batches may take of a shared server, through the whole host: one run at a time for a project whatever its languages, a bounded number of exchanges for a batch that keeps failing, nothing more sent once the person has left, and an end told as an ordinary one, without an error in the log, when the right or the project goes meanwhile (3.6, lot 13, independent review of the rights and of the data, M-DD-3, E-DD-5).

using System.Collections.Concurrent;
using System.Text.Json;
using Microsoft.Extensions.DependencyInjection;
using Microsoft.Extensions.DependencyInjection.Extensions;
using Microsoft.Extensions.Logging;
using Topogenia.Application.Assistant;
using Topogenia.Application.Audit;
using Topogenia.Application.Ports;
using Topogenia.Host.Tests.Api;
using Topogenia.Host.Tests.Infrastructure;
using Topogenia.Persistence.Tests.Infrastructure;

namespace Topogenia.Host.Tests.Assistant;

public sealed class BatchTranslationLimitsRoutesTests(ApiHosts hosts) : IClassFixture<ApiHosts>
{
    /// <summary>The most exchanges one batch may take, its texts asked again included.</summary>
    private const int CallsPerBatch = 24;

    /// <summary>How long the run is given to reach the provider that holds it: the wait of a test on the host (<see cref="ReadRace.Patience"/>).</summary>
    private static readonly TimeSpan Patience = ReadRace.Patience;

    private static CancellationToken Token => TestContext.Current.CancellationToken;

    private static async Task SetAsync(ApiHost host)
    {
        using var admin = host.As(Logins.Admin);
        var version = (await admin.GetAsync("/api/admin/assistant")).Ok().GetProperty("version").GetInt32();
        (await admin.PutAsync("/api/admin/assistant", new
        {
            connector = "anthropic", secret = "sk-ant-api03-batch-0123456789", allowed_classifications = new[] { "internal" },
        }, version)).Ok();
    }

    /// <summary>A project with <paramref name="steps"/> steps, the first one with a sheet when <paramref name="sheet"/> is given (its texts go in the second pass).</summary>
    private static async Task<ApiProject> ProjectAsync(ApiHost host, int steps, string? sheet = null)
    {
        await SetAsync(host);
        var project = await ApiProject.CreateAsync(host);
        using var facilitator = project.Facilitator;
        for (var rank = 0; rank < steps; rank++)
        {
            var step = (await facilitator.PostAsync($"/api/maps/{project.RootMapId}/steps", new { lane_id = project.FirstLaneId, column = rank, label = $"Trier {rank}" })).Ok()
                .GetProperty("id").GetGuid();
            if (rank == 0 && sheet is not null)
                (await facilitator.PutAsync($"/api/steps/{step}/sheet", new { fields = new { purpose = new { value = sheet } } }, 0)).Ok();
        }
        return project;
    }

    private static string Url(ApiProject project) => $"/api/maps/{project.RootMapId}/assistant/translations";

    private static JsonElement ResultOf(ApiResponse response)
    {
        Assert.Equal(200, response.Status);
        var last = JsonDocument.Parse(response.Body.Split('\n', StringSplitOptions.RemoveEmptyEntries)[^1]).RootElement;
        Assert.True(last.GetProperty("type").GetString() == "result", response.Body);
        return last.GetProperty("result");
    }

    private static TestConnector ConnectorOf(ApiHost host) =>
        host.Services.GetServices<IAssistantConnector>().OfType<TestConnector>().Single(item => item.Kind == AssistantConnector.Anthropic);

    /// <summary>
    /// M-DD-3: a second run of the project, into another language, is refused before anything is sent while the first one
    /// is under way, the exchange a person who left lets end included; the question of the page tells the run of the
    /// project, whatever the language it names (the answer comes once the host waited for the end of the run).
    /// </summary>
    [Theory]
    [MemberData(nameof(Engines.All), MemberType = typeof(Engines))]
    public async Task One_run_of_a_project_at_a_time_whatever_its_language(EngineKind kind)
    {
        var host = await hosts.OfAsync(kind);
        var project = await ProjectAsync(host, 2);
        using var facilitator = project.Facilitator;
        using var admin = project.Admin;
        var connector = ConnectorOf(host);
        var before = connector.Prompts.Count;
        var held = connector.Hold();
        try
        {
            Assert.True(await facilitator.AbandonAsync(Url(project), new { language = "en" }, held.WaitAsync(Patience, Token)));

            (await facilitator.PostAsync(Url(project), new { language = "de" })).Refused(409, AssistantErrors.TranslationUnderWay);
            (await admin.PostAsync(Url(project), new { language = "es", scope = "auto" })).Refused(409, AssistantErrors.TranslationUnderWay);
            Assert.Equal(before + 1, connector.Prompts.Count);
            var questions = await Task.WhenAll(new[] { "en", "de" }.Select(language => facilitator.GetAsync($"{Url(project)}/run?language={language}")));
            Assert.All(questions, question => Assert.Equal("""{"under_way":true}""", question.Ok().GetRawText()));
            // Another project is free.
            var other = await ApiProject.CreateAsync(host);
            Assert.False((await facilitator.GetAsync($"{Url(other)}/run?language=en")).Ok().GetProperty("under_way").GetBoolean());
            var elsewhere = facilitator.PostAsync(Url(other), new { language = "de" });
            connector.Open();
            Assert.Equal(JsonValueKind.Null, ResultOf(await elsewhere).GetProperty("failure").ValueKind);
            Assert.False((await facilitator.GetAsync($"{Url(project)}/run?language=de")).Ok().GetProperty("under_way").GetBoolean());
        }
        finally
        {
            connector.Open();
        }

        Assert.Equal(JsonValueKind.Null, ResultOf(await facilitator.PostAsync(Url(project), new { language = "de" })).GetProperty("failure").ValueKind);
    }

    /// <summary>M-DD-3: the person who closes the request during the first batch pays that batch and no other: it is written, the second never leaves.</summary>
    [Theory]
    [MemberData(nameof(Engines.All), MemberType = typeof(Engines))]
    public async Task A_run_left_by_its_person_writes_the_batch_under_way_and_sends_no_other(EngineKind kind)
    {
        var host = await hosts.OfAsync(kind);
        var project = await ProjectAsync(host, 2, "Trier sans erreur");
        using var facilitator = project.Facilitator;
        var connector = ConnectorOf(host);
        var before = connector.Prompts.Count;
        var held = connector.Hold();
        try
        {
            Assert.True(await facilitator.AbandonAsync(Url(project), new { language = "en" }, held.WaitAsync(Patience, Token)));
        }
        finally
        {
            connector.Open();
        }

        Assert.False((await facilitator.GetAsync($"{Url(project)}/run?language=en")).Ok().GetProperty("under_way").GetBoolean());
        Assert.Equal(before + 1, connector.Prompts.Count);
        Assert.Equal((1, 2), (connector.Prompts[^1].TranslationBatch!.Number, connector.Prompts[^1].TranslationBatch!.Count));
        Assert.All((await project.MapAsync()).GetProperty("steps").EnumerateArray(),
            step => Assert.StartsWith("[en] ", step.GetProperty("translations").GetProperty("en").GetString(), StringComparison.Ordinal));
        // The resume asks the second batch only.
        var resumed = ResultOf(await facilitator.PostAsync(Url(project), new { language = "en", done = Array.Empty<string>() }));
        Assert.Equal((1, 1), (resumed.GetProperty("texts").GetInt32(), resumed.GetProperty("written").GetInt32()));
    }

    /// <summary>A model whose replies are always cut, or always at fault: what the review counted as 79 and 41 exchanges for one batch of forty texts.</summary>
    public static TheoryData<EngineKind, string> Failing()
    {
        var data = new TheoryData<EngineKind, string>();
        foreach (var kind in Engines.All)
        {
            data.Add(kind.Data, "truncated");
            data.Add(kind.Data, "markup");
        }
        return data;
    }

    /// <summary>
    /// M-DD-3: a batch that keeps failing takes a bounded number of exchanges; its texts left are in the account, each once,
    /// and the run goes on to its end.
    /// </summary>
    [Theory]
    [MemberData(nameof(Failing))]
    public async Task A_batch_that_keeps_failing_takes_a_bounded_number_of_exchanges(EngineKind kind, string reason)
    {
        var host = await hosts.OfAsync(kind);
        var project = await ProjectAsync(host, 40);
        var connector = new FailingConnector(reason);
        await host.WithServicesAsync(services => Replace(services, connector), Logins.Facilitator, async facilitator =>
        {
            var result = ResultOf(await facilitator.PostAsync(Url(project), new { language = "en" }));

            Assert.Equal(JsonValueKind.Null, result.GetProperty("failure").ValueKind);
            var texts = result.GetProperty("texts").GetInt32();
            var failed = result.GetProperty("failed").EnumerateArray().ToList();
            Assert.Equal((texts, 0), (failed.Count, result.GetProperty("written").GetInt32()));
            Assert.Equal(texts, failed.Select(fault => (fault.GetProperty("id").GetGuid(), fault.GetProperty("field").GetString())).Distinct().Count());
            Assert.All(failed, fault => Assert.Equal(reason, fault.GetProperty("reason").GetString()));
            Assert.Equal(2, connector.Batches.Distinct().Count());
        });
        Assert.All(connector.Batches.GroupBy(number => number), batch => Assert.InRange(batch.Count(), 1, CallsPerBatch));
    }

    /// <summary>What goes while a batch is at the provider, and the refusal its writing meets.</summary>
    public static TheoryData<EngineKind, string, string> Gone()
    {
        var data = new TheoryData<EngineKind, string, string>();
        foreach (var kind in Engines.All)
        {
            data.Add(kind.Data, "role", "ACCES_REFUSE");
            data.Add(kind.Data, "member", "INTROUVABLE");
            data.Add(kind.Data, "project", "INTROUVABLE");
            data.Add(kind.Data, "purged", "INTROUVABLE");
        }
        return data;
    }

    /// <summary>
    /// E-DD-5: the role withdrawn, the person taken out of the project, or the project put in the trash, then purged from it,
    /// while a batch is at the provider: the writing is refused, no other batch leaves, the stream ends by its account with
    /// the refusal, the audit keeps the run (even of a project no longer there), and the log of the server says no error.
    /// </summary>
    [Theory]
    [MemberData(nameof(Gone))]
    public async Task A_right_or_a_project_gone_during_the_run_ends_it_without_an_error_of_the_server(EngineKind kind, string gone, string refusal)
    {
        var host = await hosts.OfAsync(kind);
        var project = await ProjectAsync(host, 2, "Trier sans erreur");
        var connector = new TestConnector(AssistantConnector.Anthropic);
        var log = new LevelCapture();
        using var admin = project.Admin;
        await host.WithServicesAsync(services =>
        {
            Replace(services, connector);
            services.AddSingleton<ILoggerProvider>(log);
        }, Logins.Facilitator, async facilitator =>
        {
            var held = connector.Hold();
            var run = facilitator.PostAsync(Url(project), new { language = "en" });
            await held.WaitAsync(Patience, Token);
            await GoAsync(admin, project, gone);
            connector.Open();

            var result = ResultOf(await run);

            Assert.Equal((AssistantFailures.Cancelled, refusal), (result.GetProperty("failure").GetString(), result.GetProperty("detail").GetString()));
            Assert.Equal((0, 1), (result.GetProperty("written").GetInt32(), connector.Prompts.Count));
        });
        Assert.DoesNotContain(log.Entries, entry => entry.Level >= LogLevel.Error);
        var audited = Assert.Single((await admin.GetAsync($"/api/admin/audit?project_id={project.Id}&kind={AuditKinds.AssistantExchanged}")).Ok().EnumerateArray());
        var details = JsonDocument.Parse(audited.GetProperty("details").GetString()!).RootElement;
        Assert.Equal(("cancelled", 1), (details.GetProperty("failure").GetString(), details.GetProperty("calls").GetInt32()));
    }

    private static async Task GoAsync(ApiClient admin, ApiProject project, string gone)
    {
        var version = await project.ProjectVersionAsync();
        if (gone is "project" or "purged")
        {
            (await admin.DeleteAsync($"/api/projects/{project.Id}?confirmation={project.Code}", version)).Ok(204);
            if (gone == "purged")
                Assert.InRange((await admin.DeleteAsync($"/api/trash/{project.Id}")).Status, 200, 204);
            return;
        }
        var members = new List<object> { new { login = Logins.Admin, role = "facilitator", is_sponsor = true } };
        if (gone == "role")
            members.Add(new { login = Logins.Facilitator, role = "reader", is_sponsor = false });
        (await admin.PutAsync($"/api/projects/{project.Id}/members", members, version)).Ok();
    }

    private static void Replace(IServiceCollection services, IAssistantConnector connector)
    {
        services.RemoveAll<IAssistantConnector>();
        services.AddSingleton(connector);
    }

    /// <summary>A model that never gives a right translation: its replies cut by the bound of its output, or every text of them with a tag.</summary>
    private sealed class FailingConnector(string reason) : IAssistantConnector
    {
        private readonly ConcurrentQueue<int> batches = new();

        public AssistantConnector Kind => AssistantConnector.Anthropic;

        /// <summary>The number of the batch of each exchange.</summary>
        public IReadOnlyList<int> Batches => [.. batches];

        public Task<AssistantTestOutcome> TestAsync(AssistantConnection connection, CancellationToken cancellationToken) => throw new NotSupportedException();

        public Task<AssistantExchangeOutcome> ExchangeAsync(AssistantConnection connection, AssistantPrompt prompt, IProgress<AssistantProgress> progress,
            CancellationToken cancellationToken)
        {
            var batch = prompt.TranslationBatch!;
            batches.Enqueue(batch.Number);
            return Task.FromResult(reason == "truncated"
                ? AssistantExchangeOutcome.Failed(AssistantFailures.Truncated, 1)
                : new AssistantExchangeOutcome(true, "test", JsonSerializer.Serialize(new
                {
                    form = "translations", message = "", cited = Array.Empty<string>(), translations = batch.Entries.Select(entry => new { key = entry.Key, text = $"<b>{entry.Text}</b>" }),
                }), AssistantUsage.None, 1, null, null));
        }
    }

    /// <summary>A log provider of a variant of the host that keeps the level and the category of every line the product writes.</summary>
    private sealed class LevelCapture : ILoggerProvider
    {
        private readonly ConcurrentQueue<(LogLevel Level, string Category)> entries = new();

        public IReadOnlyList<(LogLevel Level, string Category)> Entries => [.. entries];

        public ILogger CreateLogger(string categoryName) => new Writer(categoryName, entries);

        public void Dispose()
        {
        }

        private sealed class Writer(string category, ConcurrentQueue<(LogLevel Level, string Category)> entries) : ILogger
        {
            public IDisposable? BeginScope<TState>(TState state)
                where TState : notnull => null;

            public bool IsEnabled(LogLevel logLevel) => true;

            public void Log<TState>(LogLevel logLevel, EventId eventId, TState state, Exception? exception, Func<TState, Exception?, string> formatter) =>
                entries.Enqueue((logLevel, category));
        }
    }
}
