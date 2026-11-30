// MilestoneThawRoutesTests.cs
// The thaw of every content of a milestone before an import or a replacement writes anything, and at their previews, played through the whole host with the real format: a frozen version of a sheet that is not JSON, or bounds of duration out of order, their mark right, refuse the package from the preview on and write nothing; a sound package of ten milestones passes the previews (3.5, ADR 127, point 10; lot 12, C10).

using System.Text;
using System.Text.Json.Nodes;
using Microsoft.Extensions.DependencyInjection;
using Topogenia.Application.Milestones;
using Topogenia.Application.Ports;
using Topogenia.Domain.Model;
using Topogenia.Host.Tests.Api;
using Topogenia.Host.Tests.Infrastructure;
using Topogenia.Host.Tests.Sheets;
using Topogenia.Interchange.Json;
using Topogenia.Interchange.Packages;
using Topogenia.Persistence.Tests.Infrastructure;

namespace Topogenia.Host.Tests.Milestones;

/// <summary>
/// The application tests of the thaw (`MilestoneExchangeTests`) run on a double of the format; these run the format of the
/// host. The package is the one an export writes, its only milestone carrying a content whose frozen version of a sheet
/// is no JSON of a sheet, or whose sheet holds its bounds of duration out of order, and whose mark (and so the hash of
/// milestones.json and the fingerprint of the package) is right: the reading of the package accepts it, the thaw refuses
/// it, at the preview as at the writing.
/// </summary>
public sealed class MilestoneThawRoutesTests(ApiHosts hosts) : IClassFixture<ApiHosts>
{
    private const string Name = "Avant l’atelier";

    private static CancellationToken Token => TestContext.Current.CancellationToken;

    private static readonly DateTime At = new(2026, 11, 29, 8, 0, 0, DateTimeKind.Utc);

    /// <summary>A fault of the content, the field of the sheets that the thaw names for it.</summary>
    private sealed record Fault(string Field, Action<JsonNode, JsonNode> Apply);

    private static readonly Fault[] Faults =
    [
        new("sheet.versions.content", (_, version) => version["content"] = "{not json"),
        new("sheet.durationBounds", (sheet, _) =>
        {
            sheet["durationMinMinutes"] = 30;
            sheet["durationMaxMinutes"] = 10;
        }),
    ];

    /// <summary>A step whose sheet holds one validated version, then a milestone set on the project.</summary>
    private static async Task<Guid> MilestoneOnAValidatedSheetAsync(ApiProject project)
    {
        var step = await StepSheets.StepAsync(project, 0);
        using var facilitator = project.Facilitator;
        var saved = (await facilitator.PutAsync($"/api/steps/{step}/sheet", StepSheets.Purpose("Passer la commande"),
            await StepSheets.ReadVersionAsync(facilitator, step))).Ok();
        (await facilitator.PostAsync($"/api/steps/{step}/sheet/validate", null, StepSheets.VersionOf(saved))).Ok();
        var list = (await facilitator.PostAsync($"/api/projects/{project.Id}/milestones", new { name = Name })).Ok();
        return list.GetProperty("milestones").EnumerateArray().Last().GetProperty("id").GetGuid();
    }

    /// <summary>The frozen content with the fault applied to its first sheet that holds a frozen version, and to that version.</summary>
    private static FrozenContent Forged(FrozenContent content, Fault fault)
    {
        var sheets = content.Documents.Single(document => document.Path == PackageFormat.Sheets);
        var node = JsonNode.Parse(sheets.Content)!;
        var sheet = node["sheets"]!.AsArray().First(item => item!["versions"]!.AsArray().Count > 0)!;
        fault.Apply(sheet, sheet["versions"]![0]!);
        var text = Encoding.UTF8.GetString(CanonicalJson.Write(node));
        return content with { Documents = [.. content.Documents.Select(document => document == sheets ? document with { Content = text } : document)] };
    }

    /// <summary>The package of the project, without the people, its milestone carrying the forged content under its right mark.</summary>
    private static async Task<byte[]> ForgedPackageAsync(ApiHost host, Guid projectId, Guid milestoneId, Fault fault)
    {
        await using var scope = host.Services.CreateAsyncScope();
        var services = scope.ServiceProvider;
        var (workspace, content) = await services.GetRequiredService<IUnitOfWork>().RunAsync(async token =>
        {
            var loaded = await services.GetRequiredService<IWorkspaceStore>().LoadAsync(projectId, WorkspaceContent.All & ~WorkspaceContent.Members, token);
            return (loaded!, await services.GetRequiredService<IMilestoneContentStore>().ReadAsync(milestoneId, token));
        }, Token);
        var forged = Forged(content!, fault);
        var mark = ContentMarks.Mark(forged);
        Assert.NotEqual(mark, ContentMarks.Mark(content!));
        var header = workspace.All<Milestone>().Single(milestone => milestone.Id == milestoneId) with { ContentSha256 = mark.Sha256, ContentBytes = mark.Bytes };
        workspace.Put(header);
        return PackageWriter.Write(workspace, new Dictionary<Guid, string>(),
            new PackageOptions(WithoutPeople: true) { MilestoneContents = new Dictionary<Guid, FrozenContent> { [milestoneId] = forged } },
            new PackageStamp(At, null));
    }

