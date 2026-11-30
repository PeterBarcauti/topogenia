// OpenedFileClassificationRoutesTests.cs
// The classification of a project opened from a file, through the whole host with the real format (decision of 29/11/2026, CONF-01): born confidential, or at the stricter level of the project of the base, live or in the trash, that the file names; an opening born from a project keeps its rule.

using System.Text.Json;
using Microsoft.Extensions.DependencyInjection;
using Topogenia.Application.Ports;
using Topogenia.Domain.Values;
using Topogenia.Host.Tests.Api;
using Topogenia.Host.Tests.Infrastructure;
using Topogenia.Persistence.Tests.Infrastructure;

namespace Topogenia.Host.Tests.Exchange;

/// <summary>
/// The copy a reader keeps (the copy of a project, or of the map open, which an image carries too), opened again by
/// File > Open as a new project under another code; a file that names no project of the base; a proposal of the assistant
/// opened without its map of origin. Each case reads the classification the base holds for the new project.
/// </summary>
public sealed class OpenedFileClassificationRoutesTests(ApiHosts hosts) : IClassFixture<ApiHosts>
{
    /// <summary>Each engine, with the copy of the project then the copy of its root map.</summary>
    public static TheoryData<EngineKind, bool> Copies => new()
    {
        { EngineKind.Sqlite, false },
        { EngineKind.Sqlite, true },
        { EngineKind.SqlServer, false },
        { EngineKind.SqlServer, true },
    };

    /// <summary>A project of the base, under a classification set by its facilitator when one is given.</summary>
    private async Task<ApiProject> ProjectAsync(EngineKind kind, string? classification)
    {
        var project = await ApiProject.CreateAsync(await hosts.OfAsync(kind));
        if (classification is null)
            return project;
        using var facilitator = project.Facilitator;
        (await facilitator.PutAsync($"/api/projects/{project.Id}/classification", new { classification }, await project.ProjectVersionAsync())).Ok();
        return project;
    }

    /// <summary>The copy a reader keeps: the whole project with its sheets, or the map open ("Save the open map").</summary>
    private static async Task<string> CopyAsync(ApiProject project, bool ofMap)
    {
        using var reader = project.Reader;
        var copy = await reader.GetAsync(ofMap ? $"/api/maps/{project.RootMapId}/pmap" : $"/api/projects/{project.Id}/pmap?with_sheets=true");
        Assert.True(copy.Status == 200, copy.Body);
        Assert.Contains($"\"code\": \"{project.Code}\"", copy.Body, StringComparison.Ordinal);
        return copy.Body;
    }

    /// <summary>The file opened by the administrator under a new code, and the classification the base holds for the new project.</summary>
    private static async Task<Classification> OpenedAsync(ApiProject project, string content, Guid? originMapId = null)
    {
        using var admin = project.Admin;
        var body = originMapId is { } origin ? (object)new { content, code = ApiProject.NewCode(), origin_map_id = origin } : new { content, code = ApiProject.NewCode() };
        var created = (await admin.PostAsync("/api/projects/import-pmap", body)).Ok(201).GetProperty("id").GetGuid();
        return await StoredAsync(project.Host, created);
    }

    private static async Task<Classification> StoredAsync(ApiHost host, Guid projectId)
    {
        await using var scope = host.Services.CreateAsyncScope();
        var workspace = (await scope.ServiceProvider.GetRequiredService<IWorkspaceStore>().LoadAsync(projectId, WorkspaceContent.None,
            TestContext.Current.CancellationToken))!;
        return workspace.Project.Classification;
    }

    /// <summary>A proposal of the assistant on the root map of the project: one new step in its first lane, no project code.</summary>
    private static async Task<string> ProposalAsync(ApiProject project)
    {
        using var admin = project.Admin;
        var lane = (await admin.GetAsync($"/api/maps/{project.RootMapId}")).Ok().GetProperty("map").GetProperty("lanes")[0];
        var laneCode = lane.GetProperty("code").GetString();
        return JsonSerializer.Serialize(new
        {
            format = "topogenia", version = "1.6", project = new { name = "Proposition" },
            map = new
            {
                lanes = new[] { new { id = laneCode, name = lane.GetProperty("name").GetString() } },
                steps = new object[] { new { id = "N1", lane = laneCode, label = "Nouvelle", column = 0 } },
                flows = Array.Empty<object>(),
            },
        });
    }

