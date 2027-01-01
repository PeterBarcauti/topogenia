// RuleVersionBeforeBodyTests.cs
// The If-Match of a load of rules judged before its body: an unreadable or missing version refused without a byte read, whatever the body; a stale version refused as a conflict, never as a fault of the file; the limit of the route still first (ADR 125, relecture of the routes, defect 3).

using System.Text.Json;
using Microsoft.Extensions.DependencyInjection;
using Microsoft.Extensions.DependencyInjection.Extensions;
using Topogenia.Application.Ports;
using Topogenia.Host.Tests.Infrastructure;
using Topogenia.Persistence.Tests.Infrastructure;

namespace Topogenia.Host.Tests.Rules;

/// <summary>
/// What the load of a file of rules (`PUT /api/projects/{id}/rules`) judges before it receives the file: the right, then
/// the form of `If-Match` (VERSION_INVALIDE) and, in server mode, its absence (VERSION_REQUISE). Neither needs the project,
/// so neither waits for the file. A version that is readable but stale is judged on the project under its lock
/// (CONFLIT_VERSION, spec 4.7), still before the file is judged. A body announced beyond 6 MiB stays refused 413 before
/// anything (ADR 125, point 1).
/// </summary>
public sealed class RuleVersionBeforeBodyTests(ApiHosts hosts) : IClassFixture<ApiHosts>
{
    private static readonly (string Name, string Value)[] Unreadable = [("If-Match", "\"abc\"")];

    /// <summary>
    /// How long a body held back waits here before it opens by itself: the wait of a test on the host. Every send of this
    /// class that holds its body is refused before the body is read, so the answer comes while the gate is shut and this
    /// patience costs nothing; the short one took the first request of a host just started, slow on a loaded machine, for
    /// a host that had read the file (the bytes then counted are those the client pushes once the gate opens).
    /// </summary>
    private static readonly TimeSpan Refusal = ReadRace.Patience;

    /// <summary>The three bodies a version refusal must answer first: a good file, a file with faults, a file one byte too long.</summary>
    private static (string Name, byte[] Bytes)[] Bodies() =>
    [
        ("good", TestRules.Loans),
        ("faults", TestRules.Bytes(TestRules.Document("""{ "id": "PRET-003", "title": "Prêt", "text": "Texte", "status": "lost" }"""))),
        ("too large", TestRules.Padded(TestRules.DocumentMax + 1)),
    ];

    /// <summary>A body sent in chunks, without length, twice the limit of the route.</summary>
    private static byte[] Chunked => new byte[2 * TestRules.BodyMax];

    /// <summary>Every request of the variant lacks the version its mode requires, as the filter of the server mode marks it.</summary>
    private sealed class MissingVersion : IVersionRequirement
    {
        public bool IsMissing => true;
    }

    private static async Task AssertNothingWrittenAsync(ApiProject project, int version)
    {
        using var facilitator = project.Facilitator;
        var read = await TestRules.ReadAsync(facilitator, project.Id);
        Assert.Equal((JsonValueKind.Null, version), (read.GetProperty("rule_set").ValueKind, read.GetProperty("project_version").GetInt32()));
    }

