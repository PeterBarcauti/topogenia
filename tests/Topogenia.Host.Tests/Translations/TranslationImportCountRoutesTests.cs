// TranslationImportCountRoutesTests.cs
// The reply of an import of the workbook through the whole host on both databases (consigne 2.24, F-143): `written` counts the translations retained that changed something, `unchanged` those already written so, for the texts of the core and the comments alike.

using System.Text.Json;
using Topogenia.Host.Tests.Infrastructure;
using Topogenia.Host.Tests.Steps;
using Topogenia.Persistence.Tests.Infrastructure;

namespace Topogenia.Host.Tests.Translations;

public sealed class TranslationImportCountRoutesTests(ApiHosts hosts) : IClassFixture<ApiHosts>
{
    private static (int Written, int Unchanged, int Ignored) Counts(JsonElement reply) =>
        (reply.GetProperty("written").GetInt32(), reply.GetProperty("unchanged").GetInt32(), reply.GetProperty("ignored").GetArrayLength());

    [Theory]
    [MemberData(nameof(Engines.All), MemberType = typeof(Engines))]
    public async Task The_reply_of_an_import_says_what_was_written_and_what_was_unchanged(EngineKind kind)
    {
        var project = await ApiProject.CreateAsync(await hosts.OfAsync(kind));
        using var facilitator = project.Facilitator;
        var (first, second) = ((await project.AddStepAsync(0, "Demander")).Id, (await project.AddStepAsync(1, "Valider")).Id);
        var flow = await project.AddFlowAsync(first, second);
        (await facilitator.PutAsync($"/api/steps/{first}/presentation-comment", new { text = "Le salarié saisit sa demande.", language = "fr" }, 0)).Ok();
        (await facilitator.PutAsync($"/api/flows/{flow}/presentation-comment", new { text = "La demande part.", language = "fr" }, 0)).Ok();
        var url = $"/api/projects/{project.Id}/translations";
        object Workbook(string flowEnglish) => new
        {
            scope = "all",
            rows = new object[]
            {
                new { line = 2, type = "step", id = first, original = "Demander", translations = new { en = "Request" } },
                new { line = 3, type = "presentation_comment", id = first, original = "Le salarié saisit sa demande.", translations = new { en = "The employee enters the request.", de = "Der Mitarbeiter erfasst." } },
                new { line = 4, type = "flow_presentation_comment", id = flow, original = "La demande part.", translations = new { en = flowEnglish } },
            },
        };

        Assert.Equal((4, 0, 0), Counts((await facilitator.PutAsync(url, Workbook("The request leaves."))).Ok()));
        // The same workbook again changes nothing; one cell changed is the only translation written.
        Assert.Equal((0, 4, 0), Counts((await facilitator.PutAsync(url, Workbook("The request leaves."))).Ok()));
        Assert.Equal((1, 3, 0), Counts((await facilitator.PutAsync(url, Workbook("The request goes."))).Ok()));

        var comments = (await facilitator.GetAsync(url + "?scope=all&languages=en")).Ok();
        Assert.Equal("The request goes.", comments.GetProperty("flow_comments")[0].GetProperty("translations").GetProperty("en").GetString());
        Assert.Equal(0, (await facilitator.PutAsync(url, new { rows = Array.Empty<object>() })).Ok().GetProperty("unchanged").GetInt32());
    }
}
