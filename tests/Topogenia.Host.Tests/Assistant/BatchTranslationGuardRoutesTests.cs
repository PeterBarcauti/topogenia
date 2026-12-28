// BatchTranslationGuardRoutesTests.cs
// What the routes of a translation by batches check before they work, through the whole host: the right first, before the body is read and before any value of it is judged; the bounds of the bodies; the targets of a reply pasted, each once and of a kind the assistant translates; the project read whole once (3.6, lot 13, independent review of the rights and of the data, M-DD-1, E-DD-1, E-DD-2, E-DD-4).

using System.Collections.Concurrent;
using System.Text.Json;
using Microsoft.Extensions.DependencyInjection;
using Microsoft.Extensions.DependencyInjection.Extensions;
using Topogenia.Application.Ports;
using Topogenia.Domain.Workspace;
using Topogenia.Host.Tests.Infrastructure;
using Topogenia.Persistence.Loading;
using Topogenia.Persistence.Tests.Infrastructure;
using Topogenia.Persistence.Writing;

namespace Topogenia.Host.Tests.Assistant;

public sealed class BatchTranslationGuardRoutesTests(ApiHosts hosts) : IClassFixture<ApiHosts>
{
    private const int Megabyte = 1024 * 1024;

    private static async Task<ApiProject> ProjectAsync(ApiHost host)
    {
        using var admin = host.As(Logins.Admin);
        var version = (await admin.GetAsync("/api/admin/assistant")).Ok().GetProperty("version").GetInt32();
        (await admin.PutAsync("/api/admin/assistant", new { connector = "copy_paste", allowed_classifications = new[] { "internal" } }, version)).Ok();
        var project = await ApiProject.CreateAsync(host);
        using var facilitator = project.Facilitator;
        var url = $"/api/maps/{project.RootMapId}/steps";
        (await facilitator.PostAsync(url, new { lane_id = project.FirstLaneId, column = 0, label = "Saisir" })).Ok();
        (await facilitator.PostAsync(url, new { lane_id = project.FirstLaneId, column = 1, label = "Envoyer" })).Ok();
        return project;
    }

    private static string Root(ApiProject project) => $"/api/maps/{project.RootMapId}/assistant/translations";

    private static async Task<List<(Guid Id, string Label, string? English)>> StepsAsync(ApiProject project) =>
        [.. (await project.MapAsync()).GetProperty("steps").EnumerateArray().Select(step => (step.GetProperty("id").GetGuid(), step.GetProperty("label").GetString()!,
            step.GetProperty("translations").TryGetProperty("en", out var text) ? text.GetString() : null))];

    private static object Item(int rank, string type, Guid id, string field, string original, string context = "Carte") =>
        new { key = $"TK7Q2M4-{rank:0000}", type, id, field, original, context, step_id = (Guid?)null, map_id = (Guid?)null };

    private static string Reply(params (int Rank, string Text)[] texts) => JsonSerializer.Serialize(new
    {
        form = "translations", message = "", cited = Array.Empty<string>(),
        translations = texts.Select(text => new { key = $"TK7Q2M4-{text.Rank:0000}", text = text.Text }),
    });

    /// <summary>The routes that take a body, and a body each one would refuse for its values.</summary>
    private static readonly (string Path, string Body)[] Bodies =
    [
        ("", """{"language":"xx","scope":"all","done":[""]}"""), ("/plan", """{"language":"xx","scope":"all"}"""),
        ("/prompt", """{"language":"xx","number":1,"count":1,"items":[]}"""), ("/replies", """{"language":"xx","items":[],"reply":"none"}"""),
    ];