    [Theory]
    [MemberData(nameof(Engines.All), MemberType = typeof(Engines))]
    public async Task An_unreadable_version_is_refused_before_a_byte_of_the_file_is_read(EngineKind kind)
    {
        var host = await hosts.OfAsync(kind);
        var project = await ApiProject.CreateAsync(host);
        using var facilitator = project.Facilitator;
        var version = await TestRules.VersionAsync(facilitator, project.Id);
        using var client = host.Unbuffered(Logins.Facilitator);
        var url = TestRules.Url(project.Id);
        foreach (var (name, bytes) in Bodies())
        {
            var (reply, read) = await TestRules.SendGatedAsync(client, HttpMethod.Put, url, bytes, patience: Refusal, headers: Unreadable);
            reply.Refused(400, "VERSION_INVALIDE");
            Assert.Equal((name, 0), (name, read));
        }
        // Sent in chunks beyond the limit: the version is refused, the limit is never reached.
        var (chunked, streamed) = await TestRules.SendGatedAsync(client, HttpMethod.Put, url, Chunked, announced: false, held: false, headers: Unreadable);
        chunked.Refused(400, "VERSION_INVALIDE");
        Assert.True(streamed < Chunked.Length, $"{streamed} bytes of {Chunked.Length} read");
        // Announced beyond the limit: the limit of the route refuses first, before anything (ADR 125, point 1).
        var (announced, unread) = await TestRules.SendGatedAsync(client, HttpMethod.Put, url, new byte[TestRules.BodyMax + 1], patience: Refusal, headers: Unreadable);
        Assert.Equal((6, 0), (announced.Refused(413, "REQUETE_TROP_GROSSE").GetProperty("max").GetInt32(), unread));
        await AssertNothingWrittenAsync(project, version);
    }

    [Theory]
    [MemberData(nameof(Engines.All), MemberType = typeof(Engines))]
    public async Task A_missing_version_in_server_mode_is_refused_before_a_byte_of_the_file_is_read(EngineKind kind)
    {
        var host = await hosts.OfAsync(kind);
        var project = await ApiProject.CreateAsync(host);
        var version = await ReadVersionAsync(project);
        var url = TestRules.Url(project.Id);
        await host.WithUnbufferedVariantAsync(services =>
        {
            services.RemoveAll<IVersionRequirement>();
            services.AddScoped<IVersionRequirement>(_ => new MissingVersion());
        }, async clients =>
        {
            using var client = clients(Logins.Facilitator);
            foreach (var (name, bytes) in Bodies())
            {
                var (reply, read) = await TestRules.SendGatedAsync(client, HttpMethod.Put, url, bytes, patience: Refusal);
                reply.Refused(428, "VERSION_REQUISE");
                Assert.Equal((name, 0), (name, read));
            }
            var (chunked, streamed) = await TestRules.SendGatedAsync(client, HttpMethod.Put, url, Chunked, announced: false, held: false);
            chunked.Refused(428, "VERSION_REQUISE");
            Assert.True(streamed < Chunked.Length, $"{streamed} bytes of {Chunked.Length} read");
            // The right still comes first: a reader is refused for his role, not for the version.
            using var reader = clients(Logins.Reader);
            var (refused, unread) = await TestRules.SendGatedAsync(reader, HttpMethod.Put, url, TestRules.Loans, patience: Refusal);
            refused.Refused(403, "ACCES_REFUSE");
            Assert.Equal(0, unread);
        });
        await AssertNothingWrittenAsync(project, version);
    }

    [Theory]
    [MemberData(nameof(Engines.All), MemberType = typeof(Engines))]
    public async Task A_stale_version_is_refused_as_a_conflict_and_never_as_a_fault_of_the_file(EngineKind kind)
    {
        var project = await ApiProject.CreateAsync(await hosts.OfAsync(kind));
        using var facilitator = project.Facilitator;
        var stale = await TestRules.VersionAsync(facilitator, project.Id);
        await TestRules.LoadAsync(facilitator, project.Id);
        var current = await TestRules.VersionAsync(facilitator, project.Id);
        Assert.NotEqual(stale, current);
        foreach (var (name, bytes) in Bodies())
        {
            var reply = await facilitator.PutAsync(TestRules.Url(project.Id), bytes, stale);
            Assert.True(reply.Status == 409, $"{name}: {reply.Status} {reply.Body}");
            reply.Refused(409, "CONFLIT_VERSION");
        }
        var read = await TestRules.ReadAsync(facilitator, project.Id);
        Assert.Equal((2, current), (read.GetProperty("rule_set").GetProperty("count").GetInt32(), read.GetProperty("project_version").GetInt32()));
    }

    private static async Task<int> ReadVersionAsync(ApiProject project)
    {
        using var facilitator = project.Facilitator;
        return await TestRules.VersionAsync(facilitator, project.Id);
    }
}
