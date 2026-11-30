// IfMatchCoverageTests.Rules.cs
// The load and the removal of the rule set read the version of the project in If-Match (plan 3.5, ADR 118, ADR 125).

using System.Text.Json;
using Topogenia.Host.Tests.Infrastructure;
using Topogenia.Host.Tests.Rules;
using Topogenia.Persistence.Tests.Infrastructure;

namespace Topogenia.Host.Tests.Api;

public sealed partial class IfMatchCoverageTests
{
    private static async Task<bool> HasRuleSetAsync(ApiProject project)
    {
        using var reader = project.Reader;
        return (await TestRules.ReadAsync(reader, project.Id)).GetProperty("rule_set").ValueKind != JsonValueKind.Null;
    }

    [Theory]
    [MemberData(nameof(Engines.All), MemberType = typeof(Engines))]
    public async Task Loading_rules_needs_the_version_read_of_the_project(EngineKind kind)
    {
        var project = await ProjectAsync(kind);
        using var facilitator = project.Facilitator;
        var stale = (await DetailAsync(project)).GetProperty("version").GetInt32();
        (await facilitator.PutAsync($"/api/projects/{project.Id}/sharing-group-label", new { label = "Achats" }, stale)).Ok();
        await ProveAsync(kind, version => facilitator.PutAsync(TestRules.Url(project.Id), TestRules.Loans, version), stale,
            async () => (await DetailAsync(project)).GetProperty("version").GetInt32(), () => HasRuleSetAsync(project));
    }

    [Theory]
    [MemberData(nameof(Engines.All), MemberType = typeof(Engines))]
    public async Task Removing_the_rule_set_needs_the_version_read_of_the_project(EngineKind kind)
    {
        var project = await ProjectAsync(kind);
        using var facilitator = project.Facilitator;
        await TestRules.LoadAsync(facilitator, project.Id);
        var stale = (await DetailAsync(project)).GetProperty("version").GetInt32();
        (await facilitator.PutAsync($"/api/projects/{project.Id}/sharing-group-label", new { label = "Achats" }, stale)).Ok();
        await ProveAsync(kind, version => facilitator.DeleteAsync(TestRules.Url(project.Id), version), stale,
            async () => (await DetailAsync(project)).GetProperty("version").GetInt32(), async () => !await HasRuleSetAsync(project));
    }
}