    /// <summary>
    /// E-DD-4 and M-DD-1: whoever may not translate is refused for his right, whatever his body says, and before a byte of
    /// it is read: nothing tells a stranger that the map exists, and the refusals of a member are counted.
    /// </summary>
    [Theory]
    [MemberData(nameof(Engines.All), MemberType = typeof(Engines))]
    public async Task The_right_is_checked_before_the_body_is_read_or_judged(EngineKind kind)
    {
        var project = await ProjectAsync(await hosts.OfAsync(kind));
        foreach (var (login, status, code) in new[]
        {
            (Logins.Stranger, 404, "INTROUVABLE"), (Logins.Reader, 403, "ACCES_REFUSE"), (Logins.Contributor, 403, "ACCES_REFUSE"),
        })
        {
            foreach (var (path, body) in Bodies)
            {
                var (refused, read) = await GatedJson.SendAsync(project.Host, login, HttpMethod.Post, Root(project) + path, body);
                refused.Refused(status, code);
                Assert.Equal((login, path, 0), (login, path, read));
            }
            using var client = project.Host.As(login);
            (await client.GetAsync($"{Root(project)}/run?language=xx")).Refused(status, code);
        }
        // The facilitator learns what his body says wrong, as before.
        using var facilitator = project.Facilitator;
        foreach (var (path, body) in Bodies)
            Assert.Equal((path, 400), (path, (await facilitator.PostAsync(Root(project) + path, body)).Status));
        (await facilitator.GetAsync($"{Root(project)}/run?language=xx")).Refused(400, "LANGUE_INVALIDE");
        (await facilitator.PostAsync($"{Root(project)}/replies", "{")).Refused(400, "REQUETE_INVALIDE");
        (await facilitator.PostAsync($"{Root(project)}/replies", "null")).Refused(400, "REQUETE_INVALIDE");
    }

    /// <summary>M-DD-1: a reply pasted has the bound of its own content, four million characters and the texts of its batch, never the one of an exchange with files.</summary>
    [Theory]
    [MemberData(nameof(Engines.All), MemberType = typeof(Engines))]
    public async Task The_body_of_a_reply_pasted_is_bounded_by_what_it_may_hold(EngineKind kind)
    {
        var project = await ProjectAsync(await hosts.OfAsync(kind));
        var (reply, read) = await GatedJson.SendAsync(project.Host, Logins.Facilitator, HttpMethod.Post, $"{Root(project)}/replies", "{}", announced: (16L * Megabyte) + 1);
        var details = reply.Refused(413, "REQUETE_TROP_GROSSE");
        Assert.Equal((16, "MB", 0), (details.GetProperty("max").GetInt32(), details.GetProperty("unit").GetString(), read));

        // Within it, the bound of the text pasted is the one that speaks.
        using var facilitator = project.Facilitator;
        var step = (await StepsAsync(project))[0];
        var tooLong = (await facilitator.PostAsync($"{Root(project)}/replies", new
        {
            language = "en", items = new[] { Item(1, "step", step.Id, "label", step.Label) }, reply = new string('a', (4 * Megabyte) + 1),
        })).Refused(400, "TEXTE_TROP_LONG");
        Assert.Equal("reply", tooLong.GetProperty("field").GetString());
    }

    /// <summary>M-DD-1: a resume names every text it saved (20 000 at most): a body the route takes, though it passes a megabyte.</summary>
    [Theory]
    [MemberData(nameof(Engines.All), MemberType = typeof(Engines))]
    public async Task A_resume_may_name_as_many_texts_as_the_application_takes(EngineKind kind)
    {
        var project = await ProjectAsync(await hosts.OfAsync(kind));
        using var facilitator = project.Facilitator;
        var done = Enumerable.Range(0, 20_000).Select(_ => $"pain_point|{Guid.NewGuid():N}|description|{0xfeedL:x16}").ToList();
        var body = new { language = "en", scope = "missing", done };
        Assert.True(JsonSerializer.SerializeToUtf8Bytes(body).Length > Megabyte);

        // The checks of the values are passed: without a model, the run stops at the connector.
        (await facilitator.PostAsync(Root(project), body)).Refused(400, "IA_INDISPONIBLE");
        var beyond = (await facilitator.PostAsync(Root(project), body with { done = [.. done, "one more"] })).Refused(400, "VALEUR_INVALIDE");
        Assert.Equal("done", beyond.GetProperty("field").GetString());
    }

