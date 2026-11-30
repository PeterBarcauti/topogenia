// RuleKeyCaseTests.cs
// Two rules whose numbers differ by case only are two rules on both engines, also in one context of EF Core: written, read, changed and removed together, the number compared to the code point as the core and the binary collation compare it (ADR 038, 118).

using Microsoft.EntityFrameworkCore;
using Topogenia.Domain.Model;
using Topogenia.Domain.Values;
using Topogenia.Persistence.Tests.Infrastructure;

namespace Topogenia.Persistence.Tests.Model;

public sealed class RuleKeyCaseTests(MigratedDatabases databases) : IClassFixture<MigratedDatabases>
{
    private static CancellationToken Token => TestContext.Current.CancellationToken;

    /// <summary>
    /// A graph written without its rules, then two rules `CASE-001` and `case-001` added in one context: the context of
    /// SQL Server once took them for one key and refused to track the second.
    /// </summary>
    [Theory]
    [MemberData(nameof(Engines.All), MemberType = typeof(Engines))]
    public async Task Two_rules_whose_numbers_differ_by_case_are_written_read_changed_and_removed_in_one_context(EngineKind kind)
    {
        var database = await databases.OfAsync(kind);
        var graph = ProjectGraph.New();
        await Refusals.SaveAsync(database, [.. graph.Records.Where(record => record is not Rule)]);
        var upper = graph.BusinessRules[1] with { Id = "CASE-001" };
        var lower = upper with { Id = "case-001", Status = RuleStatus.Retired, SourceVersion = 2 };
        await using (var context = database.Context())
        {
            context.AddRange(upper, lower);
            await context.SaveChangesAsync(Token);
        }

        await using (var context = database.Context())
        {
            var tracked = await context.Set<Rule>().Where(rule => rule.ProjectId == graph.Project.Id).ToListAsync(Token);
            Assert.Equal(["CASE-001", "case-001"], tracked.Select(rule => rule.Id).Order(StringComparer.Ordinal));
            Assert.Equal(lower, tracked.Single(rule => rule.Id == "case-001"));
            context.Entry(tracked.Single(rule => rule.Id == "CASE-001")).CurrentValues.SetValues(upper with { SourceVersion = 3 });
            context.Remove(tracked.Single(rule => rule.Id == "case-001"));
            await context.SaveChangesAsync(Token);
        }

        await using var reader = database.Context();
        var left = await reader.Set<Rule>().AsNoTracking().Where(rule => rule.ProjectId == graph.Project.Id).ToListAsync(Token);
        Assert.Equal([upper with { SourceVersion = 3 }], left);
    }
}
