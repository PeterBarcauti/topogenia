// DuplicatedWordsRoutesTests.cs
// The words of a project after a duplication, an opening and an insertion of a .pmap, through the whole host (independent review, M-Z1-2, m-Z1-1, m-Z1-2): the translated titles of its sub-maps, their own names, the coverage of its languages, and the language of a comment.

using System.Text.Json;
using Topogenia.Host.Tests.Infrastructure;
using Topogenia.Persistence.Tests.Infrastructure;

namespace Topogenia.Host.Tests.Exchange;

public sealed class DuplicatedWordsRoutesTests(ApiHosts hosts) : IClassFixture<ApiHosts>
{
    /// <summary>A file in French whose steps, sub-maps on two levels below the root, all have their label translated.</summary>
    private const string TwoLevels = """
        {
          "format": "topogenia", "version": "1.7",
          "project": { "name": "Achats", "language": "fr", "translations": { "en": "Purchasing" } },
          "map": {
            "lanes": [ { "id": "c1", "name": "Acheteur", "translations": { "en": "Buyer" } } ],
            "steps": [
              { "id": "e1", "lane": "c1", "label": "Contrôler", "column": 0, "translations": { "en": "Check" }, "sub_map": {
                "lanes": [ { "id": "c2", "name": "Acheteur", "translations": { "en": "Buyer" } } ],
                "steps": [ { "id": "e3", "lane": "c2", "label": "Vérifier le prix", "translations": { "en": "Check the price" }, "sub_map": {
                  "lanes": [ { "id": "c3", "name": "Acheteur" } ],
                  "steps": [ { "id": "e4", "lane": "c3", "label": "Comparer" } ], "flows": [] } } ],
                "flows": [] } },
              { "id": "e2", "lane": "c1", "label": "Commander", "column": 1, "translations": { "en": "Order" } }
            ],
            "flows": [ { "source": "e1", "target": "e2" } ]
          }
        }
        """;

    private const string InEnglish = """
        {
          "format": "topogenia", "version": "1.7",
          "project": { "name": "Checks", "language": "en" },
          "map": { "lanes": [ { "id": "c1", "name": "Buyer" } ], "steps": [ { "id": "e1", "lane": "c1", "label": "Check the price" } ], "flows": [] }
        }
        """;

    private static async Task<Guid> OpenAsync(ApiClient admin, string content) =>
        (await admin.PostAsync("/api/projects/import-pmap", new { content, code = ApiProject.NewCode() })).Ok(201).GetProperty("id").GetGuid();

    private static async Task<Guid> DuplicateAsync(ApiClient admin, Guid project) =>
        (await admin.PostAsync($"/api/projects/{project}/duplicate", new { code = ApiProject.NewCode() })).Ok(201).GetProperty("id").GetGuid();

    private static async Task<JsonElement> MapAsync(ApiClient client, Guid map) => (await client.GetAsync($"/api/maps/{map}")).Ok().GetProperty("map");

    private static async Task<JsonElement> RootAsync(ApiClient client, Guid project) =>
        await MapAsync(client, (await client.GetAsync($"/api/projects/{project}")).Ok().GetProperty("root_map_id").GetGuid());

    /// <summary>The titles of the maps that detail the steps of a map, level after level, each as a person reads it in French and in English above the map.</summary>
    private static async Task<List<(string Name, string? InEnglish)>> TitlesUnderAsync(ApiClient client, JsonElement map)
    {
        var titles = new List<(string, string?)>();
        foreach (var step in map.GetProperty("steps").EnumerateArray().Where(step => step.GetProperty("sub_map_id").ValueKind == JsonValueKind.String))
        {
            var detail = await MapAsync(client, step.GetProperty("sub_map_id").GetGuid());
            titles.Add((detail.GetProperty("name").GetString()!, detail.GetProperty("translations").TryGetProperty("en", out var english) ? english.GetString() : null));
            titles.AddRange(await TitlesUnderAsync(client, detail));
        }
        return titles;
    }

    private static Guid StepOf(JsonElement map, string label) =>
        map.GetProperty("steps").EnumerateArray().Single(step => step.GetProperty("label").GetString() == label).GetProperty("id").GetGuid();

