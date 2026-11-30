// CommandCatalog.Comparison.cs
// Rights of the comparison of two states of a project and of the map of one state (3.5, ADR 127, points 5 and 6).

using Topogenia.Application.Milestones;

namespace Topogenia.Application.Tests.Commands;

internal static partial class CommandCatalog
{
    internal static readonly Dictionary<Type, string> Comparison = new()
    {
        // Every member compares two states and reads the map of one, by his role alone.
        [typeof(CompareStatesQuery)] = "reader",
        [typeof(StateMapQuery)] = "reader",
    };
}
