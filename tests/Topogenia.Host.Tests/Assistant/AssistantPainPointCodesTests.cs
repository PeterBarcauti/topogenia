// AssistantPainPointCodesTests.cs
// The codes of the pain points named by a reply of the assistant through the whole host on both databases (F-56): each one an object that opens the sheet of the step that uses it, else of the step it is raised on; a code that names no pain point of the project is no object.

using System.Text.Json;
using Topogenia.Host.Tests.Infrastructure;
using Topogenia.Host.Tests.Sheets;
using Topogenia.Host.Tests.Steps;
using Topogenia.Persistence.Tests.Infrastructure;

namespace Topogenia.Host.Tests.Assistant;

public sealed class AssistantPainPointCodesTests(ApiHosts hosts) : IClassFixture<ApiHosts>
{
    private static async Task CopyPasteAsync(ApiHost host)
    {
        using var admin = host.As(Logins.Admin);
        var version = (await admin.GetAsync("/api/admin/assistant")).Ok().GetProperty("version").GetInt32();
        (await admin.PutAsync("/api/admin/assistant", new { connector = "copy_paste", allowed_classifications = new[] { "internal" } }, version)).Ok();
    }

    /// <summary>A step with one output, a second step that uses it with a pain point; the two steps and the code of the pain point.</summary>
    private static async Task<(Guid Producer, Guid Consumer, string Code)> PainPointAsync(ApiProject project)
    {
        var producer = await StepSheets.StepAsync(project, 0, "Extraire");
        var consumer = await StepSheets.StepAsync(project, 1, "Saisir");
        using var facilitator = project.Facilitator;
        var sheet = (await facilitator.PostAsync($"/api/steps/{producer}/documents", new { direction = "output", name = "Extraction" })).Ok();
        var document = sheet.GetProperty("outputs")[0].GetProperty("document").GetProperty("id").GetGuid();
        var used = (await facilitator.PutAsync($"/api/steps/{consumer}/uses/{document}", new { pain_point = "Saisie en double", lost_hours_per_month = 6 }, StepSheets.NoRecord)).Ok();
        return (producer, consumer, used.GetProperty("pain_points")[0].GetProperty("code").GetString()!);
    }

    /// <summary>The objects of a reply pasted by a member that names the codes given in its message.</summary>
    private static async Task<List<JsonElement>> ObjectsAsync(ApiClient client, Guid mapId, string message)
    {
        var reply = JsonSerializer.Serialize(new { form = "answer", message, cited = Array.Empty<string>(), questions = Array.Empty<object>(), findings = Array.Empty<object>(), pmap = (string?)null });
        var read = (await client.PostAsync($"/api/maps/{mapId}/assistant/replies", new { intent = "ask", request = "Où sont les pertes ?", reply })).Ok();
        return [.. read.GetProperty("reply").GetProperty("objects").EnumerateArray()];
    }

    private static (string?, string?, Guid, Guid, string?) Shown(JsonElement named) =>
        (named.GetProperty("code").GetString(), named.GetProperty("kind").GetString(), named.GetProperty("map_id").GetGuid(), named.GetProperty("id").GetGuid(),
            named.GetProperty("label").GetString());

    [Theory]
    [MemberData(nameof(Engines.All), MemberType = typeof(Engines))]
    public async Task A_pain_point_named_by_a_reply_opens_the_sheet_of_the_step_that_uses_it_and_an_unknown_code_is_no_object(EngineKind kind)
    {
        var host = await hosts.OfAsync(kind);
        var project = await ApiProject.CreateAsync(host);
        var (_, consumer, code) = await PainPointAsync(project);
        await CopyPasteAsync(host);
        using var reader = project.Reader;

        var objects = await ObjectsAsync(reader, project.RootMapId, $"La ressaisie {code} coûte six heures ; {project.Code}-I999 n'existe pas.");

        var named = Assert.Single(objects);
        Assert.Equal((code, "pain_point", project.RootMapId, consumer, "Saisie en double"), Shown(named));
    }

    [Theory]
    [MemberData(nameof(Engines.All), MemberType = typeof(Engines))]
    public async Task A_pain_point_whose_using_step_is_in_the_trash_opens_the_sheet_of_the_step_it_is_raised_on(EngineKind kind)
    {
        var host = await hosts.OfAsync(kind);
        var project = await ApiProject.CreateAsync(host);
        var (producer, consumer, code) = await PainPointAsync(project);
        await CopyPasteAsync(host);
        using var facilitator = project.Facilitator;
        (await facilitator.DeleteAsync($"/api/steps/{consumer}", await project.StepVersionAsync(consumer))).Ok();

        var named = Assert.Single(await ObjectsAsync(facilitator, project.RootMapId, $"Le point {code} reste ouvert."));

        Assert.Equal((code, "pain_point", project.RootMapId, producer, "Saisie en double"), Shown(named));
    }
}
