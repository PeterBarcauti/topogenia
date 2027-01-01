// PackageBuild.Reopening.cs
// Rebuilds what the formats 2.6 and 2.7 add to a read package (lot 13, cadrage 5.2; ADR 165): the names of tools, the notes, the headers of the attachments with their link, the translations deposited for a validated version, and the objects a translation or an attachment names by an identifier local to the package.

using System.Text.Json.Nodes;
using Topogenia.Domain.Model;
using Topogenia.Domain.Notes;
using Topogenia.Domain.Values;

namespace Topogenia.Interchange.Packages;

internal sealed partial class PackageBuild
{
    private readonly Dictionary<string, Guid> tools = new(StringComparer.Ordinal);
    private readonly Dictionary<string, Guid> sheets = new(StringComparer.Ordinal);
    private readonly Dictionary<string, Guid> operations = new(StringComparer.Ordinal);
    private readonly Dictionary<string, Guid> documents = new(StringComparer.Ordinal);
    private readonly Dictionary<string, Guid> notes = new(StringComparer.Ordinal);

    /// <summary>
    /// The identifier an entry gives an object, local to the package: the object takes a new identifier of the context,
    /// never the one of the file (the key of an operation is global to the base: a second import of the same package, a
    /// target state or a milestone opened would meet it), and the translations that name it are attached again through
    /// this dictionary. An identifier written twice in its entry refuses the package.
    /// </summary>
    private Guid Local(ImportJson json, Dictionary<string, Guid> known, JsonNode node)
    {
        var id = context.NewId();
        if (json.OptionalText(node, "id") is { } local && !known.TryAdd(local, id))
            throw json.Unresolved(local);
        return id;
    }

    /// <summary>The names of tools of the project (format 2.6), each under a new identifier, named by its translations by its name; a name written twice refuses the package.</summary>
    private void Tools(ImportJson json, JsonNode project)
    {
        if (project[StructureEntries.ToolsKey] is null)
            return;
        foreach (var node in json.Items(project, StructureEntries.ToolsKey))
        {
            var name = json.Text(node, "name");
            var id = context.NewId();
            if (!tools.TryAdd(name, id))
                throw json.Unresolved(name);
            records.Add(new ProjectTool(id, projectId, name, json.Date(node, "createdAt"), Author(node, "createdBy"), json.OptionalDate(node, "updatedAt"),
                Updater(node, "updatedBy"), 1));
        }
    }

    /// <summary>The mark « to check » of a lane, a step, a flow or a note (format 2.6): set when its key is there.</summary>
    private static bool NeedsReview(JsonNode node) =>
        node[StructureEntries.ReviewKey] is JsonValue value && value.TryGetValue<bool>(out var set) && set;

    /// <summary>
    /// The notes (notes.json, format 2.6), each under a new identifier, on exactly one anchor: a map of the package, one
    /// of its live steps, or one of its flows. No anchor, several, or an offset on one axis only is a fault of the entry;
    /// an anchor that names nothing the package carries refuses it with the reason <c>reference</c>. The values (text,
    /// offset of a note of the header, bounds) are the core's to judge.
    /// </summary>
    private void Notes()
    {
        if (!entries.Content.TryGetValue(PackageFormat.Notes, out var content))
            return;
        var json = new ImportJson(PackageFormat.Notes);
        foreach (var node in json.Items(content, "notes"))
        {
            var (map, step, flow) = AnchorOf(json, node);
            var (x, y) = (json.OptionalInteger(node, "offsetX"), json.OptionalInteger(node, "offsetY"));
            if ((x is null) != (y is null))
                throw json.Fault();
            records.Add(new MapNote(Local(json, notes, node), projectId, map, step, flow, json.Text(node, "text"), json.Text(node, "sourceLanguage"), x, y,
                json.Integer(node, "sortOrder"), NeedsReview(node), MapNoteRules.InkColorOf(json.OptionalText(node, "inkColor")), json.Date(node, "createdAt"),
                Author(node, "createdBy"), json.OptionalDate(node, "updatedAt"), Updater(node, "updatedBy"), null, null, 1));
        }
    }

    private (Guid? Map, Guid? Step, Guid? Flow) AnchorOf(ImportJson json, JsonNode node)
    {
        var anchors = new[] { "map", "step", "flow" }.Count(name => node[name] is not null);
        if (anchors != 1)
            throw json.Fault();
        if (node["map"] is not null)
            return (MapOf(json, json.Object(node, "map")), null, null);
        if (node["step"] is not null)
        {
            var step = StepOf(json, json.Text(node, "step"));
            return step.DeletedAt is null ? (null, step.Id, null) : throw json.Unresolved(json.Text(node, "step"));
        }
        var ends = json.Object(node, "flow");
        return flows.TryGetValue(Ends(json, MapOfFlow(json, ends), ends), out var flow) ? (null, null, flow) : throw json.Unresolved("flow");
    }

    /// <summary>A map as the package names it: by the code of its parent step, by nothing for the root map.</summary>
    private Guid MapOf(ImportJson json, JsonNode reference) =>
        maps.TryGetValue(json.OptionalText(reference, "parentStep") ?? "", out var map) ? map : throw json.Unresolved(json.OptionalText(reference, "parentStep") ?? "root");

