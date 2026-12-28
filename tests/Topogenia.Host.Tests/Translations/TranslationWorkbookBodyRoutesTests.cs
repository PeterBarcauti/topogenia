// TranslationWorkbookBodyRoutesTests.cs
// The body of the import of the workbook of the translations through the whole host: large enough for the long texts of the 3.6, bounded, and read only once the right is granted (3.6, lot 13, independent review of the rights and of the data, M-DD-1).

using System.Text;
using System.Text.Json;
using Topogenia.Host.Tests.Infrastructure;
using Topogenia.Persistence.Tests.Infrastructure;

namespace Topogenia.Host.Tests.Translations;

/// <summary>
/// `PUT /api/projects/{id}/translations`. The workbook of the 3.5 held labels; the one of the 3.6 holds the free text of
/// a sheet too (20 000 characters), in each language: a few dozen sheets pass the megabyte a route has by default.
/// </summary>
public sealed class TranslationWorkbookBodyRoutesTests(ApiHosts hosts) : IClassFixture<ApiHosts>
{
    private const int Megabyte = 1024 * 1024;

    private static string Url(ApiProject project) => $"/api/projects/{project.Id}/translations";

    /// <summary>A project whose one step has a sheet with a long free text; the row of this text as the workbook lists it.</summary>
    private static async Task<(ApiProject Project, Guid Sheet, string Original)> ProjectAsync(ApiHost host)
    {
        var project = await ApiProject.CreateAsync(host);
        using var facilitator = project.Facilitator;
        var step = (await facilitator.PostAsync($"/api/maps/{project.RootMapId}/steps", new { lane_id = project.FirstLaneId, column = 0, label = "Trier" })).Ok()
            .GetProperty("id").GetGuid();
        var original = string.Concat(Enumerable.Repeat("Trier les pièces reçues. ", 240)).Trim();
        (await facilitator.PutAsync($"/api/steps/{step}/sheet", new { fields = new { purpose = new { value = "Trier" } }, free_text = original }, 0)).Ok();
        var text = (await facilitator.GetAsync($"{Url(project)}?scope=missing&languages=en")).Ok().GetProperty("texts").EnumerateArray()
            .Single(item => item.GetProperty("type").GetString() == "sheet" && item.GetProperty("field").GetString() == "free_text");
        return (project, text.GetProperty("id").GetGuid(), text.GetProperty("original").GetString()!);
    }

    [Theory]
    [MemberData(nameof(Engines.All), MemberType = typeof(Engines))]
    public async Task A_workbook_of_long_texts_beyond_a_megabyte_is_imported(EngineKind kind)
    {
        var (project, sheet, original) = await ProjectAsync(await hosts.OfAsync(kind));
        using var facilitator = project.Facilitator;
        // The sheet of the project, and eighty others of the same length whose steps went since the workbook was given.
        var rows = Enumerable.Range(0, 81).Select(rank => new
        {
            line = rank + 2, type = "sheet", id = rank == 0 ? sheet : Guid.NewGuid(), field = "free_text", original,
            translations = new Dictionary<string, string> { ["en"] = $"en {original}", ["de"] = $"de {original}" },
        }).ToList();
        var body = new { scope = "missing", rows };
        Assert.InRange(JsonSerializer.SerializeToUtf8Bytes(body).Length, Megabyte + 1, 4 * Megabyte);

        var outcome = (await facilitator.PutAsync(Url(project), body)).Ok();

        Assert.Equal((2, 80), (outcome.GetProperty("written").GetInt32(), outcome.GetProperty("ignored").GetArrayLength()));
    }

    [Theory]
    [MemberData(nameof(Engines.All), MemberType = typeof(Engines))]
    public async Task A_workbook_beyond_its_bound_is_refused_with_the_bound_before_it_is_read(EngineKind kind)
    {
        var project = await ApiProject.CreateAsync(await hosts.OfAsync(kind));
        var (reply, read) = await GatedJson.SendAsync(project.Host, Logins.Facilitator, HttpMethod.Put, Url(project), """{"scope":"missing","rows":[]}""",
            announced: (32L * Megabyte) + 1);
        var details = reply.Refused(413, "REQUETE_TROP_GROSSE");
        Assert.Equal((32, "MB", 0), (details.GetProperty("max").GetInt32(), details.GetProperty("unit").GetString(), read));
    }

    /// <summary>A stranger, a reader and a contributor are refused before a byte of the workbook is read; the facilitator's is read.</summary>
    [Theory]
    [MemberData(nameof(Engines.All), MemberType = typeof(Engines))]
    public async Task The_right_is_checked_before_the_workbook_is_read(EngineKind kind)
    {
        var project = await ApiProject.CreateAsync(await hosts.OfAsync(kind));
        var body = JsonSerializer.Serialize(new
        {
            scope = "missing", rows = new[] { new { line = 2, type = "sheet", id = Guid.NewGuid(), field = "free_text", original = "a", translations = new { en = "b" } } },
        });
        foreach (var (login, status, code) in new[]
        {
            (Logins.Stranger, 404, "INTROUVABLE"), (Logins.Reader, 403, "ACCES_REFUSE"), (Logins.Contributor, 403, "ACCES_REFUSE"),
        })
        {
            var (refused, read) = await GatedJson.SendAsync(project.Host, login, HttpMethod.Put, Url(project), body);
            refused.Refused(status, code);
            Assert.Equal((login, 0), (login, read));
        }
        var (accepted, given) = await GatedJson.SendAsync(project.Host, Logins.Facilitator, HttpMethod.Put, Url(project), body);
        Assert.Equal(1, accepted.Ok().GetProperty("ignored").GetArrayLength());
        Assert.Equal(Encoding.UTF8.GetByteCount(body), given);
    }

    /// <summary>What a body says wrong keeps its refusal: no JSON, JSON of another shape, no rows.</summary>
    [Theory]
    [MemberData(nameof(Engines.All), MemberType = typeof(Engines))]
    public async Task A_body_that_is_no_workbook_keeps_its_refusal(EngineKind kind)
    {
        var project = await ApiProject.CreateAsync(await hosts.OfAsync(kind));
        using var facilitator = project.Facilitator;
        (await facilitator.PutAsync(Url(project), "{")).Refused(400, "REQUETE_INVALIDE");
        (await facilitator.PutAsync(Url(project), "null")).Refused(400, "REQUETE_INVALIDE");
        (await facilitator.PutAsync(Url(project), """{"scope":"missing","rows":"none"}""")).Refused(400, "REQUETE_INVALIDE");
        (await facilitator.PutAsync(Url(project), new { scope = "missing" })).Refused(400, "CHAMP_OBLIGATOIRE");
    }
}
