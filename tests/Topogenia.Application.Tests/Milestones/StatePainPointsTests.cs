// StatePainPointsTests.cs
// The pain points of each side of a comparison (3.6, ADR 155): the action plan of the root map and the detached pain points, no identifier, the order of the number of the code, open as the map shows it, the label of a step in its own language.

using System.Text.Json;
using Topogenia.Application.Milestones;
using Topogenia.Application.Ports;
using Topogenia.Application.Tests.Support;
using Topogenia.Domain.Maps;
using Topogenia.Domain.Model;
using Topogenia.Domain.Values;
using static Topogenia.Application.Tests.Documents.ActionPlanFixture;

namespace Topogenia.Application.Tests.Milestones;

public sealed class StatePainPointsTests
{
    private static readonly PainPointStatus[] Statuses = Enum.GetValues<PainPointStatus>();

    /// <summary>The current state compared with itself, as <paramref name="user"/>: what a side carries without any milestone.</summary>
    private static Task<StateComparisonView> CompareAsync(TestProject project, CurrentUser user)
    {
        var ports = new MilestonePorts(new FrozenContentsDouble(), new InMemoryMilestoneContentStore(project.Database), project.Voices, project.Clock, AppSettings.Default);
        return project.ActingAs(user).Queries.RunAsync(new CompareStatesQuery(ports, project.ProjectId, "current", "current", "false"), Token);
    }

    /// <summary>A pain point of <paramref name="code"/> on a step, or detached without one, with its description, language and plan.</summary>
    private static Guid Point(TestProject project, Guid? stepId, string code, string description, string language = "fr",
        PainPointStatus status = PainPointStatus.Reported)
    {
        var id = project.NextId();
        project.Database.Add(new PainPoint(id, project.ProjectId, stepId, code, description, language, 2.5m, status, TestProject.Now,
            project.Facilitator.Id, null, null, 1) { Action = $"Action {code}", Owner = "Service paie", DueDate = new DateOnly(2026, 12, 15) });
        return id;
    }

    private static void Relabel(TestProject project, Guid stepId, string label, string language) =>
        project.Database.Add(project.Database.Get<Step>(Step.KeyOf(stepId)) with { Label = label, SourceLanguage = language });

    /// <summary>
    /// A side carries the action plan of its root map, detailed maps included, and the pain points detached from their step;
    /// never the pain point of a step in the trash nor of a map in the trash. The same lines for every role.
    /// </summary>
    [Fact]
    public async Task A_side_lists_the_action_plan_of_its_root_map_and_its_detached_pain_points()
    {
        var project = new TestProject();
        var (first, second) = (project.Step(0), project.Step(1));
        var (subMap, subLane) = project.SubMap(second);
        var detailed = project.Step(0, laneId: subLane, mapId: subMap);
        var trashed = project.Step(2);
        Raise(project, first, second, "PRJ-I001", 4m);
        Alone(project, detailed, "PRJ-I002");
        Alone(project, null, "PRJ-I003", 1m, PainPointStatus.InProgress);
        Alone(project, trashed, "PRJ-I004");
        DeleteStep(project, trashed);

        foreach (var user in new[] { project.Facilitator, project.Contributor, project.Reader })
        {
            var view = await CompareAsync(project, user);
            Assert.Equal(["PRJ-I001", "PRJ-I002", "PRJ-I003"], view.BeforePainPoints.Select(line => line.Code));
            Assert.Equal(["PRJ-E001", "PRJ-E001", null], view.BeforePainPoints.Select(line => line.Step?.Code));
            Assert.Equal(["Étape 0", "Étape 0", null], view.BeforePainPoints.Select(line => line.Step?.Label));
            Assert.Equal(JsonSerializer.Serialize(view.BeforePainPoints), JsonSerializer.Serialize(view.AfterPainPoints));
            Assert.Null(view.Indicators);
        }
    }

    /// <summary>No member name of a line ends with « Id » and no value is an identifier (ADR 121, point 8): a state thawed again gets new ones.</summary>
    [Fact]
    public async Task A_line_carries_no_identifier()
    {
        var project = new TestProject();
        var (first, second) = (project.Step(0), project.Step(1));
        Raise(project, first, second, "PRJ-I001", 4m);
        Point(project, null, "PRJ-I002", "Relance oubliée", status: PainPointStatus.Scored);
        var view = await CompareAsync(project, project.Reader);
        Assert.Equal(2, view.AfterPainPoints.Count);

        foreach (var lines in new object[] { view.BeforePainPoints, view.AfterPainPoints })
        {
            using var written = JsonDocument.Parse(JsonSerializer.Serialize(lines));
            Assert.All(Walk(written.RootElement), node =>
            {
                Assert.False(node.Name.EndsWith("Id", StringComparison.OrdinalIgnoreCase), node.Name);
                Assert.False(node.Value.ValueKind == JsonValueKind.String && Guid.TryParse(node.Value.GetString(), out _), $"{node.Name}: {node.Value}");
            });
        }
    }

