// NoteEntries.cs
// notes.json and attachments.json of the package 2.6 (lot 13, cadrage 5.2): the live notes of the exported maps and the headers of their attachments, each entry absent without its content.

using System.Text.Json.Nodes;
using Topogenia.Domain.Errors;
using Topogenia.Domain.Model;
using Topogenia.Domain.Sheets;
using Topogenia.Domain.Values;

namespace Topogenia.Interchange.Packages;

/// <summary>What a header of attachment cites, as an entry says it: the mark of its content, and the size, the type and the size in pixels it declares.</summary>
internal sealed record CitedContent(string Sha256, long Bytes, AttachmentMediaType MediaType, int WidthPx, int HeightPx);

/// <summary>
/// The two entries the format 2.6 adds. A note is named by an identifier local to the package, which its translations
/// cite, and anchored on exactly one of a map (by the code of its parent step, none for the root map), a step (by its
/// code) or a flow (by its two ends). A header of attachment names its map the same way and cites its content by its
/// mark: the bytes are a binary entry of the package, written once whatever the number of headers that cite them, and
/// never part of the frozen content of a milestone. An export the version 3.5 reads writes neither entry and counts
/// what it leaves out.
/// </summary>
internal static class NoteEntries
{
    /// <summary>The entry notes.json of the exported project, or null when it writes none.</summary>
    public static JsonObject? Notes(ExportScope scope, People people)
    {
        ArgumentNullException.ThrowIfNull(scope);
        ArgumentNullException.ThrowIfNull(people);
        if (scope.Notes.Count == 0)
            return null;
        if (scope.Compatible)
        {
            scope.Leave(left => left with { Notes = left.Notes + scope.Notes.Count });
            return null;
        }
        scope.Mark26();
        return new JsonObject { ["notes"] = new JsonArray([.. scope.Notes.Select(note => (JsonNode)Note(scope, people, note))]) };
    }

    private static JsonObject Note(ExportScope scope, People people, MapNote note)
    {
        var node = new JsonObject { ["id"] = scope.LocalId(note.Id) };
        if (note.StepId is { } stepId)
            node["step"] = scope.StepCode(stepId);
        else if (note.FlowId is { } flowId && scope.ExportedFlow(flowId) is { } flow)
            node["flow"] = new JsonObject { ["source"] = scope.StepCode(flow.SourceStepId), ["target"] = scope.StepCode(flow.TargetStepId) };
        else
            node["map"] = MapOf(scope, note.MapId ?? throw new InvalidOperationException($"The note {note.Id} has no anchor."));
        node["text"] = note.Text;
        node["sourceLanguage"] = note.SourceLanguage;
        if (note.OffsetX is { } x && note.OffsetY is { } y)
        {
            node["offsetX"] = x;
            node["offsetY"] = y;
        }
        node["sortOrder"] = note.SortOrder;
        if (note.NeedsReview)
            node["needsReview"] = true;
        if (note.InkColor is { } colour)
            node["inkColor"] = Codes.Of(colour);
        people.WriteAudit(node, note.CreatedAt, note.CreatedBy, note.UpdatedAt, note.UpdatedBy);
        return node;
    }

    /// <summary>The entry attachments.json of the exported project, or null when it writes none; the contents it cites are noted for the binary entries.</summary>
    public static JsonObject? Attachments(ExportScope scope, People people)
    {
        ArgumentNullException.ThrowIfNull(scope);
        ArgumentNullException.ThrowIfNull(people);
        if (scope.Attachments.Count == 0)
            return null;
        if (scope.Compatible)
        {
            scope.Leave(left => left with { Attachments = left.Attachments + scope.Attachments.Count });
            return null;
        }
        scope.Mark26();
        var headers = scope.Attachments.Select(attachment => (Rank: MapRank(scope, attachment.MapId), Node: Attachment(scope, people, attachment)))
            .OrderBy(item => item.Rank)
            .ThenBy(item => (string?)item.Node["createdAt"], StringComparer.Ordinal)
            .ThenBy(item => ContentEntries.Text(item.Node), StringComparer.Ordinal)
            .Select(item => (JsonNode)item.Node);
        foreach (var attachment in scope.Attachments)
            scope.CitedContents[attachment.ContentSha256] = Math.Max(scope.CitedContents.GetValueOrDefault(attachment.ContentSha256), attachment.ContentBytes);
        return new JsonObject { ["attachments"] = new JsonArray([.. headers]) };
    }

