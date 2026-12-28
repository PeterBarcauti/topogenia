// ReplayedActorsTests.cs
// The actor of a sheet that is the name of its lane at the undo and at the redo of an operation: it takes the translations the lane has then, those written since included.

using Topogenia.Application.Lanes;
using Topogenia.Application.Layout;
using Topogenia.Application.Sheets;
using Topogenia.Application.Tests.Steps;
using Topogenia.Application.Tests.Support;
using Topogenia.Domain.Lanes;
using Topogenia.Domain.Layout;
using Topogenia.Domain.Model;
using Topogenia.Domain.Sheets;
using Topogenia.Domain.Structure;
using Topogenia.Domain.Values;

namespace Topogenia.Application.Tests.OperationLog;

public sealed class ReplayedActorsTests
{
    /// <summary>The name of the second lane, which the sheet names as its actor.</summary>
    private const string Named = "Acteur 2";

    private static CancellationToken Token => TestContext.Current.CancellationToken;

    private static Task SaveAsync(TestProject project, Guid step, string actor) => project.Runner.RunAsync(new SaveSheetCommand(step,
        new SheetInput(new Dictionary<string, SheetFieldValue?> { [SheetContentReader.ActorKey] = new(actor, null) }, null, null)), Token);

    private static Task MoveAsync(TestProject project, Guid step, Guid lane) =>
        project.Runner.RunAsync(new MoveStepsCommand(new GroupMoveRequest(project.RootMapId, [new StepPlacement(step, lane, 0)])), Token);

    /// <summary>The lane translated into English beside the operation log, as the list of the texts to translate writes it while no actor follows.</summary>
    private static void Say(TestProject project, Guid lane, string text) =>
        project.Database.Add(new Translation(TranslationObject.Lane, lane, TranslationField.Name, "en", text, TranslationSource.Manual, TestProject.Now, project.Facilitator.Id));

    /// <summary>The translations of the actor of the only sheet.</summary>
    private static string Actor(TestProject project) => string.Join(" | ", project.Database.All<Translation>()
        .Where(text => text.ObjectType == TranslationObject.Sheet && text.Field == TranslationField.Actor)
        .Select(text => $"{text.Language} {text.Text}{(text.Stale ? " stale" : string.Empty)}"));

    /// <summary>A step of the first lane whose sheet names the second lane.</summary>
    private static async Task<(TestProject Project, Guid Step, Guid Lane)> ApartAsync()
    {
        var project = new TestProject();
        var (step, lane) = (project.Step(0), project.SecondLane());
        await SaveAsync(project, step, Named);
        return (project, step, lane);
    }

    [Fact]
    public async Task A_lane_translated_after_the_undo_translates_the_actor_the_redo_brings_back_into_it()
    {
        var (project, step, lane) = await ApartAsync();
        await MoveAsync(project, step, lane);
        await project.UndoAsync();
        Say(project, lane, "Manager");

        await project.RedoAsync();
        Assert.Equal("en Manager", Actor(project));

        await project.UndoAsync();
        Assert.Equal(string.Empty, Actor(project));
    }

    [Fact]
    public async Task A_lane_translated_again_after_the_undo_gives_the_redo_its_new_translation_and_not_the_former()
    {
        var (project, step, lane) = await ApartAsync();
        Say(project, lane, "Manager");
        await MoveAsync(project, step, lane);
        Assert.Equal("en Manager", Actor(project));
        await project.UndoAsync();
        Assert.Equal(string.Empty, Actor(project));
        Say(project, lane, "Line manager");

        await project.RedoAsync();

        Assert.Equal("en Line manager", Actor(project));
    }

    /// <summary>One person, one Ctrl+Z: the sheet written while the lane had another name follows it once its name is back.</summary>
    [Fact]
    public async Task A_lane_that_takes_its_name_back_translates_the_actor_written_since_and_the_redo_leaves_it_as_it_was()
    {
        var project = new TestProject();
        var lane = project.SecondLane();
        var step = project.Step(0, laneId: lane);
        Say(project, lane, "Manager");
        await project.Runner.RunAsync(new UpdateLaneCommand(new UpdateLaneRequest(lane) { Name = new FieldChange<string?>("Achats") }), Token);
        await SaveAsync(project, step, Named);
        Assert.Equal(string.Empty, Actor(project));

        await project.UndoAsync();
        Assert.Equal("en Manager", Actor(project));

        await project.RedoAsync();
        Assert.Equal(string.Empty, Actor(project));
    }
}
