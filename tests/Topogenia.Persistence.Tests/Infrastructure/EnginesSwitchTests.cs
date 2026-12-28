// EnginesSwitchTests.cs
// The switch of the tools that leaves SQL Server aside for a run (TOPOGENIA_TEST_ENGINES=sqlite): both engines without it, no base of SQL Server named with it.

using Xunit.Sdk;

namespace Topogenia.Persistence.Tests.Infrastructure;

/// <summary>
/// Without the variable nothing changes: both engines, the instance given or the local one. With it, the settings of
/// the instance are refused to the test that asks for them, which is skipped before any connection; the lists of the
/// engines stay whole, so the guards that count them stay true. A value that is not the expected one is refused.
/// </summary>
public sealed class EnginesSwitchTests
{
    [Theory]
    [InlineData(null)]
    [InlineData("")]
    [InlineData("  ")]
    public void Without_the_variable_both_engines_run_and_the_instance_is_the_given_or_the_local_one(string? value)
    {
        Assert.False(Engines.LeavesSqlServerAside(value));
        Assert.Equal("Server=.;Integrated Security=True;TrustServerCertificate=True", TestServer.ServerOf(false, null));
        Assert.Equal("Server=elsewhere", TestServer.ServerOf(false, "Server=elsewhere"));
        Assert.Equal([EngineKind.Sqlite, EngineKind.SqlServer], Engines.All.Select(row => row.Data));
    }

    [Theory]
    [InlineData("sqlite")]
    [InlineData(" SQLite ")]
    public void With_the_variable_a_test_that_asks_for_the_instance_is_skipped_and_the_lists_stay_whole(string value)
    {
        Assert.True(Engines.LeavesSqlServerAside(value));
        Assert.True(Skips(() => TestServer.ServerOf(true, "Server=elsewhere")));
        Assert.False(Skips(() => TestServer.ServerOf(false, "Server=elsewhere")));
        Assert.Equal([EngineKind.Sqlite, EngineKind.SqlServer], Engines.All.Select(row => row.Data));
    }

    [Theory]
    [InlineData("sqlserver")]
    [InlineData("sqlite,sqlserver")]
    [InlineData("0")]
    public void Another_value_is_refused_so_that_a_mistyped_one_never_runs_both_engines_unseen(string value)
    {
        var refused = Assert.Throws<InvalidOperationException>(() => Engines.LeavesSqlServerAside(value));
        Assert.Contains(Engines.Variable, refused.Message, StringComparison.Ordinal);
    }

    /// <summary>
    /// The run itself, as it is set: the settings of a base of SQL Server are given without the variable (a text, nothing is
    /// reached), and neither they nor a test base with it. SQLite is served in both cases.
    /// </summary>
    [Fact]
    public async Task In_this_run_a_base_of_SQL_Server_is_named_only_when_the_variable_is_absent()
    {
        await using var sqlite = TestDatabase.Create(EngineKind.Sqlite);
        Assert.Equal(EngineKind.Sqlite, sqlite.Kind);
        const string name = TestDatabase.Prefix + "named_only";
        if (Engines.SqlServerLeftAside)
        {
            Assert.True(Skips(() => TestDatabase.Create(EngineKind.SqlServer)));
            Assert.True(Skips(() => TestServer.ConnectionString(name)));
            return;
        }
        Assert.Contains(name, TestServer.ConnectionString(name), StringComparison.Ordinal);
    }
    /// <summary>
    /// Whether a step asks the runner to skip the test, with the reason of the switch. The request is caught here by hand:
    /// the assertions that expect an exception let a request to skip go through, which would skip this very test.
    /// </summary>
    private static bool Skips(Action step)
    {
        try
        {
            step();
            return false;
        }
        catch (SkipException skip)
        {
            return skip.Message.EndsWith(Engines.SkipReason, StringComparison.Ordinal);
        }
    }
}