    [Theory]
    [MemberData(nameof(Engines.All), MemberType = typeof(Engines))]
    public async Task A_file_opened_and_its_duplication_keep_the_translated_titles_of_their_sub_maps_and_the_coverage(EngineKind kind)
    {
        using var admin = (await hosts.OfAsync(kind)).As(Logins.Admin);
        var opened = await OpenAsync(admin, TwoLevels);
        var origin = await RootAsync(admin, opened);
        Assert.Equal([("Contrôler", "Check"), ("Vérifier le prix", "Check the price")], await TitlesUnderAsync(admin, origin));

        var copy = await RootAsync(admin, await DuplicateAsync(admin, opened));

        Assert.Equal([("Contrôler", "Check"), ("Vérifier le prix", "Check the price")], await TitlesUnderAsync(admin, copy));
        Assert.Equal(origin.GetProperty("languages").GetRawText(), copy.GetProperty("languages").GetRawText());
    }

    /// <summary>The inserted file becomes the detail of a new step: the sub-maps below that detail have their titles translated.</summary>
    [Theory]
    [MemberData(nameof(Engines.All), MemberType = typeof(Engines))]
    public async Task A_file_inserted_keeps_the_translated_titles_of_its_sub_maps(EngineKind kind)
    {
        var project = await ApiProject.CreateAsync(await hosts.OfAsync(kind));
        using var facilitator = project.Facilitator;

        await InsertAsync(project, facilitator, TwoLevels);

        Assert.Equal([("Achats", "Purchasing"), ("Contrôler", "Check"), ("Vérifier le prix", "Check the price")],
            await TitlesUnderAsync(facilitator, await project.MapAsync()));
    }

    /// <summary>A map given to another step keeps its name; so does it in the duplicated project, translated as it was.</summary>
    [Theory]
    [MemberData(nameof(Engines.All), MemberType = typeof(Engines))]
    public async Task A_sub_map_moved_under_another_step_keeps_its_name_in_the_duplicated_project(EngineKind kind)
    {
        using var admin = (await hosts.OfAsync(kind)).As(Logins.Admin);
        var opened = await OpenAsync(admin, TwoLevels);
        var origin = await RootAsync(admin, opened);
        var moved = origin.GetProperty("steps").EnumerateArray().Single(step => step.GetProperty("label").GetString() == "Contrôler").GetProperty("sub_map_id").GetGuid();
        (await admin.PostAsync($"/api/maps/{moved}/reattach", new { step_id = StepOf(origin, "Commander") }, (await MapAsync(admin, moved)).GetProperty("version").GetInt32())).Ok();
        origin = await RootAsync(admin, opened);
        Assert.Equal([("Contrôler", "Check"), ("Vérifier le prix", "Check the price")], await TitlesUnderAsync(admin, origin));

        var copy = await RootAsync(admin, await DuplicateAsync(admin, opened));

        Assert.Equal([("Contrôler", "Check"), ("Vérifier le prix", "Check the price")], await TitlesUnderAsync(admin, copy));
        Assert.Equal(origin.GetProperty("languages").GetRawText(), copy.GetProperty("languages").GetRawText());
    }

    /// <summary>
    /// A step inserted from a file in English, commented in English only, in a project in French: the comment of the
    /// duplicated project is in English still, which the presentation reads with its own voice.
    /// </summary>
    [Theory]
    [MemberData(nameof(Engines.All), MemberType = typeof(Engines))]
    public async Task A_comment_written_in_another_language_than_the_project_keeps_it_in_the_duplicated_project(EngineKind kind)
    {
        var project = await ApiProject.CreateAsync(await hosts.OfAsync(kind));
        using var facilitator = project.Facilitator;
        using var admin = project.Admin;
        await InsertAsync(project, facilitator, InEnglish);
        var detail = Assert.Single((await project.MapAsync()).GetProperty("steps").EnumerateArray()).GetProperty("sub_map_id").GetGuid();
        var step = StepOf(await project.MapAsync(detail), "Check the price");
        (await facilitator.PutAsync($"/api/steps/{step}/presentation-comment", new { text = "We check the price.", language = "en" }, 0)).Ok();

        var copy = await RootAsync(admin, await DuplicateAsync(admin, project.Id));

        var copied = Assert.Single(copy.GetProperty("steps").EnumerateArray()).GetProperty("sub_map_id").GetGuid();
        var line = Assert.Single((await admin.GetAsync($"/api/maps/{copied}/presentation-comments")).Ok().EnumerateArray());
        Assert.Equal(("en", "We check the price."), (line.GetProperty("language").GetString(), line.GetProperty("text").GetString()));
    }

    private static async Task InsertAsync(ApiProject project, ApiClient facilitator, string content)
    {
        var insert = $"/api/maps/{project.RootMapId}/insert-pmap";
        var preview = (await facilitator.PostAsync($"{insert}/preview", new { content })).Ok();
        (await facilitator.PostAsync(insert, new { content, lane_id = project.FirstLaneId, column = 0, row = 0, with_sheets = true },
            preview.GetProperty("structure_version").GetInt32())).Ok();
    }
}
