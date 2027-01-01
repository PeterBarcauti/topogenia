// PmapFiles.cs
// Adapter of the port of the .pmap format: the reader of a file and of a collection, the outline, the writer and the build of the interchange (ADR 054, ADR 114).

using System.Collections.ObjectModel;
using Topogenia.Application.Ports;
using Topogenia.Domain.Documents;
using Topogenia.Domain.Errors;
using Topogenia.Domain.Model;
using Topogenia.Domain.Maps;
using Topogenia.Domain.Projects;
using Topogenia.Domain.Proposals;
using Topogenia.Domain.Sheets;
using Topogenia.Domain.Steps;
using Topogenia.Domain.Values;
using Topogenia.Domain.Workspace;
using Topogenia.Interchange.Files;

namespace Topogenia.Interchange.Pmap;

/// <summary><see cref="IPmapFormat"/> on <see cref="PmapReader"/>, <see cref="PmapCollectionReader"/>, <see cref="PmapOutline"/>, <see cref="PmapWriter"/> and <see cref="PmapBuild"/>.</summary>
public sealed class PmapFiles : IPmapFormat
{
    /// <summary>A file with a fault is FICHIER_INVALIDE, with the number of its faults and each fault (A-1.2-19).</summary>
    public IPmapDocument Read(string content, LanguageSettings languages, string raciLetters) =>
        Read(new PmapReadSettings(languages, raciLetters), content);

    public IPmapDocument ReadProposal(string content, LanguageSettings languages, string raciLetters) =>
        Read(new PmapReadSettings(languages, raciLetters, Proposal: true), content);

    public PmapInsertionFile ReadInsertion(string content, LanguageSettings languages, string raciLetters)
    {
        var held = Read(new PmapReadSettings(languages, raciLetters) { DropUnknownLanguages = true }, content);
        var document = held.Document;
        return new PmapInsertionFile(held, document.Project.Language, document.Project.Translations, document.Depth, document.DroppedLanguages)
        {
            LanguageDeclared = document.Project.LanguageDeclared,
        };
    }

    /// <summary>
    /// A fault of the envelope is FICHIER_INVALIDE as a file with a fault; each process keeps its document or its faults
    /// (ADR 114), read with the settings of <see cref="Read(string, LanguageSettings, string)"/>.
    /// </summary>
    public PmapCollection ReadCollection(string content, LanguageSettings languages, string raciLetters)
    {
        var read = PmapCollectionReader.Read(content, new PmapReadSettings(languages, raciLetters));
        if (read.Name is null)
            throw Invalid(read.Errors);
        return new PmapCollection(read.Name, read.Description, [.. read.Processes.Select(process => new PmapCollectionItem(
            process.Index, process.Content, process.Read.Document is { } document ? new Held(document) : null, process.Read.Errors)
        {
            Name = process.Name,
            Language = process.Read.Document?.Project.Language,
            Description = process.Read.Document?.Project.Description,
        })]);
    }

    public PmapDetailBuild Detail(OperationContext context, ProjectWorkspace workspace, IPmapDocument document, Guid stepId, LanguageSettings languages, bool withSheets,
        bool matchLanes = false)
    {
        var read = Of(document);
        var built = PmapBuild.Detail(context, workspace, withSheets ? read : read with { Map = WithoutSheets(read.Map) }, stepId, languages, matchLanes);
        var counts = built.Counts;
        return new PmapDetailBuild(built.MapId, new Application.Ports.PmapCounts(counts.Maps, counts.Lanes, counts.Steps, counts.Flows, counts.Sheets))
        {
            Comments = built.Comments,
            FlowComments = built.FlowComments,
        };
    }

    public IReadOnlyList<Application.Ports.PmapLaneMatch> LaneMatches(ProjectWorkspace workspace, IPmapDocument document, Guid stepId)
    {
        ArgumentNullException.ThrowIfNull(workspace);
        var read = Of(document);
        var step = workspace.LiveStep(stepId);
        var language = Application.Exchange.PmapInsertionRules.TextLanguage(workspace, step.MapId, read.Project.Language, read.Project.LanguageDeclared);
        return [.. PmapLaneMatch.Of(workspace, step, read.Map, language)
            .Select(fate => new Application.Ports.PmapLaneMatch(fate.Read.Name, fate.Source?.Id, fate.Source?.Name, fate.NeedsReview))];
    }

    /// <summary>A map and every map below it without the sheet blocks of their steps (their documents and uses with them).</summary>
    private static PmapMap WithoutSheets(PmapMap map) => map with
    {
        Steps = [.. map.Steps.Select(step => step with { Sheet = null, SubMap = step.SubMap is { } sub ? WithoutSheets(sub) : null })],
    };

    private static Held Read(PmapReadSettings settings, string content)
    {
        var read = PmapReader.Read(content, settings);
        if (read.Document is null)
            throw Invalid(read.Errors);
        return new Held(read.Document);
    }