    private static JsonObject Attachment(ExportScope scope, People people, MapAttachment attachment)
    {
        var node = new JsonObject
        {
            ["map"] = MapOf(scope, attachment.MapId),
            ["kind"] = Codes.Of(attachment.Kind),
            ["name"] = attachment.Name,
            ["mediaType"] = Codes.Of(attachment.MediaType),
            ["contentSha256"] = attachment.ContentSha256,
            ["contentBytes"] = attachment.ContentBytes,
            ["widthPx"] = attachment.WidthPx,
            ["heightPx"] = attachment.HeightPx,
        };
        people.WriteAudit(node, attachment.CreatedAt, attachment.CreatedBy, attachment.UpdatedAt, attachment.UpdatedBy);
        return node;
    }

    /// <summary>What the headers of an entry attachments.json cite, one item per header, in its order: the schema has checked their shape.</summary>
    public static IReadOnlyList<CitedContent> Cited(JsonObject attachments, ImportJson json)
    {
        ArgumentNullException.ThrowIfNull(attachments);
        ArgumentNullException.ThrowIfNull(json);
        return [.. json.Items(attachments, "attachments").Select(node => new CitedContent(json.Text(node, "contentSha256"), json.Long(node, "contentBytes"),
            json.Code<AttachmentMediaType>(node, "mediaType"), json.Integer(node, "widthPx"), json.Integer(node, "heightPx")))];
    }

    /// <summary>A map as the package names it: by the code of its parent step, by nothing for the root map.</summary>
    private static JsonObject MapOf(ExportScope scope, Guid mapId)
    {
        var node = new JsonObject();
        StructureEntries.Optional(node, "parentStep", scope.ParentCode(scope.Workspace.Map(mapId) ?? throw new InvalidOperationException($"The map {mapId} is not in the workspace.")));
        return node;
    }

    private static int MapRank(ExportScope scope, Guid mapId)
    {
        for (var index = 0; index < scope.Maps.Count; index++)
        {
            if (scope.Maps[index].Id == mapId)
                return index;
        }
        return int.MaxValue;
    }

    /// <summary>
    /// The orders the entries of the format 2.6 make on texts, made again once their live texts are cleaned (constat
    /// P0-3C, lot 13): the notes of the same anchor, rank and date by their text; the headers of the same map and date by
    /// their canonical text; the names of tools by their name; the translations of the names of tools by the name they
    /// cite. Two names of tools that the cleaning made the same refuse the export with their field:
    /// the package would not be read again.
    /// </summary>
    public static void Reorder(string path, JsonObject entry)
    {
        ArgumentNullException.ThrowIfNull(entry);
        if (path == PackageFormat.Notes && entry["notes"] is JsonArray notes)
        {
            ContentEntries.ReorderTies(notes, note => string.Join('|', Anchor(note), Json(note["sortOrder"]), (string?)note["createdAt"]),
                note => (string?)note["text"]);
        }
        else if (path == PackageFormat.Attachments && entry["attachments"] is JsonArray attachments)
            ContentEntries.ReorderTies(attachments, header => Json(header["map"]) + "|" + (string?)header["createdAt"], _ => null);
        else if (path == PackageFormat.Project && entry["project"]?[StructureEntries.ToolsKey] is JsonArray tools)
        {
            var names = tools.OfType<JsonNode>().Select(tool => (string?)tool["name"] ?? "").ToList();
            if (names.Distinct(ProjectTools.Comparer).Count() != names.Count)
                throw DomainException.Invalid(ErrorCodes.InvalidValue, "tool.name");
            ContentEntries.ReorderTies(tools, _ => "", tool => (string?)tool["name"]);
        }
        else if (path == PackageFormat.Translations && entry["translations"] is JsonArray translations)
        {
            ContentEntries.ReorderTies(translations, translation => (string?)translation["object"] == Codes.Of(TranslationObject.Tool) ? "tool" : ContentEntries.Text(translation),
                translation => (string?)translation["tool"] + "|" + (string?)translation["language"]);
        }
    }

    /// <summary>What a note is set on, as its node writes it.</summary>
    private static string Anchor(JsonNode note) =>
        note["step"] is { } step ? "1" + Json(step) : note["flow"] is { } flow ? "2" + Json(flow) : "0" + Json(note["map"]);

    private static string Json(JsonNode? node) => node is null ? "" : ContentEntries.Text(node);
}
