// PmapReader.Notes.cs
// What a .pmap 1.7 adds (3.6, lot 13 cadrage 5.2): the notes of a map, a step and a flow, the mark « to check », the translations of the texts of the 3.6 and the names of tools of the project; read under the rules of the domain, a proposal included.

using System.Collections.ObjectModel;
using System.Text.Json;
using Topogenia.Domain.Errors;
using Topogenia.Domain.Notes;
using Topogenia.Domain.Sheets;
using Topogenia.Domain.Translations;
using Topogenia.Domain.Values;

namespace Topogenia.Interchange.Pmap;

internal sealed partial class PmapReading
{
    private const string NotesField = "notes";
    private const string NeedsReviewField = "needs_review";
    private const string OffsetField = "offset";
    private const string DescriptionTranslationsField = "description_translations";
    private const string ToolTranslationsField = "tool_translations";
    private const string ActorTranslationsField = "actor_translations";
    private const string PurposeTranslationsField = "purpose_translations";
    private const string FreeTextTranslationsField = "free_text_translations";
    private const string PainPointTranslationsField = "pain_point_translations";
    private const string ActionTranslationsField = "action_translations";
    private const string OperationKind = "operation";

    private static readonly string[] NoteProperties = ["text", MapNoteRules.InkColorField, NeedsReviewField, OffsetField, "translations"];
    private static readonly string[] OffsetProperties = ["x", "y"];
    private static readonly string[] ToolProperties = ["name", "translations"];

    /// <summary>
    /// The file is of the version 1.7: it may carry notes, marks « to check », the translations of the 3.6 and the
    /// identifiers of the operations. A proposal of the assistant or of the capture keeps them all: it is what writes them.
    /// </summary>
    private bool additions;

    /// <summary>The notes read so far, every map counted, a long text cut counted for its pieces.</summary>
    private int noteCount;

    /// <summary>The mark « to check » of a lane, a step, a flow or a note (1.7): a boolean, false when absent.</summary>
    private bool Mark(JsonElement element, string path) => additions && Flag(element, NeedsReviewField, path);

    /// <summary>
    /// The translations of a text of the 3.6 under their property (1.7), each under the rules of every entered text and
    /// the length of a translation of the field (`TranslationRules.MaxLength`). They are read, and their faults reported,
    /// even when their original is absent; then they are left out, as the application keeps no translation of an empty text.
    /// </summary>
    private IReadOnlyDictionary<string, string> TranslationsOf(JsonElement parent, string name, string path, TranslationObject type, TranslationField field, bool hasOriginal)
    {
        if (!additions)
            return ReadOnlyDictionary<string, string>.Empty;
        var read = Translations(parent, name, path, TranslationRules.MaxLength(type, field));
        return hasOriginal && read.Count > 0 ? read : ReadOnlyDictionary<string, string>.Empty;
    }

    /// <summary>
    /// The notes of a map (<paramref name="header"/>), a step or a flow (1.7, lot 13 cadrage 2.7), in their order: each an
    /// object with its text (an entered text of 2 000 characters at most; in a proposal a longer one is cut into notes that
    /// follow each other, never refused nor truncated, cadrage 2.9 rule 2), the colour of its felt pen (a code out of the list is `other`,
    /// never a fault), its mark, its offset (both axes, within the bounds of the domain, never on a note of the header)
    /// and its translations. Two notes of the same text stay two notes.
    /// </summary>
    private List<PmapNote> Notes(JsonElement parent, string path, bool header)
    {
        var notes = new List<PmapNote>();
        if (!additions || List(parent, NotesField, path, required: false) is not { } list)
            return notes;
        var i = 0;
        foreach (var element in list.EnumerateArray())
        {
            var place = $"{Join(path, NotesField)}[{i++}]";
            if (element.ValueKind != JsonValueKind.Object)
            {
                Fault(place, FileErrorCodes.NotAnObject, ("name", NotesField));
                continue;
            }
            Properties(element, place, NoteProperties);
            var text = Entered(element, "text", place, settings.Proposal ? int.MaxValue : PmapFormat.NoteTextMax, required: true);
            var ink = Text(element, MapNoteRules.InkColorField, place, required: false);
            var color = MapNoteRules.InkColorOf(ink) is { } known ? Codes.Of(known) : null;
            var mark = Mark(element, place);
            var (x, y) = Offset(element, place, header);
            var translations = Translations(element, "translations", place, TranslationRules.MaxLength(TranslationObject.Note, TranslationField.Text));
            if (text is null)
                continue;
            var pieces = MapNoteRules.Pieces(text);
            // The translations of a note cut stay on its first piece: a translation is not cut with its original.
            notes.AddRange(pieces.Select((piece, rank) => new PmapNote(piece, color, mark, x, y,
                rank == 0 ? translations : ReadOnlyDictionary<string, string>.Empty)));
            noteCount += pieces.Count;
        }
        return notes;
    }

