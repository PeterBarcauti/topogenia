// TranslatedRemainderRoutesTests.cs
// The remainder of a dissolved step whose texts are translated (3.6, lot 13, cadrage 2.4 and 3.11; review of the host tests, rank 6): a document, a pain point removed for good take their translations with them, and those of the elements left stay.

using Topogenia.Host.Tests.Infrastructure;
using Topogenia.Host.Tests.Sheets;
using Topogenia.Host.Tests.Steps;
using Topogenia.Persistence.Tests.Infrastructure;

namespace Topogenia.Host.Tests.Dissolutions;

/// <summary>
/// The rule lives in the core (Remainder.Remove); what is proved here is that the commands of a frame run on a workspace
/// that holds the translations, without which the removal leaves them behind, in silence.
/// </summary>
public sealed class TranslatedRemainderRoutesTests(ApiHosts hosts) : IClassFixture<ApiHosts>
{
    /// <summary>
    /// The first step, which has a detail of one step, gives two documents that the second one uses, each with a pain point: a pain
    /// point is held by the step that gives the document. Translated whole then dissolved, it leaves the four in the remainder.
    /// </summary>
    private async Task<(ApiProject Project, Guid Frame, Guid[] Documents, Guid[] PainPoints)> DissolvedAsync(EngineKind kind)
    {
        var project = await ApiProject.CreateAsync(await hosts.OfAsync(kind));
        using var facilitator = project.Facilitator;
        var (step, check) = ((await project.AddStepAsync(0, "Usiner")).Id, (await project.AddStepAsync(1, "Contrôler")).Id);
        var (detail, lane) = await project.DetailAsync(step);
        await project.AddStepAsync(0, "Percer", lane, detail);
        Guid[] documents = [await DocumentAsync(facilitator, step, "Relevé"), await DocumentAsync(facilitator, step, "Croquis")];
        foreach (var (document, pain, action) in new[] { (documents[0], "Le relevé arrive tard.", "Mesurer plus tôt."), (documents[1], "Le croquis est illisible.", "Le numériser.") })
            (await facilitator.PutAsync($"/api/steps/{check}/uses/{document}", new { wait_hours = 1, pain_point = pain, action }, StepSheets.NoRecord)).Ok();
        Assert.True(await ProjectTranslations.TranslateAllAsync(facilitator, project.Id, "en") > 0);
        var frame = (await facilitator.PostAsync($"/api/steps/{step}/dissolve", null, await project.StepVersionAsync(step))).Ok();
        var points = (await project.MapAsync()).GetProperty("dissolution").GetProperty("pain_points").EnumerateArray()
            .ToDictionary(point => point.GetProperty("description").GetString()!, point => point.GetProperty("id").GetGuid());
        return (project, frame.GetProperty("id").GetGuid(), documents, [points["Le relevé arrive tard."], points["Le croquis est illisible."]]);
    }

    private static async Task<Guid> DocumentAsync(ApiClient client, Guid step, string name) =>
        (await client.PostAsync($"/api/steps/{step}/documents", new { direction = "output", name })).Ok().GetProperty("outputs").EnumerateArray()
            .Select(output => output.GetProperty("document")).Single(document => document.GetProperty("name").GetString() == name).GetProperty("id").GetGuid();

    /// <summary>The translations the table holds for the two documents and for the two pain points, those already removed included.</summary>
    private static async Task<(int Documents, int PainPoints)> StoredAsync(ApiProject project, Guid[] documents, Guid[] points) =>
        (await StoredTranslations.CountAsync(project, documents), await StoredTranslations.CountAsync(project, points));

    [Theory]
    [MemberData(nameof(Engines.All), MemberType = typeof(Engines))]
    public async Task What_is_removed_from_the_remainder_takes_its_translations_and_what_is_left_keeps_its_own(EngineKind kind)
    {
        var (project, frame, documents, points) = await DissolvedAsync(kind);
        using var facilitator = project.Facilitator;
        var url = $"/api/dissolutions/{frame}/remove";
        // The names of the two documents; the description and the action of each of the two pain points.
        Assert.Equal((2, 4), await StoredAsync(project, documents, points));

        // A document goes with the pain point of its use, and a pain point goes alone.
        (await facilitator.PostAsync(url, new { kind = "document", object_id = documents[0] })).Ok();
        Assert.Equal((1, 2), await StoredAsync(project, documents, points));
        (await facilitator.PostAsync(url, new { kind = "pain_point", object_id = points[1] })).Ok();
        Assert.Equal((1, 0), await StoredAsync(project, documents, points));

        // What is left is given to a step with its translation, as the list of the texts of the project shows it again.
        var holder = (await project.MapAsync()).GetProperty("steps").EnumerateArray().Single(step => step.GetProperty("label").GetString() == "Percer").GetProperty("id").GetGuid();
        (await facilitator.PostAsync($"/api/dissolutions/{frame}/assign", new { kind = "document", object_id = documents[1], step_id = holder })).Ok();
        var shown = (await facilitator.GetAsync($"/api/projects/{project.Id}/translations?scope=all&languages=en")).Ok().GetProperty("texts").EnumerateArray()
            .Where(text => text.GetProperty("type").GetString() is "document" or "pain_point")
            .Select(text => (text.GetProperty("original").GetString(), text.GetProperty("translations").GetProperty("en").GetString()));
        Assert.Equal([("Croquis", ProjectTranslations.Of("en", "Croquis"))], shown);
    }

    /// <summary>The contributor and the reader remove nothing from a remainder: neither the elements nor their translations move.</summary>
    [Theory]
    [MemberData(nameof(Engines.All), MemberType = typeof(Engines))]
    public async Task A_contributor_and_a_reader_remove_nothing_from_a_remainder_nor_from_its_translations(EngineKind kind)
    {
        var (project, frame, documents, points) = await DissolvedAsync(kind);
        await StepSheets.MakeContributorActorAsync(project);
        using var contributor = project.Contributor;
        using var reader = project.Reader;

        foreach (var client in new[] { contributor, reader })
        {
            (await client.PostAsync($"/api/dissolutions/{frame}/remove", new { kind = "document", object_id = documents[0] })).Refused(403, "ACCES_REFUSE");
            (await client.PostAsync($"/api/dissolutions/{frame}/remove", new { kind = "pain_point", object_id = points[1] })).Refused(403, "ACCES_REFUSE");
            (await client.PostAsync($"/api/dissolutions/{frame}/finish")).Refused(403, "ACCES_REFUSE");
        }

        Assert.Equal((2, 4), await StoredAsync(project, documents, points));
        Assert.Equal((2, 2), await RemainderAsync(project));
    }

    private static async Task<(int Documents, int PainPoints)> RemainderAsync(ApiProject project)
    {
        var frame = (await project.MapAsync()).GetProperty("dissolution");
        return (frame.GetProperty("documents").GetArrayLength(), frame.GetProperty("pain_points").GetArrayLength());
    }
}