    private static DomainException Invalid(IReadOnlyList<FileError> errors) =>
        new(ErrorCodes.InvalidFile, RefusalKind.Invalid, new Dictionary<string, object?>
        {
            ["count"] = errors.Count,
            [FileError.DetailsKey] = errors,
        });

    public PmapOutlineResult Outline(ProjectWorkspace workspace, Func<Step, SheetViewer>? viewerOf, PmapExtras? extras)
    {
        // A whole copy carries the rule set whole; the same copy given to the assistant (without extras) carries no rule.
        var outlined = PmapOutline.Of(workspace, new PmapOutlineOptions(viewerOf is not null, viewerOf)
        {
            Extras = extras, Rules = extras is null ? PmapRuleMode.None : PmapRuleMode.Whole, WithAdditions = extras is not null,
        });
        return Result(outlined);
    }

    public PmapOutlineResult OutlineMap(ProjectWorkspace workspace, Guid mapId, Func<Step, SheetViewer> viewerOf, Guid? asWritten)
    {
        var outlined = PmapOutline.OfMap(workspace, mapId, new PmapOutlineOptions(true, viewerOf, DepthMax: 1, WithRoutes: false) { AsWritten = asWritten });
        return Result(outlined);
    }

    public PmapOutlineResult OutlineView(ProjectWorkspace workspace, Guid mapId, Func<Step, SheetViewer> viewerOf)
    {
        var outlined = PmapOutline.OfMap(workspace, mapId, new PmapOutlineOptions(true, viewerOf, DepthMax: 1)
        {
            WithLocations = false, WithPainPointStates = true, Rules = PmapRuleMode.SheetsOnly, WithAdditions = true, Reopened = false,
        });
        return Result(outlined);
    }

    public PmapOutlineResult OutlinePrint(ProjectWorkspace workspace, Guid mapId, Func<Step, SheetViewer> viewerOf)
    {
        var outlined = PmapOutline.OfMap(workspace, mapId, new PmapOutlineOptions(true, viewerOf)
        {
            WithLocations = false, WithPainPointStates = true, Rules = PmapRuleMode.Cited, WithAdditions = true, Reopened = false,
        });
        return Result(outlined);
    }

    public PmapOutlineResult OutlineBranch(ProjectWorkspace workspace, Guid mapId, Func<Step, SheetViewer> viewerOf, PmapExtras? extras, bool reopened = true)
    {
        var outlined = PmapOutline.OfMap(workspace, mapId, new PmapOutlineOptions(true, viewerOf)
        {
            Extras = extras, Rules = PmapRuleMode.Cited, WithAdditions = true, Reopened = reopened,
        });
        return Result(outlined);
    }

    public PmapOutlineResult OutlineTree(ProjectWorkspace workspace, Guid mapId)
    {
        var outlined = PmapOutline.OfMap(workspace, mapId, new PmapOutlineOptions(false, null, ProjectWorkspace.MaxDepth + 1, WithRoutes: false));
        return Result(outlined);
    }

    public DesiredMap Desired(IPmapDocument document)
    {
        var read = Of(document);
        var project = read.Project;
        return Desired(read.Map) with
        {
            ProjectTranslations = project.Translations,
            ProjectDescription = project.Description,
            ProjectDescriptionTranslations = project.DescriptionTranslations,
            // The reader refuses a name given twice, whatever its case (1.7).
            ToolTranslations = project.ToolTranslations.ToDictionary(tool => tool.Name, tool => tool.Translations, ProjectTools.Comparer),
        };
    }

    public IReadOnlyDictionary<string, IReadOnlyDictionary<string, string>> Roles(IPmapDocument document) =>
        StepsOf(Of(document).Map).Where(step => step.Raci.Count > 0)
            .ToDictionary(step => step.Id, IReadOnlyDictionary<string, string> (step) => step.Raci, StringComparer.Ordinal);

    /// <summary>The steps of a map and of every map below it.</summary>
    private static IEnumerable<PmapStep> StepsOf(PmapMap map) => map.Steps.Concat(map.Steps.Where(step => step.SubMap is not null).SelectMany(step => StepsOf(step.SubMap!)));

