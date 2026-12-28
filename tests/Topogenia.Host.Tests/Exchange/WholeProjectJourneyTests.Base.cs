// WholeProjectJourneyTests.Base.cs
// What the journey of a whole project reads in the base (lot 13), for lack of a route that shows it: the names of its objects, its validated versions, its notes and its photos in their order, its marks « to check », the dates and the authors of its records.

using System.Globalization;
using Microsoft.EntityFrameworkCore;
using Microsoft.Extensions.DependencyInjection;
using Topogenia.Application.Milestones;
using Topogenia.Application.Ports;
using Topogenia.Domain.Model;
using Topogenia.Domain.Values;
using Topogenia.Domain.Workspace;
using Topogenia.Host.Tests.Infrastructure;
using Topogenia.Persistence.Schema;

namespace Topogenia.Host.Tests.Exchange;

public sealed partial class WholeProjectJourneyTests
{
    private static string Id(Guid id) => id.ToString("D");

    private static async Task<ProjectWorkspace> WorkspaceAsync(ApiHost host, Guid projectId)
    {
        await using var scope = host.Services.CreateAsyncScope();
        return (await scope.ServiceProvider.GetRequiredService<IWorkspaceStore>().LoadAsync(projectId, WorkspaceContent.All, Token))!;
    }

    /// <summary>The logins of the users of the installation, by identifier.</summary>
    private static async Task<Dictionary<Guid, string>> LoginsAsync(ApiHost host)
    {
        await using var context = host.Services.GetRequiredService<DatabaseEngine>().CreateContext();
        return await context.Set<AppUser>().ToDictionaryAsync(user => user.Id, user => user.Login.Replace('\\', '/'), Token);
    }

    /// <summary>
    /// The objects of a project by the names a person knows them by, in place of their identifiers: their French words,
    /// be they the original or its translation, so that an object keeps its name when a file brings it to one language.
    /// </summary>
    private static Dictionary<string, string> NamesOf(ProjectWorkspace workspace, Dictionary<Guid, string> logins)
    {
        var names = logins.ToDictionary(user => Id(user.Key), user => user.Value, StringComparer.Ordinal);
        names[Id(workspace.ProjectId)] = "the project";
        var french = workspace.All<Translation>().Where(row => row.Language == "fr").ToLookup(row => (row.ObjectId, row.Field), row => row.Text);
        string French(Guid id, TranslationField field, string original) => french[(id, field)].FirstOrDefault() ?? original;

        foreach (var step in workspace.All<Step>())
            names[Id(step.Id)] = French(step.Id, TranslationField.Label, step.Label);
        foreach (var map in workspace.All<ProcessMap>())
            names[Id(map.Id)] = map.ParentStepId is { } parent ? $"detail of {names[Id(parent)]}" : "root map";
        foreach (var lane in workspace.All<Lane>())
            names[Id(lane.Id)] = $"lane {French(lane.Id, TranslationField.Name, lane.Name)} of {names[Id(lane.MapId)]}";
        foreach (var pain in workspace.All<PainPoint>())
            names[Id(pain.Id)] = French(pain.Id, TranslationField.Description, pain.Description);
        foreach (var flow in workspace.All<Flow>())
            names[Id(flow.Id)] = $"{names[Id(flow.SourceStepId)]} > {names[Id(flow.TargetStepId)]}";
        foreach (var document in workspace.All<Document>())
            names[Id(document.Id)] = $"document {French(document.Id, TranslationField.Name, document.Name)} of {names[Id(document.StepId)]}";
        foreach (var sheet in workspace.All<StepSheet>())
            names[Id(sheet.Id)] = $"sheet of {names[Id(sheet.StepId)]}";
        foreach (var operation in workspace.All<SheetOperation>())
            names[Id(operation.Id)] = $"operation {operation.Position} of the {names[Id(operation.SheetId)]}";
        foreach (var version in workspace.All<StepSheetVersion>())
            names[Id(version.Id)] = $"{names[Id(version.SheetId)]} v{version.VersionNumber}";
        foreach (var tool in workspace.All<ProjectTool>())
            names[Id(tool.Id)] = $"tool {tool.Name}";
        foreach (var summary in workspace.All<MapSummary>())
            names[Id(summary.Id)] = $"summary of {names[Id(summary.MapId)]}";
        foreach (var note in workspace.All<MapNote>())
            names[Id(note.Id)] = $"note {French(note.Id, TranslationField.Text, note.Text)} on {names[Id(note.MapId ?? note.StepId ?? note.FlowId!.Value)]}";
        foreach (var photo in workspace.All<MapAttachment>())
            names[Id(photo.Id)] = $"photo {photo.Name} of {names[Id(photo.MapId)]}";
        return names;
    }

