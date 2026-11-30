// RuleRealLoadTests.cs
// The first load of a rule set as the screen sends it, byte for byte: the file of the journey of the rules (its approver and its date of approval included), the headers of the client, on a project that has no rule set yet.

using System.Text.Json;
using Topogenia.Host.Tests.Infrastructure;
using Topogenia.Persistence.Tests.Infrastructure;

namespace Topogenia.Host.Tests.Rules;

public sealed class RuleRealLoadTests(ApiHosts hosts) : IClassFixture<ApiHosts>
{
    /// <summary>The file of the journey of the rules (`web/e2e/fixtures/regles-conges.json`), every character out of ASCII written as its escape.</summary>
    private const string Leave = """
        {
          "formatVersion": "1.0",
          "defaultLanguage": "fr",
          "generatedAt": "2026-11-24T08:00:00Z",
          "rules": [
            {
              "id": "CONGE-001",
              "title": "Demande deux semaines avant le départ",
              "text": "Toute demande de congé est posée au moins deux semaines avant le premier jour d'absence.",
              "status": "approved",
              "version": 2,
              "approvedBy": "Ressources humaines",
              "approvedOn": "2026-11-20"
            },
            {
              "id": "CONGE-002",
              "title": "Réponse du responsable sous cinq jours",
              "text": "Le responsable valide ou refuse la demande dans les cinq jours ouvrés qui suivent sa saisie.",
              "status": "proposed"
            },
            {
              "id": "CONGE-003",
              "title": "Ancien délai d'un mois",
              "text": "Remplacée par CONGE-001.",
              "status": "retired",
              "version": 1
            }
          ]
        }
        """;

    /// <summary>The headers that `web/src/api/request.ts` adds to a call of the routes of a file, besides X-Requested-With and If-Match.</summary>
    private static readonly (string Name, string Value)[] OfTheClient =
        [("X-File-Name", "regles-conges.json"), ("Accept", "application/json"), ("Accept-Language", "fr")];

    [Theory]
    [MemberData(nameof(Engines.All), MemberType = typeof(Engines))]
    public async Task The_first_load_of_the_file_of_the_journey_as_the_client_sends_it_is_written(EngineKind kind)
    {
        var host = await hosts.OfAsync(kind);
        var project = await ApiProject.CreateAsync(host);
        using var facilitator = project.Facilitator;
        var read = await TestRules.ReadAsync(facilitator, project.Id, "fr");
        Assert.Equal(JsonValueKind.Null, read.GetProperty("rule_set").ValueKind);
        var version = read.GetProperty("project_version").GetInt32();
        var file = TestRules.Bytes(Leave);

        var preview = await facilitator.SendAsync(HttpMethod.Post, TestRules.Url(project.Id, "/preview"), file, null, OfTheClient);
        Assert.True(preview.Status == 200, $"preview {preview.Status}: {preview.Body}");
        var load = await facilitator.SendAsync(HttpMethod.Put, TestRules.Url(project.Id, "?language=fr"), file, version, OfTheClient);
        Assert.True(load.Status == 200, $"load {load.Status}: {load.Body}");
        using var reply = JsonDocument.Parse(load.Body);
        Assert.Equal(3, reply.RootElement.GetProperty("change").GetProperty("added").GetInt32());
        var after = reply.RootElement.GetProperty("rules");
        Assert.Equal(("regles-conges.json", 3), (after.GetProperty("rule_set").GetProperty("source_name").GetString(),
            after.GetProperty("rule_set").GetProperty("count").GetInt32()));
        var first = after.GetProperty("rules")[0];
        Assert.Equal(("Ressources humaines", "2026-11-20"), (first.GetProperty("approved_by").GetString(), first.GetProperty("approved_on").GetString()));
    }
}
