// AssistantPanelBodyRoutesTests.cs
// The bodies of the panel of the assistant through the whole host: on a map, on a project yet to create, on a proposal, on the photos of a whiteboard, each read only once the right is granted and bounded by what it may hold (3.6, lot 13, independent review of the rights and of the data, M-DD-1).

using System.Text;
using Topogenia.Application.Assistant;
using Topogenia.Host.Tests.Infrastructure;
using Topogenia.Persistence.Tests.Infrastructure;

namespace Topogenia.Host.Tests.Assistant;

public sealed class AssistantPanelBodyRoutesTests(ApiHosts hosts) : IClassFixture<ApiHosts>
{
    private const long Megabyte = 1024 * 1024;

    private const string Ask = """{"intent":"ask","request":"Que fait-on ?"}""";

    private const string Pasted = """{"intent":"ask","request":"Que fait-on ?","reply":"{\"form\":\"answer\",\"message\":\"OK\"}"}""";

    /// <summary>A proposal, or photos, whose values are refused once they are read: their right comes first all the same.</summary>
    private const string Proposed = """{"pmap":"{}"}""", Photos = """{"files":[]}""";

    /// <summary>
    /// A route of the panel: where it is on a map (null for the home page), what its body is, its bound in megabytes, what
    /// the one who may call it gets for that body, and who is refused before it is read.
    /// </summary>
    private sealed record Route(string Path, bool OnMap, string Body, int Megabytes, int Status, (string Login, int Status, string Code)[] Refused)
    {
        public string Url(ApiProject project) => OnMap ? $"/api/maps/{project.RootMapId}/assistant/{Path}" : $"/api/assistant/{Path}";

        /// <summary>The one who may: the facilitator of the map, the administrator on the home page.</summary>
        public string Allowed => OnMap ? Logins.Facilitator : Logins.Admin;
    }

    private static readonly (string, int, string) Stranger = (Logins.Stranger, 404, "INTROUVABLE");

    private static readonly (string, int, string)[] Outside = [Stranger];

    private static readonly (string, int, string)[] BelowFacilitator = [Stranger, (Logins.Reader, 403, "ACCES_REFUSE"), (Logins.Contributor, 403, "ACCES_REFUSE")];

    private static readonly (string, int, string)[] BelowAdministrator = [(Logins.Stranger, 403, "ACCES_REFUSE"), (Logins.Facilitator, 403, "ACCES_REFUSE")];

    private static readonly Route[] Routes =
    [
        // Without a model, an exchange is refused for its connector, once its body is read.
        new("exchanges", true, Ask, 40, 400, Outside), new("prompt", true, Ask, 40, 200, Outside), new("replies", true, Pasted, 20, 200, Outside),
        new("preview", true, Proposed, 16, 400, BelowFacilitator), new("apply", true, Proposed, 16, 400, BelowFacilitator),
        new("exchanges", false, Ask, 40, 400, BelowAdministrator), new("prompt", false, Ask, 40, 200, BelowAdministrator),
        new("replies", false, Pasted, 20, 200, BelowAdministrator), new("capture", false, Photos, 32, 400, BelowAdministrator),
    ];

    public static TheoryData<EngineKind, string, bool> Each()
    {
        var data = new TheoryData<EngineKind, string, bool>();
        foreach (var kind in Engines.All)
        {
            foreach (var route in Routes)
                data.Add(kind.Data, route.Path, route.OnMap);
        }
        return data;
    }

    private async Task<(ApiProject Project, Route Route)> OfAsync(EngineKind kind, string path, bool onMap)
    {
        var host = await hosts.OfAsync(kind);
        using var admin = host.As(Logins.Admin);
        var version = (await admin.GetAsync("/api/admin/assistant")).Ok().GetProperty("version").GetInt32();
        (await admin.PutAsync("/api/admin/assistant", new { connector = "copy_paste", allowed_classifications = new[] { "internal" } }, version)).Ok();
        return (await ApiProject.CreateAsync(host), Routes.Single(route => (route.Path, route.OnMap) == (path, onMap)));
    }

    /// <summary>Whoever may not call the route is refused for his right before a byte of its body is read; the one who may has it read whole.</summary>
    [Theory]
    [MemberData(nameof(Each))]
    public async Task The_right_is_checked_before_the_body_is_read(EngineKind kind, string path, bool onMap)
    {
        var (project, route) = await OfAsync(kind, path, onMap);
        foreach (var (login, status, code) in route.Refused)
        {
            var (refused, read) = await GatedJson.SendAsync(project.Host, login, HttpMethod.Post, route.Url(project), route.Body);
            refused.Refused(status, code);
            Assert.Equal((login, 0), (login, read));
        }
        var (reply, given) = await GatedJson.SendAsync(project.Host, route.Allowed, HttpMethod.Post, route.Url(project), route.Body);
        Assert.True(route.Status == reply.Status, $"{reply.Status} {reply.Body}");
        Assert.Equal(Encoding.UTF8.GetByteCount(route.Body), given);
    }

    /// <summary>A body beyond what the route may hold is refused with its bound, before it is read.</summary>
    [Theory]
    [MemberData(nameof(Each))]
    public async Task The_body_is_bounded_by_what_it_may_hold(EngineKind kind, string path, bool onMap)
    {
        var (project, route) = await OfAsync(kind, path, onMap);
        var (reply, read) = await GatedJson.SendAsync(project.Host, route.Allowed, HttpMethod.Post, route.Url(project), route.Body,
            announced: (route.Megabytes * Megabyte) + 1);
        var details = reply.Refused(413, "REQUETE_TROP_GROSSE");
        Assert.Equal((route.Megabytes, "MB", 0), (details.GetProperty("max").GetInt32(), details.GetProperty("unit").GetString(), read));
    }

    /// <summary>What a body says wrong keeps its refusal: no JSON, no object, JSON of another shape.</summary>
    [Theory]
    [MemberData(nameof(Each))]
    public async Task A_body_that_cannot_be_read_keeps_its_refusal(EngineKind kind, string path, bool onMap)
    {
        var (project, route) = await OfAsync(kind, path, onMap);
        using var client = project.Host.As(route.Allowed);
        foreach (var body in new[] { "{", "null", "[]" })
            (await client.PostAsync(route.Url(project), body)).Refused(400, "REQUETE_INVALIDE");
    }

    /// <summary>
    /// The bounds hold what the application takes, in the longest writing of a page (three bytes a character): every file
    /// of a conversation in base64 and the longest prompt; the longest reply pasted and that prompt; the longest proposal
    /// of a reply; the photos of a capture.
    /// </summary>
    [Fact]
    public void The_bounds_hold_what_the_application_takes()
    {
        var files = Enum.GetValues<AssistantConnector>().Max(connector => AssistantFileBounds.Of(connector).TotalBytes) * 4 / 3;
        const long Prompt = 3L * AssistantBounds.PromptMax, Reply = 3L * AssistantBounds.PastedMax;
        long BoundOf(string path) => Routes.Where(route => route.Path == path).Select(route => route.Megabytes * Megabyte).Distinct().Single();

        Assert.All(new[] { "exchanges", "prompt" }, path => Assert.InRange(files + Prompt, 1, BoundOf(path)));
        Assert.InRange(Reply + Prompt, 1, BoundOf("replies"));
        Assert.All(new[] { "preview", "apply" }, path => Assert.InRange(Reply, 1, BoundOf(path)));
        Assert.InRange(files, 1, BoundOf("capture"));
    }
}
