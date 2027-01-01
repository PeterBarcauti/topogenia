// PhotoDetailTests.Lanes.cs
// The matching of the lanes read on a photo, through the whole host (3.7, lot B, ADR 168 point 6): the cases the exchange holds in memory, said by the preview and done by the writing: two lanes of the map under one name, a name read twice, a lane « system » read with a headcount, the single provisional lane of a board without bands.

using System.Text.Json;
using Topogenia.Host.Tests.Infrastructure;
using Topogenia.Host.Tests.Steps;
using Topogenia.Persistence.Tests.Infrastructure;

namespace Topogenia.Host.Tests.Exchange;

public sealed partial class PhotoDetailTests
{
    /// <summary>A board read with the lanes given, one step on its first lane.</summary>
    private static string Board(string lanes) => $$"""
        { "format": "topogenia", "version": "1.7", "project": { "name": "Lecture du tableau", "language": "fr" },
          "map": { "lanes": [{{lanes}}], "steps": [{ "id": "e1", "lane": "c1", "label": "Contrôler les pièces", "column": 0 }] } }
        """;

    /// <summary>What the preview says of each lane read, in the order of the file.</summary>
    private static (string Name, Guid? Lane, string? Matched, bool Review)[] Matches(JsonElement preview) =>
        [.. preview.GetProperty("lane_matches").EnumerateArray().Select(match => (match.GetProperty("name").GetString()!,
            match.GetProperty("lane_id") is { ValueKind: JsonValueKind.String } lane ? lane.GetGuid() : (Guid?)null,
            match.GetProperty("matched_name").GetString(), match.GetProperty("needs_review").GetBoolean()))];

    /// <summary>The lanes of a map as the writing left them: name, type, headcount, mark.</summary>
    private static (string Name, string Type, int? Headcount, bool Review)[] LanesOf(JsonElement map) =>
        [.. map.GetProperty("lanes").EnumerateArray().Select(lane => (lane.GetProperty("name").GetString()!, lane.GetProperty("type").GetString()!,
            lane.GetProperty("headcount") is { ValueKind: JsonValueKind.Number } count ? count.GetInt32() : (int?)null, lane.GetProperty("needs_review").GetBoolean()))];

    private static async Task CountAsync(ApiProject project, ApiClient facilitator, Guid lane, int headcount)
    {
        var version = (await project.MapAsync()).GetProperty("lanes").EnumerateArray().Single(found => found.GetProperty("id").GetGuid() == lane).GetProperty("version").GetInt32();
        (await facilitator.PatchAsync($"/api/lanes/{lane}", new { headcount }, version)).Ok();
    }

    /// <summary>
    /// Alone under its name, the lane of the map is copied whole, its headcount with it; as soon as a second lane of the
    /// map bears that name, the copy is made of the first, without its headcount, and marked « to check »: the preview
    /// says so before the writing does it.
    /// </summary>
    [Theory]
    [MemberData(nameof(Engines.All), MemberType = typeof(Engines))]
    public async Task Two_lanes_of_the_map_under_the_name_read_give_the_first_one_marked_and_without_its_headcount(EngineKind kind)
    {
        var (project, step, compta) = await BenchAsync(kind);
        using var facilitator = project.Facilitator;
        await CountAsync(project, facilitator, compta, 4);
        var other = (await project.AddStepAsync(1, "Classer le dossier")).Id;
        var board = Board("""{ "id": "c1", "name": "compta" }""");

        Assert.Equal([("compta", (Guid?)compta, "Compta", false)], Matches(await PreviewAsync(facilitator, step, board)));
        var alone = await project.MapAsync(Assert.Single((await FillAsync(facilitator, step, board)).Ok().Ids()));
        Assert.Equal([("Compta", "person", (int?)4, false)], LanesOf(alone));

        // A second lane of the map under the same name, in another case: the first in the order of the map is taken, and said to check.
        await project.AddLaneAsync("COMPTA");
        Assert.Equal([("compta", (Guid?)compta, "Compta", true)], Matches(await PreviewAsync(facilitator, other, board)));
        var homonyms = await project.MapAsync(Assert.Single((await FillAsync(facilitator, other, board)).Ok().Ids()));
        Assert.Equal([("Compta", "person", null, true)], LanesOf(homonyms));
    }

