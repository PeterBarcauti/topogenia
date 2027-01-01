// HeavyBodyTests.cs
// A heavy body on the real server of each mode, after its real authentication (3.6, lot 13, E-8): a route that admits more than the 30 MB of Kestrel reads the whole of it (a package, and the detail of a step filled with its photos, 3.7, lot B), and a body past its limit, its length not announced, is refused 413 on a connection then closed.

using System.Net.Http.Headers;
using System.Text;
using System.Text.Json;
using Topogenia.Host.Composition;
using Topogenia.Host.Desktop;
using Topogenia.Host.Tests.Desktop;
using Topogenia.Persistence.Tests.Infrastructure;

namespace Topogenia.Host.Tests.Server;

/// <summary>
/// The server in memory of the other tests of the limits has no limit of its own; Kestrel refuses past 30 000 000 bytes
/// unless the route raises it, and it can be raised only before the body is read, whatever the authentication did first.
/// The desktop mode is played with its session, the server mode in HTTPS with the Windows account of the tests.
/// </summary>
public sealed class HeavyBodyTests
{
    /// <summary>More than Kestrel admits by itself, less than a package may weigh.</summary>
    private const int Heavy = 31 * 1024 * 1024;

    /// <summary>The longest body of a route that names no limit.</summary>
    private const int Default = 1024 * 1024;

    private static CancellationToken Token => TestContext.Current.CancellationToken;

    /// <summary>Runs <paramref name="work"/> with a client signed in as an administrator on the real server of the mode; its connection is authenticated already.</summary>
    private static async Task OnServerAsync(EngineKind kind, Func<HttpClient, Task> work)
    {
        if (kind == EngineKind.Sqlite)
        {
            await using var desktop = await DesktopRun.StartAsync();
            using var person = desktop.Client();
            person.DefaultRequestHeaders.Add("Cookie", await desktop.SignInAsync(person));
            await SignedInAsync(person, work);
            return;
        }
        await using var server = await ServerRun.StartAsync(new Dictionary<string, string?> { [$"{ProductOptions.Section}:Administrators:0"] = new ProcessAccount().Login });
        using var account = server.Client();
        account.DefaultRequestHeaders.Host = $"localhost:{server.Https.Port}";
        await SignedInAsync(account, work);
    }

    private static async Task SignedInAsync(HttpClient client, Func<HttpClient, Task> work)
    {
        client.DefaultRequestHeaders.Add("X-Requested-With", "XMLHttpRequest");
        Assert.True(await IsAdminAsync(client));
        await work(client);
    }

    private static async Task<bool> IsAdminAsync(HttpClient client)
    {
        using var me = await client.GetAsync(new Uri("/api/me", UriKind.Relative), Token);
        return JsonDocument.Parse(await me.Content.ReadAsStringAsync(Token)).RootElement.GetProperty("is_admin").GetBoolean();
    }

    /// <summary>Sends <paramref name="body"/>, its length announced or not, and gives the code and the detail <paramref name="detail"/> of the refusal.</summary>
    private static async Task<(int Status, string? Code, string? Detail, bool Closed)> RefusedAsync(HttpClient client, HttpMethod method, string url,
        byte[] body, string mediaType, bool announced, string detail)
    {
        using var request = new HttpRequestMessage(method, new Uri(url, UriKind.Relative)) { Content = new ByteArrayContent(body) };
        request.Content.Headers.ContentType = new MediaTypeHeaderValue(mediaType);
        request.Headers.TransferEncodingChunked = !announced;
        using var response = await client.SendAsync(request, Token);
        var refusal = JsonDocument.Parse(await response.Content.ReadAsStringAsync(Token)).RootElement;
        return ((int)response.StatusCode, refusal.GetProperty("code").GetString(), refusal.GetProperty("details").TryGetProperty(detail, out var told) ? told.ToString() : null, response.Headers.ConnectionClose == true);
    }

