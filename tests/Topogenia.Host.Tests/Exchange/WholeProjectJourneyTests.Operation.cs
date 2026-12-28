// WholeProjectJourneyTests.Operation.cs
// The journey of a whole project with the rights the host holds in operation (3.6, lot 13, E-2): in server mode, those of the application role alone; then a replacement by the package, and the whole project put in the trash and purged.

using Microsoft.Extensions.DependencyInjection;
using Topogenia.Application.Milestones;
using Topogenia.Application.Ports;
using Topogenia.Host.Tests.Infrastructure;
using Topogenia.Interchange.Tests.Support;
using Topogenia.Persistence.Tests.Infrastructure;

namespace Topogenia.Host.Tests.Exchange;

public sealed partial class WholeProjectJourneyTests
{
    /// <summary>
    /// The other hosts of the tests own their base, whom SQL Server refuses nothing: a statement that rewrites a history, or
    /// reads a report view, would show in operation alone. Here the role refuses it, and the journey stops where it is sent.
    /// </summary>
    [Theory]
    [MemberData(nameof(Engines.All), MemberType = typeof(Engines))]
    public async Task The_journey_runs_whole_with_the_rights_of_operation_then_the_project_is_replaced_and_purged(EngineKind kind)
    {
        await using var host = await ApiHost.StartInOperationAsync(kind);
        var scene = await SceneAsync(host);
        var (imported, held) = await JourneyAsync(scene);
        using var admin = host.As(Logins.Admin);

        var package = (await admin.PostAsync($"/api/projects/{scene.Project.Id}/export", new { without_people = false, with_milestones = true })).Bytes;
        var url = $"/api/projects/{imported}";
        var replacing = (await admin.SendAsync(HttpMethod.Post, $"{url}/import?with_members=true", package, (await ProjectAsync(admin, imported)).Version)).Ok(201).GetProperty("id").GetGuid();
        AssertSame(held, await SeenAsync(host, replacing));
        Assert.Equal(await MilestonesAsync(host, scene.Project.Id), await MilestonesAsync(host, replacing));

        // The one replaced is in the trash already; the other two are put there, then the three are purged.
        foreach (var id in new[] { scene.Project.Id, replacing })
        {
            var (code, version) = await ProjectAsync(admin, id);
            (await admin.DeleteAsync($"/api/projects/{id}?confirmation={code}", version)).Ok(204);
        }
        foreach (var id in new[] { imported, scene.Project.Id, replacing })
        {
            Assert.InRange((await admin.DeleteAsync($"/api/trash/{id}")).Status, 200, 204);
            await AssertPurgedAsync(host, id);
        }
    }

    private static async Task<(string Code, int Version)> ProjectAsync(ApiClient admin, Guid id)
    {
        var project = (await admin.GetAsync($"/api/projects/{id}")).Ok();
        return (project.GetProperty("code").GetString()!, project.GetProperty("version").GetInt32());
    }

    /// <summary>Nothing of the project is left, the bytes of its photos included.</summary>
    private static async Task AssertPurgedAsync(ApiHost host, Guid id)
    {
        await using var scope = host.Services.CreateAsyncScope();
        Assert.Null(await scope.ServiceProvider.GetRequiredService<IWorkspaceStore>().LoadAsync(id, WorkspaceContent.All, Token));
        Assert.Empty(await scope.ServiceProvider.GetRequiredService<IMilestoneContentStore>()
            .ReadAttachmentsAsync(id, [.. RealImages.Files.Select(photo => photo.Mark)], Token));
    }
}
