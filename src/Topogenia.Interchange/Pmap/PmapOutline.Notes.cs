// PmapOutline.Notes.cs
// What a copy of a project carries of the additions of the 1.7 (3.6, lot 13 cadrage 5.2): the notes of each anchor with their translations, the translations of the texts of the 3.6, those of a sheet as its viewer reads them, and the names of tools the sheets written cite.

using System.Collections.ObjectModel;
using System.Globalization;
using Topogenia.Domain.Model;
using Topogenia.Domain.Sheets;
using Topogenia.Domain.Structure;
using Topogenia.Domain.Translations;
using Topogenia.Domain.Values;

namespace Topogenia.Interchange.Pmap;

public static partial class PmapOutline
{
    private static readonly ReadOnlyDictionary<string, string> None = ReadOnlyDictionary<string, string>.Empty;

    /// <summary>
    /// A text of a language and its translations, turned towards the language of a file when the file is of another
    /// language and the text has a translation into it. A translation may be half longer than an original (cadrage
    /// 2.3): one beyond <paramref name="max"/>, the bound of the original it would become, would have the whole file
    /// refused at its opening. The text then stays, and that translation is not written, a file never carrying a
    /// translation into its own language.
    /// </summary>
    internal static (string Text, IReadOnlyDictionary<string, string> Translations) Turned(string text, string origin, IReadOnlyDictionary<string, string> translations, string file, int max)
    {
        if (!LocalizedText.TakesTranslationIn(file, origin) || !translations.TryGetValue(file, out var inFile))
            return (text, translations);
        var turned = translations.Where(pair => pair.Key != file).ToDictionary(pair => pair.Key, pair => pair.Value, StringComparer.Ordinal);
        if (LeavesOut(origin, translations, file, max))
            return (text, turned);
        turned[origin] = text;
        return (inFile, turned);
    }

    /// <summary>Whether the translation of a text into the language of the file is too long to take its place, so not in the file at all (<see cref="Turned(string, string, IReadOnlyDictionary{string, string}, string, int)"/>).</summary>
    private static bool LeavesOut(string origin, IReadOnlyDictionary<string, string> translations, string file, int max) =>
        LocalizedText.TakesTranslationIn(file, origin) && translations.TryGetValue(file, out var inFile) && inFile.Length > max;

    /// <summary>The bound of a text of a document that is opened again, the one of an original; none for what is only shown or printed (<see cref="PmapOutlineOptions.Reopened"/>).</summary>
    private static int BoundOf(TranslationObject type, TranslationField field, bool reopened) => reopened ? TranslationRules.OriginalMaxLength(type, field) : int.MaxValue;

    /// <summary>
    /// The translations of a sheet as its viewer reads them, by field and rank, then by language.
    /// <paramref name="written"/>: the file writes them beside the texts; otherwise they only turn a text.
    /// <paramref name="reopened"/>: the file is opened again, each text within its bound.
    /// </summary>
    private sealed class SheetTexts(bool written, bool reopened)
    {
        private readonly Dictionary<(TranslationField Field, int Rank), Dictionary<string, string>> texts = [];

        public static SheetTexts Empty { get; } = new(false, true);

        /// <summary>The language of the content the viewer sees: the one of the draft, or the one of the validated version.</summary>
        private string? contentLanguage;

        /// <summary>The translations kept that bear the witness « to review », which the file does not carry.</summary>
        public int Stale { get; private set; }

        /// <summary>The translations into the language of the file too long to be in it; the names of tools have theirs under the project.</summary>
        public int TooLong { get; private set; }

        /// <summary>
        /// Keeps the translations into a language of the texts of the sheet. Those of its tools serve to turn them alone:
        /// the file writes the names of tools of the project once each (<see cref="Reading.ToolNames"/>), and their witness
        /// counts there, once.
        /// </summary>
        public void Add(string language, SheetTranslations translations)
        {
            contentLanguage = translations.ContentLanguage;
            foreach (var (key, translation) in translations.Texts)
            {
                if (!texts.TryGetValue(key, out var byLanguage))
                    texts[key] = byLanguage = new Dictionary<string, string>(StringComparer.Ordinal);
                byLanguage[language] = translation.Text;
                if (translation.Stale && key.Field is not (TranslationField.Tools or TranslationField.Tool))
                    Stale++;
            }
        }

