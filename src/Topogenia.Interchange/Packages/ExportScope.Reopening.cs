// ExportScope.Reopening.cs
// What a package carries of what the 3.6 and the 3.7 add to a workspace (formats 2.6 and 2.7): its notes, the headers of its attachments with their link, its carried translations and the objects they name; or, for an export the 3.5 reads, the count of what it leaves out.

using System.Globalization;
using System.Security.Cryptography;
using System.Text;
using System.Text.Json.Nodes;
using Topogenia.Application.Ports;
using Topogenia.Domain.Model;
using Topogenia.Domain.Sheets;
using Topogenia.Domain.Values;
using Topogenia.Interchange.Json;

namespace Topogenia.Interchange.Packages;

internal sealed partial class ExportScope
{
    private readonly Dictionary<Guid, MapNote> notes = [];
    private Dictionary<Guid, int> noteRanks = [];
    private IReadOnlyList<CarriedTranslation>? translations;
    private HashSet<Guid>? named;
    private ILookup<Guid, string>? imageMarks;
    private Dictionary<Guid, SheetOperation>? operations;
    private ILookup<Guid, StepSheetVersionTranslation>? deposits;
    private ILookup<(TranslationObject Type, Guid Id), string>? translationMarks;
    private readonly People? authors;

    /// <summary>
    /// True for an export the version 3.5 reads (« Compatible 3.5 »): nothing the format 2.6 adds is written, and each
    /// thing left out is counted (<see cref="LeftOut"/>), never dropped silently.
    /// </summary>
    public bool Compatible { get; init; }

    /// <summary>True once an entry has written something only the formats 2.6 and 2.7 carry: the package is then a 2.6 at least.</summary>
    public bool Carries26 { get; private set; }

    /// <summary>
    /// True once an entry has written something only the format 2.7 carries (ADR 165): the link of an attachment, the
    /// kind <c>document</c>, more attachments than a 2.6 holds, or a milestone frozen in 2.7. The package is then a 2.7.
    /// </summary>
    public bool Carries27 { get; private set; }

    /// <summary>What an export the 3.5 reads has left out so far, by kind.</summary>
    public PackageLeftOut LeftOut { get; private set; } = PackageLeftOut.None;

    /// <summary>The marks of the contents of attachments the entries written so far cite: the headers of the project, then those of its milestones.</summary>
    public SortedDictionary<string, long> CitedContents { get; } = new(StringComparer.Ordinal);

    /// <summary>The exported notes: live, anchored on an exported map, on a live exported step or on an exported flow, in the order of their maps.</summary>
    public IReadOnlyList<MapNote> Notes { get; private set; } = [];

    /// <summary>The exported headers of attachments: live, on an exported map, in the order of their maps, then by date and identifier.</summary>
    public IReadOnlyList<MapAttachment> Attachments { get; private set; } = [];

    /// <summary>The names of tools the package carries, by name, ordinal: all those of the project once one is translated, none otherwise.</summary>
    public IReadOnlyList<ProjectTool> Tools { get; private set; } = [];

    public bool HasNote(Guid noteId) => notes.ContainsKey(noteId);

    /// <summary>The place of an exported note among the exported notes, which orders its translations.</summary>
    public int NoteRank(Guid noteId) => noteRanks[noteId];

    /// <summary>The anchor of a note as a text that orders it in its map: the map first, then the steps, then the flows.</summary>
    private string AnchorOrder(MapNote note) =>
        note.StepId is { } stepId ? "1" + StepCode(stepId)
        : note.FlowId is { } flowId && ExportedFlow(flowId) is { } flow ? "2" + StepCode(flow.SourceStepId) + ">" + StepCode(flow.TargetStepId)
        : "0";

    /// <summary>Says that an entry writes something of the format 2.6.</summary>
    public void Mark26() => Carries26 = true;

    /// <summary>Says that an entry writes something of the format 2.7, which holds everything of the 2.6.</summary>
    public void Mark27() => Carries26 = Carries27 = true;

    /// <summary>Counts what an export the 3.5 reads leaves out.</summary>
    public void Leave(Func<PackageLeftOut, PackageLeftOut> count) => LeftOut = count(LeftOut);

    /// <summary>The translations the package carries, each with the name of its object (<see cref="TranslationEntries.Carried"/>), read once.</summary>
    public IReadOnlyList<CarriedTranslation> Translations => translations ??= TranslationEntries.Carried(this);

    /// <summary>
    /// Whether a carried translation names this operation or this document, or the header of an exported attachment
    /// cites this document (format 2.7): its local identifier is then written, and only then, so that a project nobody
    /// translated yet stays a package the 3.5 reads. An export the 3.5 reads writes no attachment: none names a document.
    /// </summary>
    public bool IsNamed(Guid id) => (named ??= NamedObjects()).Contains(id);

