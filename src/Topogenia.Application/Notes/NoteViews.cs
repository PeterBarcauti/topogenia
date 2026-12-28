// NoteViews.cs
// A note of a map as its reader sees it: its anchor, its text and translations, its place, its mark « to check » and what he may do with it (3.6, lot 13, cadrage 2.7, 2.8).

using Topogenia.Application.Commands;
using Topogenia.Domain.Model;
using Topogenia.Domain.Notes;
using Topogenia.Domain.Translations;
using Topogenia.Domain.Values;
using Topogenia.Domain.Workspace;

namespace Topogenia.Application.Notes;

/// <summary>
/// A live note: exactly one of <paramref name="MapId"/> (the header of the map), <paramref name="StepId"/> and
/// <paramref name="FlowId"/> names its anchor; the offset is null where the drawing chooses the place. Its rank is the one
/// among the notes of its anchor. <paramref name="Stale"/> lists the languages whose translation written by hand is « to
/// review », its text having changed since. The gestures the reader may make are computed by the core (Q7), never guessed
/// by the page: a member reads every note of a map he reads.
/// </summary>
public sealed record NoteView(
    Guid Id,
    Guid? MapId,
    Guid? StepId,
    Guid? FlowId,
    string Text,
    string SourceLanguage,
    IReadOnlyDictionary<string, string> Translations,
    IReadOnlyList<string> Stale,
    int? OffsetX,
    int? OffsetY,
    int SortOrder,
    bool NeedsReview,
    NoteInkColor? InkColor,
    Guid CreatedBy,
    DateTime CreatedAt,
    int Version,
    NotePermissions Permissions);

/// <summary>Projects the notes of a map, for its view and for their own read: one projection, so the two never differ.</summary>
public static class NoteViews
{
    /// <summary>The live notes of a map, whatever their anchor, in the order of the core.</summary>
    public static IReadOnlyList<NoteView> OfMap(ProjectWorkspace workspace, Guid mapId, MapViewer viewer)
    {
        ArgumentNullException.ThrowIfNull(workspace);
        ArgumentNullException.ThrowIfNull(viewer);
        return [.. workspace.NotesOfMap(mapId).Select(note => Of(workspace, note, viewer))];
    }

    private static NoteView Of(ProjectWorkspace workspace, MapNote note, MapViewer viewer)
    {
        var translations = TranslationRules.Of(workspace, TranslationObject.Note, note.Id);
        return new NoteView(note.Id, note.MapId, note.StepId, note.FlowId, note.Text, note.SourceLanguage,
            translations.ToDictionary(pair => pair.Key, pair => pair.Value.Text, StringComparer.Ordinal),
            [.. translations.Where(pair => pair.Value.Stale).Select(pair => pair.Key).Order(StringComparer.Ordinal)],
            note.OffsetX, note.OffsetY, note.SortOrder, note.NeedsReview, note.InkColor,
            note.CreatedBy, note.CreatedAt, note.Version, NoteRights.Of(viewer.Role, viewer.UserId, note));
    }
}