        /// <summary>
        /// A text of the sheet, or the text of the line of a rank, and its translations as a file of the language
        /// <paramref name="file"/> carries them (<see cref="Turned"/>): a content seen in another language gives
        /// its place to its translation into the language of the file and becomes a translation itself.
        /// </summary>
        public (string? Text, IReadOnlyDictionary<string, string> Translations) InFile(TranslationField field, string? text, string file,
            int rank = StepSheetVersionTranslation.NoOperation)
        {
            if (text is null || !texts.TryGetValue((field, rank), out var found))
                return (text, None);
            var type = field is TranslationField.Text or TranslationField.Tool ? TranslationObject.Operation : TranslationObject.Sheet;
            if (contentLanguage is null)
                return (text, written ? found : None);
            var max = BoundOf(type, field, reopened);
            if (field is not (TranslationField.Tools or TranslationField.Tool) && LeavesOut(contentLanguage, found, file, max))
                TooLong++;
            var (turned, translations) = Turned(text, contentLanguage, found, file, max);
            return (turned, written ? translations : None);
        }
    }

    private sealed partial class Reading
    {
        /// <summary>The translations of the workspace by text, read once when an addition is asked.</summary>
        private ILookup<(TranslationObject Type, Guid Id, TranslationField Field), Translation>? byText;

        /// <summary>The languages a text of a sheet is translated into, live or deposited for a version, read once.</summary>
        private List<string>? sheetLanguages;

        /// <summary>The tools the sheets written cite, as their viewer reads them.</summary>
        private readonly HashSet<string> citedTools = new(ProjectTools.Comparer);

        /// <summary>
        /// The translations of a text of the 3.6 out of its language of origin, by language; none when the copy does not
        /// carry the additions. The witness « to review » of a translation is not written: the format carries a text by
        /// language, neither its source nor its witness (cadrage 5.2).
        /// </summary>
        private IReadOnlyDictionary<string, string> Added(TranslationObject type, Guid id, TranslationField field, string origin)
        {
            if (!options.WithAdditions)
                return None;
            var found = Known(type, id, field, origin);
            StaleAdded += found.Count(translation => translation.Stale);
            return ByLanguage(found);
        }

        /// <summary>The translations of a text out of its language of origin, whether the copy carries them or not.</summary>
        private List<Translation> Known(TranslationObject type, Guid id, TranslationField field, string origin)
        {
            byText ??= workspace.All<Translation>().ToLookup(translation => (translation.ObjectType, translation.ObjectId, translation.Field));
            return [.. byText[(type, id, field)].Where(translation => LocalizedText.TakesTranslationIn(origin, translation.Language))];
        }

        private static IReadOnlyDictionary<string, string> ByLanguage(List<Translation> found) =>
            found.Count == 0 ? None : found.ToDictionary(translation => translation.Language, translation => translation.Text, StringComparer.Ordinal);

        /// <summary>The translations of the 3.6 written that bear the witness « to review »: the file carries the text alone (cadrage 5.2, additif point 8).</summary>
        public int StaleAdded { get; private set; }

        /// <summary>The translations of the six types of the 3.5 written that bear the witness « to review ».</summary>
        public int StaleCore { get; private set; }

        /// <summary>The translations into the language of the file too long to take the place of their text, which the file does not carry.</summary>
        public int TooLong { get; private set; }

        /// <summary>A text turned towards the language of the file (`Turned`), a translation left out for its length counted.</summary>
        private (string Text, IReadOnlyDictionary<string, string> Translations) Turned(TranslationObject type, TranslationField field, string text, string origin,
            IReadOnlyDictionary<string, string> translations)
        {
            var max = BoundOf(type, field, options.Reopened);
            if (LeavesOut(origin, translations, FileLanguage, max))
                TooLong++;
            return PmapOutline.Turned(text, origin, translations, FileLanguage, max);
        }

        /// <summary>
        /// A text of the 3.6 and its translations as the file carries them. A file has one language, the one of its
        /// project, and an opening reads every text in it: a text whose language of origin is another one (a note, a
        /// document or a pain point of a detail inserted from a file of another language) would be read as a text of the
        /// language of the file, and its translation into that language ignored. So its translation into the language of
        /// the file takes its place, and the text becomes the translation into its own language: no text is lost, each
        /// keeps its language. Without a translation into the language of the file, the text stays. A copy that does not
        /// carry the additions (the ones given to the assistant) says its language too: its text is turned the same, and
        /// nothing is written beside it.
        /// </summary>
        private (string Text, IReadOnlyDictionary<string, string> Translations) InFile(TranslationObject type, Guid id, TranslationField field, string text, string origin)
        {
            if (options.WithAdditions)
                return Turned(type, field, text, origin, Added(type, id, field, origin));
            return (LocalizedText.TakesTranslationIn(FileLanguage, origin) ? Turned(type, field, text, origin, ByLanguage(Known(type, id, field, origin))).Text : text, None);
        }

        /// <summary>The same for a text that may be absent: none, and no translation, without the text.</summary>
        private (string? Text, IReadOnlyDictionary<string, string> Translations) InFileOrNone(TranslationObject type, Guid id, TranslationField field, string? text, string origin)
        {
            if (text is null)
                return (null, None);
            var (turned, translations) = InFile(type, id, field, text, origin);
            return (turned, translations);
        }