    private HashSet<Guid> NamedObjects()
    {
        HashSet<Guid> ids = [.. Translations.Where(item => item.Translation.ObjectType is TranslationObject.Operation or TranslationObject.Document)
            .Select(item => item.Translation.ObjectId)];
        if (!Compatible)
            ids.UnionWith(Attachments.Select(attachment => attachment.DocumentId).OfType<Guid>());
        return ids;
    }

    /// <summary>
    /// All that is written of the exported attachments that cite a document, but the document itself, in one text that
    /// no identifier of the base enters; empty when none cites it or the export writes no attachment. It tells apart
    /// two documents that nothing else does, so that the one an image cites takes the same local identifier whatever
    /// the identifiers of the base (<see cref="ContentEntries.DocumentPlaces"/>).
    /// </summary>
    internal string ImagesMark(Guid documentId) => Compatible ? "" : string.Join(';',
        (imageMarks ??= Attachments.Where(attachment => attachment.DocumentId is not null).ToLookup(attachment => attachment.DocumentId!.Value,
            attachment => string.Join('=', Workspace.Map(attachment.MapId) is { } map ? ParentCode(map) : null, StepCode(attachment.StepId), Codes.Of(attachment.Kind),
                TextRules.Clean(attachment.Name), Codes.Of(attachment.MediaType), attachment.ContentSha256, CanonicalJson.Date(attachment.CreatedAt),
                Audit(attachment.CreatedBy, attachment.UpdatedAt, attachment.UpdatedBy))))[documentId].Order(StringComparer.Ordinal));

    /// <summary>An operation of a sheet by its identifier, read once for the whole export; null for an identifier that names none.</summary>
    public SheetOperation? Operation(Guid id) =>
        (operations ??= Workspace.All<SheetOperation>().Where(task => task.Id != Guid.Empty).GroupBy(task => task.Id).ToDictionary(group => group.Key, group => group.First()))
        .GetValueOrDefault(id);

    /// <summary>The translations deposited for a validated version, read once for the whole export.</summary>
    public IEnumerable<StepSheetVersionTranslation> DepositOf(Guid versionId) =>
        (deposits ??= Workspace.All<StepSheetVersionTranslation>().ToLookup(line => line.VersionId))[versionId];

    private Dictionary<Guid, string>? localIds;

    /// <summary>
    /// The identifier of an operation, a document or a note, local to the package (format 2.6). It is drawn from what
    /// places the object in the package (the code of its step and its position, its step, direction, date and name, its
    /// rank among the notes), never from its identifier in the base: a project imported then exported writes the same
    /// content, so the same fingerprint, and no identifier of a base goes out in a file. Two objects that nothing else
    /// tells apart are told apart by all the rest that is written of them (<see cref="NoteTie"/>,
    /// <see cref="ContentEntries.DocumentPlaces"/>): an identifier of the base decides only between two objects whose
    /// every written part is the same, and the file is then the same whichever way it decides.
    /// </summary>
    public string LocalId(Guid id) =>
        (localIds ??= LocalIds()).TryGetValue(id, out var local) ? local : throw new InvalidOperationException($"The record {id} has no place in the package.");

    private Dictionary<Guid, string> LocalIds()
    {
        var placed = new List<(Guid Id, string Place, string Tie)>();
        foreach (var task in Workspace.All<SheetOperation>())
        {
            if (Workspace.Find<StepSheet>(StepSheet.KeyOf(task.SheetId)) is { } sheet && StepCode(sheet.StepId) is { } step)
                placed.Add((task.Id, "operation|" + step + "#" + task.Position.ToString("D4", CultureInfo.InvariantCulture), task.Text));
        }
        placed.AddRange(ContentEntries.DocumentPlaces(this));
        foreach (var note in Notes)
        {
            // By what places the note, never by its rank among all the notes: a note added elsewhere renames none.
            var map = note.MapId ?? (note.StepId is { } anchor ? Workspace.Step(anchor)?.MapId : ExportedFlow(note.FlowId ?? Guid.Empty)?.MapId);
            placed.Add((note.Id, string.Join('|', "note", map is { } mapId && Workspace.Map(mapId) is { } found ? ParentCode(found) : null, AnchorOrder(note),
                note.SortOrder.ToString("D6", CultureInfo.InvariantCulture), CanonicalJson.Date(note.CreatedAt), TextRules.Clean(note.Text)), NoteTie(note)));
        }
        var ids = new Dictionary<Guid, string>();
        foreach (var group in placed.GroupBy(item => item.Place, StringComparer.Ordinal))
        {
            var rank = 0;
            // Two objects of the same place: by the rest of what is written of them, an identifier of the base last.
            foreach (var (id, place, _) in group.OrderBy(item => item.Tie, StringComparer.Ordinal).ThenBy(item => item.Id))
            {
                var hash = SHA256.HashData(Encoding.UTF8.GetBytes(PackageFormat.Name + "|" + place + "|" + rank++.ToString(CultureInfo.InvariantCulture)));
                ids[id] = new Guid(hash.AsSpan(0, 16)).ToString("D", CultureInfo.InvariantCulture);
            }
        }
        return ids;
    }