    public IPmapDocument Carry(IPmapDocument proposal, ProjectWorkspace origin, Guid mapId, Func<Step, SheetViewer> viewerOf, PmapExtras extras)
    {
        // The sheets of the map of origin are read with the status of each pain point (1.5): every pain point keeps its status
        // in the new project, open or dealt with, as a whole copy opened keeps it (ADR 105, ADR 116 point 10; audit of the
        // copy 64, P2-05); the proposal adds none of its own. The comments of presentation follow the steps and the flows kept,
        // as in place (3.6). The sheets carried keep their numbers, and the rule set of the project of origin goes whole (1.6, P1-5).
        // The structure is read in the words the assistant read, the sheets and the notes in the language of the project
        // opened, which the proposal says (ADR 163, point 3).
        var proposed = Of(proposal);
        var read = PmapOutline.OfMap(origin, mapId, new PmapOutlineOptions(true, viewerOf, ProjectWorkspace.MaxDepth + 1)
        {
            Extras = extras, Rules = PmapRuleMode.Whole, WithAdditions = true, StructureAsWritten = true, Language = proposed.Project.Language,
        });
        return new Held(PmapCarry.Of(proposed, read.Document) with { Rules = read.Document.Rules });
    }

    /// <summary>A map of the document and, through its steps, its sub-maps and their sheets (ADR 082), each map placed on its own.</summary>
    private static DesiredMap Desired(PmapMap map)
    {
        var placed = map.Steps.All(step => step.Column is not null)
            ? null
            : AutomaticColumns.Place([.. map.Steps.Select(step => new PlacementStep(step.Id, step.Lane, step.Row))],
                [.. map.Flows.Select(flow => new PlacementFlow(flow.Source, flow.Target))]);
        return new DesiredMap(
            [.. map.Lanes.Select(lane => new DesiredLane(lane.Id, lane.Name, Codes.Parse<LaneType>(lane.Type, "type"))
            {
                Translations = lane.Translations, Headcount = lane.Headcount, NeedsReview = lane.NeedsReview,
            })],
            [.. map.Steps.Select(step => new DesiredStep(step.Id, step.Lane, step.Label, Codes.Parse<StepType>(step.Type, "type"),
                step.Column ?? placed![step.Id], step.Row, Codes.Parse<AutomationStatus>(step.Automation, "automation"))
            {
                Translations = step.Translations,
                SubMap = step.SubMap is { } sub ? Desired(sub) : null,
                Sheet = step.Sheet is { IsEmpty: false } sheet ? Sheet(sheet) : null,
                // The entries of the value stream the proposal gives (ADR 085), checked by the rules of the domain when applied.
                Volume = step.Volume is { } volume ? IncomingVolume.Parse(volume.Quantity, volume.Period) : null,
                // The value class the proposal gives (1.4, F-103), read on a step with content only.
                ValueClass = step.ValueClass is { } value ? Codes.Parse<ValueClass>(value, StepOperations.ValueClassField) : null,
                NeedsReview = step.NeedsReview,
                Notes = Notes(step.Notes),
            })],
            [.. map.Flows.Select(flow => new DesiredFlow(flow.Source, flow.Target, flow.Label)
            {
                Translations = flow.Translations, Share = flow.Share, NeedsReview = flow.NeedsReview, Notes = Notes(flow.Notes),
            })])
        {
            // The summary of the map (1.4, plan 3.1, lot R): its translations follow a proposal, its sentence stays the person's.
            Summary = map.Summary?.Text,
            SummaryTranslations = map.Summary?.Translations ?? ReadOnlyDictionary<string, string>.Empty,
            Notes = Notes(map.Notes),
        };
    }

    /// <summary>The notes of an anchor (1.7), in the order of the file: a proposal adds them, a translation reads their translations.</summary>
    private static List<DesiredNote> Notes(IReadOnlyList<PmapNote> notes) =>
        [.. notes.Select(note => new DesiredNote(note.Text, note.InkColor, note.NeedsReview, note.OffsetX, note.OffsetY) { Translations = note.Translations })];

    /// <summary>
    /// The sheet block of a step as the domain writes it, the same fields as the opening of a file (`PmapBuild.Sheets`), each
    /// text with its translations and each line with the identifier the file gives it (1.7).
    /// </summary>
    private static DesiredSheet Sheet(PmapSheet sheet) => new(
        new SheetInput(new Dictionary<string, SheetFieldValue?>
        {
            [SheetContentReader.ActorKey] = new(sheet.Actor, null),
            [SheetContentReader.PurposeKey] = new(sheet.Purpose, null),
            [SheetContentReader.ToolsKey] = new(sheet.Tools, null),
            [SheetContentReader.FrequencyKey] = new(sheet.Frequency, null),
            [SheetContentReader.DurationKey] = new(null, sheet.DurationMinutes),
            [SheetContentReader.DurationMinKey] = new(null, sheet.DurationMinMinutes),
            [SheetContentReader.DurationMaxKey] = new(null, sheet.DurationMaxMinutes),
            [SheetContentReader.LeadTimeKey] = new(sheet.LeadTime?.Unit, sheet.LeadTime?.Value),
        }, [.. sheet.Procedure.Select(task => (ProcedureLine?)new ProcedureLine(task.Text, task.Tool, task.Nature, task.Id))], sheet.FreeText),
        [.. sheet.Outputs.Select(output => new DesiredDocument(output.Id,
            new DocumentInput(Codes.Of(DocumentDirection.Output), output.Name, output.Location, null, output.ShareConfirmed) { Medium = output.Medium })
        {
            Translations = output.Translations,
        })],
        [.. sheet.Inputs.Select(entry => new DesiredDocument(null,
            new DocumentInput(Codes.Of(DocumentDirection.Input), entry.Name, entry.Location, entry.WaitHours, entry.ShareConfirmed) { Medium = entry.Medium })
        {
            Translations = entry.Translations,
        })],
        [.. sheet.Uses.Select(use => new DesiredUse(use.Document, use.Input) { PainPointTranslations = use.PainPointTranslations, ActionTranslations = use.ActionTranslations })])
    {
        ActorTranslations = sheet.ActorTranslations,
        PurposeTranslations = sheet.PurposeTranslations,
        FreeTextTranslations = sheet.FreeTextTranslations,
        ProcedureTranslations = [.. sheet.Procedure.Select(task => task.Translations)],
    };

