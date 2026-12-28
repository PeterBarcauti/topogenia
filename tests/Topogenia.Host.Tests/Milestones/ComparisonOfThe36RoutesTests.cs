// ComparisonOfThe36RoutesTests.cs
// « Before and after » with what the 3.6 brings, through the whole host (lot 13, cadrage 3.13; review of the host tests, rank 4): a project gone to another language of origin is the same process, whose texts are not compared; the notes, the photos and the marks « to check » are tools of work and no difference.

using System.Text.Json;
using Topogenia.Domain.Attachments;
using Topogenia.Domain.Notes;
using Topogenia.Domain.Values;
using Topogenia.Host.Tests.Api;
using Topogenia.Host.Tests.Infrastructure;
using Topogenia.Host.Tests.Sheets;
using Topogenia.Host.Tests.Steps;
using Topogenia.Persistence.Tests.Infrastructure;
using static Topogenia.Host.Tests.Milestones.MilestoneCalls;

namespace Topogenia.Host.Tests.Milestones;

public sealed class ComparisonOfThe36RoutesTests(ApiHosts hosts) : IClassFixture<ApiHosts>
{
    /// <summary>Two steps in a row, each with a validated sheet; the first gives two documents, the second uses one of them with a pain point.</summary>
    private async Task<(ApiProject Project, Guid Measure, Guid Check, Guid Document)> ProjectAsync(EngineKind kind)
    {
        var project = await ApiProject.CreateAsync(await hosts.OfAsync(kind));
        using var facilitator = project.Facilitator;
        var (measure, check) = ((await project.AddStepAsync(0, "Mesurer")).Id, (await project.AddStepAsync(1, "Contrôler")).Id);
        await project.AddFlowAsync(measure, check, "Relevé");
        await ValidateAsync(project, measure, "Relever la cote", 10);
        await ValidateAsync(project, check, "Comparer la cote au plan", 5);
        var outputs = await OutputAsync(facilitator, measure, "Relevé");
        await OutputAsync(facilitator, measure, "Croquis");
        var document = outputs.GetProperty("outputs")[0].GetProperty("document").GetProperty("id").GetGuid();
        (await facilitator.PutAsync($"/api/steps/{check}/uses/{document}", new { wait_hours = 2, pain_point = "Le relevé arrive tard.", action = "Mesurer plus tôt." }, StepSheets.NoRecord)).Ok();
        return (project, measure, check, document);
    }

    private static async Task<JsonElement> OutputAsync(ApiClient client, Guid step, string name) =>
        (await client.PostAsync($"/api/steps/{step}/documents", new { direction = "output", name, medium = "paper" })).Ok();

    private static async Task<JsonElement> DifferenceAsync(ApiClient client, ApiProject project, string before, string after) =>
        (await client.GetAsync(Comparison(project.Id, before, after))).Ok().GetProperty("difference");

    private static string TextOf(JsonElement change, string side) => change.GetProperty(side).GetProperty("text").GetString()!;

