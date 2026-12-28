// SampleProject.Contents.cs
// The translations of the contents of the sample, what the 3.6 made translatable beside its maps (lot 13, ADR 161): the description, the sheets, their operations, a validated version, the names of tools, the documents and the pain points; asked by the shipped samples only (ADR 145 revised).

using Topogenia.Domain.Model;
using Topogenia.Domain.Sheets;
using Topogenia.Domain.Values;

namespace Topogenia.Interchange.Tests.Support;

public sealed partial class SampleProject
{
    /// <summary>
    /// The sample whose contents are translated into its second language as its maps are, opt-in: only a package 2.6 holds
    /// these translations, and the tests of the formats before it use the sample without them. Each record gives its own
    /// texts, so that no original is written twice and a text added to the sample is translated with the others; its
    /// translation is the one of the dictionaries. What hangs on E004, the step Bruno is assigned to, was typed by him, the
    /// description and the names of tools by the facilitator, the rest is automatic. The step in the trash has its texts
    /// translated too: the milestone of the samples freezes a state where it still lives (<see cref="SampleMilestone"/>).
    /// </summary>
    public SampleProject WithContentsTranslated()
    {
        var frenchOf = french.ToDictionary(written.Of, text => text, StringComparer.Ordinal);
        string Translated(string original) => Other(frenchOf[original]);
        void Add(TranslationObject type, Guid id, TranslationField field, string? original, Guid? author)
        {
            if (original is not null)
                records.Add(new Translation(type, id, field, second.Language, Translated(original), author is null ? TranslationSource.Auto : TranslationSource.Manual, At(90), author));
        }
        Guid? AuthorOn(Guid? step) => step == Steps["E004"] ? Bruno : null;

        Add(TranslationObject.Project, Project, TranslationField.Description, records.OfType<Project>().Single().Description, Alice);
        // The lane and the flow that went to the trash with E015, live in the milestone.
        Add(TranslationObject.Lane, Lanes["C07"], TranslationField.Name, records.OfType<Lane>().Single(lane => lane.Id == Lanes["C07"]).Name, null);
        var archive = records.OfType<Flow>().Single(flow => flow.TargetStepId == Steps["E015"]);
        Add(TranslationObject.Flow, archive.Id, TranslationField.Label, archive.Label, null);
        foreach (var sheet in records.OfType<StepSheet>().ToList())
        {
            var author = AuthorOn(sheet.StepId);
            Add(TranslationObject.Sheet, sheet.Id, TranslationField.Actor, sheet.Actor, author);
            Add(TranslationObject.Sheet, sheet.Id, TranslationField.Purpose, sheet.Purpose, author);
            Add(TranslationObject.Sheet, sheet.Id, TranslationField.FreeText, sheet.FreeText, author);
            var operations = records.OfType<SheetOperation>().Where(operation => operation.SheetId == sheet.Id).ToList();
            foreach (var operation in operations)
                Add(TranslationObject.Operation, operation.Id, TranslationField.Text, operation.Text, author);
            foreach (var name in ProjectTools.NamesIn(sheet.Tools, operations.Select(operation => operation.Tool)))
                Tool(sheet, name);
        }
        foreach (var tool in records.OfType<ProjectTool>().ToList())
            Add(TranslationObject.Tool, tool.Id, TranslationField.Name, tool.Name, Alice);
        foreach (var document in records.OfType<Document>().ToList())
            Add(TranslationObject.Document, document.Id, TranslationField.Name, document.Name, AuthorOn(document.StepId));
        foreach (var point in records.OfType<PainPoint>().ToList())
        {
            Add(TranslationObject.PainPoint, point.Id, TranslationField.Description, point.Description, AuthorOn(point.StepId));
            Add(TranslationObject.PainPoint, point.Id, TranslationField.Action, point.Action, AuthorOn(point.StepId));
        }
        Deposited(Translated);
        return this;
    }

    /// <summary>The name of a tool a sheet cites, one for the project however many sheets cite it, written with the first of them.</summary>
    private void Tool(StepSheet sheet, string name)
    {
        if (!records.OfType<ProjectTool>().Any(tool => ProjectTools.Comparer.Equals(tool.Name, name)))
            records.Add(new ProjectTool(Id(), Project, name, sheet.CreatedAt, sheet.CreatedBy, null, null, 1));
    }

    /// <summary>
    /// What a reader reads of the second version of E004, whose draft was rewritten since it was validated: its purpose
    /// and its operation have no live translation any more, so the ones deposited for the version give them to him. Every
    /// other version reads as its draft, whose translations serve both.
    /// </summary>
    private void Deposited(Func<string, string> translated)
    {
        var sheet = records.OfType<StepSheet>().Single(candidate => candidate.StepId == Steps["E004"]);
        var version = records.OfType<StepSheetVersion>().Single(candidate => candidate.SheetId == sheet.Id && candidate.VersionNumber == 2);
        var frozen = SheetJson.Thaw(version.ContentJson).Content;
        void Add(TranslationField field, int rank, string original) =>
            records.Add(new StepSheetVersionTranslation(version.Id, field, rank, second.Language, translated(original), TranslationSource.Manual, Stale: false));
        Add(TranslationField.Purpose, StepSheetVersionTranslation.NoOperation, frozen.Purpose!);
        Add(TranslationField.Text, 0, frozen.Procedure.Single().Text);
    }
}