    /// <summary>The validated versions, their frozen text with its language, then the translations deposited for each.</summary>
    private static List<string> Versions(ProjectWorkspace workspace, Dictionary<string, string> names) =>
        Ordered(workspace.All<StepSheetVersion>().Select(version => $"{names[Id(version.Id)]}|{version.SourceLanguage}|{version.ContentJson}")
            .Concat(workspace.All<StepSheetVersionTranslation>().Select(row =>
                $"{names[Id(row.VersionId)]}|{row.Language}|{row.Field}|{row.OperationRank}|{row.Text}|{row.Source}|{row.Stale}")));

    /// <summary>The live notes, those of one anchor in the order a person gave them: their anchor, their text and its language, their ink, their place, their mark.</summary>
    private static List<string> Notes(ProjectWorkspace workspace, Dictionary<string, string> names) =>
        [.. workspace.All<MapNote>().Where(note => note.DeletedAt is null)
            .Select(note => (Anchor: names[Id(note.MapId ?? note.StepId ?? note.FlowId!.Value)], Note: note))
            .OrderBy(found => found.Anchor, StringComparer.Ordinal).ThenBy(found => found.Note.SortOrder)
            .Select(found => string.Create(CultureInfo.InvariantCulture,
                $"{found.Anchor}|{found.Note.Text}|{found.Note.SourceLanguage}|{found.Note.InkColor}|{found.Note.OffsetX}|{found.Note.OffsetY}|{found.Note.NeedsReview}"))];

    /// <summary>The live photos, those of one map in the order they were taken, the only one they have: their map, their header, and their bytes as the store gives them back.</summary>
    private static async Task<List<string>> PhotosAsync(ApiHost host, ProjectWorkspace workspace, Dictionary<string, string> names)
    {
        var photos = workspace.All<MapAttachment>().Where(photo => photo.DeletedAt is null).ToList();
        await using var scope = host.Services.CreateAsyncScope();
        var contents = await scope.ServiceProvider.GetRequiredService<IMilestoneContentStore>()
            .ReadAttachmentsAsync(workspace.ProjectId, [.. photos.Select(photo => photo.ContentSha256).Distinct(StringComparer.Ordinal)], Token);
        return [.. photos.OrderBy(photo => names[Id(photo.MapId)], StringComparer.Ordinal).ThenBy(photo => photo.CreatedAt).Select(photo => string.Create(CultureInfo.InvariantCulture,
            $"{names[Id(photo.MapId)]}|{photo.Name}|{photo.Kind}|{photo.MediaType}|{photo.WidthPx}x{photo.HeightPx}|{Convert.ToHexStringLower(contents[photo.ContentSha256])}"))];
    }

    /// <summary>The lanes, the steps and the flows marked « to check », which no route shows yet.</summary>
    private static List<string> Marks(ProjectWorkspace workspace, Dictionary<string, string> names) =>
        Ordered(workspace.All<Lane>().Where(lane => lane is { DeletedAt: null, NeedsReview: true }).Select(lane => names[Id(lane.Id)])
            .Concat(workspace.All<Step>().Where(step => step is { DeletedAt: null, NeedsReview: true }).Select(step => names[Id(step.Id)]))
            .Concat(workspace.All<Flow>().Where(flow => flow is { DeletedAt: null, NeedsReview: true }).Select(flow => names[Id(flow.Id)])));

