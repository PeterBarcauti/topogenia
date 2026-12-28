// HandTypedTranslations.cs
// The translations typed by hand that a workbook brings back as they are stay typed by hand (lot 13, cadrage 2.4 and 6.2): the closed core writes every cell it retains as automatic, and this puts back the source of those nobody rewrote, with the texts that follow them.

using Topogenia.Application.Presentation;
using Topogenia.Domain.Model;
using Topogenia.Domain.Translations;
using Topogenia.Domain.Values;
using Topogenia.Domain.Workspace;

namespace Topogenia.Application.Translations;

/// <summary>
/// What a workbook may take from the ones who typed: the translations typed by hand its rows name, read before the import
/// of the core (<see cref="Read"/>) and put back after it (<see cref="PutBack"/>), in the workspace of the import, before
/// its commit. A cell brought back as it was is no translation written by the workbook. One "to review" is confirmed by
/// it, and nothing else changes; one confirmed already, which only the scope `all` lets the core write, is as it was:
/// the same workbook brought back twice takes nothing from what it confirmed. A cell rewritten is automatic, as the core
/// wrote it.
/// </summary>
internal sealed class HandTypedTranslations
{
    private readonly ProjectWorkspace workspace;
    private readonly List<Translation> typed;
    private readonly Dictionary<RecordKey, Translation> texts;

    private HandTypedTranslations(ProjectWorkspace workspace, List<Translation> typed)
    {
        this.workspace = workspace;
        this.typed = typed;
        texts = typed.Count == 0 ? [] : workspace.All<Translation>().ToDictionary(translation => translation.Key);
    }

    /// <summary>The translations typed by hand of the texts the rows name, whatever their language, as they are before the import.</summary>
    public static HandTypedTranslations Read(ProjectWorkspace workspace, IReadOnlyList<TranslationRow> rows)
    {
        var named = rows.Select(TextOf).OfType<(TranslationObject, Guid, TranslationField)>().ToHashSet();
        return new HandTypedTranslations(workspace, [.. workspace.All<Translation>()
            .Where(translation => translation.Source == TranslationSource.Manual && named.Contains(TextOf(translation)))]);
    }

    /// <summary>
    /// Puts back as typed by hand, with the text it had and its own line ends, each translation the import wrote with the
    /// same text, and what follows it, by the one who imports and at the time of the import. A text that is not of the
    /// list (a map or an actor that follows another text) is put back by the text it follows only, never by a row that
    /// names it. Returns the number of translations the core counted as written and that are as they were, with what
    /// follows them.
    /// </summary>
    public int PutBack(OperationContext context, LanguageSettings languages)
    {
        var same = typed.Where(IsWrittenAgain).ToList();
        if (same.Count == 0)
            return 0;
        var listed = TranslationCatalog.List(workspace, TranslationScope.All, []).Select(text => (text.Type, text.Id, text.Field)).ToHashSet();
        same.RemoveAll(before => !listed.Contains(TextOf(before)));
        foreach (var before in same)
            Restore(before, context, languages);
        var moved = workspace.All<Translation>().Where(IsChanged).Select(FollowedBy).OfType<RecordKey>().ToHashSet();
        return same.Count(before => !IsChanged(workspace.Find<Translation>(before.Key)!) && !moved.Contains(before.Key));
    }

    /// <summary>
    /// The name of a project or of a lane and the label of a step are written by the rule of a translation entered on a
    /// live object, which the map or the actor that follows takes (<see cref="FollowedBy"/>). Nothing follows any other
    /// text: its record, which the import has just checked and dated, takes back its source and its text. That rule would
    /// read every operation of the project again for each operation put back (72 seconds measured for 20,000 of them, under
    /// the lock of the project).
    /// </summary>
    private void Restore(Translation before, OperationContext context, LanguageSettings languages)
    {
        if (before.ObjectType is TranslationObject.Project or TranslationObject.Lane or TranslationObject.Step && before.Field == TranslationRules.FieldOf(before.ObjectType))
        {
            TranslationRules.WriteManual(workspace, context, before.ObjectType, before.ObjectId, before.Field,
                new Dictionary<string, string?>(StringComparer.Ordinal) { [before.Language] = before.Text }, languages);
        }
        else
        {
            workspace.Put(workspace.Find<Translation>(before.Key)! with { Source = TranslationSource.Manual, Text = TextRules.Clean(before.Text)! });
        }
    }

    /// <summary>
    /// True when the import wrote a translation with the text it had: a workbook keeps one character for the end of a
    /// line, and the core takes out the characters no text keeps.
    /// </summary>
    private bool IsWrittenAgain(Translation before) =>
        workspace.Find<Translation>(before.Key) is { Source: TranslationSource.Auto } after && PresentationCommentRules.SameText(TextRules.Clean(before.Text), after.Text);

    /// <summary>True when a translation is not what it was before the import, its audit aside, or was not there.</summary>
    private bool IsChanged(Translation after) =>
        !texts.TryGetValue(after.Key, out var before) || before.Source != after.Source || before.Stale != after.Stale
        || !string.Equals(before.Text, after.Text, StringComparison.Ordinal);

    /// <summary>
    /// The key of the translation that one follows (<see cref="TranslationRules.BearsText"/>,
    /// <see cref="TranslationRules.FollowsLane(ProjectWorkspace, StepSheet)"/>): the one of the project for its root map,
    /// of the step for its detailed map, of the lane for the actor of a sheet; null for a text of its own.
    /// </summary>
    private RecordKey? FollowedBy(Translation follower)
    {
        switch (follower.ObjectType, follower.Field)
        {
            case (TranslationObject.Map, _) when workspace.Map(follower.ObjectId) is { } map:
                if (map.IsRoot)
                    return TranslationRules.BearsText(map, workspace.Project.Name) ? TranslationRules.KeyOf(TranslationObject.Project, workspace.ProjectId, follower.Language) : null;
                return map.ParentStepId is { } parent && workspace.Step(parent) is { } bearer && TranslationRules.BearsText(map, bearer.Label)
                    ? TranslationRules.KeyOf(TranslationObject.Step, parent, follower.Language)
                    : null;
            case (TranslationObject.Sheet, TranslationField.Actor) when workspace.Find<StepSheet>(StepSheet.KeyOf(follower.ObjectId)) is { } sheet:
                return workspace.Step(sheet.StepId) is { } step && TranslationRules.FollowsLane(workspace, sheet)
                    ? TranslationRules.KeyOf(TranslationObject.Lane, step.LaneId, follower.Language)
                    : null;
            default:
                return null;
        }
    }

    private static (TranslationObject Type, Guid Id, TranslationField Field) TextOf(Translation translation) =>
        (translation.ObjectType, translation.ObjectId, translation.Field);

    /// <summary>The text a row names, read as the core reads it: its field, or the field by default of its type when it names none; null when it names no text.</summary>
    public static (TranslationObject Type, Guid Id, TranslationField Field)? TextOf(TranslationRow row)
    {
        if (!Codes.TryParse<TranslationObject>(row.Type, out var type))
            return null;
        if (string.IsNullOrWhiteSpace(row.Field))
            return (type, row.Id, TranslationRules.FieldOf(type));
        return Codes.TryParse<TranslationField>(row.Field.Trim(), out var field) ? (type, row.Id, field) : null;
    }
}
