// BodySizeLimitTests.cs
// The limit of 1 MB of a body at its bound, with its length announced and sent in chunks without it: the last byte allowed is read, one more is refused 413 (spec 5.4, A-4-23); a heavy body refused before its end closes its connection (3.6, lot 13); the thumbnail of an image at its bound of 64 KiB (3.7, lot A); the filling of a detail from a photo at its bound of 42 MiB (3.7, lot B).

using System.Net.Http.Headers;
using System.Text;
using Microsoft.AspNetCore.Http;
using Microsoft.AspNetCore.Http.Metadata;
using Topogenia.Host.Errors;
using Topogenia.Host.Security;
using Topogenia.Host.Tests.Infrastructure;
using Topogenia.Persistence.Tests.Infrastructure;

namespace Topogenia.Host.Tests.Security;

/// <summary>
/// The body is a change of the profile (`PATCH /api/me`, a route that names no limit of its own) whose JSON is padded with
/// spaces to an exact size: a body read whole changes the display name, a refused one changes nothing. The size of the
/// limit is written here as the specification says it (1 MB = 1 048 576 bytes), not read from the code under test. The
/// client sends the body as given (<see cref="ApiHost.Unbuffered"/>), so that a body of unknown length reaches the host
/// without length and is counted while it is read.
/// </summary>
public sealed class BodySizeLimitTests(ApiHosts hosts) : IClassFixture<ApiHosts>
{
    private const int OneMegabyte = 1024 * 1024;

    public static TheoryData<EngineKind, bool> Cases => new()
    {
        { EngineKind.Sqlite, true },
        { EngineKind.Sqlite, false },
        { EngineKind.SqlServer, true },
        { EngineKind.SqlServer, false },
    };

    /// <summary>`{"display_name":"name"}` padded with spaces before its closing brace to exactly <paramref name="size"/> bytes.</summary>
    private static byte[] ProfileOf(string name, int size)
    {
        var head = $"{{\"display_name\":\"{name}\"";
        return Encoding.ASCII.GetBytes(head + new string(' ', size - head.Length - 1) + "}");
    }

    /// <summary>The body with its length announced, or as a stream of unknown length that the client sends in chunks.</summary>
    private static HttpContent Content(byte[] body, bool announced)
    {
        HttpContent content = announced ? new ByteArrayContent(body) : new StreamContent(new UnknownLength(body));
        content.Headers.ContentType = new MediaTypeHeaderValue("application/json");
        Assert.Equal(announced ? (long?)body.Length : null, content.Headers.ContentLength);
        return content;
    }

    private static async Task<ApiResponse> ChangeProfileAsync(ApiClient client, byte[] body, bool announced)
    {
        var version = (await client.GetAsync("/api/me")).Ok().GetProperty("version").GetInt32();
        using var content = Content(body, announced);
        return await client.SendContentAsync(HttpMethod.Patch, "/api/me", content, version);
    }

    private static async Task<string?> DisplayNameAsync(ApiClient client) => (await client.GetAsync("/api/me")).Ok().GetProperty("display_name").GetString();

    [Theory]
    [MemberData(nameof(Cases))]
    public async Task A_body_of_exactly_one_megabyte_is_read_whole_and_one_byte_more_is_refused_413_with_or_without_its_length(EngineKind kind, bool announced)
    {
        var project = await ApiProject.CreateAsync(await hosts.OfAsync(kind));
        using var reader = project.Host.Unbuffered(Logins.Reader);
        var name = $"Borne {project.Code}";

        var atTheLimit = await ChangeProfileAsync(reader, ProfileOf(name, OneMegabyte), announced);
        Assert.Equal(name, atTheLimit.Ok().GetProperty("display_name").GetString());

        var over = await ChangeProfileAsync(reader, ProfileOf("Trop long", OneMegabyte + 1), announced);
        var details = over.Refused(413, "REQUETE_TROP_GROSSE");
        Assert.Equal(1, details.GetProperty("max").GetInt32());
        Assert.Equal("MB", details.GetProperty("unit").GetString());
        Assert.Equal(name, await DisplayNameAsync(reader));
    }

