// TestCeilingsTests.cs
// The ceilings of the waits of the tests, in their order: one statement of the base, a wait on the host, one whole call of the API; and every client of a host carries the ceiling of a call, whether a factory of the host makes it or a test does, read on the expression that makes it.

using System.Text.RegularExpressions;
using Topogenia.Persistence.Tests.Infrastructure;

namespace Topogenia.Host.Tests.Infrastructure;

/// <summary>
/// A call of a test runs many statements, and sometimes waits for another person to write: its ceiling is above theirs,
/// or a loaded machine fails a call no statement of which was slow. A ceiling only bounds a wait that never ends: no
/// test that answers is slowed by it.
/// </summary>
public sealed partial class TestCeilingsTests(ApiHosts hosts) : IClassFixture<ApiHosts>
{
    [Fact]
    public void One_statement_is_given_less_than_a_wait_on_the_host_and_a_wait_less_than_one_whole_call()
    {
        Assert.True(TestServer.CommandTimeout < ReadRace.Patience, $"A wait on the host ({ReadRace.Patience}) ends before one statement of the base may ({TestServer.CommandTimeout}).");
        Assert.True(ReadRace.Patience < ApiHost.CallTimeout, $"One call ({ApiHost.CallTimeout}) ends before the wait it holds ({ReadRace.Patience}).");
        Assert.Equal(TimeSpan.FromMinutes(3), ReadRace.Patience);
        Assert.Equal(TimeSpan.FromMinutes(5), ApiHost.CallTimeout);
    }

    /// <summary>
    /// The ceiling is set on the client when it is made, whatever the engine: one engine proves the six factories, and
    /// SQLite spares the run on the instance three starts of a variant of the host.
    /// </summary>
    [Fact]
    public async Task Every_client_of_the_host_and_of_its_variants_carries_the_ceiling_of_a_call()
    {
        var host = await hosts.OfAsync(EngineKind.Sqlite);
        var seen = new List<TimeSpan>();
        using (var anonymous = host.As(null))
            seen.Add(anonymous.Timeout);
        using (var named = host.As(Logins.Admin))
            seen.Add(named.Timeout);
        using (var unbuffered = host.Unbuffered(Logins.Admin))
            seen.Add(unbuffered.Timeout);
        await host.WithServicesAsync(_ => { }, Logins.Admin, client =>
        {
            seen.Add(client.Timeout);
            return Task.CompletedTask;
        });
        await host.WithVariantAsync(_ => { }, clientOf =>
        {
            using var client = clientOf(Logins.Admin);
            seen.Add(client.Timeout);
            return Task.CompletedTask;
        });
        await host.WithUnbufferedVariantAsync(_ => { }, clientOf =>
        {
            using var client = clientOf(Logins.Admin);
            seen.Add(client.Timeout);
            return Task.CompletedTask;
        });

        Assert.Equal(Enumerable.Repeat(ApiHost.CallTimeout, 6), seen);
    }

    /// <summary>
    /// A client made outside the factories of the host (a real server, a raw client of the test server) is given the same
    /// ceiling, by <see cref="ApiHost.Patient"/> around the expression that makes it: left to itself it gives a call a
    /// hundred seconds, less than one statement of the base may take. A client handed to a connector of the assistant
    /// calls no host, nor does one made without a handler and without an address: they are not counted, nor is this file,
    /// which names what it looks for.
    /// </summary>
    [Fact]
    public void A_client_made_outside_the_factories_of_the_host_is_given_the_ceiling_of_a_call_too()
    {
        var folder = RepositoryPaths.Of("tests", "Topogenia.Host.Tests");
        var unbounded = Directory.EnumerateFiles(folder, "*.cs", SearchOption.AllDirectories)
            .Select(file => Path.GetRelativePath(folder, file).Replace('\\', '/'))
            .Where(file => !file.StartsWith("bin/", StringComparison.Ordinal) && !file.StartsWith("obj/", StringComparison.Ordinal))
            .Where(file => file != "Infrastructure/TestCeilingsTests.cs")
            .SelectMany(file => UnboundedClients(File.ReadAllText(Path.Combine(folder, file))).Select(line => $"{file}:{line}"))
            .ToList();

        Assert.True(unbounded.Count == 0, $"A client of a host without the ceiling of a call ({nameof(ApiHost)}.{nameof(ApiHost.Patient)}): {string.Join(", ", unbounded)}");
    }

    /// <summary>
    /// The guard reads the expression, not the line (review of the tests of the 3.7, M5): a client made without a handler
    /// and given the address of a host calls it as any other and is counted; the ceiling written on the line above the
    /// client it bounds is seen; a client that calls no host is left alone.
    /// </summary>
    [Theory]
    [InlineData("var client = server.CreateClient();", 1)]
    [InlineData("var client = new HttpClient(handler) { BaseAddress = address };", 1)]
    [InlineData("var client = new HttpClient() { BaseAddress = address };", 1)]
    [InlineData("var client = new HttpClient()\n{\n    BaseAddress = address,\n};", 1)]
    [InlineData("var client = new HttpClient { BaseAddress = address };", 1)]
    [InlineData("first();\nvar client = Bounded(\n    new HttpClient(handler));", 3)]
    [InlineData("var client = ApiHost.Patient(server.CreateClient());", 0)]
    [InlineData("var client = Patient(new HttpClient(handler) { BaseAddress = address });", 0)]
    [InlineData("var client = ApiHost.Patient(\n    new HttpClient(handler));", 0)]
    [InlineData("var client = ApiHost.Patient(\n    factory.Server\n        .CreateClient());", 0)]
    [InlineData("using var plain = new HttpClient();", 0)]
    [InlineData("var connector = new OpenAiConnector(new HttpClient(handler));", 0)]
    public void The_guard_of_the_ceiling_reads_the_expression_that_makes_a_client_and_not_its_line(string code, int line)
    {
        Assert.Equal(line == 0 ? new List<int>() : new List<int> { line }, UnboundedClients(code));
    }

    [GeneratedRegex(@"\.CreateClient\(\)|new\s+HttpClient\s*(?:\(|\{)", RegexOptions.CultureInvariant)]
    private static partial Regex MakesAClient();

    [GeneratedRegex(@"Patient\(\s*(?:[\w.]+(?:\s+[\w.]+)*\s*)?$", RegexOptions.CultureInvariant)]
    private static partial Regex UnderTheCeiling();

    [GeneratedRegex(@"Connector\(\s*$", RegexOptions.CultureInvariant)]
    private static partial Regex HandedToAConnector();

    [GeneratedRegex(@"^new\s+HttpClient\s*\(\s*\)(?!\s*\{[^}]*\bBaseAddress\b)", RegexOptions.CultureInvariant)]
    private static partial Regex WithoutHandlerNorAddress();

    /// <summary>
    /// The lines of a text of the tests where a client that calls a host is made without the ceiling: a client of the test
    /// server, or one built on a handler or given the address of a host, that <see cref="ApiHost.Patient"/> does not hold
    /// and that is not handed to a connector. What comes before the expression is read up to it, across the lines.
    /// </summary>
    private static List<int> UnboundedClients(string text)
    {
        var lines = new List<int>();
        foreach (Match made in MakesAClient().Matches(text))
        {
            // The receiver of a client of the test server belongs to the expression: `factory.Server.CreateClient()`.
            var before = text[..made.Index];
            if (WithoutHandlerNorAddress().IsMatch(text[made.Index..]) || UnderTheCeiling().IsMatch(before) || HandedToAConnector().IsMatch(before))
                continue;
            lines.Add(before.Count(character => character == '\n') + 1);
        }
        return lines;
    }
}