    private static void AssertRefusedOnTheMilestone(ApiResponse reply, Fault fault)
    {
        var details = reply.Refused(400, "PAQUET_INVALIDE");
        // The frozen version or the bounds are fields of the content that do not hold (ImportedRecords.Violations, frozen versions included).
        Assert.Equal((Name, "values", "milestones.json"), (details.GetProperty("milestone").GetString(),
            details.GetProperty("reason").GetString(), details.GetProperty("entry").GetString()));
        Assert.Contains(fault.Field, details.GetProperty("fields").EnumerateArray().Select(field => field.GetString()));
    }

    [Theory]
    [MemberData(nameof(Engines.All), MemberType = typeof(Engines))]
    public async Task A_content_that_would_not_thaw_refuses_the_previews_the_import_and_the_replacement_and_writes_nothing(EngineKind kind)
    {
        var host = await hosts.OfAsync(kind);
        var source = await ApiProject.CreateAsync(host);
        var milestone = await MilestoneOnAValidatedSheetAsync(source);
        var target = await ApiProject.CreateAsync(host);
        using var admin = target.Admin;
        using var facilitator = target.Facilitator;
        var projects = (await admin.GetAsync("/api/projects")).Ok();
        var version = await target.ProjectVersionAsync();

        foreach (var fault in Faults)
        {
            var package = await ForgedPackageAsync(host, source.Id, milestone, fault);
            var code = ApiProject.NewCode();
            // The previews say what the import and the replacement would say (lot 12, C10).
            AssertRefusedOnTheMilestone(await admin.SendAsync(HttpMethod.Post, $"/api/projects/import/preview?with_members=false&code={code}", package, null), fault);
            AssertRefusedOnTheMilestone(await facilitator.SendAsync(HttpMethod.Post, $"/api/projects/{target.Id}/import/preview?with_members=false", package, null), fault);
            AssertRefusedOnTheMilestone(await admin.SendAsync(HttpMethod.Post, $"/api/projects/import?with_members=false&code={code}", package, null), fault);
            AssertRefusedOnTheMilestone(await facilitator.SendAsync(HttpMethod.Post, $"/api/projects/{target.Id}/import?with_members=false", package, version), fault);
        }

        // Nothing written: the same projects, the replaced one still live at its version, without milestone.
        Assert.Equal(projects.GetRawText(), (await admin.GetAsync("/api/projects")).Ok().GetRawText());
        Assert.Equal(version, await target.ProjectVersionAsync());
        Assert.Empty((await facilitator.GetAsync($"/api/projects/{target.Id}/milestones")).Ok().GetProperty("milestones").EnumerateArray());
    }

    [Theory]
    [MemberData(nameof(Engines.All), MemberType = typeof(Engines))]
    public async Task A_sound_package_of_ten_milestones_passes_the_previews(EngineKind kind)
    {
        var host = await hosts.OfAsync(kind);
        var source = await ApiProject.CreateAsync(host);
        await MilestoneOnAValidatedSheetAsync(source);
        using var owner = source.Facilitator;
        for (var n = 1; n < 10; n++)
            (await owner.PostAsync($"/api/projects/{source.Id}/milestones", new { name = $"Jalon {n}" })).Ok();
        var export = await owner.PostAsync($"/api/projects/{source.Id}/export", new { without_people = true });
        Assert.True(export.Status == 200, export.Body);
        var target = await ApiProject.CreateAsync(host);
        using var admin = target.Admin;
        using var facilitator = target.Facilitator;

        var preview = (await admin.SendAsync(HttpMethod.Post, "/api/projects/import/preview?with_members=false", export.Bytes, null)).Ok();
        var replacement = (await facilitator.SendAsync(HttpMethod.Post, $"/api/projects/{target.Id}/import/preview?with_members=false", export.Bytes, null)).Ok();

        Assert.Equal((10, 10), (preview.GetProperty("counts").GetProperty("milestones").GetInt32(),
            replacement.GetProperty("counts").GetProperty("milestones").GetInt32()));
    }
}
