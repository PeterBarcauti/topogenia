// ReplayedToolsTests.cs
// The names of tools at the undo and at the redo of an operation that wrote a sheet: left to the sheets that cite them since, brought back once, their translations never lost nor written over.

using Topogenia.Application.Authorization;
using Topogenia.Application.Commands;
using Topogenia.Application.OperationLog;
using Topogenia.Application.Ports;
using Topogenia.Application.Sheets;
using Topogenia.Application.Tests.Steps;
using Topogenia.Application.Tests.Support;
using Topogenia.Domain.Model;
using Topogenia.Domain.Sheets;
using Topogenia.Domain.Steps;
using Topogenia.Domain.Values;
using Topogenia.Domain.Workspace;

namespace Topogenia.Application.Tests.OperationLog;

public sealed class ReplayedToolsTests
{
    private const string Tool = "Balance";

    private static CancellationToken Token => TestContext.Current.CancellationToken;

    private static SheetInput Citing(string? tools) =>
        new(new Dictionary<string, SheetFieldValue?> { [SheetContentReader.PurposeKey] = new("Peser", null), [SheetContentReader.ToolsKey] = new(tools, null) }, null, null);

    /// <summary>What an insertion or a proposal does in one logged operation: a step, its sheet that cites a tool, the translation of the tool.</summary>
    [RequiresRole(MemberRole.Facilitator)]
    private sealed class AddWeighingProbe(Guid mapId, Guid laneId) : ProjectCommand<StepResult>(AccessTarget.Map(mapId))
    {
        public override WorkspaceContent Content => WorkspaceContent.All;

        public override string? LogKind => OperationKinds.InsertFile;

        public override Guid? MapOf(ProjectWorkspace workspace) => Target.Id;

        public override StepResult Execute(ProjectWorkspace workspace, OperationContext context)
        {
            var created = StepOperations.Create(workspace, context, new CreateStepRequest(Target.Id, laneId, 5, "Peser"));
            SheetWorkflow.Save(workspace, context, created.Id, Citing(Tool));
            var tool = ProjectTools.Find(workspace, Tool)!;
            workspace.Put(new Translation(TranslationObject.Tool, tool.Id, TranslationField.Name, "en", "Scale", TranslationSource.Auto, context.Now, context.ActorId));
            return created;
        }
    }

    /// <summary>A step of its own without a sheet, then the operation that brings the tool.</summary>
    private static async Task<(TestProject Project, Guid Other)> BroughtAsync()
    {
        var project = new TestProject();
        var other = project.Step(0);
        await project.Runner.RunAsync(new AddWeighingProbe(project.RootMapId, project.LaneId), Token);
        Assert.Equal(["Balance: en Scale"], Tools(project));
        return (project, other);
    }

    private static Task SaveAsync(TestProject project, Guid step, string? tools) => project.Runner.RunAsync(new SaveSheetCommand(step, Citing(tools)), Token);

    /// <summary>A translation of the tool present, as a person writes it.</summary>
    private static void Say(TestProject project, string language, string text) =>
        project.Database.Add(new Translation(TranslationObject.Tool, project.Database.All<ProjectTool>().Single(tool => tool.Name == Tool).Id, TranslationField.Name,
            language, text, TranslationSource.Manual, TestProject.Now, project.Facilitator.Id));

    /// <summary>Each tool with its translations; none is left without its tool.</summary>
    private static List<string> Tools(TestProject project)
    {
        var tools = project.Database.All<ProjectTool>().ToList();
        var texts = project.Database.All<Translation>().Where(text => text.ObjectType == TranslationObject.Tool).OrderBy(text => text.Language, StringComparer.Ordinal).ToList();
        Assert.All(texts, text => Assert.Contains(tools, tool => tool.Id == text.ObjectId));
        return [.. tools.Select(tool => $"{tool.Name}: {string.Join(", ", texts.Where(text => text.ObjectId == tool.Id).Select(text => $"{text.Language} {text.Text}"))}")];
    }

    [Fact]
    public async Task A_tool_cited_since_stays_at_the_undo_and_the_redo_does_not_write_over_its_translation()
    {
        var (project, other) = await BroughtAsync();
        await SaveAsync(project, other, Tool);
        await project.UndoAsync();
        Assert.Equal(["Balance: en Scale"], Tools(project));

        Say(project, "en", "Weighing scale");
        await project.RedoAsync();

        Assert.Equal(["Balance: en Weighing scale"], Tools(project));
    }

    [Fact]
    public async Task A_name_written_again_since_keeps_its_own_translations_and_takes_those_it_lacks()
    {
        var (project, other) = await BroughtAsync();
        Say(project, "ja", "はかり");
        await project.UndoAsync();
        Assert.Empty(Tools(project));
        await SaveAsync(project, other, "balance");
        project.Database.Add(new Translation(TranslationObject.Tool, project.Database.All<ProjectTool>().Single().Id, TranslationField.Name, "en", "Weighing scale",
            TranslationSource.Manual, TestProject.Now, project.Facilitator.Id));

        await project.RedoAsync();

        Assert.Equal(["balance: en Weighing scale, ja はかり"], Tools(project));
    }

    /// <summary>The other sheet cited the tool, then no longer does: the tool the undo had left follows the sheets at the redo and at the next undo.</summary>
    [Fact]
    public async Task A_tool_nothing_cites_any_more_goes_with_the_undo_even_when_the_operation_had_found_it_there()
    {
        var (project, other) = await BroughtAsync();
        await SaveAsync(project, other, Tool);
        await project.UndoAsync();
        await project.RedoAsync();
        await SaveAsync(project, other, null);
        Assert.Equal(["Balance: en Scale"], Tools(project));

        await project.UndoAsync();
        Assert.Empty(Tools(project));
        await project.RedoAsync();
        Assert.Equal(["Balance: en Scale"], Tools(project));
    }
}