    /// <summary>
    /// E-DD-1 and M-DD-1: the texts of a batch pasted are those a copy gives: each target once, whatever its key and the
    /// case of its names, never a name of tool (the assistant translates none), a comment without field, an original and a
    /// place of an ordinary length. Anything else is VALEUR_INVALIDE on `items`, and nothing is written.
    /// </summary>
    [Theory]
    [MemberData(nameof(Engines.All), MemberType = typeof(Engines))]
    public async Task A_batch_pasted_names_each_text_once_and_only_texts_the_assistant_translates(EngineKind kind)
    {
        var project = await ProjectAsync(await hosts.OfAsync(kind));
        using var facilitator = project.Facilitator;
        var step = (await StepsAsync(project))[0];
        var refusedBatches = new Dictionary<string, object[]>
        {
            ["the same label twice"] = [Item(1, "step", step.Id, "label", step.Label), Item(2, "step", step.Id, "label", step.Label)],
            ["the same comment twice"] = [Item(1, "presentation_comment", step.Id, "", "Dire"), Item(2, "presentation_comment", step.Id, "", "Dire")],
            ["the same comment, a field given to hide it"] = [Item(1, "presentation_comment", step.Id, "", "Dire"), Item(2, "presentation_comment", step.Id, "text", "Dire")],
            ["a name of tool"] = [Item(1, "tool", Guid.NewGuid(), "name", "Balance")],
            ["an original longer than any text"] = [Item(1, "step", step.Id, "label", new string('a', 40_001))],
            ["a place longer than any place"] = [Item(1, "step", step.Id, "label", step.Label, new string('a', 1_001))],
        };
        foreach (var (what, items) in refusedBatches)
        {
            var reply = await facilitator.PostAsync($"{Root(project)}/replies", new { language = "en", items, reply = Reply((1, "One, two"), (2, "Two")) });
            Assert.True(reply.Status == 400, $"{what}: {reply.Status} {reply.Body}");
            Assert.Equal((what, "items"), (what, reply.Refused(400, "VALEUR_INVALIDE").GetProperty("field").GetString()));
        }
        Assert.All(await StepsAsync(project), read => Assert.Null(read.English));

        // One target, one key: written, and counted once.
        var written = (await facilitator.PostAsync($"{Root(project)}/replies", new
        {
            language = "en", items = new[] { Item(1, "step", step.Id, "label", step.Label) }, reply = Reply((1, "Enter")),
        })).Ok();
        Assert.Equal(1, written.GetProperty("written").GetInt32());
        Assert.Equal("Enter", (await StepsAsync(project))[0].English);
    }

    /// <summary>E-DD-2: the paste reads the texts of the project once, under the lock of its writing; its checks need the project alone.</summary>
    [Theory]
    [MemberData(nameof(Engines.All), MemberType = typeof(Engines))]
    public async Task A_batch_pasted_reads_the_texts_of_the_project_once(EngineKind kind)
    {
        var project = await ProjectAsync(await hosts.OfAsync(kind));
        var step = (await StepsAsync(project))[0];
        var loads = new ConcurrentQueue<WorkspaceContent>();
        await project.Host.WithServicesAsync(services =>
        {
            services.RemoveAll<IWorkspaceStore>();
            services.AddScoped<IWorkspaceStore>(provider => new CountingStore(new WorkspaceStore(provider.GetRequiredService<StoreSession>()), loads));
        }, Logins.Facilitator, async facilitator =>
        {
            loads.Clear();
            (await facilitator.PostAsync($"{Root(project)}/replies", new
            {
                language = "en", items = new[] { Item(1, "step", step.Id, "label", step.Label) }, reply = Reply((1, "Enter")),
            })).Ok();
        });
        Assert.Single(loads, content => content.HasFlag(WorkspaceContent.Translations));
        Assert.Equal("Enter", (await StepsAsync(project))[0].English);
    }

    /// <summary>The store of the host, which keeps what each load asked.</summary>
    private sealed class CountingStore(IWorkspaceStore inner, ConcurrentQueue<WorkspaceContent> loads) : IWorkspaceStore
    {
        public Task<ProjectWorkspace?> LoadAsync(Guid projectId, WorkspaceContent content, CancellationToken cancellationToken)
        {
            loads.Enqueue(content);
            return inner.LoadAsync(projectId, content, cancellationToken);
        }

        public Task SaveAsync(ChangeSet changes, CancellationToken cancellationToken) => inner.SaveAsync(changes, cancellationToken);
    }
}
