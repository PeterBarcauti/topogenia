// PmapBuild.Notes.cs
// What a .pmap 1.7 adds to a project built (3.6, lot 13 cadrage 5.2): the notes of each anchor, the marks « to check », the translations of the texts of the 3.6, and the names of tools the sheets built cite, by the rules of the domain.

using Topogenia.Domain.Model;
using Topogenia.Domain.Notes;
using Topogenia.Domain.Sheets;
using Topogenia.Domain.Structure;
using Topogenia.Domain.Translations;
using Topogenia.Domain.Values;

namespace Topogenia.Interchange.Pmap;

public static partial class PmapBuild
{
    private sealed partial class Builder
    {
        /// <summary>The tools the sheets built cite: the names of tools of the file that go with them.</summary>
        private readonly HashSet<string> citedTools = new(ProjectTools.Comparer);

        /// <summary>
        /// The notes of an anchor, in the order of the file, which is their rank: each a record of its own, in the
        /// language of the file, with the mark and the colour the file gives, then its translations. The text and the
        /// offset go through the rules of the domain; a note more than a project holds is refused (NOTES_PROJET_LIMITE),
        /// the only bound a file checks: the 500 notes of a map are checked when a person adds one, never here (cadrage,
        /// additif point 5). No identifier of the file is kept: every note takes a new one.
        /// </summary>
        private void Notes(NoteAnchor anchor, IReadOnlyList<PmapNote> notes, string path)
        {
            for (var i = 0; i < notes.Count; i++)
            {
                var note = notes[i];
                var rank = i;
                var place = $"{path}.notes[{i}]";
                var created = Rule(place, () =>
                {
                    var text = TextRules.Required(note.Text, MapNoteRules.TextField, MapNoteRules.TextMax);
                    MapNoteRules.EnsureOffset(anchor.IsHeader, note.OffsetX, note.OffsetY);
                    MapNoteRules.EnsureRoomInProject(workspace);
                    var record = new MapNote(context.NewId(), workspace.ProjectId, anchor.MapId, anchor.StepId, anchor.FlowId, text, language,
                        note.OffsetX, note.OffsetY, rank, note.NeedsReview, MapNoteRules.InkColorOf(note.InkColor), context.Now, context.ActorId,
                        null, null, null, null, 1);
                    workspace.Put(record);
                    return record;
                });
                Translate($"{place}.translations", TranslationObject.Note, created.Id, TranslationField.Text, note.Translations);
            }
        }

        /// <summary>The mark « to check » of a lane of the file (1.7), put after every rule that writes the lane.</summary>
        private void MarkLane(Guid laneId, PmapLane lane)
        {
            if (lane.NeedsReview)
                workspace.Put(workspace.LiveLane(laneId) with { NeedsReview = true });
        }

        /// <summary>The mark « to check » of a step of the file (1.7), put after every rule that writes the step.</summary>
        private void MarkStep(Guid stepId, PmapStep step)
        {
            if (step.NeedsReview)
                workspace.Put(workspace.LiveStep(stepId) with { NeedsReview = true });
        }

        /// <summary>The mark « to check » of a flow of the file (1.7), put after every rule that writes the flow.</summary>
        private void MarkFlow(Guid flowId, PmapFlow flow)
        {
            if (flow.NeedsReview)
                workspace.Put(workspace.LiveFlow(flowId) with { NeedsReview = true });
        }

        /// <summary>
        /// The translations of a text of the 3.6, typed by the person who opens the file as every translation a file brings
        /// (the format carries neither their source nor their witness, cadrage 5.2); a refusal is a fault of the file at
        /// <paramref name="path"/>. Nothing without a translation.
        /// </summary>
        private void Translate(string path, TranslationObject type, Guid id, TranslationField field, IReadOnlyDictionary<string, string> translations)
        {
            if (translations.Count > 0)
                Rule(path, () => TranslationRules.WriteManual(workspace, context, type, id, field, Optional(translations), languages));
        }

        /// <summary>
        /// The translations of the texts of the sheet of a step built and of the lines of its procedure, by their rank: the
        /// save gave each operation a new identifier, in the order of the file, and the translations name it.
        /// </summary>
        private void TranslateSheet(Guid stepId, PmapSheet sheet, string place)
        {
            if (SheetQueries.SheetOf(workspace, stepId) is not { } saved)
                return;
            // The actor that is the name of its lane has the translations of the lane, which the save gave it (cadrage 2.5).
            var follows = saved.Actor is null || TranslationRules.FollowsLane(workspace, saved);
            Translate($"{place}.actor_translations", TranslationObject.Sheet, saved.Id, TranslationField.Actor, follows ? None : sheet.ActorTranslations);
            Translate($"{place}.purpose_translations", TranslationObject.Sheet, saved.Id, TranslationField.Purpose, saved.Purpose is null ? None : sheet.PurposeTranslations);
            Translate($"{place}.free_text_translations", TranslationObject.Sheet, saved.Id, TranslationField.FreeText, saved.FreeText is null ? None : sheet.FreeTextTranslations);
            var operations = SheetQueries.OperationsOf(workspace, saved.Id);
            if (operations.Count != sheet.Procedure.Count)
                return;
            for (var rank = 0; rank < operations.Count; rank++)
                Translate($"{place}.procedure[{rank}].translations", TranslationObject.Operation, operations[rank].Id, TranslationField.Text, sheet.Procedure[rank].Translations);
        }

        /// <summary>The translations of the pain point of a use and of its action, when the use raised one.</summary>
        private void TranslatePainPoint(Guid painPointId, PmapUse use, string place)
        {
            Translate($"{place}.pain_point_translations", TranslationObject.PainPoint, painPointId, TranslationField.Description, use.PainPointTranslations);
            if (use.Action is not null)
                Translate($"{place}.action_translations", TranslationObject.PainPoint, painPointId, TranslationField.Action, use.ActionTranslations);
        }

        /// <summary>Keeps the tools the sheet of a step built cites.</summary>
        private void Cite(PmapSheet sheet)
        {
            foreach (var tool in ProjectTools.NamesIn(sheet.Tools, sheet.Procedure.Select(task => task.Tool)))
                citedTools.Add(tool);
        }

        /// <summary>
        /// The names of tools of the file that a sheet built cites (1.7, cadrage 2.5, Q3): the save of that sheet gave each
        /// its line in the project (<see cref="ProjectTools.Sync"/>), which takes the translations of the file, never over
        /// one the project already has. A name no sheet built cites is not written: nothing would keep it.
        /// </summary>
        public void Tools(IReadOnlyList<PmapToolName> tools)
        {
            for (var i = 0; i < tools.Count; i++)
            {
                var tool = tools[i];
                if (!citedTools.Contains(tool.Name) || ProjectTools.Find(workspace, tool.Name) is not { } named)
                    continue;
                var place = $"project.tool_translations[{i}]";
                var existing = TranslationRules.Of(workspace, TranslationObject.Tool, named.Id, TranslationField.Name);
                Translate($"{place}.translations", TranslationObject.Tool, named.Id, TranslationField.Name,
                    tool.Translations.Where(pair => !existing.ContainsKey(pair.Key)).ToDictionary(pair => pair.Key, pair => pair.Value, StringComparer.Ordinal));
            }
        }

        private static readonly IReadOnlyDictionary<string, string> None = System.Collections.ObjectModel.ReadOnlyDictionary<string, string>.Empty;
    }
}
