// MilestoneEntries.cs
// milestones.json of the package 2.5: the milestones of the project with their frozen contents, absent without one (format 2.3).

using System.Text.Json;
using System.Text.Json.Nodes;
using Topogenia.Application.Ports;
using Topogenia.Domain.Milestones;
using Topogenia.Domain.Model;
using Topogenia.Domain.Values;
using Topogenia.Interchange.Json;

namespace Topogenia.Interchange.Packages;

/// <summary>
/// The entry of the milestones of the project (format 2.3), from the frozen contents the request gives
/// (<see cref="PackageOptions.MilestoneContents"/>): null gives no entry, whatever headers the workspace holds. For each
/// header of the workspace whose identifier is a key, the header and its content; a header without its content is left out
/// (a milestone deleted between the two readings), a content without its header is a fault of the caller
/// (<see cref="ArgumentException"/>), a content whose mark differs from that of its header is never written
/// (<see cref="InvalidOperationException"/>): no milestones.json is written that its reading would refuse on its hash.
/// Each document of a content is read keeping the characters of its numbers and the frozen form of a version as a string;
/// the milestones are ordered by date, then mark, then name, ordinal (format 2.3, consigne 3.10), made again once their
/// names are cleaned (<see cref="Reorder"/>).
/// </summary>
internal static class MilestoneEntries
{
    private static readonly JsonDocumentOptions Strict = new() { AllowDuplicateProperties = false };

    /// <summary>The entry milestones.json of the exported project, or null when it writes none.</summary>
    public static JsonObject? Milestones(ExportScope scope, People people, IReadOnlyDictionary<Guid, FrozenContent>? contents)
    {
        ArgumentNullException.ThrowIfNull(scope);
        ArgumentNullException.ThrowIfNull(people);
        if (contents is null)
            return null;
        var headers = MilestoneRules.Of(scope.Workspace).Where(header => header.ProjectId == scope.Workspace.ProjectId).ToList();
        if (contents.Keys.FirstOrDefault(id => headers.All(header => header.Id != id)) is var unknown && contents.ContainsKey(unknown))
            throw new ArgumentException($"The frozen content {unknown} has no milestone header in the workspace.", nameof(contents));
        var written = headers.Where(header => contents.ContainsKey(header.Id)).Select(header => HeaderOf(header, contents[header.Id], people)).ToList();
        if (written.Count == 0)
            return null;
        return new JsonObject { ["milestones"] = new JsonArray([.. Ordered(written)]) };
    }

    /// <summary>The milestones by date, then mark, then name, ordinal; at equal name, the order given is kept (a stable sort).</summary>
    private static IEnumerable<JsonNode> Ordered(IEnumerable<JsonNode> milestones) => milestones
        .OrderBy(node => (string?)node["createdAt"], StringComparer.Ordinal)
        .ThenBy(node => (string?)node["contentSha256"], StringComparer.Ordinal)
        .ThenBy(node => (string?)node["name"], StringComparer.Ordinal);

    /// <summary>The order made again on a written entry whose names were cleaned (constat P0-3C).</summary>
    public static void Reorder(JsonObject entry)
    {
        ArgumentNullException.ThrowIfNull(entry);
        if (entry["milestones"] is not JsonArray milestones)
            return;
        var items = Ordered([.. milestones.OfType<JsonNode>()]).ToList();
        milestones.Clear();
        foreach (var item in items)
            milestones.Add(item);
    }

    private static JsonObject HeaderOf(Milestone header, FrozenContent content, People people)
    {
        var mark = ContentMarks.Mark(content);
        if (mark != new ContentMark(header.ContentSha256, header.ContentBytes))
            throw new InvalidOperationException($"The frozen content of the milestone {header.Id} does not match the mark of its header.");
        var node = new JsonObject
        {
            ["name"] = header.Name,
            ["kind"] = Codes.Of(header.Kind),
            ["createdAt"] = CanonicalJson.Date(header.CreatedAt),
            ["formatVersion"] = content.FormatVersion,
            ["contentSha256"] = header.ContentSha256,
            ["content"] = ContentOf(content),
        };
        StructureEntries.Optional(node, "note", header.Note);
        people.Write(node, "createdBy", header.CreatedBy);
        if (header.UpdatedAt is { } updatedAt)
            node["updatedAt"] = CanonicalJson.Date(updatedAt);
        people.Write(node, "updatedBy", header.UpdatedBy);
        return node;
    }

    /// <summary>
    /// The object <c>content</c>: each kept document under the name of its entry without <c>.json</c>, read as it is kept,
    /// its numbers keeping their characters (a node read from a text writes that text again).
    /// </summary>
    private static JsonObject ContentOf(FrozenContent content)
    {
        var node = new JsonObject();
        foreach (var name in ContentMarks.Documents)
        {
            if (content.Documents.FirstOrDefault(document => document.Path == name) is { } document)
                node[name[..^".json".Length]] = JsonNode.Parse(document.Content, null, Strict);
        }
        return node;
    }
}