    /// <summary>
    /// The milestone is French, the project English under its translations: no document, use, pain point, sheet or step is
    /// added, removed or changed, and the texts left aside are counted, for the reader as for the facilitator, whichever
    /// side comes first. Then what is no text is still told: one document on another medium, each side under its own name.
    /// </summary>
    [Theory]
    [MemberData(nameof(Engines.All), MemberType = typeof(Engines))]
    public async Task A_project_gone_to_another_language_of_origin_is_the_same_process_and_only_what_is_no_text_differs(EngineKind kind)
    {
        var (project, measure, _, document) = await ProjectAsync(kind);
        var milestone = IdOf(await SetAsync(project, "Avant l’atelier")).ToString();
        using var facilitator = project.Facilitator;
        using var reader = project.Reader;
        Assert.True(await ProjectTranslations.TranslateAllAsync(facilitator, project.Id, "en") > 0);
        (await facilitator.PutAsync($"/api/projects/{project.Id}/origin-language", new { language = "en" }, await project.ProjectVersionAsync())).Ok();

        // The name of the map, one lane, two steps, one flow, two documents, the description and the action of the pain point; for
        // the facilitator, the purposes of the two drafts, gone to English. The reader reads the validated versions, which stay
        // French on both sides: their texts are compared, and are the same.
        foreach (var (client, aside) in new[] { (facilitator, 11), (reader, 9) })
        {
            foreach (var (before, after, languages) in new[] { (milestone, "current", ("fr", "en")), ("current", milestone, ("en", "fr")) })
            {
                var difference = await DifferenceAsync(client, project, before, after);
                Assert.Equal("[]", difference.GetProperty("changes").GetRawText());
                Assert.True(difference.GetProperty("is_empty").GetBoolean());
                Assert.Equal(languages, (difference.GetProperty("before_language").GetString(), difference.GetProperty("after_language").GetString()));
                Assert.Equal((client == reader, aside), (client == reader, difference.GetProperty("texts_not_compared").GetInt32()));
            }
        }

        var read = (await facilitator.GetAsync($"/api/steps/{measure}/sheet")).Ok().GetProperty("outputs").EnumerateArray().Select(output => output.GetProperty("document"))
            .Single(found => found.GetProperty("id").GetGuid() == document);
        (await facilitator.PutAsync($"/api/steps/{measure}/documents/{document}", new { name = read.GetProperty("name").GetString(), medium = "file" }, StepSheets.VersionOf(read))).Ok();
        var change = Assert.Single((await DifferenceAsync(reader, project, milestone, "current")).GetProperty("changes").EnumerateArray());
        Assert.Equal(("document", "changed", "Relevé", ProjectTranslations.Of("en", "Relevé"), "[\"medium\"]"),
            (change.GetProperty("object").GetString(), change.GetProperty("nature").GetString(), TextOf(change, "before"), TextOf(change, "after"), change.GetProperty("fields").GetRawText()));
    }

    /// <summary>A note on each kind of object, a photo and a step marked « to check » since the milestone: the two states are the same.</summary>
    [Theory]
    [MemberData(nameof(Engines.All), MemberType = typeof(Engines))]
    public async Task The_notes_the_photos_and_the_marks_to_check_added_since_a_milestone_are_no_difference(EngineKind kind)
    {
        var (project, measure, check, _) = await ProjectAsync(kind);
        var milestone = IdOf(await SetAsync(project, "Avant l’atelier")).ToString();
        var photo = CapturePhotos.Png(640, 480);
        await NoteAsync(project, new CreateNoteRequest(project.RootMapId, null, null, "Tableau du matin"));
        await NoteAsync(project, new CreateNoteRequest(null, measure, null, "Cote à reprendre", 40, -120, "red"));
        await CoreGestures.RunAsync(project, (workspace, context) => AttachmentOperations.Attach(workspace, context,
            new AttachRequest(project.RootMapId, "photo", "tableau.png", "image/png", CoreGestures.MarkOf(photo), photo.Length, 640, 480)).Id, photo);
        await CoreGestures.RunAsync(project, (workspace, _) =>
        {
            workspace.Put(workspace.LiveStep(check) with { NeedsReview = true });
            return check;
        });
        using var facilitator = project.Facilitator;
        using var reader = project.Reader;
        // The three are there: what the comparison says nothing of is really written.
        var copy = (await reader.GetAsync($"/api/projects/{project.Id}/pmap")).Body;
        Assert.All(new[] { "Tableau du matin", "Cote à reprendre", "\"needs_review\": true" }, text => Assert.Contains(text, copy, StringComparison.Ordinal));

        foreach (var client in new[] { facilitator, reader })
        {
            var difference = await DifferenceAsync(client, project, milestone, "current");
            Assert.True(difference.GetProperty("is_empty").GetBoolean(), difference.GetRawText());
            Assert.Equal((0, 0, 0), (difference.GetProperty("changes").GetArrayLength(), difference.GetProperty("counts").GetArrayLength(), difference.GetProperty("texts_not_compared").GetInt32()));
        }
    }

    private static Task<Guid> NoteAsync(ApiProject project, CreateNoteRequest note) =>
        CoreGestures.RunAsync(project, (workspace, context) => NoteOperations.Create(workspace, context, MemberRole.Facilitator, note).Id);
}
