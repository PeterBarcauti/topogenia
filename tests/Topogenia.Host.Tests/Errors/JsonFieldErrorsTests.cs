// JsonFieldErrorsTests.cs
// A PATCH body whose field has the wrong type is VALEUR_INVALIDE with the field, as the 1.x; a broken body, or a POST or PUT body of the wrong shape, stays REQUETE_INVALIDE (A-1.2-05); a refused text is told by the label of its field (ERGO-04).

using System.Text.Json;
using Topogenia.Host.Errors;
using Topogenia.Host.Tests.Infrastructure;
using Topogenia.Host.Tests.Sheets;
using Topogenia.Persistence.Tests.Infrastructure;

namespace Topogenia.Host.Tests.Errors;

public sealed class JsonFieldErrorsTests(ApiHosts hosts) : IClassFixture<ApiHosts>
{
    [Theory]
    [MemberData(nameof(Engines.All), MemberType = typeof(Engines))]
    public async Task A_field_of_the_wrong_type_is_refused_with_its_name_and_a_broken_body_without_one(EngineKind kind)
    {
        using var reader = (await hosts.OfAsync(kind)).As(Logins.Reader);
        var me = (await reader.GetAsync("/api/me")).Ok();
        var version = me.GetProperty("version").GetInt32();
        var wrong = (await reader.PatchAsync("/api/me", "{\"first_visit_done\":\"oui\"}", version)).Refused(400, "VALEUR_INVALIDE");
        Assert.Equal("first_visit_done", wrong.GetProperty("field").GetString());
        var broken = (await reader.PatchAsync("/api/me", "{\"first_visit_done\":", version)).Refused(400, "REQUETE_INVALIDE");
        Assert.False(broken.TryGetProperty("field", out _));
        Assert.Equal(version, (await reader.GetAsync("/api/me")).Ok().GetProperty("version").GetInt32());
        var whole = (await reader.PutAsync("/api/me/last-project", "{\"project_id\":12}")).Refused(400, "REQUETE_INVALIDE");
        Assert.False(whole.TryGetProperty("field", out _));
    }

    /// <summary>
    /// ERGO-04, essai 2, the gesture of the audit: a word between angle brackets typed in the purpose of a sheet is refused
    /// with the label of the field and how to write the word, in French and in English; the field stays for the interface.
    /// </summary>
    [Theory]
    [MemberData(nameof(Engines.All), MemberType = typeof(Engines))]
    public async Task A_tag_typed_in_a_sheet_is_told_by_the_label_of_its_field(EngineKind kind)
    {
        var project = await ApiProject.CreateAsync(await hosts.OfAsync(kind));
        var step = await StepSheets.StepAsync(project, 0, "Contrôler");
        using var facilitator = project.Facilitator;
        var url = $"/api/steps/{step}/sheet";
        var sheet = StepSheets.Purpose("Vérifier le dossier <client>");
        var french = await facilitator.PutAsync(url, sheet, await StepSheets.ReadVersionAsync(facilitator, step));
        Assert.Equal("purpose", french.Refused(400, "TEXTE_HTML_INTERDIT").GetProperty("field").GetString());
        Assert.Equal("Le champ « Finalité » ne peut pas contenir de balises HTML : un signe < suivi d'une lettre, de !, de / ou de ? est refusé. Écrire le mot entre parenthèses ou entre guillemets.",
            french.Json.GetProperty("message").GetString());
        var english = await facilitator.SendAsync(HttpMethod.Put, url, sheet, await StepSheets.ReadVersionAsync(facilitator, step), ("Accept-Language", "en"));
        Assert.Equal("purpose", english.Refused(400, "TEXTE_HTML_INTERDIT").GetProperty("field").GetString());
        Assert.Equal("The field “Purpose” cannot contain HTML tags: a < sign followed by a letter, !, / or ? is refused. Write the word in parentheses or quotation marks.",
            english.Json.GetProperty("message").GetString());
        Assert.Null(StepSheets.PurposeOf((await facilitator.GetAsync(url)).Ok()));
    }

    [Theory]
    [InlineData("$.first_visit_done", "first_visit_done")]
    [InlineData("$.members[2].role", "role")]
    [InlineData("$.operations[0]", "operations")]
    [InlineData("$", null)]
    public void The_field_is_the_last_property_of_the_path(string path, string? field) =>
        Assert.Equal(field, ErrorMiddleware.FieldOf(new JsonException("wrong type", path, null, null)));
}
