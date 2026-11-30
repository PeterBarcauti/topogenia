// StructureVersionRoutesTests.cs
// The structure version of a project in its detail through the whole host on both databases (lot 7 reads it to know a project changed): the same as its maps, moved on by a command and by the refresh of the reference of a target state.

using System.Text.Json;
using Topogenia.Host.Tests.Infrastructure;
using Topogenia.Host.Tests.Steps;
using Topogenia.Persistence.Tests.Infrastructure;

namespace Topogenia.Host.Tests.Projects;

public sealed class StructureVersionRoutesTests(ApiHosts hosts) : IClassFixture<ApiHosts>
{
    private async Task<ApiProject> ProjectAsync(EngineKind kind) => await ApiProject.CreateAsync(await hosts.OfAsync(kind));

    private static async Task<JsonElement> DetailAsync(ApiClient client, Guid projectId) => (await client.GetAsync($"/api/projects/{projectId}")).Ok();

    private static int StructureVersionOf(JsonElement element) => element.GetProperty("structure_version").GetInt32();

    [Theory]
    [MemberData(nameof(Engines.All), MemberType = typeof(Engines))]
    public async Task The_detail_of_a_project_gives_its_structure_version_as_its_maps_do(EngineKind kind)
    {
        var project = await ProjectAsync(kind);
        await project.AddStepAsync(0, "Demande reçue");
        await project.AddStepAsync(1, "Traiter la demande");
        using var reader = project.Reader;

        var detail = await DetailAsync(reader, project.Id);
        var map = await project.MapAsync();
        Assert.True(StructureVersionOf(map) > 0);
        Assert.Equal(StructureVersionOf(map), StructureVersionOf(detail));
    }

    [Theory]
    [MemberData(nameof(Engines.All), MemberType = typeof(Engines))]
    public async Task A_command_moves_the_structure_version_of_the_detail_on(EngineKind kind)
    {
        var project = await ProjectAsync(kind);
        using var facilitator = project.Facilitator;
        var before = StructureVersionOf(await DetailAsync(facilitator, project.Id));

        await project.AddStepAsync(0, "Demande reçue");

        var after = await DetailAsync(facilitator, project.Id);
        Assert.Equal(before + 1, StructureVersionOf(after));
        Assert.Equal(StructureVersionOf(await project.MapAsync()), StructureVersionOf(after));
    }

    /// <summary>
    /// The refresh of the reference writes a photo of the target state: it takes the lock of the project, so its structure
    /// version moves on, as after any command, and a reader of the detail learns that the project changed (lot 7).
    /// </summary>
    [Theory]
    [MemberData(nameof(Engines.All), MemberType = typeof(Engines))]
    public async Task Refreshing_the_reference_of_a_target_state_moves_its_structure_version_on(EngineKind kind)
    {
        var project = await ProjectAsync(kind);
        await project.AddStepAsync(0, "Demande reçue", type: "start");
        using var admin = project.Admin;
        var target = (await admin.PostAsync($"/api/projects/{project.Id}/target", new { code = ApiProject.NewCode(), name = "Cible", label = "État actuel" }))
            .Ok(201).GetProperty("id").GetGuid();
        var before = await DetailAsync(admin, target);

        (await admin.PostAsync($"/api/projects/{target}/baseline", new { label = "Relue" })).Ok();

        var after = await DetailAsync(admin, target);
        Assert.Equal(StructureVersionOf(before) + 1, StructureVersionOf(after));
        var map = (await admin.GetAsync($"/api/maps/{after.GetProperty("root_map_id").GetGuid()}")).Ok().GetProperty("map");
        Assert.Equal(StructureVersionOf(map), StructureVersionOf(after));
        // The project itself is not changed: its version, read by If-Match on its settings, stays.
        Assert.Equal(before.GetProperty("version").GetInt32(), after.GetProperty("version").GetInt32());
    }
}
