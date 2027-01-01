// MilestoneEntries.cs
// milestones.json of the package (2.5, 2.6, 2.7): the milestones of the project with their frozen contents, each in its own version of the format, absent without one (format 2.3).

using System.Text.Json;
using System.Text.Json.Nodes;
using Topogenia.Application.Ports;
using Topogenia.Domain.Milestones;
using Topogenia.Domain.Model;
using Topogenia.Domain.Values;
using Topogenia.Domain.Workspace;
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
        var headers = HeadersOf(scope.Workspace);
        if (contents.Keys.FirstOrDefault(id => headers.All(header => header.Id != id)) is var unknown && contents.ContainsKey(unknown))
            throw new ArgumentException($"The frozen content {unknown} has no milestone header in the workspace.", nameof(contents));
        var carried = headers.Where(header => contents.ContainsKey(header.Id)).ToList();
        // A content frozen in the format 2.6 or 2.7 cannot go in a package the version 3.5 reads, and is never rewritten
        // (its mark would change): that export leaves its milestone out and counts it.
        if (scope.Compatible)
        {
            var later = carried.RemoveAll(header => !Is25(contents[header.Id]));
            scope.Leave(left => left with { Milestones = left.Milestones + later });
        }
        var written = carried.Select(header => HeaderOf(header, contents[header.Id], people)).ToList();
        if (written.Count == 0)
            return null;
        // A content frozen in 2.7 makes the package a 2.7, whatever the live project holds (ADR 165): a 3.6 would not
        // read its milestone.
        foreach (var content in carried.Select(header => contents[header.Id]).Where(content => !Is25(content)))
        {
            if (Is26(content))
                scope.Mark26();
            else
                scope.Mark27();
            Cite(scope, content);
        }
        return new JsonObject { ["milestones"] = new JsonArray([.. Ordered(written)]) };
    }

    /// <summary>
    /// Names to <paramref name="people"/> the authors of every milestone of the project, as their entry writes them
    /// (<see cref="Authors"/>), without their contents: an administrator who is no member, or a former member, may be
    /// named by a milestone alone.
    /// </summary>
    public static void NameAuthors(ProjectWorkspace workspace, People people)
    {
        ArgumentNullException.ThrowIfNull(workspace);
        ArgumentNullException.ThrowIfNull(people);
        foreach (var header in HeadersOf(workspace))
            Authors(new JsonObject(), header, people);
    }

    private static List<Milestone> HeadersOf(ProjectWorkspace workspace) =>
        [.. MilestoneRules.Of(workspace).Where(header => header.ProjectId == workspace.ProjectId)];

    private static bool Is25(FrozenContent content) => string.Equals(content.FormatVersion, PackageFormat.VersionWithoutNotes, StringComparison.Ordinal);

    private static bool Is26(FrozenContent content) => string.Equals(content.FormatVersion, PackageFormat.VersionWithoutLinks, StringComparison.Ordinal);

    /// <summary>
    /// The contents of attachments a frozen content cites by their mark (formats 2.6 and 2.7), noted for the binary entries of the
    /// package: its milestone keeps them beside the core, and the package must bring them for it to open elsewhere.
    /// </summary>
    private static void Cite(ExportScope scope, FrozenContent content)
    {
        if (content.Documents.FirstOrDefault(document => document.Path == PackageFormat.Attachments) is not { } document
            || JsonNode.Parse(document.Content, null, Strict) is not JsonObject attachments)
            return;
        foreach (var cited in NoteEntries.Cited(attachments, new ImportJson(PackageFormat.Milestones)))
            scope.CitedContents[cited.Sha256] = Math.Max(scope.CitedContents.GetValueOrDefault(cited.Sha256), cited.Bytes);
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
        Authors(node, header, people);
        return node;
    }

    /// <summary>Who set a milestone, then when it was changed and by whom: the only people a milestone names, its content being frozen without them.</summary>
    private static void Authors(JsonObject node, Milestone header, People people)
    {
        people.Write(node, "createdBy", header.CreatedBy);
        if (header.UpdatedAt is { } updatedAt)
            node["updatedAt"] = CanonicalJson.Date(updatedAt);
        people.Write(node, "updatedBy", header.UpdatedBy);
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
