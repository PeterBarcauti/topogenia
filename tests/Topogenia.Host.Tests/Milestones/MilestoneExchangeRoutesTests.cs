// MilestoneExchangeRoutesTests.cs
// The travel of the milestones through the whole host (3.5, ADR 127, point 10): the export carries them by default, an import brings a milestone and its content back and the comparison holds, a replacement leaves the old ones with their project, a duplicate and the assistant never carry one, an administrator opens one as a new project, a purge leaves no content behind.

using System.IO.Compression;
using System.Text.Json;
using Microsoft.Extensions.DependencyInjection;
using Topogenia.Application.Milestones;
using Topogenia.Host.Tests.Api;
using Topogenia.Host.Tests.Dissolutions;
using Topogenia.Host.Tests.Infrastructure;
using Topogenia.Persistence.Tests.Infrastructure;

namespace Topogenia.Host.Tests.Milestones;

public sealed class MilestoneExchangeRoutesTests(ApiHosts hosts) : IClassFixture<ApiHosts>
{
    private static CancellationToken Token => TestContext.Current.CancellationToken;

    private static string ListOf(Guid projectId) => $"/api/projects/{projectId}/milestones";

    private static JsonElement[] Milestones(JsonElement list) => [.. list.GetProperty("milestones").EnumerateArray()];

    /// <summary>A milestone set by the facilitator of the project: the last of the list.</summary>
    private static async Task<JsonElement> SetAsync(ApiProject project, string name)
    {
        using var facilitator = project.Facilitator;
        return Milestones((await facilitator.PostAsync(ListOf(project.Id), new { name, note = "Revue avant l’atelier" })).Ok())[^1];
    }

    private static async Task<byte[]> ExportAsync(ApiClient client, Guid projectId, object body)
    {
        var reply = await client.PostAsync($"/api/projects/{projectId}/export", body);
        Assert.True(reply.Status == 200, reply.Body);
        return reply.Bytes;
    }

    private static IReadOnlyList<string> EntriesOf(byte[] package)
    {
        using var archive = new ZipArchive(new MemoryStream(package), ZipArchiveMode.Read);
        return [.. archive.Entries.Select(entry => entry.FullName)];
    }

    private static async Task<Guid> ImportAsync(ApiClient admin, byte[] package)
    {
        var imported = (await admin.SendAsync(HttpMethod.Post, $"/api/projects/import?with_members=false&code={ApiProject.NewCode()}", package, null)).Ok(201);
        return imported.GetProperty("id").GetGuid();
    }

    /// <summary>Whether the database still keeps rows of the content of a milestone, read by the store of the host.</summary>
    private static async Task<bool> KeptAsync(ApiHost host, Guid milestoneId)
    {
        await using var scope = host.Services.CreateAsyncScope();
        return await scope.ServiceProvider.GetRequiredService<IMilestoneContentStore>().ReadAsync(milestoneId, Token) is not null;
    }

    [Theory]
    [MemberData(nameof(Engines.All), MemberType = typeof(Engines))]
    public async Task An_export_carries_the_milestones_by_default_and_not_when_unticked(EngineKind kind)
    {
        var project = await ApiProject.CreateAsync(await hosts.OfAsync(kind));
        await SetAsync(project, "Avant l’atelier");
        using var facilitator = project.Facilitator;

        Assert.Contains("milestones.json", EntriesOf(await ExportAsync(facilitator, project.Id, new { without_people = true })));
        Assert.Contains("milestones.json", EntriesOf(await ExportAsync(facilitator, project.Id, new { without_people = true, with_milestones = true })));
        Assert.DoesNotContain("milestones.json", EntriesOf(await ExportAsync(facilitator, project.Id, new { without_people = true, with_milestones = false })));
    }

    [Theory]
    [MemberData(nameof(Engines.All), MemberType = typeof(Engines))]
    public async Task An_imported_package_brings_its_milestones_and_their_comparison_holds(EngineKind kind)
    {
        var host = await hosts.OfAsync(kind);
        var project = await ApiProject.CreateAsync(host);
        await DetailedRow.CreateAsync(project, "Bon de commande");
        var set = await SetAsync(project, "Avant l’atelier");
        using var facilitator = project.Facilitator;
        using var admin = project.Admin;

        var imported = await ImportAsync(admin, await ExportAsync(facilitator, project.Id, new { without_people = true }));

        // The milestone and its content come back: its name, its kind, the size of its content, and a comparison that reads it.
        var milestone = Assert.Single(Milestones((await admin.GetAsync(ListOf(imported))).Ok()));
        Assert.Equal(("Avant l’atelier", "milestone", set.GetProperty("content_bytes").GetInt64()),
            (milestone.GetProperty("name").GetString(), milestone.GetProperty("kind").GetString(), milestone.GetProperty("content_bytes").GetInt64()));
        var id = milestone.GetProperty("id").GetGuid();
        Assert.True(await KeptAsync(host, id));
        var comparison = (await admin.GetAsync($"/api/projects/{imported}/comparison?before={id}&after=current&indicators=false")).Ok();
        Assert.True(comparison.GetProperty("difference").GetProperty("is_empty").GetBoolean());
    }

