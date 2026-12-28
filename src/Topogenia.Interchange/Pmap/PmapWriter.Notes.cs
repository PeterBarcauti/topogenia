// PmapWriter.Notes.cs
// What a .pmap 1.7 writes beside the 1.6 (3.6, lot 13 cadrage 5.2): the notes of a map, a step and a flow, the mark « to check », the names of tools of the project with their translations.

using System.Text.Json;

namespace Topogenia.Interchange.Pmap;

public static partial class PmapWriter
{
    /// <summary>The mark « to check » of a lane, a step, a flow or a note: written only when set, never `false`.</summary>
    private static void Mark(Utf8JsonWriter writer, bool needsReview)
    {
        if (needsReview)
            writer.WriteBoolean("needs_review", true);
    }

    /// <summary>
    /// The notes of an anchor in their order, which is their rank: the text, the colour of the felt pen, the mark, the
    /// offset to a step or a flow when the note has one, the translations. Nothing without a note.
    /// </summary>
    private static void Notes(Utf8JsonWriter writer, IReadOnlyList<PmapNote> notes)
    {
        if (notes.Count == 0)
            return;
        writer.WriteStartArray("notes");
        foreach (var note in notes)
        {
            writer.WriteStartObject();
            Text(writer, "text", note.Text);
            Optional(writer, "ink_color", note.InkColor);
            Mark(writer, note.NeedsReview);
            if (note.OffsetX is { } x && note.OffsetY is { } y)
            {
                writer.WriteStartObject("offset");
                writer.WriteNumber("x", x);
                writer.WriteNumber("y", y);
                writer.WriteEndObject();
            }
            Translations(writer, note.Translations);
            writer.WriteEndObject();
        }
        writer.WriteEndArray();
    }

    /// <summary>The names of tools of the project that have a translation, each with its translations; nothing without any.</summary>
    private static void ToolTranslations(Utf8JsonWriter writer, IReadOnlyList<PmapToolName> tools)
    {
        var translated = tools.Where(tool => tool.Translations.Count > 0).ToList();
        if (translated.Count == 0)
            return;
        writer.WriteStartArray("tool_translations");
        foreach (var tool in translated)
        {
            writer.WriteStartObject();
            Text(writer, "name", tool.Name);
            Translations(writer, tool.Translations);
            writer.WriteEndObject();
        }
        writer.WriteEndArray();
    }

    /// <summary>The notes of an anchor, each text through the rule of removal of the entered texts, as every live text.</summary>
    private static List<PmapNote> Live(IReadOnlyList<PmapNote> notes) =>
        [.. notes.Select(note => note with { Text = Required(note.Text, "note.text"), Translations = Live(note.Translations) })];
}
