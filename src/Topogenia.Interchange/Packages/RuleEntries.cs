// RuleEntries.cs
// rules.json of the package 2.5: the rule set of the project, absent without one (format 2.2), its texts kept as the source wrote them.

using System.Globalization;
using System.Text.Json.Nodes;
using Topogenia.Domain.Model;
using Topogenia.Domain.Values;
using Topogenia.Interchange.Json;

namespace Topogenia.Interchange.Packages;

/// <summary>
/// The entry of the rule set of the project (format 2.2): absent when the project has none. The header keeps what the
/// load kept: its default language and the date of the document as the source wrote them, the name of the file, the
/// instant of the load, and its author by his login with the people only. The rules come in the ordinal order of their
/// numbers; each text by language as a list <c>[{language, text}]</c>, in the ordinal order of the codes without their
/// case; the texts of a rule are those of the source, never cleaned nor trimmed (they are not live texts). Who approved a
/// rule is a text of the source, kept without the people.
/// </summary>
internal static class RuleEntries
{
    /// <summary>The entry rules.json of the exported project, or null when it writes none.</summary>
    public static JsonObject? RuleSet(ExportScope scope, People people)
    {
        ArgumentNullException.ThrowIfNull(scope);
        ArgumentNullException.ThrowIfNull(people);
        var workspace = scope.Workspace;
        if (workspace.All<RuleSet>().FirstOrDefault(header => header.ProjectId == workspace.ProjectId) is not { } header)
            return null;
        var rules = workspace.All<Rule>().Where(rule => rule.ProjectId == workspace.ProjectId).OrderBy(rule => rule.Id, StringComparer.Ordinal).ToList();
        if (rules.Count == 0)
            return null;
        var node = new JsonObject();
        StructureEntries.Optional(node, "defaultLanguage", header.DefaultLanguage);
        StructureEntries.Optional(node, "generatedAt", header.GeneratedAt);
        StructureEntries.Optional(node, "sourceName", header.SourceName);
        node["loadedAt"] = CanonicalJson.Date(header.LoadedAt);
        people.Write(node, "loadedBy", header.LoadedBy);
        node["rules"] = new JsonArray([.. rules.Select(rule => (JsonNode?)RuleOf(rule))]);
        return new JsonObject { ["ruleSet"] = node };
    }

    private static JsonObject RuleOf(Rule rule)
    {
        var node = new JsonObject
        {
            ["id"] = rule.Id,
            ["title"] = TextOf(rule.Title),
            ["text"] = TextOf(rule.Text),
            ["status"] = Codes.Of(rule.Status),
        };
        if (!rule.Example.IsEmpty)
            node["example"] = TextOf(rule.Example);
        if (rule.SourceVersion is { } version)
            node["version"] = version;
        StructureEntries.Optional(node, "approvedBy", rule.ApprovedBy);
        StructureEntries.Optional(node, "approvedOn", DayOf(rule.ApprovedOn));
        StructureEntries.Optional(node, "updatedOn", DayOf(rule.UpdatedOn));
        StructureEntries.Optional(node, "url", rule.Url);
        return node;
    }

    /// <summary>A text by language, in the ordinal order of the codes without their case (format 2.2); two codes equal but for their case never meet.</summary>
    private static JsonArray TextOf(RuleText text) =>
        new([.. text.Entries
            .OrderBy(entry => entry.Language, StringComparer.OrdinalIgnoreCase)
            .ThenBy(entry => entry.Language, StringComparer.Ordinal)
            .Select(entry => (JsonNode?)new JsonObject { ["language"] = entry.Language, ["text"] = entry.Text })]);

    private static string? DayOf(DateOnly? day) => day?.ToString("yyyy'-'MM'-'dd", CultureInfo.InvariantCulture);
}
