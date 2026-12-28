// MilestoneLoadingTests.cs
// The milestones in the loading of a workspace (3.5, ADR 120 and 127): the headers of the project under their flag only, their frozen contents never; the contents of attachments they cite always, with the notes and the attachments (3.6).

using Topogenia.Application.Milestones;
using Topogenia.Application.Ports;
using Topogenia.Domain.Model;
using Topogenia.Domain.Values;
using Topogenia.Domain.Workspace;
using Topogenia.Persistence.Loading;
using Topogenia.Persistence.Tests.Infrastructure;
using Topogenia.Persistence.Tests.Milestones;
using Topogenia.Persistence.Tests.Purge;

namespace Topogenia.Persistence.Tests.Loading;

public sealed class MilestoneLoadingTests(MigratedDatabases databases) : IClassFixture<MigratedDatabases>
{
    private static CancellationToken Token => TestContext.Current.CancellationToken;

    private static async Task<ProjectWorkspace> LoadAsync(TestDatabase database, Guid projectId, WorkspaceContent content, EntityTouches? touches = null)
    {
        await using var session = touches is null ? database.Session() : database.Session(null, touches);
        return (await new WorkspaceStore(session).LoadAsync(projectId, content, Token))!;
    }

    [Theory]
    [MemberData(nameof(Engines.All), MemberType = typeof(Engines))]
    public async Task The_headers_are_loaded_under_their_flag_only(EngineKind kind)
    {
        var database = await databases.OfAsync(kind);
        var (graph, other) = (await PurgeBench.GraphAsync(database), await PurgeBench.GraphAsync(database));
        // The graph keeps a milestone and the origin; one more is added to it, and one to the other project.
        var milestone = await MilestoneBench.HeaderAsync(database, graph, 10);
        await MilestoneBench.HeaderAsync(database, other, 10);
        var expected = graph.Of<Milestone>().Append(milestone).OrderBy(header => header.Id).ToList();
        Assert.Contains(expected, header => header.Kind == MilestoneKind.Origin);

        Assert.Equal(expected, (await LoadAsync(database, graph.Project.Id, WorkspaceContent.All)).All<Milestone>().OrderBy(header => header.Id));
        Assert.Equal(expected, (await LoadAsync(database, graph.Project.Id, WorkspaceContent.Milestones)).All<Milestone>().OrderBy(header => header.Id));
        Assert.Empty((await LoadAsync(database, graph.Project.Id, WorkspaceContent.All & ~WorkspaceContent.Milestones)).All<Milestone>());
        Assert.Empty((await LoadAsync(database, graph.Project.Id, WorkspaceContent.None)).All<Milestone>());
    }

    /// <summary>
    /// Review of thread B, M4, point 1 (3.6): the notes and the headers of the attachments, live and in the trash, and the
    /// links of the milestones to the contents they cite are loaded whatever the content asked, so that the volume of the
    /// attachments counts the photos only a milestone keeps; the headers of the milestones stay under their flag.
    /// </summary>
    [Theory]
    [MemberData(nameof(Engines.All), MemberType = typeof(Engines))]
    public async Task The_notes_the_attachments_and_the_contents_the_milestones_cite_are_loaded_whatever_the_content(EngineKind kind)
    {
        var database = await databases.OfAsync(kind);
        var (graph, other) = (await PurgeBench.GraphAsync(database), await PurgeBench.GraphAsync(database));
        Assert.Contains(graph.Notes, note => note.DeletedAt is not null);
        Assert.Contains(graph.Attachments, attachment => attachment.DeletedAt is not null);
        Assert.NotEmpty(other.Of<MilestoneAttachment>());

        foreach (var content in new[] { WorkspaceContent.None, WorkspaceContent.All & ~WorkspaceContent.Milestones, WorkspaceContent.All })
        {
            var workspace = await LoadAsync(database, graph.Project.Id, content);
            Assert.Equal(graph.Notes.OrderBy(note => note.Id), workspace.All<MapNote>().OrderBy(note => note.Id));
            Assert.Equal(graph.Attachments.OrderBy(attachment => attachment.Id), workspace.All<MapAttachment>().OrderBy(attachment => attachment.Id));
            Assert.Equal(graph.Of<MilestoneAttachment>(), workspace.All<MilestoneAttachment>());
        }
        Assert.Empty((await LoadAsync(database, graph.Project.Id, WorkspaceContent.None)).All<Milestone>());
    }

    [Theory]
    [MemberData(nameof(Engines.All), MemberType = typeof(Engines))]
    public async Task The_contents_are_never_loaded_with_the_workspace(EngineKind kind)
    {
        var database = await databases.OfAsync(kind);
        var graph = await PurgeBench.GraphAsync(database);
        var header = await MilestoneBench.HeaderAsync(database, graph, 10);
        await MilestoneBench.InUnitAsync(database, (store, token) => store.AddAsync(header.Id, MilestoneBench.Content("A"), token));
        var touches = new EntityTouches();

        var workspace = await LoadAsync(database, graph.Project.Id, WorkspaceContent.All, touches);

        Assert.Contains(header, workspace.All<Milestone>());
        Assert.Equal(graph.Of<Milestone>().Count + 1, workspace.All<Milestone>().Count());
        // The headers are read as entities, the documents of the content never, although the milestone has some.
        Assert.Contains(typeof(Milestone), touches.Read);
        Assert.DoesNotContain(typeof(MilestoneDocument), touches.Read);
    }
}
