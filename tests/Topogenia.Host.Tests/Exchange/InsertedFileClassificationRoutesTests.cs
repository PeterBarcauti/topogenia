// InsertedFileClassificationRoutesTests.cs
// A file inserted as a detailed step, or replacing a detail, through the whole host with the real format (lot 14 K7, CONF-01 path 3): a file that names a project of the base, live or in the trash, stricter than the project open is refused from the preview on, nothing written and the level of the project open unchanged; any other file inserts as before.

using System.Text.Json;
using Microsoft.Extensions.DependencyInjection;
using Topogenia.Application.Ports;
using Topogenia.Domain.Values;
using Topogenia.Host.Tests.Api;
using Topogenia.Host.Tests.Infrastructure;
using Topogenia.Host.Tests.Steps;
using Topogenia.Persistence.Tests.Infrastructure;

namespace Topogenia.Host.Tests.Exchange;

/// <summary>
/// The copy a reader keeps of a project (the whole project, or the map open), inserted by the facilitator of another
/// project of the same base; each case reads what the routes answer and the classification the base holds for the project
/// open, which the insertion never changes.
/// </summary>
public sealed class InsertedFileClassificationRoutesTests(ApiHosts hosts) : IClassFixture<ApiHosts>
{
    private const string StricterCode = "INSERTION_PROJET_PLUS_STRICT";

    private static readonly (string Name, string Value) French = ("Accept-Language", "fr-FR");

    /// <summary>The project the file comes from, the project open, and whether the first is put in the trash after its copy.</summary>
    public static TheoryData<EngineKind, string, string?, bool> Stricter => new()
    {
        { EngineKind.Sqlite, "strictly_confidential", null, false },
        { EngineKind.Sqlite, "confidential", null, false },
        { EngineKind.Sqlite, "strictly_confidential", "confidential", true },
        { EngineKind.SqlServer, "strictly_confidential", null, false },
        { EngineKind.SqlServer, "confidential", null, false },
        { EngineKind.SqlServer, "strictly_confidential", "confidential", true },
    };

    /// <summary>The project the file comes from and the project open, the first never stricter than the second.</summary>
    public static TheoryData<EngineKind, string?, string?> NotStricter => new()
    {
        { EngineKind.Sqlite, "confidential", "confidential" },
        { EngineKind.Sqlite, null, "strictly_confidential" },
        { EngineKind.Sqlite, "strictly_confidential", "strictly_confidential" },
        { EngineKind.SqlServer, "confidential", "confidential" },
        { EngineKind.SqlServer, null, "strictly_confidential" },
        { EngineKind.SqlServer, "strictly_confidential", "strictly_confidential" },
    };

    private static CancellationToken Token => TestContext.Current.CancellationToken;

    private static string Insert(ApiProject project) => $"/api/maps/{project.RootMapId}/insert-pmap";

    /// <summary>A project of the base with one step, under a classification set by its facilitator when one is given (internal otherwise).</summary>
    private static async Task<ApiProject> ProjectAsync(ApiHost host, string? classification)
    {
        var project = await ApiProject.CreateAsync(host);
        await project.AddStepAsync(0, "Saisir la demande");
        if (classification is null)
            return project;
        using var facilitator = project.Facilitator;
        (await facilitator.PutAsync($"/api/projects/{project.Id}/classification", new { classification }, await project.ProjectVersionAsync())).Ok();
        return project;
    }

    /// <summary>The copy a reader keeps: the whole project with its sheets, or the map open ("Save the open map").</summary>
    private static async Task<string> CopyAsync(ApiProject project, bool ofMap = false)
    {
        using var reader = project.Reader;
        var copy = await reader.GetAsync(ofMap ? $"/api/maps/{project.RootMapId}/pmap" : $"/api/projects/{project.Id}/pmap?with_sheets=true");
        Assert.True(copy.Status == 200, copy.Body);
        Assert.Contains($"\"code\": \"{project.Code}\"", copy.Body, StringComparison.Ordinal);
        return copy.Body;
    }

    private static async Task<Classification> StoredAsync(ApiProject project)
    {
        await using var scope = project.Host.Services.CreateAsyncScope();
        var workspace = (await scope.ServiceProvider.GetRequiredService<IWorkspaceStore>().LoadAsync(project.Id, WorkspaceContent.None, Token))!;
        return workspace.Project.Classification;
    }

    private static string[] Labels(JsonElement map) =>
        [.. map.GetProperty("steps").EnumerateArray().Select(step => step.GetProperty("label").GetString()!).Order()];

