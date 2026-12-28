// DocumentTranslationRoutesTests.cs
// The translations of a document and of a pain point through the routes that change or remove them (3.6, lot 13 cadrage 2.4, 3.11): a text written again leaves its typed translations « to review », a document or a pain point removed takes its own with it, and who does not fill the sheet moves none of them.

using System.Text.Json;
using Topogenia.Host.Tests.Infrastructure;
using Topogenia.Host.Tests.Sheets;
using Topogenia.Persistence.Tests.Infrastructure;

namespace Topogenia.Host.Tests.Translations;

/// <summary>
/// The rules live in the core (DocumentEdits, DocumentUses, PainPointRules); what is proved here is that the workspace the
/// commands of the documents run on holds the translations, without which the rules find none and write nothing, in
/// silence. The translations and their witness are read as a person reads them, in the list of the texts of the project.
/// </summary>
public sealed class DocumentTranslationRoutesTests(ApiHosts hosts) : IClassFixture<ApiHosts>
{
    /// <summary>A step gives a document that the next one uses with a pain point, each text with its typed translation.</summary>
    private const string File = """
        {
          "format": "topogenia", "version": "1.7", "project": { "name": "Relevés", "language": "fr" },
          "map": {
            "lanes": [ { "id": "c1", "name": "Atelier" } ],
            "steps": [
              { "id": "e1", "lane": "c1", "label": "Mesurer", "sheet": { "outputs": [ { "id": "d1", "name": "Relevé", "translations": { "en": "Record" } } ] } },
              { "id": "e2", "lane": "c1", "label": "Contrôler", "sheet": { "uses": [ { "document": "d1", "pain_point": "Le relevé arrive tard.",
                "pain_point_translations": { "en": "The record comes late." }, "action": "Mesurer plus tôt.", "action_translations": { "en": "Measure earlier." } } ] } }
            ],
            "flows": []
          }
        }
        """;

    private static readonly string[] Whole = ["document|name|Record|kept", "pain_point|action|Measure earlier.|kept", "pain_point|description|The record comes late.|kept"];

    /// <summary>The map of the file inserted in a project whose four members open it, with its two steps, the document and the pain point as the sheets give them.</summary>
    private sealed record Scene(ApiProject Project, Guid Map, Guid Lane, Guid Giver, Guid User, Guid[] Translated)
    {
        public async Task<JsonElement> DocumentAsync() => (await SheetAsync(Giver)).GetProperty("outputs")[0].GetProperty("document");

        public async Task<JsonElement> UseAsync() =>
            (await SheetAsync(User)).GetProperty("inputs").EnumerateArray().Single(input => input.GetProperty("use").ValueKind == JsonValueKind.Object).GetProperty("use");

        public async Task<string> DocumentUrlAsync() => $"/api/steps/{Giver}/documents/{(await DocumentAsync()).GetProperty("id").GetGuid()}";

        public async Task<string> UseUrlAsync() => $"/api/steps/{User}/uses/{(await DocumentAsync()).GetProperty("id").GetGuid()}";

        private async Task<JsonElement> SheetAsync(Guid step)
        {
            using var facilitator = Project.Facilitator;
            return (await facilitator.GetAsync($"/api/steps/{step}/sheet")).Ok();
        }

        /// <summary>The English translations of the documents and of the pain points, each with its witness, as the list of the texts of the project shows them.</summary>
        public async Task<List<string>> ShownAsync()
        {
            using var facilitator = Project.Facilitator;
            return [.. (await facilitator.GetAsync($"/api/projects/{Project.Id}/translations?scope=all&languages=en")).Ok().GetProperty("texts").EnumerateArray()
                .Where(text => text.GetProperty("type").GetString() is "document" or "pain_point" && text.GetProperty("translations").TryGetProperty("en", out _))
                .Select(text => $"{text.GetProperty("type").GetString()}|{text.GetProperty("field").GetString()}|{text.GetProperty("translations").GetProperty("en").GetString()}|{Witness(text)}")
                .Order(StringComparer.Ordinal)];
        }

        private static string Witness(JsonElement text) =>
            text.TryGetProperty("stale", out var stale) && stale.EnumerateArray().Any(language => language.GetString() == "en") ? "to review" : "kept";

        /// <summary>The translations the table holds for the document and the pain point of the file, once removed included, which the list cannot show.</summary>
        public Task<int> StoredAsync() => StoredTranslations.CountAsync(Project, Translated);
    }

