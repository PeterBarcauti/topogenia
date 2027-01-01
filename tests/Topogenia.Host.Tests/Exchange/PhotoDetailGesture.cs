// PhotoDetailGesture.cs
// The record of the gesture « detail from a photo » the host shares with the interface (web/src/test/oracle/photo-detail-gesture.json): its requests sent as the page sends them, its replies compared with what the host serves, the slots of both bound to the values of a test.

using System.Globalization;
using System.Text.Encodings.Web;
using System.Text.Json;
using System.Text.Json.Nodes;
using Topogenia.Host.Tests.Infrastructure;
using Topogenia.Interchange.Pmap;

namespace Topogenia.Host.Tests.Exchange;

/// <summary>
/// One play of the shared record by one person. A request of the record is sent with its method, its route, its headers
/// and its body as the page wrote them, each slot (<c>{map}</c>, <c>{step}</c>, <c>{photo}</c>, <c>{content}</c>,
/// <c>{version}</c>) filled from <see cref="this[string]"/>. A reply served is compared with the record part by part: a
/// named slot not bound yet takes the value served (<c>{version}</c>, <c>{detail}</c>), a bound one must equal it;
/// <c>{text}</c>, <c>{number}</c> and <c>{any}</c> ask for a kind of value, <c>{optional}</c> for nothing; an object that
/// bears <c>{others}</c> is compared on the keys it names. The test of the interface gives these replies to the dialog.
/// </summary>
public sealed class PhotoDetailGesture
{
    private const string Others = "{others}";

    private static readonly Lazy<JsonElement> Root = new(() =>
    {
        using var document = JsonDocument.Parse(RepositoryPaths.Text("web", "src", "test", "oracle", "photo-detail-gesture.json"));
        return document.RootElement.Clone();
    });

    /// <summary>The body written as the page writes it: no character of a text escaped but those JSON asks for.</summary>
    private static readonly JsonSerializerOptions Written = new() { Encoder = JavaScriptEncoder.UnsafeRelaxedJsonEscaping };

    private readonly Dictionary<string, string> slots = new(StringComparer.Ordinal);

    public PhotoDetailGesture(Guid mapId, Guid stepId, byte[] photo, bool viaServer)
    {
        this["map"] = mapId.ToString();
        this["step"] = stepId.ToString();
        this["photo"] = Convert.ToBase64String(photo);
        this["via_server"] = viaServer ? "true" : "false";
        this["answer"] = Answer;
        // The page sends the file it finds in the answer: for this answer, the answer itself (its test holds it).
        this["content"] = Answer;
    }

    /// <summary>
    /// The answer of the model the record carries: what the provider of the tests is told to reply. The record names its
    /// format by a slot, filled here with the name the host reads.
    /// </summary>
    public static string Answer => Root.Value.GetProperty("answer").GetString()!.Replace("{format}", PmapFormat.Name, StringComparison.Ordinal);

    /// <summary>The value of a slot, by its name without braces.</summary>
    public string this[string slot]
    {
        get => slots[$"{{{slot}}}"];
        set => slots[$"{{{slot}}}"] = value;
    }

    public Guid Id(string slot) => Guid.Parse(this[slot]);

    public int Number(string slot) => int.Parse(this[slot], CultureInfo.InvariantCulture);

    /// <summary>Unbinds a slot, for a value the host will serve anew (the version of a preview asked again).</summary>
    public void Forget(string slot) => slots.Remove($"{{{slot}}}");

    private string Filled(string text) => slots.Aggregate(text, (current, slot) => current.Replace(slot.Key, slot.Value, StringComparison.Ordinal));

    private JsonNode? Filled(JsonNode? node) => node switch
    {
        JsonObject found => new JsonObject(found.Select(part => KeyValuePair.Create(part.Key, Filled(part.Value)))),
        JsonArray found => new JsonArray([.. found.Select(Filled)]),
        JsonValue found when found.GetValueKind() == JsonValueKind.String && slots.TryGetValue(found.GetValue<string>(), out var bound) => JsonValue.Create(bound),
        _ => node?.DeepClone(),
    };

    /// <summary>Sends a request of the record as <paramref name="caller"/>, as the page wrote it.</summary>
    public async Task<ApiResponse> SendAsync(ApiClient caller, string name)
    {
        ArgumentNullException.ThrowIfNull(caller);
        var request = Root.Value.GetProperty("requests").GetProperty(name);
        var method = HttpMethod.Parse(request.GetProperty("method").GetString()!);
        var headers = new List<(string Name, string Value)>();
        foreach (var header in request.GetProperty("headers").EnumerateObject())
        {
            // The client of the tests writes these two itself, as the page does: the record must ask for nothing else under their names.
            if (header.Name == "x-requested-with")
                Assert.Equal((false, "XMLHttpRequest"), (method == HttpMethod.Get, header.Value.GetString()));
            else if (header.Name == "content-type")
                Assert.Equal("application/json", header.Value.GetString());
            else
                headers.Add((header.Name, Filled(header.Value.GetString()!)));
        }
        Assert.Equal(method != HttpMethod.Get, request.GetProperty("headers").TryGetProperty("x-requested-with", out _));
        var body = request.GetProperty("body");
        Assert.Equal(body.ValueKind != JsonValueKind.Null, request.GetProperty("headers").TryGetProperty("content-type", out _));
        var sent = body.ValueKind == JsonValueKind.Null ? null : Filled(JsonNode.Parse(body.GetRawText()))!.ToJsonString(Written);
        return await caller.SendAsync(method, Filled(request.GetProperty("route").GetString()!), sent, null, [.. headers]);
    }

