// CommandCatalog.Rules.cs
// Rights of the commands and queries of the rule set of a project (plan 3.5, ADR 118, ADR 125): read by every member, previewed, loaded and removed by a facilitator.

using Topogenia.Application.Rules;

namespace Topogenia.Application.Tests.Commands;

internal static partial class CommandCatalog
{
    internal static readonly Dictionary<Type, string> Rules = new()
    {
        [typeof(GetRulesQuery)] = "reader",
        [typeof(PreviewRulesQuery)] = "facilitator",
        [typeof(ImportRulesCommand)] = "facilitator",
        [typeof(RemoveRulesCommand)] = "facilitator",
    };
}