    private void IndexReopening()
    {
        var kept = new List<MapNote>();
        var headers = new List<MapAttachment>();
        foreach (var map in Maps)
        {
            // By anchor (the map, then its steps, then its flows, by their codes), then by rank: an order that no
            // identifier decides, so that a project imported writes its notes in the order of its source.
            kept.AddRange(Workspace.NotesOfMap(map.Id).Where(IsExported)
                .OrderBy(AnchorOrder, StringComparer.Ordinal)
                .ThenBy(note => note.SortOrder)
                .ThenBy(note => note.CreatedAt)
                // By the text as it is written, without the dropped characters, so that the order holds once the live
                // texts are cleaned and the identifiers local to the package stay those of the written order.
                .ThenBy(note => TextRules.Clean(note.Text), StringComparer.Ordinal)
                // Then by all the rest that is written of the note and of its translations: an identifier of the base
                // decides last, between two notes whose every written part is the same.
                .ThenBy(NoteTie, StringComparer.Ordinal)
                .ThenBy(note => note.Id));
            headers.AddRange(Workspace.AttachmentsOfMap(map.Id));
        }
        foreach (var note in kept)
            notes[note.Id] = note;
        noteRanks = kept.Select((note, index) => (note.Id, index)).ToDictionary(pair => pair.Id, pair => pair.index);
        Notes = kept;
        Attachments = headers;
        Tools = TranslatedTools();
    }

    /// <summary>
    /// Every name of tool of the project once one of them has a translation, none otherwise: the save of a sheet creates the
    /// names it cites (task 13.13), so that untranslated they say no more than the sheets, whose import gives them back
    /// (<see cref="ProjectTools.Sync"/>). To write them would shut the package to the 3.5 for nothing (cadrage 5.2).
    /// </summary>
    private List<ProjectTool> TranslatedTools()
    {
        var names = Workspace.All<ProjectTool>().Where(tool => tool.ProjectId == Workspace.ProjectId).ToDictionary(tool => tool.Id);
        return Workspace.All<Translation>().Any(translation => translation.ObjectType == TranslationObject.Tool && names.ContainsKey(translation.ObjectId))
            ? [.. names.Values.OrderBy(tool => TextRules.Clean(tool.Name), StringComparer.Ordinal).ThenBy(tool => tool.Id)]
            : [];
    }

    /// <summary>The login written for a user, empty when the export writes no people or names none.</summary>
    private string Author(Guid? user)
    {
        var node = new JsonObject();
        authors?.Write(node, "by", user);
        return (string?)node["by"] ?? "";
    }

    /// <summary>What is written of the audit of a record besides its creation: its author, its update and who made it.</summary>
    internal string Audit(Guid? createdBy, DateTime? updatedAt, Guid? updatedBy) =>
        string.Join('~', Author(createdBy), updatedAt is { } at ? CanonicalJson.Date(at) : "", Author(updatedBy));

    /// <summary>All that is written of the translations of an object, in one text that no identifier of the base enters.</summary>
    internal string TranslationsMark(TranslationObject type, Guid id) =>
        string.Join('|', (translationMarks ??= Workspace.All<Translation>().ToLookup(translation => (translation.ObjectType, translation.ObjectId),
            translation => string.Join('=', Codes.Of(translation.Field), translation.Language, TextRules.Clean(translation.Text), Codes.Of(translation.Source),
                translation.Stale ? "1" : "0", CanonicalJson.Date(translation.UpdatedAt), Author(translation.UpdatedBy))))[(type, id)].Order(StringComparer.Ordinal));

    /// <summary>
    /// What tells apart two notes of the same anchor, rank, instant and text (the cadrage admits them): the rest of what is
    /// written of each, then its translations.
    /// </summary>
    private string NoteTie(MapNote note) => string.Join('|', note.SourceLanguage,
        note is { OffsetX: { } x, OffsetY: { } y } ? x.ToString(CultureInfo.InvariantCulture) + "," + y.ToString(CultureInfo.InvariantCulture) : "",
        note.NeedsReview ? "1" : "0", note.InkColor is { } colour ? Codes.Of(colour) : "", Audit(note.CreatedBy, note.UpdatedAt, note.UpdatedBy),
        TranslationsMark(TranslationObject.Note, note.Id));

    /// <summary>A note whose anchor is exported: a map, a live step of an exported map (never the dissolved step of a frame), or an exported flow.</summary>
    private bool IsExported(MapNote note) =>
        note.MapId is { } mapId ? HasMap(mapId)
        : note.StepId is { } stepId ? HasStep(stepId) && Workspace.Step(stepId) is { DeletedAt: null }
        : note.FlowId is { } flowId && ExportedFlow(flowId) is not null;
}