    /// <summary>What the reply says of its connection: `close`, or null when it says nothing.</summary>
    private static string? ConnectionOf(ApiResponse reply, int status)
    {
        Assert.True(reply.Status == status, $"{reply.Status} {reply.Body}");
        return reply.Headers.GetValueOrDefault("Connection");
    }

    /// <summary>
    /// A heavy body refused before its end (the right, the object, the limit) would be received and thrown away to find the
    /// next request of the connection: the reply says that the connection closes. A body read whole and refused for what it
    /// holds, a light body, a request without any keep theirs (independent review of the zone 3, m-Z3-1).
    /// </summary>
    [Theory]
    [MemberData(nameof(Cases))]
    public async Task A_heavy_body_refused_before_its_end_closes_the_connection_and_no_other_refusal_does(EngineKind kind, bool announced)
    {
        var project = await ApiProject.CreateAsync(await hosts.OfAsync(kind));
        using var reader = project.Host.Unbuffered(Logins.Reader);
        using var facilitator = project.Host.Unbuffered(Logins.Facilitator);
        async Task<ApiResponse> JoinAsync(ApiClient client, Guid map, int size, bool length)
        {
            using var content = Content(new byte[size], length);
            content.Headers.ContentType = new MediaTypeHeaderValue("application/octet-stream");
            return await client.SendContentAsync(HttpMethod.Post, $"/api/maps/{map}/attachments", content, null);
        }

        Assert.Equal("close", ConnectionOf(await JoinAsync(reader, project.RootMapId, 2 * OneMegabyte, announced), 403));
        Assert.Equal("close", ConnectionOf(await JoinAsync(facilitator, Guid.NewGuid(), 2 * OneMegabyte, announced), 404));
        Assert.Equal("close", ConnectionOf(await JoinAsync(facilitator, project.RootMapId, 12 * OneMegabyte, announced), 413));
        Assert.Equal("close", ConnectionOf(await ChangeProfileAsync(reader, ProfileOf("Trop long", OneMegabyte + 1), announced), 413));

        Assert.Null(ConnectionOf(await JoinAsync(facilitator, project.RootMapId, 2 * OneMegabyte, announced), 400));
        Assert.Null(ConnectionOf(await JoinAsync(reader, project.RootMapId, 1024, length: true), 403));
        Assert.Null(ConnectionOf(await reader.GetAsync($"/api/maps/{Guid.NewGuid()}"), 404));
    }

    /// <summary>A WebP of exactly <paramref name="size"/> bytes (an even number), 12 by 8: the frame of a lossy one, then its data.</summary>
    private static byte[] ThumbnailOf(int size) =>
        CapturePhotos.Webp(CapturePhotos.Riff("VP8 ", [0, 0, 0, 0x9D, 0x01, 0x2A, 12, 0, 8, 0, .. new byte[size - 30]]));

