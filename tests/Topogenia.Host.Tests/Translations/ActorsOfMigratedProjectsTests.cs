// ActorsOfMigratedProjectsTests.cs
// A base of the 3.5 migrated in place reads the actors that bear the name of their translated lane as the same project imported from its package does (3.6, lot 13, independent review, M-Z2-1).

using System.Text.Json;
using Microsoft.EntityFrameworkCore;
using Microsoft.EntityFrameworkCore.Infrastructure;
using Microsoft.EntityFrameworkCore.Migrations;
using Microsoft.Extensions.DependencyInjection;
using Topogenia.Application.Ports;
using Topogenia.Host.Tests.Api;
using Topogenia.Host.Tests.Infrastructure;
using Topogenia.Host.Tests.Sheets;
using Topogenia.Host.Tests.Steps;
using Topogenia.Persistence.Schema;
using Topogenia.Persistence.Tests.Infrastructure;

namespace Topogenia.Host.Tests.Translations;

/// <summary>
/// The lane is translated and the sheets saved through the routes, then the base is taken down to the 3.5 by the way down
/// of the migration, which held no translation of a sheet, and migrated again, as the start of a 3.6 does on a file of
/// the 3.5. No sheet is saved after it. The actor is no text of the catalogue, so nobody can type its translation: what
/// the migration does not give stays in the language of origin. The records are compared with those of the core in
/// FollowingActorsMigrationTests; what is proved here is what a person reads.
/// </summary>
public sealed class ActorsOfMigratedProjectsTests(ApiHosts hosts) : IClassFixture<ApiHosts>
{
    private static CancellationToken Token => TestContext.Current.CancellationToken;

    /// <summary>The base of the host taken down to the 3.5, then migrated.</summary>
    private static async Task MigrateFromThe35Async(ApiHost host)
    {
        await using (var context = host.Services.GetRequiredService<DatabaseEngine>().CreateMigrationContext())
        {
            var known = context.Database.GetMigrations().ToList();
            // Found by its name: the versions after the 3.6 write their migrations after the one of the reopening.
            var reopening = known.IndexOf(Assert.Single(known, id => id.EndsWith("_CoreReopening", StringComparison.Ordinal)));
            await context.GetService<IMigrator>().MigrateAsync(known[reopening - 1], Token);
        }
        Assert.Equal(SchemaStatus.UpToDate, (await host.Services.GetRequiredService<ISchemaMigrations>().MigrateAsync(Token)).Status);
    }

    private static async Task SheetAsync(ApiClient facilitator, ApiProject project, int column, string label, string actor, bool validated)
    {
        var step = (await project.AddStepAsync(column, label)).Id;
        var saved = (await facilitator.PutAsync($"/api/steps/{step}/sheet", new { fields = new { actor = new { value = actor }, purpose = new { value = "Relever la cote" } } }, StepSheets.NoRecord)).Ok();
        if (validated)
            (await facilitator.PostAsync($"/api/steps/{step}/sheet/validate", null, StepSheets.VersionOf(saved))).Ok();
    }

    /// <summary>The steps whose sheet a person sees, with its actor and its English translation, as the copy .pmap he takes of the project carries them.</summary>
    private static async Task<List<(string Step, string? Actor, string? English)>> SeenAsync(ApiClient client, Guid projectId)
    {
        using var copy = JsonDocument.Parse((await client.GetAsync($"/api/projects/{projectId}/pmap?with_sheets=true")).Body);
        return [.. copy.RootElement.GetProperty("map").GetProperty("steps").EnumerateArray().Where(step => step.TryGetProperty("sheet", out _)).Select(step =>
        {
            var sheet = step.GetProperty("sheet");
            return (step.GetProperty("label").GetString()!, sheet.GetProperty("actor").GetString(),
                sheet.TryGetProperty("actor_translations", out var translations) && translations.TryGetProperty("en", out var english) ? english.GetString() : null);
        })];
    }

    /// <summary>The texts the project gives to translate, with what they have in English, without their identifiers.</summary>
    private static async Task<List<string>> TextsAsync(ApiClient client, Guid projectId) =>
        [.. (await client.GetAsync($"/api/projects/{projectId}/translations?scope=all&languages=en")).Ok().GetProperty("texts").EnumerateArray()
            .Select(text => string.Join('|', text.GetProperty("type").GetString(), text.GetProperty("field").GetString(), text.GetProperty("original").GetString(), text.GetProperty("translations").GetRawText()))
            .Order(StringComparer.Ordinal)];

    [Theory]
    [MemberData(nameof(Engines.All), MemberType = typeof(Engines))]
    public async Task The_actors_named_after_their_translated_lane_are_read_translated_after_the_migration_as_in_the_project_imported(EngineKind kind)
    {
        var project = await ApiProject.CreateAsync(await hosts.OfAsync(kind));
        using var facilitator = project.Facilitator;
        using var reader = project.Reader;
        using var admin = project.Admin;
        (await facilitator.PatchAsync($"/api/lanes/{project.FirstLaneId}", new { name = "Contrôle", translations = new { en = "Inspection" } },
            await project.LaneVersionAsync(project.FirstLaneId))).Ok();
        await SheetAsync(facilitator, project, 0, "Mesurer", "Contrôle", validated: true);
        await SheetAsync(facilitator, project, 1, "Trier", "Contrôle", validated: false);
        await SheetAsync(facilitator, project, 2, "Ranger", "contrôle", validated: true);
        var package = (await facilitator.PostAsync($"/api/projects/{project.Id}/export", new { without_people = true })).Bytes;

        await MigrateFromThe35Async(project.Host);

        (string, string?, string?)[] validated = [("Mesurer", "Contrôle", "Inspection"), ("Ranger", "contrôle", null)];
        Assert.Equal(validated, await SeenAsync(reader, project.Id));
        var seen = await SeenAsync(facilitator, project.Id);
        Assert.Equal([validated[0], ("Trier", "Contrôle", "Inspection"), validated[1]], seen);

        // The same project imported from the package written before: the core gives the actors their translations.
        var imported = (await admin.SendAsync(HttpMethod.Post, $"/api/projects/import?code={ApiProject.NewCode()}&with_members=false", package, null)).Ok(201).GetProperty("id").GetGuid();
        Assert.Equal(await SeenAsync(admin, imported), seen);
        Assert.Equal(await TextsAsync(admin, imported), await TextsAsync(facilitator, project.Id));

        // The actors follow their lane from then on, the reader included.
        (await facilitator.PatchAsync($"/api/lanes/{project.FirstLaneId}", new { translations = new { en = "Quality check" } }, await project.LaneVersionAsync(project.FirstLaneId))).Ok();
        Assert.Equal([("Mesurer", "Contrôle", "Quality check"), ("Ranger", "contrôle", null)], await SeenAsync(reader, project.Id));
    }
}