    /// <summary>
    /// When each live record was written, changed or validated, and by whom, on two lists: a link may keep the one without
    /// the other. Not here: a comment of presentation and a voice, whose package carries neither (docs/format-topogenia.md,
    /// 4.1 and 4.3), and the translation of an actor that copies the one of its lane, which every opening gives again from
    /// the lane (same document, 4.4).
    /// </summary>
    private static (List<string> Dates, List<string> Authors) Stamps(ProjectWorkspace workspace, Dictionary<string, string> names)
    {
        var (dates, authors) = (new List<string>(), new List<string>());
        void Add(string name, string gesture, DateTime? at, Guid? by)
        {
            if (at is { } date)
                dates.Add(string.Create(CultureInfo.InvariantCulture, $"{name}|{gesture}|{date:O}"));
            if (by is { } author)
                authors.Add($"{name}|{gesture}|{names[Id(author)]}");
        }

        var removed = workspace.All<MapNote>().Where(note => note.DeletedAt is not null).Select(note => note.Id).ToHashSet();
        var translations = workspace.All<Translation>().Where(row => row.Field != TranslationField.Actor && !removed.Contains(row.ObjectId));
        var records = Enumerable.Empty<IRecord>().Append(workspace.Project).Concat(workspace.All<RuleSet>()).Concat(workspace.All<ProcessMap>()).Concat(workspace.All<Lane>()).Concat(workspace.All<Step>())
            .Concat(workspace.All<Flow>()).Concat(workspace.All<StepRaci>()).Concat(workspace.All<StepSheet>()).Concat(workspace.All<StepSheetVersion>())
            .Concat(workspace.All<Document>()).Concat(workspace.All<DocumentUse>()).Concat(workspace.All<PainPoint>()).Concat(workspace.All<PainPointStatusChange>())
            .Concat(workspace.All<ProjectTool>()).Concat(workspace.All<MapSummary>()).Concat(workspace.All<MapNote>()).Concat(workspace.All<MapAttachment>())
            .Concat(translations);
        foreach (var record in records.Where(record => record is not ISoftDeletable { DeletedAt: not null }))
        {
            var name = NameOf(record, names);
            if (record is ICreationAudited created)
                Add(name, "created", created.CreatedAt, created.CreatedBy);
            if (record is IVersionedRecord changed)
                Add(name, "changed", changed.UpdatedAt, changed.UpdatedBy);
            if (record is StepSheetVersion version)
                Add(name, "validated", version.ValidatedAt, version.ValidatedBy);
            if (record is PainPointStatusChange status)
                Add(name, "set", status.ChangedAt, status.ChangedBy);
            if (record is RuleSet rules)
                Add(name, "loaded", rules.LoadedAt, rules.LoadedBy);
        }
        return (Ordered(dates), Ordered(authors));
    }

    /// <summary>The milestones of a project, each with its note, the mark of its frozen content, its date and its author.</summary>
    private static async Task<List<string>> MilestonesAsync(ApiHost host, Guid projectId)
    {
        var logins = await LoginsAsync(host);
        return Ordered((await WorkspaceAsync(host, projectId)).All<Milestone>().Select(milestone => string.Create(CultureInfo.InvariantCulture,
            $"{milestone.Name}|{milestone.Note}|{milestone.Kind}|{milestone.ContentSha256}|{milestone.CreatedAt:O}|{logins[milestone.CreatedBy]}")));
    }

    private static string NameOf(IRecord record, Dictionary<string, string> names) => record switch
    {
        Project project => names[Id(project.Id)],
        RuleSet => "the rules",
        ProcessMap map => names[Id(map.Id)],
        Lane lane => names[Id(lane.Id)],
        Step step => names[Id(step.Id)],
        Flow flow => names[Id(flow.Id)],
        StepRaci raci => $"{raci.Role} of the {names[Id(raci.LaneId)]} on {names[Id(raci.StepId)]}",
        StepSheet sheet => names[Id(sheet.Id)],
        StepSheetVersion version => names[Id(version.Id)],
        Document document => names[Id(document.Id)],
        DocumentUse use => $"use by {names[Id(use.StepId)]} of the {names[Id(use.DocumentId)]}",
        PainPoint pain => names[Id(pain.Id)],
        PainPointStatusChange status => $"{status.StatusAfter} of {names[Id(status.PainPointId)]}",
        ProjectTool tool => names[Id(tool.Id)],
        MapSummary summary => names[Id(summary.Id)],
        MapNote note => names[Id(note.Id)],
        MapAttachment photo => names[Id(photo.Id)],
        Translation row => $"{row.Field} in {row.Language} of {names[Id(row.ObjectId)]}",
        _ => throw new InvalidOperationException($"No name for {record.GetType().Name}."),
    };
}