    /// <summary>
    /// The thumbnail of an image may weigh 64 KiB to the byte (3.7, lot A, cadrage C8), written here as the cadrage says it
    /// (65 536 bytes), not read from the code under test: the last byte allowed is read and the thumbnail kept, one more is
    /// refused by the route, unread, and the thumbnail kept stays. The right and the image are judged before the body is
    /// read (review of A.3, m1): the same byte too many, sent without its length, is refused 403 to a reader and 404 on an
    /// unknown image, never 413. With its length announced, the length alone refuses it before the route, for anyone, as
    /// on every entry point (<see cref="BodySizeLimit"/>): nothing of it is read either.
    /// </summary>
    [Theory]
    [MemberData(nameof(Cases))]
    public async Task A_thumbnail_of_exactly_64_KiB_is_kept_and_one_byte_more_is_refused_413_with_or_without_its_length(EngineKind kind, bool announced)
    {
        const int Bound = 65_536;
        var project = await ApiProject.CreateAsync(await hosts.OfAsync(kind));
        using var facilitator = project.Host.Unbuffered(Logins.Facilitator);
        var image = (await facilitator.SendAsync(HttpMethod.Post, $"/api/maps/{project.RootMapId}/attachments?kind=photo", CapturePhotos.Png(40, 30), null,
            ("X-File-Name", "photo.png"))).Ok().GetProperty("id").GetGuid();
        async Task<ApiResponse> WriteAsync(byte[] body, ApiClient? caller = null, Guid? target = null)
        {
            using var content = Content(body, announced);
            content.Headers.ContentType = new MediaTypeHeaderValue("application/octet-stream");
            return await (caller ?? facilitator).SendContentAsync(HttpMethod.Put, $"/api/attachments/{target ?? image}/thumbnail", content, null);
        }

        var atTheBound = ThumbnailOf(Bound);
        Assert.Equal(Bound, atTheBound.Length);
        (await WriteAsync(atTheBound)).Ok();
        Assert.Equal(atTheBound, (await facilitator.GetAsync($"/api/attachments/{image}/thumbnail")).Bytes);

        var details = (await WriteAsync([.. atTheBound, 0])).Refused(413, "REQUETE_TROP_GROSSE");
        Assert.Equal((64, "KB"), (details.GetProperty("max").GetInt32(), details.GetProperty("unit").GetString()));
        Assert.Equal(atTheBound, (await facilitator.GetAsync($"/api/attachments/{image}/thumbnail")).Bytes);

        using var reader = project.Host.Unbuffered(Logins.Reader);
        (await WriteAsync([.. atTheBound, 0], reader)).Refused(announced ? 413 : 403, announced ? "REQUETE_TROP_GROSSE" : "ACCES_REFUSE");
        (await WriteAsync([.. atTheBound, 0], facilitator, Guid.NewGuid())).Refused(announced ? 413 : 404, announced ? "REQUETE_TROP_GROSSE" : "INTROUVABLE");
        (await WriteAsync(atTheBound, reader)).Refused(403, "ACCES_REFUSE");
        (await WriteAsync(atTheBound, facilitator, Guid.NewGuid())).Refused(404, "INTROUVABLE");
        Assert.Equal(atTheBound, (await facilitator.GetAsync($"/api/attachments/{image}/thumbnail")).Bytes);
    }

    /// <summary>`{"content":"..."}` padded with spaces before its closing brace to exactly <paramref name="size"/> bytes: the answer read on a photo, as heavy as the photos sent with it would make it.</summary>
    private static byte[] FillingOf(long size)
    {
        var head = Encoding.UTF8.GetBytes(System.Text.Json.JsonSerializer.Serialize(new { content = Exchange.TestPmaps.Minimal })[..^1]);
        var body = new byte[size];
        Array.Fill(body, (byte)' ');
        head.CopyTo(body, 0);
        body[^1] = (byte)'}';
        return body;
    }

    /// <summary>
    /// The filling of a detail from a photo carries the answer and the photos read: its body may weigh what the capture
    /// (32 MiB) and a file opened (10 MiB) weigh together, 42 MiB, written here as the cadrage says it (44 040 192 bytes),
    /// not read from the code under test (3.7, lot B, cadrage B2). A body past the bound of the capture is read whole and
    /// the detail filled; the last byte allowed is read; one more is refused, and nothing is written. The right is judged
    /// before the body is read: the same byte too many, sent without its length, is refused 403 to a reader, never 413.
    /// </summary>
    [Theory]
    [MemberData(nameof(Cases))]
    public async Task A_filling_heavier_than_the_capture_is_read_whole_and_one_byte_past_its_limit_is_refused_413(EngineKind kind, bool announced)
    {
        const long Bound = 44_040_192;
        const long Capture = 32L * OneMegabyte;
        var project = await ApiProject.CreateAsync(await hosts.OfAsync(kind));
        using var facilitator = project.Host.Unbuffered(Logins.Facilitator);
        using var reader = project.Host.Unbuffered(Logins.Reader);
        var step = (await facilitator.PostAsync($"/api/maps/{project.RootMapId}/steps", new { lane_id = project.FirstLaneId, column = 0, label = "Vérifier le dossier" }))
            .Ok().GetProperty("id").GetGuid();
        async Task<int> VersionAsync() => (await facilitator.GetAsync($"/api/maps/{project.RootMapId}")).Ok().GetProperty("map").GetProperty("structure_version").GetInt32();
        async Task<ApiResponse> FillAsync(long size, ApiClient? caller = null)
        {
            using var content = Content(FillingOf(size), announced);
            return await (caller ?? facilitator).SendContentAsync(HttpMethod.Post, $"/api/steps/{step}/photo-detail", content, await VersionAsync());
        }

        var first = (await FillAsync(Capture + 1)).Ok().GetProperty("ids")[0].GetGuid();
        var atTheBound = (await FillAsync(Bound)).Ok().GetProperty("ids")[0].GetGuid();
        Assert.NotEqual(first, atTheBound);
        var version = await VersionAsync();

        var details = (await FillAsync(Bound + 1)).Refused(413, "REQUETE_TROP_GROSSE");
        Assert.Equal((42, "MB"), (details.GetProperty("max").GetInt32(), details.GetProperty("unit").GetString()));
        (await FillAsync(Bound + 1, reader)).Refused(announced ? 413 : 403, announced ? "REQUETE_TROP_GROSSE" : "ACCES_REFUSE");
        (await FillAsync(Capture + 1, reader)).Refused(403, "ACCES_REFUSE");
        Assert.Equal(version, await VersionAsync());
    }