    [Theory]
    [MemberData(nameof(Copies))]
    public async Task A_copy_of_a_strictly_confidential_project_opened_from_a_file_is_born_strictly_confidential(EngineKind kind, bool ofMap)
    {
        var project = await ProjectAsync(kind, "strictly_confidential");
        var copy = await CopyAsync(project, ofMap);

        Assert.Equal(Classification.StrictlyConfidential, await OpenedAsync(project, copy));
    }

    /// <summary>A project in the trash keeps its code until the purge (A-2.1-03): its copy opened again keeps its level.</summary>
    [Theory]
    [MemberData(nameof(Engines.All), MemberType = typeof(Engines))]
    public async Task A_copy_of_a_strictly_confidential_project_put_in_the_trash_since_is_born_strictly_confidential(EngineKind kind)
    {
        var project = await ProjectAsync(kind, "strictly_confidential");
        var copy = await CopyAsync(project, ofMap: false);
        using (var facilitator = project.Facilitator)
            (await facilitator.DeleteAsync($"/api/projects/{project.Id}?confirmation={project.Code}", await project.ProjectVersionAsync())).Ok(204);

        Assert.Equal(Classification.StrictlyConfidential, await OpenedAsync(project, copy));
    }

    [Theory]
    [MemberData(nameof(Copies))]
    public async Task A_copy_of_an_internal_or_a_confidential_project_is_born_confidential(EngineKind kind, bool ofMap)
    {
        var internalProject = await ProjectAsync(kind, null);
        var confidential = await ProjectAsync(kind, "confidential");

        Assert.Equal((Classification.Confidential, Classification.Confidential),
            (await OpenedAsync(internalProject, await CopyAsync(internalProject, ofMap)), await OpenedAsync(confidential, await CopyAsync(confidential, ofMap))));
    }

    /// <summary>A code changed by hand, or a file that names no project: confidential, whatever the projects of the base are.</summary>
    [Theory]
    [MemberData(nameof(Engines.All), MemberType = typeof(Engines))]
    public async Task A_file_that_names_no_project_of_the_base_is_born_confidential(EngineKind kind)
    {
        var project = await ProjectAsync(kind, "strictly_confidential");
        var renamed = (await CopyAsync(project, ofMap: false)).Replace($"\"code\": \"{project.Code}\"", $"\"code\": \"{ApiProject.NewCode()}\"", StringComparison.Ordinal);

        Assert.Equal((Classification.Confidential, Classification.Confidential), (await OpenedAsync(project, renamed), await OpenedAsync(project, TestPmaps.Minimal)));
    }

    /// <summary>The map of origin is said by the browser (ADR 082): a call that leaves it out opens a file, confidential.</summary>
    [Theory]
    [MemberData(nameof(Engines.All), MemberType = typeof(Engines))]
    public async Task A_proposal_opened_without_its_map_of_origin_is_born_confidential_and_with_it_takes_the_level_of_its_project(EngineKind kind)
    {
        var project = await ProjectAsync(kind, null);
        var proposal = await ProposalAsync(project);

        Assert.Equal((Classification.Confidential, Classification.Internal),
            (await OpenedAsync(project, proposal), await OpenedAsync(project, proposal, project.RootMapId)));
    }

    /// <summary>A duplicate is born from its source (`KeepClassification`): an internal source gives an internal copy, as before.</summary>
    [Theory]
    [MemberData(nameof(Engines.All), MemberType = typeof(Engines))]
    public async Task A_duplicate_of_an_internal_project_stays_internal(EngineKind kind)
    {
        var project = await ProjectAsync(kind, null);
        using var admin = project.Admin;

        var created = (await admin.PostAsync($"/api/projects/{project.Id}/duplicate", new { code = ApiProject.NewCode() })).Ok(201).GetProperty("id").GetGuid();

        Assert.Equal(Classification.Internal, await StoredAsync(project.Host, created));
    }
}