    /// <summary>The content is no package: only its whole reading tells it, where the limit of the server would answer 413.</summary>
    [Theory]
    [MemberData(nameof(Engines.All), MemberType = typeof(Engines))]
    public async Task A_package_heavier_than_the_limit_of_kestrel_is_read_whole_whether_its_length_is_announced_or_not(EngineKind kind) =>
        await OnServerAsync(kind, async client =>
        {
            foreach (var announced in new[] { true, false })
            {
                Assert.Equal((400, "PAQUET_INVALIDE", "archive", false),
                    await RefusedAsync(client, HttpMethod.Post, "/api/projects/import/preview?with_members=false", new byte[Heavy], "application/octet-stream", announced, "reason"));
            }
        });

    /// <summary>A step of a new project of the administrator, who is its first facilitator: the place of a detail to fill.</summary>
    private static async Task<Guid> StepAsync(HttpClient client)
    {
        async Task<JsonElement> SendAsync(HttpMethod method, string url, object? body)
        {
            using var request = new HttpRequestMessage(method, new Uri(url, UriKind.Relative));
            if (body is not null)
                request.Content = new StringContent(JsonSerializer.Serialize(body), Encoding.UTF8, new MediaTypeHeaderValue("application/json"));
            using var response = await client.SendAsync(request, Token);
            var text = await response.Content.ReadAsStringAsync(Token);
            Assert.True(response.IsSuccessStatusCode, $"{url}: {(int)response.StatusCode} {text}");
            return JsonDocument.Parse(text).RootElement.Clone();
        }
        var map = (await SendAsync(HttpMethod.Post, "/api/projects", new { code = "ESSAI", name = "Projet ESSAI" })).GetProperty("root_map_id").GetGuid();
        var lane = (await SendAsync(HttpMethod.Get, $"/api/maps/{map}", null)).GetProperty("map").GetProperty("lanes")[0].GetProperty("id").GetGuid();
        return (await SendAsync(HttpMethod.Post, $"/api/maps/{map}/steps", new { lane_id = lane, column = 0, label = "Vérifier le dossier" })).GetProperty("id").GetGuid();
    }

    /// <summary>
    /// The writing of a detail with its photos admits 42 MiB (3.7, lot B). Its photo here is no base64, which only the
    /// reading of the whole body tells: the limit of the server would answer 413 instead.
    /// </summary>
    [Theory]
    [MemberData(nameof(Engines.All), MemberType = typeof(Engines))]
    public async Task A_filling_heavier_than_the_limit_of_kestrel_is_read_whole_whether_its_length_is_announced_or_not(EngineKind kind) =>
        await OnServerAsync(kind, async client =>
        {
            var step = await StepAsync(client);
            var body = Encoding.UTF8.GetBytes("{\"content\":\"{}\",\"photos\":[{\"data\":\"" + new string('!', Heavy) + "\"}]}");
            client.DefaultRequestHeaders.TryAddWithoutValidation("If-Match", "\"1\"");
            foreach (var announced in new[] { true, false })
            {
                Assert.Equal((400, "VALEUR_INVALIDE", "photos.data", false),
                    await RefusedAsync(client, HttpMethod.Post, $"/api/steps/{step}/photo-detail", body, "application/json", announced, "field"));
            }
        });

    /// <summary>
    /// What is left of the body is little enough to be sent whole before the answer: the client then reads the refusal,
    /// never a connection cut while it writes. The next request opens a new connection, and is authenticated on it.
    /// </summary>
    [Theory]
    [MemberData(nameof(Engines.All), MemberType = typeof(Engines))]
    public async Task A_body_past_its_limit_without_a_length_is_refused_413_and_the_connection_is_closed(EngineKind kind) =>
        await OnServerAsync(kind, async client =>
        {
            var body = Encoding.UTF8.GetBytes("{\"display_name\":\"" + new string('a', Default + (64 * 1024)) + "\"}");
            Assert.Equal((413, "REQUETE_TROP_GROSSE", "1", true), await RefusedAsync(client, HttpMethod.Patch, "/api/me", body, "application/json", announced: false, "max"));
            Assert.True(await IsAdminAsync(client));
        });
}