    /// <summary>Every member of a written tree, with its name (empty for an item of a list).</summary>
    private static IEnumerable<(string Name, JsonElement Value)> Walk(JsonElement element, string name = "")
    {
        yield return (name, element);
        IEnumerable<(string Name, JsonElement Value)> children = element.ValueKind switch
        {
            JsonValueKind.Object => element.EnumerateObject().Select(property => (property.Name, property.Value)),
            JsonValueKind.Array => element.EnumerateArray().Select(item => (string.Empty, item)),
            _ => [],
        };
        foreach (var (childName, child) in children)
        {
            foreach (var node in Walk(child, childName))
                yield return node;
        }
    }

    /// <summary>
    /// The order of a side: the number of the code first, whatever the map of the step or a step at all; a code without a
    /// number last; then the code and the description, in the ordinal order of the comparison.
    /// </summary>
    [Fact]
    public async Task The_lines_are_ordered_by_the_number_of_their_code()
    {
        var project = new TestProject();
        var (first, second) = (project.Step(0), project.Step(1));
        var (subMap, subLane) = project.SubMap(second);
        var detailed = project.Step(4, laneId: subLane, mapId: subMap);
        Point(project, first, "PRJ-I010", "Dix");
        Point(project, detailed, "PRJ-I002", "Deux du détail");
        Point(project, null, "PRJ-I1000", "Mille détaché");
        Point(project, second, "PRJ-I003", "Trois");
        Point(project, first, "AUTRE-I002", "Deux importé");
        Point(project, first, "PRJ-I02", "Sans numéro");
        Point(project, second, "LIBRE", "Libre");
        Point(project, first, "PRJ-I005", "B");
        Point(project, second, "PRJ-I005", "A");

        var lines = (await CompareAsync(project, project.Reader)).AfterPainPoints;

        Assert.Equal(["AUTRE-I002", "PRJ-I002", "PRJ-I003", "PRJ-I005", "PRJ-I005", "PRJ-I010", "PRJ-I1000", "LIBRE", "PRJ-I02"], lines.Select(line => line.Code));
        Assert.Equal([2, 2, 3, 5, 5, 10, 1000, null, null], lines.Select(line => line.Number));
        Assert.Equal(["A", "B"], lines.Where(line => line.Code == "PRJ-I005").Select(line => line.Description));
        // The number of the step is read the same way: « PRJ-E002 », « PRJ-E001 », and « PRJ-E005 » of the detailed map.
        Assert.Equal((2, 1, 5), (lines[3].Step!.Number!.Value, lines[4].Step!.Number!.Value, lines[1].Step!.Number!.Value));
    }

    /// <summary>Open as the markers of the map say it (scored and in progress open; implemented, adopted, dropped not), on a step or detached.</summary>
    [Fact]
    public async Task A_pain_point_is_open_as_the_map_shows_it()
    {
        var project = new TestProject();
        var step = project.Step(0);
        foreach (var (status, index) in Statuses.Select((status, index) => (status, index)))
        {
            Point(project, step, $"PRJ-I{index + 1:D3}", $"Sur l’étape {index}", status: status);
            Point(project, null, $"PRJ-I{index + 101:D3}", $"Détaché {index}", status: status);
        }

        var lines = (await CompareAsync(project, project.Contributor)).BeforePainPoints;

        Assert.Equal([.. Statuses, .. Statuses], lines.Select(line => line.Status));
        Assert.Equal([true, true, true, true, false, false, false, true, true, true, true, false, false, false], lines.Select(line => line.Open));
        var points = project.Database.All<PainPoint>().ToDictionary(point => point.Code, StringComparer.Ordinal);
        Assert.All(lines, line => Assert.Equal(MapMarkers.IsOpen(points[line.Code]), line.Open));
    }

    /// <summary>
    /// The label of a step is its label as entered, with the language of the step itself, never a translation nor the
    /// language of the project; the description, the action and the owner take the language of the pain point.
    /// </summary>
    [Fact]
    public async Task The_label_of_a_step_in_another_language_declares_its_own()
    {
        var project = new TestProject();
        var (first, second, third) = (project.Step(0), project.Step(1), project.Step(2));
        Relabel(project, first, "受付", "ja");
        Relabel(project, second, "受理", "zh");
        Translate(project, TranslationObject.Step, first, TranslationField.Label, "fr", "Accueil");
        Point(project, first, "PRJ-I001", "Typed twice", "en");
        Point(project, second, "PRJ-I002", "Saisie en double");
        Point(project, third, "PRJ-I003", "Relance");

        var lines = (await CompareAsync(project, project.Facilitator)).AfterPainPoints;

        Assert.Equal([("受付", "ja"), ("受理", "zh"), ("Étape 2", "fr")], lines.Select(line => (line.Step!.Label, line.Step.Language)));
        Assert.Equal([("Typed twice", "en"), ("Saisie en double", "fr"), ("Relance", "fr")], lines.Select(line => (line.Description, line.Language)));
        Assert.Equal(("Action PRJ-I001", "Service paie", new DateOnly(2026, 12, 15), 2.5m),
            (lines[0].Action, lines[0].Owner, lines[0].DueDate, lines[0].LostHoursPerMonth));
    }
}
