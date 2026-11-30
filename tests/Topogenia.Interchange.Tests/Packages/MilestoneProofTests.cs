// MilestoneProofTests.cs
// The proof of the milestones (3.5, lot 3, T10, arbitrage of the port): a project compared to its own frozen content shows nothing, for each role, and its indicators are the same.

using Topogenia.Application.Ports;
using Topogenia.Domain.Differences;
using Topogenia.Domain.Model;
using Topogenia.Domain.Values;
using Topogenia.Domain.Workspace;
using Topogenia.Interchange.Packages;
using Topogenia.Interchange.Tests.Support;

namespace Topogenia.Interchange.Tests.Packages;

public sealed class MilestoneProofTests
{
    private static readonly IFrozenContents Format = new FrozenContentFormat();

    private static readonly Guid Comparer = Guid.Parse("00000000-0000-0000-0000-0000000000fa");

    private static long next;

    private static OperationContext Context() =>
        new(Comparer, SampleProject.At(2000), "fr", AppSettings.Default, () => new Guid($"2a000000-0000-0000-0000-{Interlocked.Increment(ref next):x12}"));

    /// <summary>The project P and the workspace thawed from its own frozen content: Thaw(c, Mark(c)) with c = Freeze(P).</summary>
    private static (ProjectWorkspace Project, ProjectWorkspace Thawed) Frozen()
    {
        var project = EnrichedProject.Create().Workspace();
        var content = Format.Freeze(new FreezeRequest(project, [], [], []));
        return (project, Format.Thaw(content, Format.Mark(content), Context()).Workspace);
    }

    [Theory]
    [InlineData(MemberRole.Facilitator)]
    [InlineData(MemberRole.Contributor)]
    [InlineData(MemberRole.Reader)]
    public void A_project_compared_to_its_own_frozen_content_shows_nothing(MemberRole role)
    {
        var (project, thawed) = Frozen();

        var difference = StateDifferences.Of(thawed, project, role);

        Assert.Empty(difference.Changes);
        Assert.Empty(difference.Counts);
        Assert.False(difference.Truncated);
        // The enriched project holds what the proof asks: two homonymous documents, an empty detailed map, a text cleaned.
        Assert.Contains(EnrichedProject.Dropped, string.Concat(project.All<Step>().Select(step => step.Label)), StringComparison.Ordinal);
        Assert.DoesNotContain(EnrichedProject.Dropped, string.Concat(thawed.All<Step>().Select(step => step.Label)), StringComparison.Ordinal);
        Assert.Contains(thawed.All<ProcessMap>(), map => !map.IsRoot && !thawed.All<Step>().Any(step => step.MapId == map.Id));
    }

    [Theory]
    [InlineData(MemberRole.Facilitator)]
    [InlineData(MemberRole.Contributor)]
    [InlineData(MemberRole.Reader)]
    public void The_indicators_of_a_project_and_of_its_frozen_content_are_the_same(MemberRole role)
    {
        var (project, thawed) = Frozen();

        var indicators = StateDifferences.Indicators(thawed, project, role);

        Assert.NotEmpty(indicators);
        Assert.All(indicators, indicator => Assert.Equal(indicator.Before, indicator.After));
    }
}
