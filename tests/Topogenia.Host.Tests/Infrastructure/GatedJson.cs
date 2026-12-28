// GatedJson.cs
// A JSON body sent while it is held back, its length announced: the reply with the bytes the route had read when it answered, so that a test tells a refusal made before the body is read from one made after it (3.6, lot 13, independent review of the rights and of the data).

using System.Net.Http.Headers;
using System.Text;
using Topogenia.Host.Tests.Exchange;

namespace Topogenia.Host.Tests.Infrastructure;

/// <summary>
/// The send of <see cref="GatedBody"/> for the routes that take JSON. A route that refuses before it reads its body
/// answers while the gate is shut: nothing of it was read. A route that reads first waits for the gate, which this send
/// opens after half of its patience, and answers late with the bytes counted.
/// </summary>
public static class GatedJson
{
    /// <summary>Sends <paramref name="json"/>, held back, as <paramref name="login"/>; <paramref name="announced"/> is the length the request says, that of the body by default.</summary>
    public static async Task<(ApiResponse Reply, int Read)> SendAsync(ApiHost host, string login, HttpMethod method, string url, string json, long? announced = null)
    {
        ArgumentNullException.ThrowIfNull(host);
        var bytes = Encoding.UTF8.GetBytes(json);
        var body = new GatedBody(bytes);
        using var client = host.Unbuffered(login);
        using var content = new StreamContent(body);
        content.Headers.ContentType = new MediaTypeHeaderValue("application/json");
        content.Headers.ContentLength = announced ?? bytes.Length;
        var send = client.SendContentAsync(method, url, content, null);
        var answered = await Task.WhenAny(send, Task.Delay(GatedBody.Patience / 2, TestContext.Current.CancellationToken)) == send;
        var read = body.Given;
        body.Open();
        var reply = await send;
        return (reply, answered ? read : body.Given);
    }
}