    [Theory]
    [MemberData(nameof(Engines.All), MemberType = typeof(Engines))]
    public async Task A_replacement_leaves_the_old_milestones_in_the_trash_with_their_project(EngineKind kind)
    {
        var host = await hosts.OfAsync(kind);
        var project = await ApiProject.CreateAsync(host);
        var other = await ApiProject.CreateAsync(host);
        var own = (await SetAsync(project, "Jalon du projet")).GetProperty("id").GetGuid();
        await SetAsync(other, "Jalon du paquet");
        using var facilitator = project.Facilitator;
        using var otherFacilitator = other.Facilitator;
        var package = await ExportAsync(otherFacilitator, other.Id, new { without_people = true });
        var version = await project.ProjectVersionAsync();

        var replaced = (await facilitator.SendAsync(HttpMethod.Post, $"/api/projects/{project.Id}/import?with_members=false", package, version)).Ok(201);

        using var admin = project.Admin;
        var taken = Assert.Single(Milestones((await admin.GetAsync(ListOf(replaced.GetProperty("id").GetGuid()))).Ok()));
        Assert.Equal("Jalon du paquet", taken.GetProperty("name").GetString());
        // The old project keeps its milestone and its content in the trash, and gets them back with it.
        Assert.True(await KeptAsync(host, own));
        (await admin.PostAsync($"/api/trash/{project.Id}/restore")).Ok(204);
        Assert.Equal([own], Milestones((await admin.GetAsync(ListOf(project.Id))).Ok()).Select(milestone => milestone.GetProperty("id").GetGuid()));
    }

    [Theory]
    [MemberData(nameof(Engines.All), MemberType = typeof(Engines))]
    public async Task A_duplicate_carries_no_milestone(EngineKind kind)
    {
        var project = await ApiProject.CreateAsync(await hosts.OfAsync(kind));
        await SetAsync(project, "Avant l’atelier");
        using var admin = project.Admin;

        var duplicated = (await admin.PostAsync($"/api/projects/{project.Id}/duplicate", new { code = ApiProject.NewCode(), name = "Copie" })).Ok(201);

        Assert.Empty(Milestones((await admin.GetAsync(ListOf(duplicated.GetProperty("id").GetGuid()))).Ok()));
    }

    [Theory]
    [MemberData(nameof(Engines.All), MemberType = typeof(Engines))]
    public async Task The_assistant_never_receives_a_milestone(EngineKind kind)
    {
        var project = await ApiProject.CreateAsync(await hosts.OfAsync(kind));
        await SetAsync(project, "Jalon secret de l’atelier");

        foreach (var client in new[] { project.Facilitator, project.Contributor, project.Reader })
        {
            using (client)
            {
                var reply = await client.PostAsync($"/api/maps/{project.RootMapId}/assistant/prompt", new { intent = "free", request = "Résume la carte.", selection = Array.Empty<string>(), history = Array.Empty<object>() });
                var prompt = reply.Ok().GetProperty("prompt").GetString()!;
                Assert.DoesNotContain("milestones", prompt, StringComparison.OrdinalIgnoreCase);
                Assert.DoesNotContain("Jalon secret", prompt, StringComparison.Ordinal);
            }
        }
    }

    [Theory]
    [MemberData(nameof(Engines.All), MemberType = typeof(Engines))]
    public async Task An_administrator_opens_a_milestone_as_a_new_project(EngineKind kind)
    {
        var project = await ApiProject.CreateAsync(await hosts.OfAsync(kind));
        await DetailedRow.CreateAsync(project, "Bon de commande");
        var milestone = (await SetAsync(project, "Avant l’atelier")).GetProperty("id").GetGuid();
        using var facilitator = project.Facilitator;
        using var admin = project.Admin;
        var code = ApiProject.NewCode();

        (await facilitator.PostAsync($"/api/projects/{project.Id}/milestones/{milestone}/open", new { code })).Refused(403, "ACCES_REFUSE");
        var opened = (await admin.PostAsync($"/api/projects/{project.Id}/milestones/{milestone}/open", new { code, name = "Achats, avant l’atelier" })).Ok(201);

        var id = opened.GetProperty("id").GetGuid();
        Assert.Equal(code, opened.GetProperty("code").GetString());
        Assert.Empty(Milestones((await admin.GetAsync(ListOf(id))).Ok()));
        var map = (await admin.GetAsync($"/api/maps/{opened.GetProperty("root_map_id").GetGuid()}")).Ok().GetProperty("map");
        Assert.Equal((await project.MapAsync()).GetProperty("steps").GetArrayLength(), map.GetProperty("steps").GetArrayLength());
        (await admin.PostAsync($"/api/projects/{project.Id}/milestones/{milestone}/open", new { code })).Refused(409, "PROJET_CODE_EXISTANT");
    }

    [Theory]
    [MemberData(nameof(Engines.All), MemberType = typeof(Engines))]
    public async Task A_purged_project_leaves_no_content_behind(EngineKind kind)
    {
        var host = await hosts.OfAsync(kind);
        var project = await ApiProject.CreateAsync(host);
        var milestone = (await SetAsync(project, "Avant l’atelier")).GetProperty("id").GetGuid();
        using var admin = project.Admin;
        Assert.True(await KeptAsync(host, milestone));

        (await admin.DeleteAsync($"/api/projects/{project.Id}?confirmation={project.Code}", await project.ProjectVersionAsync())).Ok(204);
        Assert.True(await KeptAsync(host, milestone));
        var purged = await admin.DeleteAsync($"/api/trash/{project.Id}");
        Assert.True(purged.Status is 200 or 204, purged.Body);

        Assert.False(await KeptAsync(host, milestone));
    }
}
