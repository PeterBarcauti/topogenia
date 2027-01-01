// TestRules.cs
// What the tests of the routes of the rules send: documents of business rules of a museum as their bytes, one padded to an exact size, the address of the routes, and a body held back to count what a route reads of it.

using System.Net.Http.Headers;
using System.Text;
using System.Text.Json;
using Topogenia.Host.Tests.Exchange;
using Topogenia.Host.Tests.Infrastructure;

namespace Topogenia.Host.Tests.Rules;

/// <summary>
/// Documents of rules (format regles-1.0) about the loans of a museum, every character out of ASCII written as its
/// escape: `PRET-001`, the loan of a work, in French and English, and `PRET-002`, the return of a work.
/// </summary>
public static class TestRules
{
    /// <summary>The bound of a document (contract regles-1.0, ADR 125) and the limit of the body of its routes, 6 MiB.</summary>
    public const int DocumentMax = 5_242_880;

    public const int BodyMax = 6 * 1024 * 1024;

    /// <summary>The loan of a work, titled in French and in English.</summary>
    public const string Loan = """
        { "id": "PRET-001", "title": { "fr": "Prêt d'une œuvre", "en": "Loan of a work" },
          "text": { "fr": "Toute sortie d'une œuvre demande un constat d'état.", "en": "Every loan of a work needs a condition report." },
          "status": "approved", "version": 2 }
        """;

    /// <summary>The return of a work, in French only.</summary>
    public const string Return = """
        { "id": "PRET-002", "title": "Retour d'une œuvre", "text": "Le retour se constate dans les cinq jours.", "status": "proposed" }
        """;

    /// <summary>A document of the rules given, in French by default.</summary>
    public static string Document(params string[] rules) =>
        $$"""{ "formatVersion": "1.0", "defaultLanguage": "fr", "generatedAt": "2026-11-24T08:00:00Z", "rules": [ {{string.Join(", ", rules)}} ] }""";

    /// <summary>The two rules of the museum, as the bytes of their file.</summary>
    public static byte[] Loans => Bytes(Document(Loan, Return));

    public static byte[] Bytes(string document) => Encoding.UTF8.GetBytes(document);

    /// <summary>The two rules of the museum padded with blanks before the closing brace to exactly <paramref name="size"/> bytes.</summary>
    public static byte[] Padded(int size)
    {
        var document = Document(Loan, Return);
        var length = Encoding.UTF8.GetByteCount(document);
        if (size < length)
            throw new ArgumentOutOfRangeException(nameof(size), "A padded document is not shorter than the document.");
        var padded = Bytes(string.Concat(document.AsSpan(0, document.Length - 1), new string(' ', size - length), "}"));
        return padded.Length == size ? padded : throw new InvalidOperationException("The document is not of the size asked.");
    }

    public static string Url(Guid projectId, string tail = "") => $"/api/projects/{projectId}/rules{tail}";

    /// <summary>The rule set as the member reads it, in the language asked when one is.</summary>
    public static async Task<JsonElement> ReadAsync(ApiClient client, Guid projectId, string? language = null)
    {
        ArgumentNullException.ThrowIfNull(client);
        return (await client.GetAsync(Url(projectId, language is null ? "" : $"?language={language}"))).Ok();
    }

    /// <summary>The version of the project to send back in `If-Match`, as the reading of the rules gives it.</summary>
    public static async Task<int> VersionAsync(ApiClient client, Guid projectId) =>
        (await ReadAsync(client, projectId)).GetProperty("project_version").GetInt32();

    /// <summary>Loads the two rules of the museum as a facilitator, the version read first.</summary>
    public static async Task<JsonElement> LoadAsync(ApiClient client, Guid projectId, byte[]? bytes = null, params (string Name, string Value)[] headers)
    {
        ArgumentNullException.ThrowIfNull(client);
        var version = await VersionAsync(client, projectId);
        return (await client.SendAsync(HttpMethod.Put, Url(projectId), bytes ?? Loans, version, headers)).Ok();
    }

    /// <summary>
    /// Sends <paramref name="bytes"/> by <paramref name="method"/> as a body held back (<see cref="GatedBody"/>), its length
    /// announced or sent in chunks without it, and gives the reply with the bytes the route had read when it answered: a
    /// route that refuses before it reads its body answers while the gate is shut, and nothing was read. A body let go at
    /// once (<paramref name="held"/> false) tells how much of it the route read before it refused it.
    /// </summary>
    public static async Task<(ApiResponse Reply, int Read)> SendGatedAsync(ApiHost host, string login, HttpMethod method, string url, byte[] bytes,
        bool announced = true, bool held = true, int? ifMatch = null)
    {
        ArgumentNullException.ThrowIfNull(host);
        using var client = host.Unbuffered(login);
        return await SendGatedAsync(client, method, url, bytes, announced, held, ifMatch);
    }

    /// <summary>
    /// The same send by a client that sends each body as it is given (<see cref="ApiHost.Unbuffered"/>, or the client of a
    /// variant of the host), with <paramref name="headers"/> as given (a raw `If-Match`).
    /// </summary>
    public static async Task<(ApiResponse Reply, int Read)> SendGatedAsync(ApiClient client, HttpMethod method, string url, byte[] bytes,
        bool announced = true, bool held = true, int? ifMatch = null, TimeSpan? patience = null, params (string Name, string Value)[] headers)
    {
        ArgumentNullException.ThrowIfNull(client);
        ArgumentNullException.ThrowIfNull(bytes);
        var body = new GatedBody(bytes, patience);
        if (!held)
            body.Open();
        using var content = new StreamContent(body);
        content.Headers.ContentType = new MediaTypeHeaderValue("application/octet-stream");
        if (announced)
            content.Headers.ContentLength = bytes.Length;
        var send = client.SendContentAsync(method, url, content, ifMatch, headers);
        var answered = await Task.WhenAny(send, Task.Delay(body.Wait / 2, TestContext.Current.CancellationToken)) == send;
        var read = body.Given;
        body.Open();
        var reply = await send;
        return (reply, answered ? read : body.Given);
    }
}
