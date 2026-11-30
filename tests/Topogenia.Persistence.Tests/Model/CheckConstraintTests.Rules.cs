// CheckConstraintTests.Rules.cs
// The CHECK constraints of the business rules of a project on both engines: a status outside its list and a version of the source below 1 refused, its two bounds accepted (plan 3.5, ADR 118).

using Topogenia.Domain.Model;
using Topogenia.Domain.Values;
using Topogenia.Persistence.Tests.Infrastructure;

namespace Topogenia.Persistence.Tests.Model;

public sealed partial class CheckConstraintTests
{
    /// <summary>A new rule of the rule set of the graph, under a number the set does not hold yet.</summary>
    private static Rule OtherRule(ProjectGraph graph, string id = "PRET-900") => graph.BusinessRules[1] with { Id = id };

    private static Dictionary<string, Func<ProjectGraph, object[]>> RuleViolations() => new()
    {
        ["CK_project_rule_status"] = graph => [OtherRule(graph) with { Status = Unknown<RuleStatus>() }],
        ["CK_project_rule_source_version"] = graph => [OtherRule(graph) with { SourceVersion = 0 }],
    };

    [Theory]
    [MemberData(nameof(Engines.All), MemberType = typeof(Engines))]
    public async Task A_version_of_the_source_of_1_and_of_the_end_of_an_int_is_accepted(EngineKind kind)
    {
        var (database, graph) = await WrittenAsync(kind);
        await Refusals.SaveAsync(database, OtherRule(graph, "PRET-901") with { SourceVersion = 1 },
            OtherRule(graph, "PRET-902") with { SourceVersion = int.MaxValue });
    }

    [Theory]
    [MemberData(nameof(Engines.All), MemberType = typeof(Engines))]
    public async Task Every_status_of_a_rule_is_accepted(EngineKind kind)
    {
        var (database, graph) = await WrittenAsync(kind);
        await Refusals.SaveAsync(database, [.. Enum.GetValues<RuleStatus>().Select(status => OtherRule(graph, $"PRET-91{(int)status}") with { Status = status })]);
    }
}
