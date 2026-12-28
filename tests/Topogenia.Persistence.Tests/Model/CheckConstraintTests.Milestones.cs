// CheckConstraintTests.Milestones.cs
// The CHECK constraints of the milestones of a project on both engines: a kind outside its list, a content of no byte or beyond the bound of a project, a version below 1 refused; the two bounds of the content accepted (3.5, ADR 127).

using Topogenia.Domain.Milestones;
using Topogenia.Domain.Model;
using Topogenia.Domain.Values;
using Topogenia.Persistence.Tests.Infrastructure;

namespace Topogenia.Persistence.Tests.Model;

public sealed partial class CheckConstraintTests
{
    /// <summary>A new milestone of the kind milestone (the origin is unique), valid but for what a case breaks.</summary>
    private static Milestone OtherMilestone(ProjectGraph graph) => graph.Milestone with { Id = Guid.CreateVersion7() };

    private static Dictionary<string, Func<ProjectGraph, object[]>> MilestoneViolations() => new()
    {
        ["CK_milestone_kind"] = graph => [OtherMilestone(graph) with { Kind = Unknown<MilestoneKind>() }],
        ["CK_milestone_content_bytes"] = graph => [OtherMilestone(graph) with { ContentBytes = 0 }],
        ["CK_milestone_version"] = graph => [OtherMilestone(graph) with { Version = 0 }],
    };

    [Theory]
    [MemberData(nameof(Engines.All), MemberType = typeof(Engines))]
    public async Task A_content_of_1_byte_and_one_at_the_bound_of_a_project_are_accepted_and_one_byte_more_is_refused(EngineKind kind)
    {
        var (database, graph) = await WrittenAsync(kind);
        await Refusals.SaveAsync(database, OtherMilestone(graph) with { ContentBytes = 1 },
            OtherMilestone(graph) with { ContentBytes = MilestoneRules.ContentBytesMax });
        await Refusals.AssertRefusedAsync(database, GuardKind.Check, "CK_milestone_content_bytes",
            OtherMilestone(graph) with { ContentBytes = MilestoneRules.ContentBytesMax + 1 });
    }

    [Theory]
    [MemberData(nameof(Engines.All), MemberType = typeof(Engines))]
    public async Task Every_kind_of_a_milestone_is_accepted(EngineKind kind)
    {
        var (database, graph) = await WrittenAsync(kind);
        var other = ProjectGraph.New();
        // The other project without its milestone, nor what hangs on it: its documents and the contents it cites (3.6).
        await Refusals.SaveAsync(database, [.. other.Records.Where(record => record is not Milestone and not Application.Milestones.MilestoneDocument
            and not MilestoneAttachment)]);
        await Refusals.SaveAsync(database, [.. Enum.GetValues<MilestoneKind>().Select(milestoneKind =>
            OtherMilestone(graph) with { ProjectId = other.Project.Id, Kind = milestoneKind })]);
    }
}