    public PmapCompatible Compatible(IPmapDocument document)
    {
        var typed = Of(document);
        var counts = PmapAdditions.Count(typed);
        return new PmapCompatible(new Held(PmapAdditions.Without(typed)), new PmapAdditionsLeft(counts.Notes, counts.Marks, counts.Translations));
    }

    public PmapOutlineResult Model(ProjectWorkspace workspace, PmapExtras? extras)
    {
        // A duplication carries no sheet (AR-10) and the rule set whole, its load kept; its notes with their translations,
        // its marks « to check » and the translations of the description of its project go with it (3.6, lot 13, task 13.20),
        // and the own names of its sub-maps, which a file has no place for.
        var outlined = PmapOutline.Of(workspace, new PmapOutlineOptions(false, null, ProjectWorkspace.MaxDepth + 1)
        {
            Extras = extras, Rules = PmapRuleMode.Whole, WithAdditions = true, WithMapNames = true,
        });
        return Result(outlined);
    }

    public string Write(IPmapDocument document, string generatedBy, DateTime generatedAt) => PmapWriter.Write(Of(document), generatedBy, generatedAt);

    public PmapProjectBuild Build(OperationContext context, IPmapDocument document, string code, string name, ProjectCreationInputs inputs)
    {
        var built = PmapBuild.Run(context, Of(document), code, name, inputs);
        var counts = built.Counts;
        return new PmapProjectBuild(built.Project, built.RootMapId, built.Changes, counts.Maps, counts.Lanes, counts.Steps, counts.Flows, counts.Sheets)
        {
            Comments = built.Comments,
            FlowComments = built.FlowComments,
        };
    }

    public string FileName(Project project, DateTime exportedAt)
    {
        ArgumentNullException.ThrowIfNull(project);
        return ExportFileName.Of(project.Code, project.Name, exportedAt, PmapFormat.Extension);
    }

    private static PmapOutlineResult Result(PmapOutlined outlined) => new(new Held(outlined.Document), outlined.DepthCut)
    {
        StaleMarks = outlined.StaleMarks, StaleMarksOfAdditions = outlined.StaleMarksOfAdditions, TranslationsTooLong = outlined.TranslationsTooLong,
    };

    private static PmapDocument Of(IPmapDocument document) =>
        document is Held held ? held.Document : throw new ArgumentException("The document was not made by this format.", nameof(document));

    /// <summary>A document of this format, seen by the application through its project only.</summary>
    private sealed class Held(PmapDocument document) : IPmapDocument
    {
        public PmapDocument Document { get; } = document;

        public string? ProjectCode => Document.Project.Code;

        public string ProjectName => Document.Project.Name;

        public IReadOnlyList<string> Uncertainties => Document.Uncertainties;

        public int RemoteLocations => Document.RemoteLocations;

        /// <summary>The rules of the rule set the file carries (1.6): an insertion says how many it does not take.</summary>
        public int RuleCount => Document.Rules?.Count ?? 0;

        public IReadOnlyList<SharedToolName> SharedTools(string file, string project) => PmapBuild.SharedTools(Document, file, project);

        public Application.Ports.PmapCounts Counts => Count(Document.Map, new Application.Ports.PmapCounts(0, 0, 0, 0, 0));

        private static Application.Ports.PmapCounts Count(PmapMap map, Application.Ports.PmapCounts counts)
        {
            var here = counts with
            {
                Maps = counts.Maps + 1, Lanes = counts.Lanes + map.Lanes.Count, Steps = counts.Steps + map.Steps.Count, Flows = counts.Flows + map.Flows.Count,
                Sheets = counts.Sheets + map.Steps.Count(step => step.Sheet is { IsEmpty: false }),
            };
            return map.Steps.Where(step => step.SubMap is not null).Aggregate(here, (sum, step) => Count(step.SubMap!, sum));
        }
    }
}