    [Theory]
    [MemberData(nameof(Engines.All), MemberType = typeof(Engines))]
    public async Task A_name_read_twice_is_matched_once_and_the_second_lane_is_made_as_read_and_marked(EngineKind kind)
    {
        var (project, step, compta) = await BenchAsync(kind);
        using var facilitator = project.Facilitator;
        var board = Board("""{ "id": "c1", "name": "COMPTA" }, { "id": "c2", "name": "compta" }""");

        Assert.Equal([("COMPTA", (Guid?)compta, "Compta", false), ("compta", null, null, true)], Matches(await PreviewAsync(facilitator, step, board)));
        var detail = await project.MapAsync(Assert.Single((await FillAsync(facilitator, step, board)).Ok().Ids()));
        Assert.Equal([("Compta", false), ("compta", true)], LanesOf(detail).Select(lane => (lane.Name, lane.Review)));
    }

    /// <summary>
    /// A headcount read on a lane the map knows as a system would be refused by the rule of the core were it written: the
    /// lane matched is the one of the map, a system without headcount, and the writing passes.
    /// </summary>
    [Theory]
    [MemberData(nameof(Engines.All), MemberType = typeof(Engines))]
    public async Task A_lane_read_with_a_headcount_under_the_name_of_a_system_of_the_map_is_that_system_without_headcount(EngineKind kind)
    {
        var (project, step, _) = await BenchAsync(kind);
        using var facilitator = project.Facilitator;
        var system = (await facilitator.PostAsync($"/api/maps/{project.RootMapId}/lanes", new { name = "Calculateur", type = "system", color = "#C8E6C9" })).Ok().GetProperty("id").GetGuid();
        var board = Board("""{ "id": "c1", "name": "CALCULATEUR", "type": "person", "headcount": 5 }""");

        Assert.Equal([("CALCULATEUR", (Guid?)system, "Calculateur", false)], Matches(await PreviewAsync(facilitator, step, board)));
        var detail = await project.MapAsync(Assert.Single((await FillAsync(facilitator, step, board)).Ok().Ids()));
        Assert.Equal([("Calculateur", "system", null, false)], LanesOf(detail));
    }

    /// <summary>
    /// A board without bands is read with one provisional lane, under one of the three names of the prompt: it becomes
    /// the copy of the lane of the step filled, still marked « to check ». With a second lane read, it is a lane as any
    /// other, made as read.
    /// </summary>
    [Theory]
    [MemberData(nameof(Engines.All), MemberType = typeof(Engines))]
    public async Task The_single_provisional_lane_of_a_board_without_bands_is_the_lane_of_the_step_still_to_check(EngineKind kind)
    {
        var (project, step, compta) = await BenchAsync(kind);
        using var facilitator = project.Facilitator;
        var first = (await project.MapAsync()).GetProperty("lanes").EnumerateArray().Single(lane => lane.GetProperty("id").GetGuid() == project.FirstLaneId).GetProperty("name").GetString()!;
        var steps = new[] { step, (await project.AddStepAsync(1, "Classer le dossier")).Id, (await project.AddStepAsync(2, "Archiver le dossier")).Id };
        string[] names = ["Acteur à préciser", "Actor to be named", "担当者（未設定）"];

        foreach (var (name, filled) in names.Zip(steps))
        {
            var board = Board($$"""{ "id": "c1", "name": "{{name}}", "type": "system", "needs_review": true }""");
            Assert.Equal([(name, (Guid?)project.FirstLaneId, first, true)], Matches(await PreviewAsync(facilitator, filled, board)));
            var detail = await project.MapAsync(Assert.Single((await FillAsync(facilitator, filled, board)).Ok().Ids()));
            Assert.Equal([(first, "person", null, true)], LanesOf(detail));
        }

        // Two lanes read: the provisional name is then a name as any other, the lane the map knows is matched alone.
        var two = Board("""{ "id": "c1", "name": "Acteur à préciser", "type": "system", "needs_review": true }, { "id": "c2", "name": "Compta" }""");
        var again = (await project.AddStepAsync(3, "Clore le dossier")).Id;
        Assert.Equal([("Acteur à préciser", null, null, true), ("Compta", (Guid?)compta, "Compta", false)], Matches(await PreviewAsync(facilitator, again, two)));
    }
}
