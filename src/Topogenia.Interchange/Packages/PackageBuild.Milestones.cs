// PackageBuild.Milestones.cs
// Rebuilds the milestones of a read package (milestones.json, 2.5 and 2.6) under the new project: each content rewritten at the margin and checked against its mark, read as the entries of its version with every login refused, its header passed to the core.

using System.Text;
using System.Text.Json.Nodes;
using Topogenia.Application.Ports;
using Topogenia.Domain.Model;
using Topogenia.Domain.Values;
using Topogenia.Interchange.Json;

namespace Topogenia.Interchange.Packages;

internal sealed partial class PackageBuild
{
    private readonly Dictionary<Guid, FrozenContent> milestoneContents = [];

    /// <summary>
    /// The frozen content of each milestone rebuilt (format 2.3), by the new identifier of its header among the records,
    /// as it is to be kept: the documents rewritten at the margin, whose mark is that of the header.
    /// </summary>
    public IReadOnlyDictionary<Guid, FrozenContent> MilestoneContents => milestoneContents;

    /// <summary>
    /// The milestones of the package (format 2.3, consignes 3.09 and 3.11): for each, every document of <c>content</c>
    /// written again at the margin, its numbers keeping their characters, the only writing again the format provides; its
    /// mark against <c>contentSha256</c> (false, reason <c>hash</c>); then the content read as the entries of its version,
    /// its code taken in the content, never compared to the manifest, every login refused (reason <c>login</c>), its language
    /// never checked. The header takes a new identifier, the bytes of the mark, its authors by their logins; the core judges
    /// one origin at most, thirty milestones and the volume (<c>ImportedRecords.Violations</c>).
    /// </summary>
    private void Milestones()
    {
        if (!entries.Content.TryGetValue(PackageFormat.Milestones, out var content))
            return;
        var json = new ImportJson(PackageFormat.Milestones);
        foreach (var node in json.Items(content, "milestones"))
        {
            var frozen = new FrozenContent(json.Text(node, "formatVersion"), [.. DocumentsOf(json, json.Object(node, "content"))]);
            var mark = ContentMarks.Mark(frozen);
            if (!string.Equals(mark.Sha256, json.Text(node, "contentSha256"), StringComparison.Ordinal))
                throw PackageReader.Invalid("hash", PackageFormat.Milestones);
            var read = FrozenContentFormat.Checked(frozen);
            var id = context.NewId();
            records.Add(new Milestone(id, projectId, json.Text(node, "name"), json.OptionalText(node, "note"), json.Code<MilestoneKind>(node, "kind"),
                mark.Sha256, mark.Bytes, json.Date(node, "createdAt"), Author(node, "createdBy"), json.OptionalDate(node, "updatedAt"),
                Updater(node, "updatedBy"), 1));
            Link(id, read.Entries);
            milestoneContents[id] = frozen;
        }
    }

    /// <summary>Each document of a content as the entry of its name, written at the margin by the canonical writing (format 2.3, section 3).</summary>
    private static IEnumerable<PackageText> DocumentsOf(ImportJson json, JsonObject content) =>
        content.Select(pair => new PackageText(pair.Key + ".json", Encoding.UTF8.GetString(CanonicalJson.Write(pair.Value ?? throw json.Fault()))));
}
