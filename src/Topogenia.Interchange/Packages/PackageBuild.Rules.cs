// PackageBuild.Rules.cs
// Rebuilds the rule set of a read package (rules.json, 2.5) under the new project: the records as they are, judged by the core afterwards.

using System.Text.Json.Nodes;
using Topogenia.Domain.Model;
using Topogenia.Domain.Values;

namespace Topogenia.Interchange.Packages;

internal sealed partial class PackageBuild
{
    /// <summary>
    /// The rule set of the package (format 2.2), on the new project: the header with the instant of the load kept and its
    /// author by <c>loadedBy</c> (the importer without it), each rule with its texts as written. What the schema cannot say
    /// and would make a record impossible is refused here, before the core: a day that does not exist (reason
    /// <c>schema</c>), a number given twice (reason <c>reference</c>). Everything else is judged by the core on the records
    /// (<c>ImportedRecords.Violations</c>), each fault named by its field.
    /// </summary>
    private void Rules()
    {
        if (!entries.Content.TryGetValue(PackageFormat.Rules, out var content))
            return;
        var json = new ImportJson(PackageFormat.Rules);
        var set = json.Object(content, "ruleSet");
        records.Add(new RuleSet(projectId, json.Date(set, "loadedAt"), Author(set, "loadedBy"))
        {
            DefaultLanguage = json.OptionalText(set, "defaultLanguage"),
            GeneratedAt = json.OptionalText(set, "generatedAt"),
            SourceName = json.OptionalText(set, "sourceName"),
        });
        var numbers = new HashSet<string>(StringComparer.Ordinal);
        foreach (var node in json.Items(set, "rules"))
        {
            var id = json.Text(node, "id");
            if (!numbers.Add(id))
                throw json.Unresolved(id);
            records.Add(new Rule(projectId, id, TextOf(json, node, "title"), TextOf(json, node, "text"), json.Code<RuleStatus>(node, "status"))
            {
                Example = node["example"] is null ? default : TextOf(json, node, "example"),
                SourceVersion = json.OptionalInteger(node, "version"),
                ApprovedBy = json.OptionalText(node, "approvedBy"),
                ApprovedOn = json.OptionalDay(node, "approvedOn"),
                UpdatedOn = json.OptionalDay(node, "updatedOn"),
                Url = json.OptionalText(node, "url"),
            });
        }
    }

    /// <summary>A text by language as the package lists it, each entry as written.</summary>
    private static RuleText TextOf(ImportJson json, JsonNode node, string property) =>
        new(json.Items(node, property).Select(item => new RuleTextEntry(json.Text(item, "language"), json.Text(item, "text"))));
}