        /// <summary>The live notes of an anchor in their order (`ProjectWorkspace.InNoteOrder`), which the file keeps as their rank.</summary>
        private IReadOnlyList<PmapNote> NotesOf(NoteAnchor anchor) => !options.WithAdditions ? [] :
            [.. NoteAnchors.NotesOf(workspace, anchor).Select(note =>
            {
                var (text, translations) = InFile(TranslationObject.Note, note.Id, TranslationField.Text, note.Text, note.SourceLanguage);
                return new PmapNote(text, note.InkColor is { } color ? Codes.Of(color) : null, note.NeedsReview, note.OffsetX, note.OffsetY, translations);
            })];

        /// <summary>
        /// The translations of the sheet of a step as its viewer reads them (`SheetVisibility.TranslationsFor`): the live ones
        /// of the draft for the one who sees it, those of the latest validated version for the others, out of the language
        /// of the content seen (the one of the version, not of the sheet, for a reader); never one of a draft he does not see.
        /// Without the additions, those into the language of the file alone, for a content seen in another language: the
        /// file says one language, and nothing is written beside a text.
        /// </summary>
        private SheetTexts TextsOf(Step step, SheetViewer viewer)
        {
            if (!options.WithAdditions)
                return InFileOnly(step, viewer);
            sheetLanguages ??= [.. workspace.All<Translation>().Where(translation => translation.ObjectType is TranslationObject.Sheet or TranslationObject.Operation)
                .Select(translation => translation.Language).Concat(workspace.All<StepSheetVersionTranslation>().Select(deposit => deposit.Language))
                .Distinct(StringComparer.Ordinal).Order(StringComparer.Ordinal)];
            if (sheetLanguages.Count == 0)
                return SheetTexts.Empty;
            var texts = new SheetTexts(written: true, options.Reopened);
            foreach (var language in sheetLanguages)
            {
                if (Visible(viewer).TranslationsOf(step.Id, language) is { Texts.Count: > 0 } translations)
                    texts.Add(language, translations);
            }
            StaleAdded += texts.Stale;
            return texts;
        }

        /// <summary>What turns the sheet of a step towards the language of the file in a copy without the additions; nothing for the step whose sheet is asked as written.</summary>
        private SheetTexts InFileOnly(Step step, SheetViewer viewer)
        {
            var file = FileLanguage;
            if (step.Id == options.AsWritten || Visible(viewer).LanguageOf(step.Id) is not { } seen || !LocalizedText.TakesTranslationIn(file, seen))
                return SheetTexts.Empty;
            var texts = new SheetTexts(written: false, options.Reopened);
            if (Visible(viewer).TranslationsOf(step.Id, file) is { } translations)
                texts.Add(file, translations);
            return texts;
        }

        /// <summary>The sheets as each kind of viewer sees them, indexed once for the whole reading: no scan of the sheets by step nor by language.</summary>
        private readonly Dictionary<SheetViewer, VisibleSheets> visible = [];

        private VisibleSheets Visible(SheetViewer viewer) =>
            visible.TryGetValue(viewer, out var found) ? found : visible[viewer] = VisibleSheets.Of(workspace, viewer);

        /// <summary>The identifier of the operation of a line of a draft, as the file writes it; none for a frozen line or without the additions.</summary>
        private string? OperationId(ProcedureTask task) =>
            options.WithAdditions && task.Id is { } id && id != Guid.Empty ? id.ToString("D", CultureInfo.InvariantCulture) : null;

        /// <summary>
        /// Keeps the tools a sheet cites as the file writes it: the segments of its tools and the tool of each line, turned
        /// towards the language of the file, in which the project names its tools (a version validated before a change of
        /// the language of origin cites their former names).
        /// </summary>
        private void Cite(string? tools, IEnumerable<string?> toolsOfLines)
        {
            if (!options.WithAdditions)
                return;
            foreach (var tool in ProjectTools.NamesIn(tools, toolsOfLines))
                citedTools.Add(tool);
        }

        /// <summary>
        /// The names of tools of the project that a sheet written cites and that have a translation, in the ordinal order
        /// of their names: a name cited only by a draft its viewer does not see is never written. Read once the maps are.
        /// </summary>
        private IReadOnlyList<PmapToolName> ToolNames()
        {
            if (!options.WithAdditions || citedTools.Count == 0)
                return [];
            var origin = workspace.Project.SourceLanguage;
            return [.. workspace.All<ProjectTool>().Where(tool => citedTools.Contains(tool.Name)).OrderBy(tool => tool.Name, StringComparer.Ordinal)
                .Select(tool => new PmapToolName(tool.Name, Added(TranslationObject.Tool, tool.Id, TranslationField.Name, origin)))
                .Where(tool => tool.Translations.Count > 0)];
        }
    }
}
