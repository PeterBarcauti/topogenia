// StreamFailureLogTests.cs
// A failure of the code once a stream of the assistant has started reaches the log by its type only: neither its message nor its stack, which may name an account, a base or a text of the project (ADR 036; 3.6, lot 13, independent review of the zone 3, m-Z3-3).

using Microsoft.Extensions.DependencyInjection;
using Microsoft.Extensions.DependencyInjection.Extensions;
using Topogenia.Application.Ports;
using Topogenia.Domain.Model;
using Topogenia.Host.Tests.Infrastructure;
using Topogenia.Host.Tests.Search;
using Topogenia.Host.Tests.Steps;
using Topogenia.Persistence.Tests.Infrastructure;

namespace Topogenia.Host.Tests.Assistant;

public sealed class StreamFailureLogTests(ApiHosts hosts) : IClassFixture<ApiHosts>
{
    private const string Secret = "Login failed for the account of the base Topogenia-Confidential";

    /// <summary>An audit trail whose base is gone: what a run writes at its end, once its stream has started.</summary>
    private sealed class LostAudit : IAuditStore
    {
        public Task AppendAsync(AuditEvent audit, CancellationToken cancellationToken) => throw new InvalidOperationException(Secret, new TimeoutException(Secret));

        public Task<IReadOnlyList<AuditEvent>> ReadAsync(AuditQuery query, CancellationToken cancellationToken) => throw new InvalidOperationException(Secret);

        public Task<int> RemoveBeforeAsync(DateTime limit, CancellationToken cancellationToken) => throw new InvalidOperationException(Secret);
    }

    [Theory]
    [MemberData(nameof(Engines.All), MemberType = typeof(Engines))]
    public async Task A_failure_after_the_start_of_a_stream_is_logged_by_its_type_and_told_as_a_failure(EngineKind kind)
    {
        var host = await hosts.OfAsync(kind);
        using (var admin = host.As(Logins.Admin))
        {
            var version = (await admin.GetAsync("/api/admin/assistant")).Ok().GetProperty("version").GetInt32();
            (await admin.PutAsync("/api/admin/assistant", new { connector = "anthropic", secret = "sk-ant-test-stream-0123456789", allowed_classifications = new[] { "internal" } }, version)).Ok();
        }
        var project = await ApiProject.CreateAsync(host);
        await project.AddStepAsync(0, "Trier");
        foreach (var (route, body) in new (string, object)[]
        {
            ($"/api/maps/{project.RootMapId}/assistant/exchanges", new { intent = "free", request = "Que dit la carte ?", selection = Array.Empty<string>(), history = Array.Empty<object>() }),
            ($"/api/maps/{project.RootMapId}/assistant/translations", new { language = "en" }),
        })
        {
            using var log = new ProjectSearchRoutesTests.LogCapture();
            await host.WithServicesAsync(services =>
            {
                log.Register(services);
                services.RemoveAll<IAuditStore>();
                services.AddScoped<IAuditStore>(_ => new LostAudit());
            }, Logins.Facilitator, async facilitator =>
            {
                var reply = await facilitator.PostAsync(route, body);
                Assert.Equal(200, reply.Status);
                Assert.Contains("\"type\":\"started\"", reply.Body, StringComparison.Ordinal);
                Assert.EndsWith("}", reply.Body.TrimEnd(), StringComparison.Ordinal);
                Assert.Contains("\"failure\":\"other\"", reply.Body, StringComparison.Ordinal);
                Assert.DoesNotContain(Secret, reply.Body, StringComparison.Ordinal);
            });
            var line = Assert.Single(log.Lines, line => line.Contains("after its start", StringComparison.Ordinal));
            Assert.Contains("System.InvalidOperationException", line, StringComparison.Ordinal);
            Assert.All(log.Lines, written => Assert.DoesNotContain(Secret, written, StringComparison.Ordinal));
            Assert.DoesNotContain("   at ", line, StringComparison.Ordinal);
        }
    }
}
