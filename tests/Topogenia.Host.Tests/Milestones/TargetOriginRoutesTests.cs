// TargetOriginRoutesTests.cs
// The milestone of origin of a target state through the whole host (3.5, ADR 127, point 9): kept at the creation under the label of the reference, freezing the target itself without people, no milestone of the source, never deleted, and "before and after" empty until the target changes.

using System.Text.Json;
using Topogenia.Host.Tests.Dissolutions;
using Topogenia.Host.Tests.Infrastructure;
using Topogenia.Persistence.Tests.Infrastructure;

namespace Topogenia.Host.Tests.Milestones;

public sealed class TargetOriginRoutesTests(ApiHosts hosts) : IClassFixture<ApiHosts>
{
    private async Task<ApiProject> ProjectAsync(EngineKind kind) => await ApiProject.CreateAsync(await hosts.OfAsync(kind));

    private static JsonElement[] Milestones(JsonElement view) => [.. view.GetProperty("milestones").EnumerateArray()];

    /// <summary>A target state of the project, created by the administrator under the label given; its identifier.</summary>
    private static async Task<Guid> TargetAsync(ApiProject project, string label = "État d’origine")
    {
        using var admin = project.Admin;
        var created = (await admin.PostAsync($"/api/projects/{project.Id}/target", new { code = ApiProject.NewCode(), name = "Commandes, état cible", label }))
            .Ok(201);
        return created.GetProperty("id").GetGuid();
    }

    [Theory]
    [MemberData(nameof(Engines.All), MemberType = typeof(Engines))]
    public async Task A_new_target_state_keeps_its_state_of_origin_named_by_its_reference(EngineKind kind)
    {
        var project = await ProjectAsync(kind);
        await DetailedRow.CreateAsync(project, "Bon de commande");

        var target = await TargetAsync(project, "Avant l’atelier");

        using var admin = project.Admin;
        var list = (await admin.GetAsync($"/api/projects/{target}/milestones")).Ok();
        var origin = Assert.Single(Milestones(list));
        Assert.Equal(("Avant l’atelier", "origin", JsonValueKind.Null), (origin.GetProperty("name").GetString(), origin.GetProperty("kind").GetString(),
            origin.GetProperty("note").ValueKind));
        Assert.True(origin.GetProperty("content_bytes").GetInt64() > 0);
        var beforeAfter = list.GetProperty("before_after");
        Assert.True(beforeAfter.GetProperty("offered").GetBoolean());
        Assert.Equal(origin.GetProperty("id").GetGuid(), beforeAfter.GetProperty("origin_id").GetGuid());
    }

    [Theory]
    [MemberData(nameof(Engines.All), MemberType = typeof(Engines))]
    public async Task The_origin_freezes_the_target_itself_under_its_own_code_without_people(EngineKind kind)
    {
        var project = await ProjectAsync(kind);
        await DetailedRow.CreateAsync(project, "Bon de commande");
        var target = await TargetAsync(project);
        using var admin = project.Admin;
        var origin = Assert.Single(Milestones((await admin.GetAsync($"/api/projects/{target}/milestones")).Ok())).GetProperty("id").GetGuid();

        var comparison = (await admin.GetAsync($"/api/projects/{target}/comparison?before={origin}&after=current&indicators=false")).Ok();

        var before = comparison.GetProperty("before");
        Assert.Equal("milestone", before.GetProperty("state").GetString());
        var targetCode = (await admin.GetAsync($"/api/projects/{target}")).Ok().GetProperty("code").GetString();
        Assert.Equal(targetCode, before.GetProperty("project_code").GetString());
        // Opened as a new project, the origin has no member of origin and names no person: the administrator alone.
        var opened = (await admin.PostAsync($"/api/projects/{target}/milestones/{origin}/open", new { code = ApiProject.NewCode() })).Ok(201);
        var members = (await admin.GetAsync($"/api/projects/{opened.GetProperty("id").GetGuid()}")).Ok().GetProperty("members");
        Assert.Single(members.EnumerateArray());
    }

    [Theory]
    [MemberData(nameof(Engines.All), MemberType = typeof(Engines))]
    public async Task No_milestone_of_the_source_goes_into_the_target(EngineKind kind)
    {
        var project = await ProjectAsync(kind);
        using var facilitator = project.Facilitator;
        (await facilitator.PostAsync($"/api/projects/{project.Id}/milestones", new { name = "Jalon de la source", note = "À ne pas copier" })).Ok();

        var target = await TargetAsync(project);

        using var admin = project.Admin;
        Assert.Equal(["origin"], Milestones((await admin.GetAsync($"/api/projects/{target}/milestones")).Ok()).Select(milestone => milestone.GetProperty("kind").GetString()));
        Assert.Single(Milestones((await admin.GetAsync($"/api/projects/{project.Id}/milestones")).Ok()));
    }

    [Theory]
    [MemberData(nameof(Engines.All), MemberType = typeof(Engines))]
    public async Task The_origin_cannot_be_deleted(EngineKind kind)
    {
        var project = await ProjectAsync(kind);
        var target = await TargetAsync(project);
        using var admin = project.Admin;
        var origin = Assert.Single(Milestones((await admin.GetAsync($"/api/projects/{target}/milestones")).Ok()));

        var refused = (await admin.DeleteAsync($"/api/projects/{target}/milestones/{origin.GetProperty("id").GetGuid()}",
            origin.GetProperty("version").GetInt32())).Refused(400, "VALEUR_INVALIDE");

        Assert.Equal("kind", refused.GetProperty("field").GetString());
        Assert.Single(Milestones((await admin.GetAsync($"/api/projects/{target}/milestones")).Ok()));
    }

    [Theory]
    [MemberData(nameof(Engines.All), MemberType = typeof(Engines))]
    public async Task Before_and_after_of_a_new_target_is_empty_until_it_changes(EngineKind kind)
    {
        var project = await ProjectAsync(kind);
        await DetailedRow.CreateAsync(project, "Bon de commande");
        var target = await TargetAsync(project);
        using var admin = project.Admin;
        var origin = (await admin.GetAsync($"/api/projects/{target}/milestones")).Ok().GetProperty("before_after").GetProperty("origin_id").GetGuid();
        var url = $"/api/projects/{target}/comparison?before={origin}&after=current";

        var untouched = (await admin.GetAsync(url)).Ok().GetProperty("difference");
        Assert.True(untouched.GetProperty("is_empty").GetBoolean());

        var rootMap = (await admin.GetAsync($"/api/projects/{target}")).Ok().GetProperty("root_map_id").GetGuid();
        (await admin.PostAsync($"/api/maps/{rootMap}/lanes", new { name = "Achats" })).Ok();
        var changed = (await admin.GetAsync(url)).Ok().GetProperty("difference");
        Assert.False(changed.GetProperty("is_empty").GetBoolean());
    }
}
