// SnapshotCommandsTests.cs
// The photos of the indicators through the runners of the application (Makigami M8): taken by a facilitator, read with the indicators of now, deleted; read by the role alone too (3.6, ADR 155).

using Topogenia.Application.Sheets;
using Topogenia.Application.Snapshots;
using Topogenia.Application.Tests.Support;
using Topogenia.Domain.Model;
using Topogenia.Domain.Sheets;
using Topogenia.Domain.Values;

namespace Topogenia.Application.Tests.Snapshots;

public sealed class SnapshotCommandsTests
{
    [Fact]
    public async Task A_photo_is_taken_read_with_the_indicators_of_now_and_deleted()
    {
        var project = new TestProject();
        project.Step(0);
        project.Step(1);

        await project.Runner.RunAsync(new TakeSnapshotCommand(project.ProjectId, "Atelier"), CancellationToken.None);
        var view = await project.Queries.RunAsync(new SnapshotsQuery(project.ProjectId), CancellationToken.None);

        var photo = Assert.Single(view.Photos);
        Assert.Equal(("Atelier", SnapshotOrigin.Photo), (photo.Label, photo.Origin));
        Assert.Equal(view.Current, photo.Indicators);
        // Each photo carries its comparison with now (P3e): twelve indicators, none moved since it was taken.
        Assert.Equal(12, photo.Changes.Count);
        Assert.All(photo.Changes, change => Assert.True(change.Gain is null or 0d));
        Assert.Null(view.Baseline);
        Assert.Null(view.Comparison);

        await project.Runner.RunAsync(new DeleteSnapshotCommand(project.ProjectId, photo.Id), CancellationToken.None);
        Assert.Empty((await project.Queries.RunAsync(new SnapshotsQuery(project.ProjectId), CancellationToken.None)).Photos);
    }

    /// <summary>P3e: each photo carries its comparison with now, made by the core, which moves with the project after it.</summary>
    [Fact]
    public async Task Each_photo_is_compared_with_now_by_the_core_once_the_indicators_moved()
    {
        var project = new TestProject();
        var step = project.Step(0);
        await project.Runner.RunAsync(new TakeSnapshotCommand(project.ProjectId, "Avant"), CancellationToken.None);
        project.Database.Add(new PainPoint(project.NextId(), project.ProjectId, step, project.Project.Code + "-I001", "Ressaisie", "fr", 3m,
            PainPointStatus.Reported, TestProject.Now, project.Project.CreatedBy, null, null, 1));

        var view = await project.Queries.RunAsync(new SnapshotsQuery(project.ProjectId), CancellationToken.None);

        var opened = Assert.Single(view.Photos).Changes.Single(change => change.Indicator == "open_pain_points");
        Assert.Equal((0d, 1d, 1d, (bool?)false), (opened.Before, opened.After, opened.Gain, opened.Better));
    }

    private static SheetInput Sheet(string purpose, decimal minutes) => new(new Dictionary<string, SheetFieldValue?>
    {
        [SheetContentReader.PurposeKey] = new(purpose, null),
        [SheetContentReader.DurationKey] = new(null, minutes),
    }, null, null);

    /// <summary>
    /// ADR 155, point 7: a facilitator, who reads the drafts as a person and as a role, and a reader, who reads the validated
    /// versions both ways, read by the role alone the same indicators as by the person, now and in the comparison of each
    /// photo; the draft keeps them apart from each other, so the readings by role are no constant.
    /// </summary>
    [Fact]
    public async Task A_facilitator_and_a_reader_read_the_same_indicators_by_role_as_by_person()
    {
        var project = new TestProject();
        var step = project.Step(0);
        var token = TestContext.Current.CancellationToken;
        await project.Runner.RunAsync(new SaveSheetCommand(step, Sheet("Payer", 10)), token);
        await project.Runner.RunAsync(new ValidateSheetCommand(step), token);
        await project.Runner.RunAsync(new TakeSnapshotCommand(project.ProjectId, "Avant"), token);
        await project.Runner.RunAsync(new SaveSheetCommand(step, Sheet("Payer en ligne", 30)), token);

        var facilitator = await project.ActingAs(project.Facilitator).Queries.RunAsync(new SnapshotsQuery(project.ProjectId), token);
        var reader = await project.ActingAs(project.Reader).Queries.RunAsync(new SnapshotsQuery(project.ProjectId), token);

        foreach (var view in new[] { facilitator, reader })
        {
            Assert.Equal(view.Current, view.CurrentByRole);
            var photo = Assert.Single(view.Photos);
            Assert.Equal(12, photo.ChangesByRole.Count);
            Assert.Equal(photo.Changes, photo.ChangesByRole);
        }
        Assert.NotEqual(facilitator.CurrentByRole, reader.CurrentByRole);
        Assert.NotEqual(Assert.Single(facilitator.Photos).ChangesByRole, Assert.Single(reader.Photos).ChangesByRole);
    }
}
