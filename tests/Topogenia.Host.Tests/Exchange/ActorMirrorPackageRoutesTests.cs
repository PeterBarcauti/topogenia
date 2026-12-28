// ActorMirrorPackageRoutesTests.cs
// A sheet whose actor is the name of a translated lane, through the whole host (3.6, lot 13): the project and its milestone are still exported in the format the version 3.5 reads, and the actor is translated in the project imported and in the milestone opened.

using System.IO.Compression;
using System.Text.Json;
using Topogenia.Host.Api.Exchange;
using Topogenia.Host.Tests.Api;
using Topogenia.Host.Tests.Infrastructure;
using Topogenia.Host.Tests.Milestones;
using Topogenia.Host.Tests.Sheets;
using Topogenia.Host.Tests.Steps;
using Topogenia.Persistence.Tests.Infrastructure;

namespace Topogenia.Host.Tests.Exchange;

/// <summary>
/// The rule of the entry is in ActorMirrorPackageTests; what is proved here is that every route that opens a content (the
/// import, the opening of a milestone) gives the actor its translation again.
/// </summary>
public sealed class ActorMirrorPackageRoutesTests(ApiHosts hosts) : IClassFixture<ApiHosts>
{
    private static string FormatOf(byte[] package)
    {
        using var archive = new ZipArchive(new MemoryStream(package), ZipArchiveMode.Read);
        using var stream = archive.GetEntry("manifest.json")!.Open();
        using var document = JsonDocument.Parse(stream);
        return document.RootElement.GetProperty("formatVersion").GetString()!;
    }

    /// <summary>The English translation of the actor of the only sheet of a project, read in its copy .pmap; null without one.</summary>
    private static async Task<string?> ActorAsync(ApiClient client, Guid projectId)
    {
        using var copy = JsonDocument.Parse((await client.GetAsync($"/api/projects/{projectId}/pmap?with_sheets=true")).Body);
        var sheet = copy.RootElement.GetProperty("map").GetProperty("steps").EnumerateArray().Single(step => step.TryGetProperty("sheet", out _)).GetProperty("sheet");
        Assert.Equal("Contrôle", sheet.GetProperty("actor").GetString());
        return sheet.TryGetProperty("actor_translations", out var translations) && translations.TryGetProperty("en", out var english) ? english.GetString() : null;
    }

    [Theory]
    [MemberData(nameof(Engines.All), MemberType = typeof(Engines))]
    public async Task A_sheet_named_after_a_translated_lane_leaves_the_package_and_the_milestone_readable_by_the_3_5_and_comes_back_translated(EngineKind kind)
    {
        var project = await ApiProject.CreateAsync(await hosts.OfAsync(kind));
        using var facilitator = project.Facilitator;
        using var admin = project.Admin;
        (await facilitator.PatchAsync($"/api/lanes/{project.FirstLaneId}", new { name = "Contrôle", translations = new { en = "Inspection" } },
            await project.LaneVersionAsync(project.FirstLaneId))).Ok();
        var step = (await project.AddStepAsync(0, "Mesurer")).Id;
        (await facilitator.PutAsync($"/api/steps/{step}/sheet", new { fields = new { actor = new { value = "Contrôle" }, purpose = new { value = "Relever la cote" } } },
            await StepSheets.ReadVersionAsync(facilitator, step))).Ok();
        Assert.Equal("Inspection", await ActorAsync(facilitator, project.Id));
        var milestone = MilestoneCalls.IdOf(await MilestoneCalls.SetAsync(project, "Avant l’atelier"));

        var package = (await facilitator.PostAsync($"/api/projects/{project.Id}/export", new { without_people = true })).Bytes;
        var imported = (await admin.SendAsync(HttpMethod.Post, $"/api/projects/import?code={ApiProject.NewCode()}&with_members=false", package, null)).Ok(201).GetProperty("id").GetGuid();
        var opened = (await admin.PostAsync(MilestoneCalls.Open(project.Id, milestone), new { code = ApiProject.NewCode() })).Ok(201).GetProperty("id").GetGuid();

        // The milestone makes it a 2.5; a content of its own in 2.6 would have made the whole package a 2.6.
        Assert.Equal("2.5", FormatOf(package));
        Assert.Equal("Inspection", await ActorAsync(admin, imported));
        Assert.Equal("Inspection", await ActorAsync(admin, opened));
    }

    /// <summary>
    /// The step dissolved, its sheet is in the remainder, whose actor no lane gives its translation again: the package
    /// writes it, in the 2.6, and the project replaced by it exports the same content, the translation in it.
    /// </summary>
    [Theory]
    [MemberData(nameof(Engines.All), MemberType = typeof(Engines))]
    public async Task The_sheet_of_a_dissolved_step_named_after_its_translated_lane_goes_through_the_package_with_the_translation_of_its_actor(EngineKind kind)
    {
        var project = await ApiProject.CreateAsync(await hosts.OfAsync(kind));
        using var facilitator = project.Facilitator;
        (await facilitator.PatchAsync($"/api/lanes/{project.FirstLaneId}", new { name = "Contrôle", translations = new { en = "Inspection" } },
            await project.LaneVersionAsync(project.FirstLaneId))).Ok();
        var step = (await project.AddStepAsync(0, "Mesurer")).Id;
        var (detail, lane) = await project.DetailAsync(step);
        await project.AddStepAsync(0, "Lire la cote", lane, detail);
        (await facilitator.PutAsync($"/api/steps/{step}/sheet", new { fields = new { actor = new { value = "Contrôle" }, purpose = new { value = "Relever la cote" } } },
            await StepSheets.ReadVersionAsync(facilitator, step))).Ok();
        (await facilitator.PostAsync($"/api/steps/{step}/dissolve", null, await project.StepVersionAsync(step))).Ok();

        var export = await facilitator.PostAsync($"/api/projects/{project.Id}/export", new { without_people = true });
        Assert.Equal("2.6", FormatOf(export.Bytes));
        Assert.Equal(["Inspection"], ActorsOf(export.Bytes));
        var replaced = (await facilitator.SendAsync(HttpMethod.Post, $"/api/projects/{project.Id}/import?with_members=false", export.Bytes, await project.ProjectVersionAsync()))
            .Ok(201).GetProperty("id").GetGuid();
        var map = (await facilitator.GetAsync($"/api/projects/{replaced}")).Ok().GetProperty("root_map_id").GetGuid();

        Assert.Equal("Contrôle", (await facilitator.GetAsync($"/api/maps/{map}")).Ok().GetProperty("map").GetProperty("dissolution_sheet").GetProperty("content").GetProperty("actor").GetString());
        var again = await facilitator.PostAsync($"/api/projects/{replaced}/export", new { without_people = true });
        Assert.Equal(["Inspection"], ActorsOf(again.Bytes));
        Assert.Equal(export.Headers[ExchangeApi.ContentHashHeader], again.Headers[ExchangeApi.ContentHashHeader]);
    }

    /// <summary>The translations of actors a package writes.</summary>
    private static List<string?> ActorsOf(byte[] package)
    {
        using var archive = new ZipArchive(new MemoryStream(package), ZipArchiveMode.Read);
        using var stream = archive.GetEntry("translations.json")!.Open();
        using var document = JsonDocument.Parse(stream);
        return [.. document.RootElement.GetProperty("translations").EnumerateArray().Where(line => line.TryGetProperty("field", out var field) && field.GetString() == "actor")
            .Select(line => line.GetProperty("text").GetString())];
    }
}