    private async Task<Scene> SceneAsync(EngineKind kind)
    {
        var project = await ApiProject.CreateAsync(await hosts.OfAsync(kind));
        using var facilitator = project.Facilitator;
        var insert = $"/api/maps/{project.RootMapId}/insert-pmap";
        var preview = (await facilitator.PostAsync($"{insert}/preview", new { content = File })).Ok();
        (await facilitator.PostAsync(insert, new { content = File, lane_id = project.FirstLaneId, column = 0, row = 0, with_sheets = true },
            preview.GetProperty("structure_version").GetInt32())).Ok();
        var map = Assert.Single((await project.MapAsync()).GetProperty("steps").EnumerateArray()).GetProperty("sub_map_id").GetGuid();
        var steps = (await project.MapAsync(map)).GetProperty("steps").EnumerateArray().ToDictionary(step => step.GetProperty("label").GetString()!);
        var scene = new Scene(project, map, steps["Mesurer"].GetProperty("lane_id").GetGuid(), steps["Mesurer"].GetProperty("id").GetGuid(), steps["Contrôler"].GetProperty("id").GetGuid(),
            [.. (await facilitator.GetAsync($"/api/projects/{project.Id}/translations?scope=all&languages=en")).Ok().GetProperty("texts").EnumerateArray()
                .Where(text => text.GetProperty("type").GetString() is "document" or "pain_point").Select(text => text.GetProperty("id").GetGuid()).Distinct()]);
        Assert.Equal(2, scene.Translated.Length);
        Assert.Equal(Whole, await scene.ShownAsync());
        Assert.Equal(3, await scene.StoredAsync());
        return scene;
    }

    [Theory]
    [MemberData(nameof(Engines.All), MemberType = typeof(Engines))]
    public async Task A_document_renamed_leaves_its_translation_to_review_and_deleted_takes_its_own_and_those_of_its_pain_point(EngineKind kind)
    {
        var scene = await SceneAsync(kind);
        using var facilitator = scene.Project.Facilitator;
        var url = await scene.DocumentUrlAsync();

        (await facilitator.PutAsync(url, new { name = "Relevé complet" }, StepSheets.VersionOf(await scene.DocumentAsync()))).Ok();
        Assert.Equal(["document|name|Record|to review", .. Whole[1..]], await scene.ShownAsync());

        (await facilitator.DeleteAsync(url, StepSheets.VersionOf(await scene.DocumentAsync()))).Ok();
        Assert.Empty(await scene.ShownAsync());
        Assert.Equal(0, await scene.StoredAsync());
    }

    [Theory]
    [MemberData(nameof(Engines.All), MemberType = typeof(Engines))]
    public async Task A_pain_point_written_again_leaves_the_translation_of_the_changed_text_to_review_and_withdrawn_takes_both(EngineKind kind)
    {
        var scene = await SceneAsync(kind);
        using var facilitator = scene.Project.Facilitator;
        var url = await scene.UseUrlAsync();

        // The description only: the action, unchanged, keeps a translation nothing asks to review.
        (await facilitator.PutAsync(url, new { pain_point = "Le relevé arrive le lendemain.", action = "Mesurer plus tôt." }, StepSheets.VersionOf(await scene.UseAsync()))).Ok();
        Assert.Equal([.. Whole[..2], "pain_point|description|The record comes late.|to review"], await scene.ShownAsync());

        (await facilitator.PutAsync(url, new { wait_hours = 1 }, StepSheets.VersionOf(await scene.UseAsync()))).Ok();
        Assert.Equal(Whole[..1], await scene.ShownAsync());
        Assert.Equal(1, await scene.StoredAsync());
    }

    /// <summary>
    /// The reader and the contributor who acts in no lane are refused each gesture, whatever version they send, and no
    /// translation moves, not even its witness; made actor of the lane, the same contributor leaves them « to review ».
    /// </summary>
    [Theory]
    [MemberData(nameof(Engines.All), MemberType = typeof(Engines))]
    public async Task Who_does_not_fill_the_sheet_moves_no_translation_of_its_documents_and_the_actor_of_the_lane_leaves_them_to_review(EngineKind kind)
    {
        var scene = await SceneAsync(kind);
        var (document, use) = (await scene.DocumentUrlAsync(), await scene.UseUrlAsync());
        var (read, used) = (StepSheets.VersionOf(await scene.DocumentAsync()), StepSheets.VersionOf(await scene.UseAsync()));
        var rename = new { name = "Relevé complet" };
        var rewrite = new { pain_point = "Le relevé arrive le lendemain.", action = "Mesurer la veille." };
        using var reader = scene.Project.Reader;
        using var contributor = scene.Project.Contributor;

        foreach (var client in new[] { reader, contributor })
        {
            (await client.PutAsync(document, rename, read)).Refused(403, "ACCES_REFUSE");
            (await client.PutAsync(use, rewrite, used)).Refused(403, "ACCES_REFUSE");
            (await client.PutAsync(use, new { wait_hours = 1 }, used)).Refused(403, "ACCES_REFUSE");
            (await client.DeleteAsync(document, read)).Refused(403, "ACCES_REFUSE");
        }
        Assert.Equal(Whole, await scene.ShownAsync());
        Assert.Equal((read, used), (StepSheets.VersionOf(await scene.DocumentAsync()), StepSheets.VersionOf(await scene.UseAsync())));

        await StepSheets.MakeContributorActorAsync(scene.Project, scene.Lane, scene.Map);
        (await contributor.PutAsync(document, rename, read)).Ok();
        (await contributor.PutAsync(use, rewrite, StepSheets.VersionOf(await scene.UseAsync()))).Ok();
        Assert.Equal([.. Whole.Select(line => line.Replace("|kept", "|to review", StringComparison.Ordinal))], await scene.ShownAsync());
    }
}
