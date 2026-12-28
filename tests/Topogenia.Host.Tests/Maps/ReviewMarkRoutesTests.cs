// ReviewMarkRoutesTests.cs
// The routes that take off the marks « to check » (3.6, lot 13, cadrage 2.9): shown on each element of a map, taken off one by one or all at once, each gesture given back by one undo, the fingerprint of the map unmoved.

using System.Text.Json;
using Topogenia.Host.Tests.Infrastructure;
using Topogenia.Persistence.Tests.Infrastructure;

namespace Topogenia.Host.Tests.Maps;

public sealed class ReviewMarkRoutesTests(ApiHosts hosts) : IClassFixture<ApiHosts>
{
    private async Task<(ApiProject Project, Guid Map)> MarkedAsync(EngineKind kind)
    {
        var project = await ApiProject.CreateAsync(await hosts.OfAsync(kind));
        return (project, await project.InsertMarkedAsync());
    }

    /// <summary>The elements of a map that carry the mark: its lanes, steps and flows, then its notes.</summary>
    private static async Task<List<JsonElement>> MarkedOnAsync(ApiProject project, Guid mapId, string list) =>
        [.. (await project.MapAsync(mapId)).GetProperty(list).EnumerateArray().Where(element => element.GetProperty("needs_review").GetBoolean())];

    private static async Task<(int Lanes, int Steps, int Flows, int Notes)> CountsAsync(ApiProject project, Guid mapId) =>
        ((await MarkedOnAsync(project, mapId, "lanes")).Count, (await MarkedOnAsync(project, mapId, "steps")).Count,
            (await MarkedOnAsync(project, mapId, "flows")).Count, (await MarkedOnAsync(project, mapId, "notes")).Count);

    [Theory]
    [MemberData(nameof(Engines.All), MemberType = typeof(Engines))]
    public async Task The_mark_of_each_element_is_shown_and_taken_off_alone_with_its_version(EngineKind kind)
    {
        var (project, map) = await MarkedAsync(kind);
        using var facilitator = project.Facilitator;
        using var contributor = project.Contributor;
        Assert.Equal((1, 1, 1, 2), await CountsAsync(project, map));

        foreach (var (list, url) in new[] { ("lanes", "lanes"), ("steps", "steps"), ("flows", "flows"), ("notes", "notes") })
        {
            var element = (await MarkedOnAsync(project, map, list))[0];
            var (route, version) = ($"/api/{url}/{element.GetProperty("id").GetGuid()}/review-mark", element.GetProperty("version").GetInt32());
            (await facilitator.DeleteAsync(route, version + 1)).Refused(409, "CONFLIT_VERSION");
            // The notes of the file are those of the facilitator who inserted it: a contributor takes off no mark but the ones of his notes.
            (await contributor.DeleteAsync(route, version)).Refused(403, "ACCES_REFUSE");
            var reply = (await facilitator.DeleteAsync(route, version)).Ok();
            Assert.Equal(JsonValueKind.String, reply.GetProperty("operation_id").ValueKind);
            Assert.DoesNotContain(await MarkedOnAsync(project, map, list), found => found.GetProperty("id").GetGuid() == element.GetProperty("id").GetGuid());
            // Off already: nothing written, nothing to undo.
            var off = (await facilitator.DeleteAsync(route, version + 1)).Ok();
            Assert.Equal(JsonValueKind.Null, off.GetProperty("operation_id").ValueKind);
        }
        Assert.Equal((0, 0, 0, 1), await CountsAsync(project, map));
        Assert.Equal("lever_marque", (await facilitator.PostAsync($"/api/maps/{map}/undo")).Ok().GetProperty("code").GetString());
        Assert.Equal((0, 0, 0, 2), await CountsAsync(project, map));
    }

    [Theory]
    [MemberData(nameof(Engines.All), MemberType = typeof(Engines))]
    public async Task Every_mark_of_a_map_goes_at_once_and_one_undo_brings_them_back(EngineKind kind)
    {
        var (project, map) = await MarkedAsync(kind);
        using var facilitator = project.Facilitator;
        using var contributor = project.Contributor;
        (await contributor.DeleteAsync($"/api/maps/{map}/review-marks")).Refused(403, "ACCES_REFUSE");
        var logged = await project.LoggedAsync();

        (await facilitator.DeleteAsync($"/api/maps/{map}/review-marks")).Ok();
        Assert.Equal((0, 0, 0, 0), await CountsAsync(project, map));
        Assert.Equal(logged + 1, await project.LoggedAsync());
        var none = (await facilitator.DeleteAsync($"/api/maps/{map}/review-marks")).Ok();
        Assert.Equal(JsonValueKind.Null, none.GetProperty("operation_id").ValueKind);
        Assert.Equal(logged + 1, await project.LoggedAsync());

        (await facilitator.PostAsync($"/api/maps/{map}/undo")).Ok();
        Assert.Equal((1, 1, 1, 2), await CountsAsync(project, map));
    }
}