    /// <summary>
    /// The headers of the attachments (attachments.json, formats 2.6 and 2.7), each under a new identifier on its map. The
    /// content each one cites has been checked by the reader of the package against its binary entry; the frozen content
    /// of a milestone cites it by mark only.
    /// </summary>
    private void Attachments()
    {
        if (!entries.Content.TryGetValue(PackageFormat.Attachments, out var content))
            return;
        var json = new ImportJson(PackageFormat.Attachments);
        foreach (var node in json.Items(content, "attachments"))
        {
            var map = MapOf(json, json.Object(node, "map"));
            var (step, document) = LinkOf(json, node, map);
            records.Add(new MapAttachment(context.NewId(), projectId, map, json.Code<AttachmentKind>(node, "kind"),
                json.Text(node, "name"), json.Code<AttachmentMediaType>(node, "mediaType"), json.Text(node, "contentSha256"), json.Long(node, "contentBytes"),
                json.Integer(node, "widthPx"), json.Integer(node, "heightPx"), json.Date(node, "createdAt"), Author(node, "createdBy"),
                json.OptionalDate(node, "updatedAt"), Updater(node, "updatedBy"), null, null, 1)
            {
                StepId = step, DocumentId = document,
            });
        }
    }

    /// <summary>
    /// The link of a header (format 2.7, ADR 165): a step of the map of the header, named by its code, and with it a
    /// document of the package, named by its local identifier. A document without a step is a fault of the entry; a step
    /// the package does not carry, a step of another map, a deleted step cited without a document, or a document that
    /// documents.json does not name refuses the package with the reason <c>reference</c>. The only deleted step of a
    /// package is the dissolved step of an open frame, whose documents wait in the remainder: an image of one of them
    /// keeps its link to it (cadrage P2), so the refusal of the notes is not taken there. That the document belongs to
    /// the step cited, and that the step is live with content or dissolved by an open frame, is the core's to judge
    /// (<c>ImportedRecords.Violations</c>, <c>ImportedProjects.Violations</c>).
    /// </summary>
    private (Guid? Step, Guid? Document) LinkOf(ImportJson json, JsonNode node, Guid map)
    {
        var (code, local) = (json.OptionalText(node, "step"), json.OptionalText(node, "document"));
        if (code is null)
            return local is null ? (null, null) : throw json.Fault();
        var step = StepOf(json, code);
        if (step.MapId != map || (step.DeletedAt is not null && local is null))
            throw json.Unresolved(code);
        return (step.Id, local is null ? null : Named(json, documents, local));
    }

    /// <summary>
    /// The translations deposited for a validated version (format 2.6, cadrage 2.6), by field, by rank of the operation in
    /// its frozen procedure (none for a field of the sheet) and by language; a line written twice refuses the package.
    /// </summary>
    private void Deposit(ImportJson json, JsonNode version, Guid versionId, string reference)
    {
        if (version[ContentEntries.DepositKey] is null)
            return;
        var keys = new HashSet<RecordKey>();
        foreach (var line in json.Items(version, ContentEntries.DepositKey))
        {
            var deposited = new StepSheetVersionTranslation(versionId, json.Code<TranslationField>(line, "field"),
                json.OptionalInteger(line, "operationRank") ?? StepSheetVersionTranslation.NoOperation, json.Text(line, "language"), json.Text(line, "text"),
                json.Code<TranslationSource>(line, "source"), IsStale(line));
            if (!keys.Add(deposited.Key))
                throw json.Unresolved(reference + ":" + deposited.Language);
            records.Add(deposited);
        }
    }

    /// <summary>The witness « to review » of a translation (format 2.6): set when its key is there.</summary>
    private static bool IsStale(JsonNode node) => node["stale"] is JsonValue value && value.TryGetValue<bool>(out var stale) && stale;

    /// <summary>The object of a translation of a type the format 2.6 adds, named as its entry names it.</summary>
    private Guid ReopenedObjectOf(ImportJson json, TranslationObject type, JsonNode node) => type switch
    {
        TranslationObject.Sheet => Named(json, sheets, json.Text(node, "step")),
        TranslationObject.Operation => Named(json, operations, json.Text(node, "operation")),
        TranslationObject.Document => Named(json, documents, json.Text(node, "document")),
        TranslationObject.PainPoint => Named(json, painPoints, json.Text(node, "painPoint")),
        TranslationObject.Note => Named(json, notes, json.Text(node, "note")),
        TranslationObject.Tool => Named(json, tools, json.Text(node, "tool")),
        _ => throw json.Fault(),
    };

    private static Guid Named(ImportJson json, Dictionary<string, Guid> known, string name) =>
        known.TryGetValue(name, out var id) ? id : throw json.Unresolved(name);

    /// <summary>
    /// The contents of attachments the frozen content of a milestone cites (format 2.6): a link by distinct mark, with its
    /// size, as the core writes them when a milestone is set, so that the contents it alone cites are kept and counted.
    /// </summary>
    private void Link(Guid milestoneId, PackageEntries frozen)
    {
        if (!frozen.Content.TryGetValue(PackageFormat.Attachments, out var attachments))
            return;
        var cited = NoteEntries.Cited(attachments, new ImportJson(PackageFormat.Milestones));
        foreach (var content in cited.GroupBy(item => item.Sha256, StringComparer.Ordinal).OrderBy(group => group.Key, StringComparer.Ordinal))
            records.Add(new MilestoneAttachment(milestoneId, content.Key, content.Max(item => item.Bytes)));
    }
}
