// AssistantCreateImageRoutesTests.cs
// An image joined to the assistant without a tile, through the whole host: read as a creation from the home page and on a map without a step, at the first request as at the next ones, and no more once the map has a step (3.7, lot D, review M2).

using Topogenia.Assistant;
using Topogenia.Host.Tests.Infrastructure;
using Topogenia.Persistence.Tests.Infrastructure;

namespace Topogenia.Host.Tests.Assistant;

public sealed class AssistantCreateImageRoutesTests(ApiHosts hosts) : IClassFixture<ApiHosts>
{
    private const string Answer = """{"form":"answer","message":"Le tableau montre deux étapes.","cited":[],"questions":[],"findings":[],"pmap":null}""";

    private static readonly object Photo = new { name = "tableau.png", data = Convert.ToBase64String(CapturePhotos.Png(800, 600)) };

    private static string Instruction => AssistantInstructions.Resource("Instructions.create-image.md");

    private static async Task<ApiHost> CopyPasteAsync(ApiHosts hosts)
    {
        var host = await hosts.OfAsync(EngineKind.Sqlite);
        using var admin = host.As(Logins.Admin);
        var version = (await admin.GetAsync("/api/admin/assistant")).Ok().GetProperty("version").GetInt32();
        (await admin.PutAsync("/api/admin/assistant", new { connector = "copy_paste", allowed_classifications = new[] { "internal" } }, version)).Ok();
        return host;
    }

    private static string Prompt(ApiResponse response) => response.Ok().GetProperty("prompt").GetString()!;

    [Fact]
    public async Task From_the_home_page_an_image_joined_without_a_tile_is_read_as_a_creation_at_each_request()
    {
        var host = await CopyPasteAsync(hosts);
        using var admin = host.As(Logins.Admin);
        // The page sends « free » when no tile was chosen: the home page creates, whatever the practice sent.
        var first = Prompt(await admin.PostAsync("/api/assistant/prompt", new { intent = "free", request = "Crée la carte de ce tableau.", files = new[] { Photo } }));
        Assert.Contains(Instruction, first, StringComparison.Ordinal);
        var next = Prompt(await admin.PostAsync("/api/assistant/prompt", new
        {
            intent = "free", request = "Il manque la flèche de retour.", history = new[] { new { request = "Crée la carte de ce tableau.", reply = Answer, files = new[] { Photo } } },
        }));
        Assert.Contains(Instruction, next, StringComparison.Ordinal);
    }

    [Fact]
    public async Task On_a_map_without_a_step_an_image_joined_without_a_tile_is_read_as_a_creation_until_the_map_has_a_step()
    {
        var host = await CopyPasteAsync(hosts);
        var project = await ApiProject.CreateAsync(host);
        using var facilitator = project.Facilitator;
        var url = $"/api/maps/{project.RootMapId}/assistant/prompt";
        Assert.True((await facilitator.GetAsync($"/api/maps/{project.RootMapId}/assistant")).Ok().GetProperty("empty_map").GetBoolean());
        object first = new { intent = "free", request = "Crée la carte de ce tableau.", files = new[] { Photo } };
        object next = new { intent = "free", request = "Il manque la flèche de retour.", history = new[] { new { request = "Crée la carte de ce tableau.", reply = Answer, files = new[] { Photo } } } };
        Assert.Contains(Instruction, Prompt(await facilitator.PostAsync(url, first)), StringComparison.Ordinal);
        Assert.Contains(Instruction, Prompt(await facilitator.PostAsync(url, next)), StringComparison.Ordinal);
        // Another practice chosen keeps its own instruction alone.
        Assert.DoesNotContain(Instruction[..60], Prompt(await facilitator.PostAsync(url, new { intent = "ask", request = "Que montre cette image ?", files = new[] { Photo } })), StringComparison.Ordinal);
        // A step on the map: a request without a tile may ask anything of the image.
        (await facilitator.PostAsync($"/api/maps/{project.RootMapId}/steps", new { lane_id = project.FirstLaneId, column = 0, label = "Recevoir la demande" })).Ok();
        Assert.DoesNotContain(Instruction[..60], Prompt(await facilitator.PostAsync(url, first)), StringComparison.Ordinal);
        Assert.DoesNotContain(Instruction[..60], Prompt(await facilitator.PostAsync(url, next)), StringComparison.Ordinal);
    }
}
