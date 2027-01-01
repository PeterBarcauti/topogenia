// IfMatchCoverageTests.PhotoDetail.cs
// The detail of a step filled from a photo reads in If-Match the structure version its preview read (3.7, lot B, ADR 168).

using Topogenia.Host.Tests.Exchange;
using Topogenia.Host.Tests.Steps;
using Topogenia.Persistence.Tests.Infrastructure;

namespace Topogenia.Host.Tests.Api;

public sealed partial class IfMatchCoverageTests
{
    /// <summary>
    /// The version is the one of the structure of the project, not of an object: its conflict names the map and no
    /// person, so the case is written here and not by <see cref="ProveAsync"/>. In server mode without `If-Match`: 428,
    /// nothing written; with the version of a preview the project left behind: 409, nothing written; with the version
    /// read: the detail filled. In desktop mode the version sent is still checked, and none is accepted (AR-07).
    /// </summary>
    [Theory]
    [MemberData(nameof(Engines.All), MemberType = typeof(Engines))]
    public async Task Filling_a_detail_from_a_photo_needs_the_structure_version_read_by_its_preview(EngineKind kind)
    {
        var server = kind == EngineKind.SqlServer;
        var project = await ProjectAsync(kind);
        using var facilitator = project.Facilitator;
        var step = (await project.AddStepAsync(0, "Commander")).Id;
        var body = new { content = TestPmaps.Minimal };
        async Task<int> PreviewedAsync() =>
            (await facilitator.PostAsync($"/api/steps/{step}/photo-detail/preview", body)).Ok().GetProperty("structure_version").GetInt32();
        async Task<bool> FilledAsync() => StructureCalls.StepOf(await project.MapAsync(), step).GetProperty("sub_map_id").ValueKind == System.Text.Json.JsonValueKind.String;
        var stale = await PreviewedAsync();
        await project.AddStepAsync(1, "Livrer");

        if (server)
        {
            (await facilitator.PostAsync($"/api/steps/{step}/photo-detail", body)).Refused(428, "VERSION_REQUISE");
            Assert.False(await FilledAsync());
        }
        Assert.Equal("map", (await facilitator.PostAsync($"/api/steps/{step}/photo-detail", body, stale)).Refused(409, "CONFLIT_VERSION").GetProperty("object").GetString());
        Assert.False(await FilledAsync());
        (await facilitator.PostAsync($"/api/steps/{step}/photo-detail", body, server ? await PreviewedAsync() : null)).Ok();
        Assert.True(await FilledAsync());
    }
}
