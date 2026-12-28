// PmapBuild.Sheets.cs
// The sheet blocks of a document written as drafts, with their documents, their uses and the numbers of the rules they cite, by the rules of the API (AR-93), in the language of the file.

using Topogenia.Domain.Documents;
using Topogenia.Domain.Model;
using Topogenia.Domain.Sheets;
using Topogenia.Domain.Translations;
using Topogenia.Domain.Values;

namespace Topogenia.Interchange.Pmap;

public static partial class PmapBuild
{
    private sealed partial class Builder
    {
        /// <summary>
        /// The sheets, once every map is built: each block becomes the draft of its step (`SheetWorkflow.Save`, never a
        /// validated version), the numbers of the rules it cites with it (1.6, known or not to the rule set), its outputs and external inputs are added (`DocumentEdits.Add`), then the uses of the outputs
        /// of other steps of the same map are ticked (`DocumentUses.Use`), their pain points raised on the producing step
        /// and given the status of the file (`PainPointRules.ChangeStatus`).
        /// </summary>
        public void Sheets()
        {
            var outputs = new Dictionary<string, Guid>(StringComparer.Ordinal);
            // The translations of the 3.6 wait for the language of the file to be the one of their objects (InFileLanguage).
            var translations = new List<Action>();
            // A sheet kept of which the proposal left nothing (its only output moved, its only use let go) is not one of those opened.
            var withSheet = built.Where(item => item.Step.Sheet is { IsEmpty: false }).ToList();
            foreach (var (step, id, path) in withSheet)
            {
                var sheet = step.Sheet!;
                var place = $"{path}.sheet";
                var input = new SheetInput(new Dictionary<string, SheetFieldValue?>
                {
                    [SheetContentReader.ActorKey] = new(sheet.Actor, null),
                    [SheetContentReader.PurposeKey] = new(sheet.Purpose, null),
                    [SheetContentReader.ToolsKey] = new(sheet.Tools, null),
                    [SheetContentReader.FrequencyKey] = new(sheet.Frequency, null),
                    [SheetContentReader.DurationKey] = new(null, sheet.DurationMinutes),
                    [SheetContentReader.DurationMinKey] = new(null, sheet.DurationMinMinutes),
                    [SheetContentReader.DurationMaxKey] = new(null, sheet.DurationMaxMinutes),
                    [SheetContentReader.LeadTimeKey] = new(sheet.LeadTime?.Unit, sheet.LeadTime?.Value),
                }, [.. sheet.Procedure.Select(task => (ProcedureLine?)new ProcedureLine(task.Text, task.Tool, task.Nature))], sheet.FreeText)
                {
                    Rules = sheet.Rules,
                };
                Rule(place, () => SheetWorkflow.Save(workspace, context, id, input));
                SheetCount++;
                Cite(sheet);
                translations.Add(() => TranslateSheet(id, sheet, place));
                foreach (var (output, index) in sheet.Outputs.Select((output, index) => (output, index)))
                {
                    var documentId = Rule($"{place}.outputs[{index}]", () => DocumentEdits.Add(workspace, context, id,
                        new DocumentInput(Codes.Of(DocumentDirection.Output), output.Name, output.Location, null, output.ShareConfirmed) { Medium = output.Medium }));
                    if (output.Id is not null)
                        outputs[output.Id] = documentId;
                    var at = $"{place}.outputs[{index}].translations";
                    translations.Add(() => Translate(at, TranslationObject.Document, documentId, TranslationField.Name, output.Translations));
                }
                foreach (var (entry, index) in sheet.Inputs.Select((entry, index) => (entry, index)))
                {
                    var documentId = Rule($"{place}.inputs[{index}]", () => DocumentEdits.Add(workspace, context, id,
                        new DocumentInput(Codes.Of(DocumentDirection.Input), entry.Name, entry.Location, entry.WaitHours, entry.ShareConfirmed) { Medium = entry.Medium }));
                    var at = $"{place}.inputs[{index}].translations";
                    translations.Add(() => Translate(at, TranslationObject.Document, documentId, TranslationField.Name, entry.Translations));
                }
            }
            foreach (var (step, id, path) in withSheet)
            {
                foreach (var (use, index) in step.Sheet!.Uses.Select((use, index) => (use, index)))
                {
                    var at = $"{path}.sheet.uses[{index}]";
                    if (Rule(at, () => Use(id, outputs[use.Document], use)).PainPointId is { } painPointId)
                        translations.Add(() => TranslatePainPoint(painPointId, use, at));
                }
            }
            InFileLanguage();
            foreach (var write in translations)
                write();
        }

        /// <summary>
        /// A use ticked by the rule of the API, then its pain point given the status of the file when it is not the one of
        /// its creation (ADR 116 point 10), open or dealt with, by the rule of the core: its history starts at the opening.
        /// </summary>
        private DocumentUseResult Use(Guid stepId, Guid documentId, PmapUse use)
        {
            var result = DocumentUses.Use(workspace, context, stepId, documentId, use.Input);
            if (result.PainPointId is { } painPointId && use.Status != PainPointRules.ProducedStatus)
                PainPointRules.ChangeStatus(workspace, context, stepId, painPointId, use.Status);
            return result;
        }

        /// <summary>
        /// The sheets, documents and pain points of the steps built, in the language of the file: the rules of the core write
        /// the language of the project, which is that of the file when the file opens a project, but not when it is inserted
        /// into a project of another language (3.3, F-208; audit of the copy 64, P1-04). Their texts are those of the file.
        /// An actor that is the name of its lane follows it from then on (lot 13, cadrage 2.5): saved in the language of the
        /// project, its sheet took no translation of the lane into that language; what the file gives it comes after.
        /// </summary>
        private void InFileLanguage()
        {
            if (string.Equals(language, workspace.TextLanguage, StringComparison.Ordinal))
                return;
            var steps = built.Select(item => item.Id).ToHashSet();
            foreach (var sheet in workspace.All<StepSheet>().Where(sheet => steps.Contains(sheet.StepId) && sheet.SourceLanguage != language).ToList())
                workspace.Put(sheet with { SourceLanguage = language });
            foreach (var document in workspace.All<Document>().Where(document => steps.Contains(document.StepId) && document.SourceLanguage != language).ToList())
                workspace.Put(document with { SourceLanguage = language });
            foreach (var pain in workspace.All<PainPoint>().Where(pain => pain.StepId is { } step && steps.Contains(step) && pain.SourceLanguage != language).ToList())
                workspace.Put(pain with { SourceLanguage = language });
            foreach (var (_, id, _) in built.Where(item => item.Step.Sheet is not null))
                TranslationRules.FollowLane(workspace, context, id);
        }
    }
}
