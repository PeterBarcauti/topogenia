// CommandCatalog.MilestoneDeletion.cs
// Right of the deletion of a milestone (3.5, ADR 127, point 8): a facilitator deletes, the administrator as a facilitator.

using Topogenia.Application.Milestones;

namespace Topogenia.Application.Tests.Commands;

internal static partial class CommandCatalog
{
    internal static readonly Dictionary<Type, string> MilestoneDeletion = new()
    {
        [typeof(DeleteMilestoneCommand)] = "facilitator",
    };
}