    private static readonly ErrorResponses Responses = new(ErrorMessages.Embedded());

    /// <summary>The refusal 413 of a route whose limit is <paramref name="limit"/> bytes, as the API writes it in a language.</summary>
    private static ErrorBody RefusalOf(long limit, string language)
    {
        var context = new DefaultHttpContext();
        context.SetEndpoint(new Endpoint(null, new EndpointMetadataCollection(new RequestSizeLimitMetadata(limit)), "route"));
        return Responses.BodyOf(BodySizeLimit.Refusal(context), language, DateTime.UtcNow, _ => null);
    }

    [Theory]
    [InlineData(4 * 1024, 4, "KB", "La requête dépasse 4 Ko.", "The request exceeds 4 KB.")]
    [InlineData(1024, 1, "KB", "La requête dépasse 1 Ko.", "The request exceeds 1 KB.")]
    [InlineData(1536 * 1024, 1536, "KB", "La requête dépasse 1536 Ko.", "The request exceeds 1536 KB.")]
    [InlineData(1024 * 1024, 1, "MB", "La requête dépasse 1 Mo.", "The request exceeds 1 MB.")]
    [InlineData(10 * 1024 * 1024, 10, "MB", "La requête dépasse 10 Mo.", "The request exceeds 10 MB.")]
    [InlineData(100L * 1024 * 1024, 100, "MB", "La requête dépasse 100 Mo.", "The request exceeds 100 MB.")]
    public void The_limit_is_told_in_the_unit_that_fits_never_as_zero_megabytes(long limit, long max, string unit, string french, string english)
    {
        var body = RefusalOf(limit, "fr");
        Assert.Equal(("REQUETE_TROP_GROSSE", max, unit, french), (body.Code, body.Details["max"], body.Details["unit"], body.Message));
        Assert.Equal(english, RefusalOf(limit, "en").Message);
    }

    private sealed record RequestSizeLimitMetadata(long? MaxRequestBodySize) : IRequestSizeLimitMetadata
    {
        public RequestSizeLimitMetadata(long limit) : this((long?)limit)
        {
        }
    }

    /// <summary>A stream read once, forward only, whose length is unknown: the client cannot announce it.</summary>
    private sealed class UnknownLength(byte[] bytes) : Stream
    {
        private readonly MemoryStream inner = new(bytes, writable: false);

        public override bool CanRead => true;

        public override bool CanSeek => false;

        public override bool CanWrite => false;

        public override long Length => throw new NotSupportedException();

        public override long Position
        {
            get => throw new NotSupportedException();
            set => throw new NotSupportedException();
        }

        public override int Read(byte[] buffer, int offset, int count) => inner.Read(buffer, offset, count);

        public override void Flush()
        {
        }

        public override long Seek(long offset, SeekOrigin origin) => throw new NotSupportedException();

        public override void SetLength(long value) => throw new NotSupportedException();

        public override void Write(byte[] buffer, int offset, int count) => throw new NotSupportedException();

        protected override void Dispose(bool disposing)
        {
            if (disposing)
                inner.Dispose();
            base.Dispose(disposing);
        }
    }
}
