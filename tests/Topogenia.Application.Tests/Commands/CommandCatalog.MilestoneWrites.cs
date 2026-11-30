// CommandCatalog.MilestoneWrites.cs
// Rights of the milestones set, renamed and listed (3.5, ADR 127, point 8): every member lists, a facilitator sets and renames.

using Topogenia.Application.Milestones;

namespace Topogenia.Application.Tests.Commands;

internal static partial class CommandCatalog
{
    internal static readonly Dictionary<Type, string> MilestoneWrites = new()
    {
        [typeof(MilestonesQuery)] = "reader",
        [typeof(SetMilestoneCommand)] = "facilitator",
        [typeof(RenameMilestoneCommand)] = "facilitator",
    };
}