    /// <summary>A reply of the record with a body: its status and each part of its body as the host serves them; gives the body served.</summary>
    public JsonElement Served(string name, ApiResponse response)
    {
        ArgumentNullException.ThrowIfNull(response);
        var expected = Root.Value.GetProperty("replies").GetProperty(name);
        Assert.True(expected.GetProperty("status").GetInt32() == response.Status, $"{name}: {response.Status} {response.Body}");
        var served = response.Json;
        Match(expected.GetProperty("body"), served, name, response.Body);
        return served;
    }

    /// <summary>The stream of a reading: its start, its progress lines, then its one reply, each as the record writes its kind; gives the lines.</summary>
    public IReadOnlyList<JsonElement> Stream(ApiResponse response)
    {
        ArgumentNullException.ThrowIfNull(response);
        var expected = Root.Value.GetProperty("replies").GetProperty("reading");
        Assert.True(expected.GetProperty("status").GetInt32() == response.Status, $"reading: {response.Status} {response.Body}");
        Assert.StartsWith("application/x-ndjson", response.Headers["Content-Type"], StringComparison.Ordinal);
        List<JsonElement> lines = [.. response.Body.Split('\n', StringSplitOptions.RemoveEmptyEntries).Select(line => JsonDocument.Parse(line).RootElement.Clone())];
        Assert.True(lines.Count >= 3, response.Body);
        Match(expected.GetProperty("started"), lines[0], "reading.started", response.Body);
        foreach (var line in lines.Skip(1).SkipLast(1))
            Match(expected.GetProperty("progress"), line, "reading.progress", response.Body);
        Match(expected.GetProperty("reply"), lines[^1], "reading.reply", response.Body);
        return lines;
    }

    private void Match(JsonElement expected, JsonElement served, string path, string whole)
    {
        void Fail(string why) => Assert.Fail($"{path}: {why}; the record writes {expected.GetRawText()}, the host serves {served.GetRawText()}\n{whole}");
        switch (expected.ValueKind)
        {
            case JsonValueKind.String when expected.GetString() is ['{', .., '}'] slot:
                MatchSlot(slot, served, Fail);
                break;
            case JsonValueKind.Object:
                MatchObject(expected, served, path, whole, Fail);
                break;
            case JsonValueKind.Array:
                if (served.ValueKind != JsonValueKind.Array || served.GetArrayLength() != expected.GetArrayLength())
                    Fail("another list");
                else
                {
                    foreach (var (item, rank) in expected.EnumerateArray().Select((item, rank) => (item, rank)))
                        Match(item, served[rank], $"{path}[{rank}]", whole);
                }
                break;
            default:
                if (served.ValueKind != expected.ValueKind || ValueOf(served) != ValueOf(expected))
                    Fail("another value");
                break;
        }
    }

    private void MatchObject(JsonElement expected, JsonElement served, string path, string whole, Action<string> fail)
    {
        if (served.ValueKind != JsonValueKind.Object)
        {
            fail("no object");
            return;
        }
        var partial = expected.TryGetProperty(Others, out _);
        var named = expected.EnumerateObject().Select(part => part.Name).Where(name => name != Others).Order(StringComparer.Ordinal).ToList();
        var given = served.EnumerateObject().Select(part => part.Name).Order(StringComparer.Ordinal).ToList();
        if (partial ? named.Except(given).Any() : !named.SequenceEqual(given))
        {
            fail($"other keys ({string.Join(", ", given)})");
            return;
        }
        foreach (var name in named)
            Match(expected.GetProperty(name), served.GetProperty(name), $"{path}.{name}", whole);
    }

    private void MatchSlot(string slot, JsonElement served, Action<string> fail)
    {
        var kind = served.ValueKind;
        switch (slot)
        {
            case "{optional}":
                return;
            case "{any}" when kind is not (JsonValueKind.Null or JsonValueKind.Undefined):
            case "{text}" when kind == JsonValueKind.String && served.GetString()!.Length > 0:
            case "{number}" when kind == JsonValueKind.Number:
                return;
            case "{any}" or "{text}" or "{number}":
                fail($"not what {slot} asks for");
                return;
        }
        if (kind is not (JsonValueKind.String or JsonValueKind.Number or JsonValueKind.True or JsonValueKind.False))
            fail($"no value for {slot}");
        else if (!slots.TryAdd(slot, ValueOf(served)) && slots[slot] != ValueOf(served))
            fail($"{slot} is {slots[slot]}");
    }

    private static string ValueOf(JsonElement value) => value.ValueKind == JsonValueKind.String ? value.GetString()! : value.GetRawText();
}