    /// <summary>
    /// Lot 14 K7, CONF-01 path 3: the copy of a project stricter than the project open (strictly confidential or confidential
    /// into an internal project, strictly confidential into a confidential one, even from the trash) is refused by the preview
    /// of an insertion and of a replacement, by the insertion and by the replacement; the message names the project of the
    /// file and says what to do; nothing is written and the project open keeps its level.
    /// </summary>
    [Theory]
    [MemberData(nameof(Stricter))]
    public async Task A_file_that_names_a_stricter_project_is_refused_from_its_preview_and_the_project_open_keeps_its_level(EngineKind kind, string source,
        string? target, bool trashed)
    {
        var host = await hosts.OfAsync(kind);
        var origin = await ProjectAsync(host, source);
        var open = await ProjectAsync(host, target);
        var content = await CopyAsync(origin);
        if (trashed)
        {
            using var owner = origin.Facilitator;
            (await owner.DeleteAsync($"/api/projects/{origin.Id}?confirmation={origin.Code}", await origin.ProjectVersionAsync())).Ok(204);
        }
        using var facilitator = open.Facilitator;
        var level = await StoredAsync(open);
        var map = await open.MapAsync();
        var step = map.GetProperty("steps")[0].GetProperty("id").GetGuid();
        var version = map.GetProperty("structure_version").GetInt32();

        var preview = await facilitator.SendAsync(HttpMethod.Post, $"{Insert(open)}/preview", new { content }, null, French);
        var replacing = await facilitator.PostAsync($"{Insert(open)}/preview", new { content, step_id = step });
        var inserted = await facilitator.PostAsync(Insert(open), new { content, lane_id = open.FirstLaneId, column = 1, row = 0, with_sheets = true }, version);
        var replaced = await facilitator.PostAsync($"/api/steps/{step}/replace-pmap", new { content, with_sheets = true }, version);

        Assert.All(new[] { preview, replacing, inserted, replaced }, reply => Assert.Equal(origin.Code, reply.Refused(403, StricterCode).GetProperty("project_code").GetString()));
        var message = preview.Json.GetProperty("message").GetString()!;
        Assert.Contains($"Ce fichier vient du projet {origin.Code}, classé plus strictement que ce projet", message, StringComparison.Ordinal);
        Assert.Contains("« Ouvrir un fichier… »", message, StringComparison.Ordinal);
        var after = await open.MapAsync();
        Assert.Equal(["Saisir la demande"], Labels(after));
        Assert.Equal(JsonValueKind.Null, after.GetProperty("steps")[0].GetProperty("sub_map_id").ValueKind);
        Assert.Equal(level, await StoredAsync(open));
    }

    /// <summary>
    /// A file whose project is not stricter than the project open inserts as before (the same level, or a project open that
    /// is stricter than the file), and the project open keeps its level: the insertion never changes it, up or down.
    /// </summary>
    [Theory]
    [MemberData(nameof(NotStricter))]
    public async Task A_file_that_names_a_project_no_stricter_than_the_project_open_inserts_and_the_level_stays(EngineKind kind, string? source, string? target)
    {
        var host = await hosts.OfAsync(kind);
        var origin = await ProjectAsync(host, source);
        var open = await ProjectAsync(host, target);
        var content = await CopyAsync(origin, ofMap: true);
        using var facilitator = open.Facilitator;
        var level = await StoredAsync(open);

        var preview = (await facilitator.PostAsync($"{Insert(open)}/preview", new { content })).Ok();
        (await facilitator.PostAsync(Insert(open), new { content, lane_id = open.FirstLaneId, column = 1, row = 0, with_sheets = true },
            preview.GetProperty("structure_version").GetInt32())).Ok();

        Assert.Equal(2, (await open.MapAsync()).GetProperty("steps").GetArrayLength());
        Assert.Equal(level, await StoredAsync(open));
    }

    /// <summary>
    /// A file whose code names no project of the base (a code changed by hand, a file of another installation, a file without
    /// a code) is not refused: the rule reads the level of a project the base holds, as at the opening of a file (lot 14 K1).
    /// </summary>
    [Theory]
    [MemberData(nameof(Engines.All), MemberType = typeof(Engines))]
    public async Task A_file_that_names_no_project_of_the_base_inserts_into_an_internal_project(EngineKind kind)
    {
        var host = await hosts.OfAsync(kind);
        var origin = await ProjectAsync(host, "strictly_confidential");
        var open = await ProjectAsync(host, null);
        var renamed = (await CopyAsync(origin)).Replace($"\"code\": \"{origin.Code}\"", $"\"code\": \"{ApiProject.NewCode()}\"", StringComparison.Ordinal);
        using var facilitator = open.Facilitator;

        foreach (var content in new[] { renamed, TestPmaps.Minimal })
        {
            var preview = (await facilitator.PostAsync($"{Insert(open)}/preview", new { content })).Ok();
            (await facilitator.PostAsync(Insert(open), new { content, lane_id = open.FirstLaneId, column = 1, row = 0, with_sheets = false },
                preview.GetProperty("structure_version").GetInt32())).Ok();
        }

        Assert.Equal(3, (await open.MapAsync()).GetProperty("steps").GetArrayLength());
        Assert.Equal(Classification.Internal, await StoredAsync(open));
    }
}
