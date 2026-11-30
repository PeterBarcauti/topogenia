// ReplacementClassificationRoutesTests.cs
// The classification at the replacement of a project by a package, through the whole host (P1-C6, ADR 123 point 9): the preview gives the three classifications, a stricter package raises the project and the audit says so once.

using System.Text.Json;
using Topogenia.Application.Audit;
using Topogenia.Host.Tests.Api;
using Topogenia.Host.Tests.Infrastructure;
using Topogenia.Persistence.Tests.Infrastructure;

namespace Topogenia.Host.Tests.Exchange;

public sealed class ReplacementClassificationRoutesTests(ApiHosts hosts) : IClassFixture<ApiHosts>
{
    private async Task<ApiProject> ProjectAsync(EngineKind kind) => await ApiProject.CreateAsync(await hosts.OfAsync(kind));

    private static async Task ClassifyAsync(ApiProject project, ApiClient facilitator, string classification) =>
        (await facilitator.PutAsync($"/api/projects/{project.Id}/classification", new { classification }, await project.ProjectVersionAsync())).Ok();

    /// <summary>A package of the project under <paramref name="exported"/>, the project then put back under <paramref name="current"/>.</summary>
    private static async Task<byte[]> PackageAsync(ApiProject project, ApiClient facilitator, string exported, string current)
    {
        await ClassifyAsync(project, facilitator, exported);
        var reply = await facilitator.PostAsync($"/api/projects/{project.Id}/export", new { without_people = false });
        Assert.True(reply.Status == 200, reply.Body);
        await ClassifyAsync(project, facilitator, current);
        return reply.Bytes;
    }

    private static async Task<JsonElement> PreviewAsync(ApiProject project, ApiClient facilitator, byte[] package) =>
        (await facilitator.SendAsync(HttpMethod.Post, $"/api/projects/{project.Id}/import/preview?with_members=true", package, null)).Ok();

    private static async Task<Guid> ReplaceAsync(ApiProject project, ApiClient facilitator, byte[] package) =>
        (await facilitator.SendAsync(HttpMethod.Post, $"/api/projects/{project.Id}/import?with_members=true", package,
            await project.ProjectVersionAsync())).Ok(201).GetProperty("id").GetGuid();

    private static async Task<IReadOnlyList<JsonElement>> ClassificationEventsAsync(ApiClient admin, Guid projectId) =>
        [.. (await admin.GetAsync($"/api/admin/audit?project_id={projectId}&kind={AuditKinds.ClassificationChanged}")).Ok().EnumerateArray()];

    private static async Task<string?> ClassificationOfAsync(ApiClient client, Guid projectId) =>
        (await client.GetAsync($"/api/projects/{projectId}")).Ok().GetProperty("classification").GetString();

    private static (string?, string?, string?, bool) Read(JsonElement classification) =>
        (classification.GetProperty("replaced").GetString(), classification.GetProperty("imported").GetString(),
            classification.GetProperty("kept").GetString(), classification.GetProperty("changed").GetBoolean());

    [Theory]
    [MemberData(nameof(Engines.All), MemberType = typeof(Engines))]
    public async Task The_preview_of_a_replacement_gives_the_three_classifications(EngineKind kind)
    {
        var project = await ProjectAsync(kind);
        using var facilitator = project.Facilitator;
        var package = await PackageAsync(project, facilitator, "strictly_confidential", "internal");
        var version = await project.ProjectVersionAsync();

        var preview = await PreviewAsync(project, facilitator, package);

        Assert.Equal(("internal", "strictly_confidential", "strictly_confidential", true), Read(preview.GetProperty("classification")));
        Assert.Equal("internal", await ClassificationOfAsync(facilitator, project.Id));
        Assert.Equal(version, await project.ProjectVersionAsync());
    }

    [Theory]
    [MemberData(nameof(Engines.All), MemberType = typeof(Engines))]
    public async Task A_package_stricter_than_the_project_raises_it_and_writes_one_audit_event(EngineKind kind)
    {
        var project = await ProjectAsync(kind);
        using var facilitator = project.Facilitator;
        using var admin = project.Admin;
        var package = await PackageAsync(project, facilitator, "strictly_confidential", "internal");

        var id = await ReplaceAsync(project, facilitator, package);

        Assert.Equal("strictly_confidential", await ClassificationOfAsync(facilitator, id));
        var audit = Assert.Single(await ClassificationEventsAsync(admin, id));
        var replacer = (await facilitator.GetAsync("/api/me")).Ok().GetProperty("id").GetGuid();
        Assert.Equal((replacer, """{"from":"internal","to":"strictly_confidential"}"""),
            (audit.GetProperty("user_id").GetGuid(), audit.GetProperty("details").GetString()));
    }

    [Theory]
    [MemberData(nameof(Engines.All), MemberType = typeof(Engines))]
    public async Task A_package_less_strict_keeps_the_classification_of_the_project_and_writes_no_classification_event(EngineKind kind)
    {
        var project = await ProjectAsync(kind);
        using var facilitator = project.Facilitator;
        using var admin = project.Admin;
        var package = await PackageAsync(project, facilitator, "internal", "confidential");

        var preview = await PreviewAsync(project, facilitator, package);
        var id = await ReplaceAsync(project, facilitator, package);

        Assert.Equal(("confidential", "internal", "confidential", false), Read(preview.GetProperty("classification")));
        Assert.Equal("confidential", await ClassificationOfAsync(facilitator, id));
        Assert.Empty(await ClassificationEventsAsync(admin, id));
    }

    [Theory]
    [MemberData(nameof(Engines.All), MemberType = typeof(Engines))]
    public async Task A_new_import_has_no_classification_of_replacement(EngineKind kind)
    {
        var project = await ProjectAsync(kind);
        using var admin = project.Admin;

        var preview = (await admin.SendAsync(HttpMethod.Post, $"/api/projects/import/preview?with_members=false&code={ApiProject.NewCode()}",
            TestPackages.Minimal(project.Code), null)).Ok();

        Assert.Equal(JsonValueKind.Null, preview.GetProperty("classification").ValueKind);
    }
}
