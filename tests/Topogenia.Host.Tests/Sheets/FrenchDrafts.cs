// FrenchDrafts.cs
// A step written in English whose sheet is a French draft, for the tests of the language each role receives (PR-09, ADR 148).

using Topogenia.Host.Tests.Infrastructure;

namespace Topogenia.Host.Tests.Sheets;

/// <summary>
/// Since the lot 13 a sheet goes to the language of origin with its step, and the change is refused while a text of the
/// project is not translated: the language of a draft and the one of its step no longer differ by that way. They do when
/// the step came from a file of another language, which keeps its own, and its sheet is written afterwards, in the
/// language of the project: an English file inserted in a French project, then a French sheet.
/// </summary>
public static class FrenchDrafts
{
    /// <summary>The document the sheet of the step gives, French as the sheet.</summary>
    public const string DocumentName = "Relevé";

    private const string File = """
        {
          "format": "topogenia", "version": "1.7", "project": { "name": "Readings", "language": "en" },
          "map": {
            "lanes": [ { "id": "c1", "name": "Workshop" } ],
            "steps": [ { "id": "e1", "lane": "c1", "label": "Measure",
              "sub_map": { "lanes": [ { "id": "c2", "name": "Workshop" } ], "steps": [ { "id": "e2", "lane": "c2", "label": "Set the part" } ], "flows": [] } } ],
            "flows": []
          }
        }
        """;

    /// <summary>
    /// Inserts the file in the root map of a French project and writes the sheet of its step, a draft; gives the map that
    /// holds the step, the step and its lane.
    /// </summary>
    public static async Task<(Guid Map, Guid Step, Guid Lane)> InsertAsync(ApiProject project)
    {
        ArgumentNullException.ThrowIfNull(project);
        using var facilitator = project.Facilitator;
        var insert = $"/api/maps/{project.RootMapId}/insert-pmap";
        var preview = (await facilitator.PostAsync($"{insert}/preview", new { content = File })).Ok();
        (await facilitator.PostAsync(insert, new { content = File, lane_id = project.FirstLaneId, column = 5, row = 0, with_sheets = false },
            preview.GetProperty("structure_version").GetInt32())).Ok();
        var map = (await project.MapAsync()).GetProperty("steps").EnumerateArray().Single(step => step.GetProperty("column").GetInt32() == 5).GetProperty("sub_map_id").GetGuid();
        var inserted = Assert.Single((await project.MapAsync(map)).GetProperty("steps").EnumerateArray());
        Assert.Equal("en", inserted.GetProperty("source_language").GetString());
        var step = inserted.GetProperty("id").GetGuid();
        (await facilitator.PostAsync($"/api/steps/{step}/documents", new { direction = "output", name = DocumentName })).Ok();
        (await facilitator.PutAsync($"/api/steps/{step}/sheet", StepSheets.Purpose("Relever les mesures"), await StepSheets.ReadVersionAsync(facilitator, step))).Ok();
        return (map, step, inserted.GetProperty("lane_id").GetGuid());
    }
}
