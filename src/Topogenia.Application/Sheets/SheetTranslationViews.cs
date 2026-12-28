// SheetTranslationViews.cs
// The translations of what a viewer reads of a sheet, of its documents, of its pain points and of the tools it cites (3.6, lot 13, cadrage 2.6, Q6), by the visibility rules of the core.

using System.Collections.ObjectModel;
using Topogenia.Domain.Model;
using Topogenia.Domain.Sheets;
using Topogenia.Domain.Translations;
using Topogenia.Domain.Values;
using Topogenia.Domain.Workspace;

namespace Topogenia.Application.Sheets;

/// <summary>A translation shown: its text, whether a machine wrote it, and, for whoever sees the draft, whether its original changed since (« to review »).</summary>
public sealed record TextTranslationView(string Text, bool Automatic, bool Stale);

/// <summary>The translations of one line of the procedure read, in its order: what is done, and the name of its tool; null where the line shows in the language of the sheet.</summary>
public sealed record ProcedureTranslationView(TextTranslationView? Text, TextTranslationView? Tool);

/// <summary>
/// The sheet read in one language: a text left null shows in the language of the sheet, with its marker, never empty. The
/// tools are one text, each name replaced by its translation; the procedure has as many lines as the one read.
/// </summary>
public sealed record SheetTranslationView(TextTranslationView? Actor, TextTranslationView? Purpose, TextTranslationView? Tools, TextTranslationView? FreeText,
    IReadOnlyList<ProcedureTranslationView> Procedure);

/// <summary>A name of tool of the project that the sheet read cites: its identifier and its version, to translate it, and its translations by language.</summary>
public sealed record SheetToolView(Guid Id, string Name, int Version, IReadOnlyDictionary<string, TextTranslationView> Translations);

/// <summary>The translations of a pain point by language: of its description, of its action.</summary>
public sealed record PainPointTranslationView(IReadOnlyDictionary<string, TextTranslationView> Description, IReadOnlyDictionary<string, TextTranslationView> Action);

/// <summary>Projects the translations a viewer may read, never one of a draft he does not see.</summary>
public static class SheetTranslationProjection
{
    /// <summary>The sheet of a step in each language it has a text in, for its viewer.</summary>
    public static IReadOnlyDictionary<string, SheetTranslationView> Of(ProjectWorkspace workspace, Guid stepId, SheetViewer viewer, VisibleSheet visible) =>
        ByLanguage(workspace, visible, language => SheetVisibility.TranslationsFor(workspace, stepId, viewer, language));

    /// <summary>The same for the read-only sheet of the remainder of a dissolution, whose step is deleted.</summary>
    public static IReadOnlyDictionary<string, SheetTranslationView> OfRemainder(ProjectWorkspace workspace, Dissolution dissolution, SheetViewer viewer,
        VisibleSheet visible) =>
        ByLanguage(workspace, visible, language => SheetVisibility.TranslationsForRemainder(workspace, dissolution, viewer, language));

    /// <summary>The tools of the project the content read cites, in the order it cites them, each once.</summary>
    public static IReadOnlyList<SheetToolView> ToolsOf(ProjectWorkspace workspace, SheetContent content)
    {
        ArgumentNullException.ThrowIfNull(content);
        return [.. ProjectTools.NamesIn(content.Tools, content.Procedure.Select(line => line.Tool)).Select(name => ProjectTools.Find(workspace, name))
            .OfType<ProjectTool>().DistinctBy(tool => tool.Id)
            .Select(tool => new SheetToolView(tool.Id, tool.Name, tool.Version, TextsOf(workspace, TranslationObject.Tool, tool.Id, TranslationField.Name)))];
    }

    /// <summary>The translations of the names of these documents, by identifier; a document without translation is not named.</summary>
    public static IReadOnlyDictionary<Guid, IReadOnlyDictionary<string, TextTranslationView>> DocumentsOf(ProjectWorkspace workspace, IEnumerable<Guid> documents) =>
        documents.Distinct().Select(id => (Id: id, Texts: TextsOf(workspace, TranslationObject.Document, id, TranslationField.Name)))
            .Where(found => found.Texts.Count > 0).ToDictionary(found => found.Id, found => found.Texts);

    /// <summary>The translations of these pain points, by identifier; one without translation is not named.</summary>
    public static IReadOnlyDictionary<Guid, PainPointTranslationView> PainPointsOf(ProjectWorkspace workspace, IEnumerable<PainPoint> points) =>
        points.DistinctBy(point => point.Id).Select(point => (point.Id, Texts: new PainPointTranslationView(
                TextsOf(workspace, TranslationObject.PainPoint, point.Id, TranslationField.Description),
                point.Action is null ? ReadOnlyDictionary<string, TextTranslationView>.Empty : TextsOf(workspace, TranslationObject.PainPoint, point.Id, TranslationField.Action))))
            .Where(found => found.Texts.Description.Count + found.Texts.Action.Count > 0).ToDictionary(found => found.Id, found => found.Texts);

    /// <summary>The live translations of a text that every member reads, by language.</summary>
    private static IReadOnlyDictionary<string, TextTranslationView> TextsOf(ProjectWorkspace workspace, TranslationObject type, Guid id, TranslationField field) =>
        TranslationRules.Of(workspace, type, id, field)
            .ToDictionary(pair => pair.Key, pair => new TextTranslationView(pair.Value.Text, pair.Value.Source == TranslationSource.Auto, pair.Value.Stale), StringComparer.Ordinal);

    /// <summary>One view for each language the reader has a translation in: the languages of the project are few, each is tried by the rule of the core.</summary>
    private static Dictionary<string, SheetTranslationView> ByLanguage(ProjectWorkspace workspace, VisibleSheet visible, Func<string, SheetTranslations?> read)
    {
        ArgumentNullException.ThrowIfNull(workspace);
        ArgumentNullException.ThrowIfNull(visible);
        var languages = LanguagesOf(workspace);
        return languages.Select(read).OfType<SheetTranslations>().Where(found => found.Texts.Count > 0)
            .ToDictionary(found => found.Language, found => ViewOf(found, visible), StringComparer.Ordinal);
    }

    private static List<string> LanguagesOf(ProjectWorkspace workspace) =>
        [.. workspace.All<Translation>().Select(translation => translation.Language)
            .Concat(workspace.All<StepSheetVersionTranslation>().Select(deposit => deposit.Language)).Distinct(StringComparer.Ordinal).Order(StringComparer.Ordinal)];

    private static SheetTranslationView ViewOf(SheetTranslations found, VisibleSheet visible)
    {
        // The witness « to review » says that a draft moved: only whoever sees the draft reads it.
        TextTranslationView? Text(TranslationField field, int rank = StepSheetVersionTranslation.NoOperation) =>
            found.Of(field, rank) is { } text ? new(text.Text, text.Source == TranslationSource.Auto, text.Stale && visible.IsDraft) : null;
        return new(Text(TranslationField.Actor), Text(TranslationField.Purpose), Text(TranslationField.Tools), Text(TranslationField.FreeText),
            [.. Enumerable.Range(0, visible.Content.Procedure.Count).Select(rank => new ProcedureTranslationView(Text(TranslationField.Text, rank), Text(TranslationField.Tool, rank)))]);
    }
}