    /// <summary>The offset of a note: an object with both axes as whole numbers, checked by the rule of the domain; none when absent or refused.</summary>
    private (int? X, int? Y) Offset(JsonElement note, string path, bool header)
    {
        if (Object(note, OffsetField, path, required: false) is not { } offset)
            return (null, null);
        var place = Join(path, OffsetField);
        Properties(offset, place, OffsetProperties);
        var x = Whole(offset, "x", place);
        var y = Whole(offset, "y", place);
        try
        {
            // An offset written says both its axes: an empty one, or one whose axes did not read, places nothing.
            if (x is null && y is null)
                throw DomainException.InvalidValue(MapNoteRules.OffsetXField);
            MapNoteRules.EnsureOffset(header, x, y);
            return (x, y);
        }
        catch (DomainException refusal)
        {
            Fault(place, refusal);
            return (null, null);
        }
    }

    /// <summary>More notes than a project holds, every map of the file counted: the refusal of the domain, as a fault of the file at `map`.</summary>
    private void TooManyNotes()
    {
        if (noteCount > PmapFormat.NotesMax)
            Fault("map", DomainException.Conflict(ErrorCodes.ProjectNoteLimit, new Dictionary<string, object?> { ["max"] = PmapFormat.NotesMax, ["count"] = noteCount }));
    }

    /// <summary>
    /// The names of tools of the project with their translations (1.7, lot 13 cadrage 2.5, Q3): each an object with a name
    /// (an entered text of 200 characters, once in the list whatever its case) and its translations. A name without a
    /// translation left is left out.
    /// </summary>
    private List<PmapToolName> ToolTranslations(JsonElement project)
    {
        var tools = new List<PmapToolName>();
        if (!additions || List(project, ToolTranslationsField, "project", required: false) is not { } list)
            return tools;
        var names = new HashSet<string>(ProjectTools.Comparer);
        var i = 0;
        foreach (var element in list.EnumerateArray())
        {
            var place = $"project.{ToolTranslationsField}[{i++}]";
            if (element.ValueKind != JsonValueKind.Object)
            {
                Fault(place, FileErrorCodes.NotAnObject, ("name", ToolTranslationsField));
                continue;
            }
            Properties(element, place, ToolProperties);
            var name = Entered(element, "name", place, ProjectToolRules.NameMax, required: true);
            var translations = Translations(element, "translations", place, TranslationRules.MaxLength(TranslationObject.Tool, TranslationField.Name));
            if (name is null)
                continue;
            // A name of tool stands in the list of the tools of a sheet: neither it nor its translation holds a separator.
            if (!ProjectTools.IsName(name))
                Fault(Join(place, "name"), DomainException.InvalidValue("name"));
            foreach (var (language, text) in translations.Where(pair => !TranslationRules.MayTranslate(TranslationObject.Tool, pair.Value)))
                Fault(Join(Join(place, "translations"), language), DomainException.InvalidValue(TranslationRules.TranslationsField));
            if (!names.Add(name))
                Fault(Join(place, "name"), FileErrorCodes.DuplicateId, ("id", name));
            else if (translations.Count > 0)
                tools.Add(new PmapToolName(name, translations));
        }
        return tools;
    }

    /// <summary>
    /// The identifier of a line of the procedure (1.7, lot 13 cadrage 2.2), optional: an identifier of the file as any
    /// other, once in the file; null without one or in a file of an older version, where the property is unknown.
    /// </summary>
    private string? OperationId(JsonElement line, string path) =>
        additions && line.TryGetProperty("id", out var id) && id.ValueKind != JsonValueKind.Null ? Identifier(line, path, OperationKind) : null;
}
