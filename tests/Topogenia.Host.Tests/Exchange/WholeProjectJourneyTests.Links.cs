// WholeProjectJourneyTests.Links.cs
// The links of the journey of a whole project (lot 13): the change after the milestone, the package and its import, the milestone opened, the comparison, the target state, the duplication, the copy .pmap opened again.

using System.IO.Compression;
using System.Text.Json;
using System.Text.Json.Nodes;
using Topogenia.Domain.Attachments;
using Topogenia.Domain.Notes;
using Topogenia.Domain.Values;
using Topogenia.Host.Tests.Api;
using Topogenia.Host.Tests.Infrastructure;
using Topogenia.Host.Tests.Milestones;
using Topogenia.Host.Tests.Steps;
using Topogenia.Interchange.Tests.Support;

namespace Topogenia.Host.Tests.Exchange;

public sealed partial class WholeProjectJourneyTests
{
    /// <summary>
    /// After the milestone: a step renamed and translated again, the sheet of another validated a second time, which deposits
    /// the translations of its first version, and so for the sheet of the English step; the note of a step written again,
    /// the note of the header and a photo removed, a photo added; a lane given another colour (no gesture changes the ink
    /// of a note); the summary of the root map confirmed, the insertion of the English process having made it stale.
    /// </summary>
    private static async Task ChangeAsync(Scene scene)
    {
        var project = scene.Project;
        using var facilitator = project.Facilitator;
        (await facilitator.PatchAsync($"/api/steps/{scene.Check}", new { label = "Contrôler l’écart" }, await project.StepVersionAsync(scene.Check))).Ok();
        (await facilitator.PutAsync($"/api/steps/{scene.Check}/translations", new { translations = new { en = "Inspect the gap", ja = "誤差を検査する" } },
            await project.StepVersionAsync(scene.Check))).Ok();
        await ValidateAsync(facilitator, scene.Measure, MeasureSheet("Relever deux cotes de la pièce"));
        await ValidateAsync(facilitator, scene.English, EnglishSheet);
        await FillAsync(facilitator, project, original => original == "Check the caliper twice.");
        await CoreGestures.RunAsync(project, (workspace, context) => NoteOperations.Edit(workspace, context, MemberRole.Facilitator, scene.StepNote, "Deux cotes à reprendre").Id);
        await CoreGestures.RunAsync(project, (workspace, context) => NoteOperations.Delete(workspace, context, MemberRole.Facilitator, scene.HeaderNote));
        await CoreGestures.RunAsync(project, (workspace, context) => AttachmentOperations.Remove(workspace, context, scene.LossyPhoto));
        await PhotoAsync(project, project.RootMapId, "atelier.webp", "image/webp", RealImages.Files[2]);
        (await facilitator.PatchAsync($"/api/lanes/{scene.Inspection}", new { color = "#3366AA" }, await project.LaneVersionAsync(scene.Inspection))).Ok();
        (await facilitator.PutAsync($"/api/maps/{project.RootMapId}/summaries", new { summaries = new[] { new { map_id = project.RootMapId, text = "De la mesure au classement." } } })).Ok();
    }

    /// <summary>The package of the project, with its people or without, in the format 2.6 with the four contents (three live, one the milestone alone cites), imported as a new project.</summary>
    private static async Task<Guid> ImportedAsync(ApiProject project, bool people)
    {
        using var facilitator = project.Facilitator;
        using var admin = project.Admin;
        var package = (await facilitator.PostAsync($"/api/projects/{project.Id}/export", new { without_people = !people, with_milestones = true })).Bytes;
        using (var archive = new ZipArchive(new MemoryStream(package), ZipArchiveMode.Read))
        {
            using var manifest = JsonDocument.Parse(archive.GetEntry("manifest.json")!.Open());
            Assert.Equal("2.6", manifest.RootElement.GetProperty("formatVersion").GetString());
            for (var rank = 0; rank < RealImages.Files.Count; rank++)
            {
                using var content = new MemoryStream();
                await using var entry = archive.Entries.Single(found => found.FullName.StartsWith($"attachments/{RealImages.Files[rank].Mark}", StringComparison.Ordinal)).Open();
                await entry.CopyToAsync(content, Token);
                Assert.Equal(RealImages.Files[rank].Content, content.ToArray());
            }
        }
        return (await admin.SendAsync(HttpMethod.Post, $"/api/projects/import?code={ApiProject.NewCode()}&with_members={(people ? "true" : "false")}", package, null)).Ok(201).GetProperty("id").GetGuid();
    }

    private static async Task<Guid> OpenedAsync(ApiClient admin, Guid project, Guid milestone) =>
        (await admin.PostAsync(MilestoneCalls.Open(project, milestone), new { code = ApiProject.NewCode() })).Ok(201).GetProperty("id").GetGuid();

    private static async Task<JsonElement> OnlyMilestoneAsync(ApiClient admin, Guid project) =>
        Assert.Single(MilestoneCalls.Of((await admin.GetAsync(MilestoneCalls.MilestonesUrl(project))).Ok()));

    /// <summary>The milestone came with the package: opened from the imported project, it gives back the whole project of before the change, without its people: a frozen content never names anyone.</summary>
    private static async Task MilestoneOpensAsync(ApiClient admin, ApiHost host, Guid imported, Seen before)
    {
        var milestone = await OnlyMilestoneAsync(admin, imported);
        Assert.Equal(Milestone, milestone.GetProperty("name").GetString());
        AssertSame(WithoutPeople(before), await SeenAsync(host, await OpenedAsync(admin, imported, MilestoneCalls.IdOf(milestone))));
    }

    /// <summary>
    /// Before and after, on the imported project: the milestone and the current state differ by the step renamed and the
    /// purposes written again, the English one compared in its own language, each side read with its own words. The notes
    /// and the photos are tools of work, not the state of the process: the comparison leaves them out (lot 13 cadrage
    /// 3.13), as it does the colour of a lane (ADR 121).
    /// </summary>
    private static async Task ComparedAsync(ApiClient admin, Guid imported)
    {
        var milestone = MilestoneCalls.IdOf(await OnlyMilestoneAsync(admin, imported)).ToString();
        var compared = (await admin.GetAsync(MilestoneCalls.Comparison(imported, milestone, "current"))).Ok();
        Assert.Equal(
            [("step", "changed", "Vérifier l’écart", "Contrôler l’écart", "label"), ("sheet", "changed", "Mesurer la pièce", "Mesurer la pièce", "purpose"),
                ("sheet", "changed", "Set the gauge block", "Set the gauge block", "purpose")],
            compared.GetProperty("difference").GetProperty("changes").EnumerateArray().Select(change => (change.GetProperty("object").GetString(), change.GetProperty("nature").GetString(),
                change.GetProperty("before").GetProperty("text").GetString(), change.GetProperty("after").GetProperty("text").GetString(),
                string.Join(',', change.GetProperty("fields").EnumerateArray().Select(field => field.GetString())))));
        Assert.Equal((0, "fr", "fr"), (compared.GetProperty("difference").GetProperty("texts_not_compared").GetInt32(),
            compared.GetProperty("difference").GetProperty("before_language").GetString(), compared.GetProperty("difference").GetProperty("after_language").GetString()));
        foreach (var (state, label) in new[] { (milestone, "Vérifier l’écart"), ("current", "Contrôler l’écart") })
        {
            var labels = (await admin.GetAsync(MilestoneCalls.StateMap(imported, state))).Ok().GetProperty("view").GetProperty("steps").EnumerateArray()
                .Select(step => step.GetProperty("label").GetString()!);
            Assert.Equal([label, "Classer le relevé", "Mesurer la pièce", "Étalonnage"], labels.OrderByDescending(found => found == label).ThenBy(found => found, StringComparer.Ordinal));
        }
    }

    /// <summary>
    /// The target state holds the whole project under a name of its own, whose translations are not of it; compared with its
    /// state of origin, nothing differs yet, and that state of origin, opened, holds the same.
    /// </summary>
    private static async Task TargetAsync(ApiClient admin, ApiHost host, Guid imported, Seen after)
    {
        var target = (await admin.PostAsync($"/api/projects/{imported}/target", new { code = ApiProject.NewCode(), name = "Relevés, état cible", label = "État d’origine" }))
            .Ok(201).GetProperty("id").GetGuid();
        AssertSame(WithoutName(after), WithoutName(await SeenAsync(host, target)));

        var origin = await OnlyMilestoneAsync(admin, target);
        Assert.Equal(("État d’origine", "origin"), (origin.GetProperty("name").GetString(), origin.GetProperty("kind").GetString()));
        var compared = (await admin.GetAsync(MilestoneCalls.Comparison(target, MilestoneCalls.IdOf(origin).ToString(), "current"))).Ok();
        Assert.True(compared.GetProperty("difference").GetProperty("is_empty").GetBoolean());
        AssertSame(WithoutPeople(WithoutName(after)), WithoutName(await SeenAsync(host, await OpenedAsync(admin, target, MilestoneCalls.IdOf(origin)))));
    }

    /// <summary>
    /// What a file opened gives, whatever it carries: one author, the one who opens it, a draft of every sheet, no photo;
    /// and each translation held for written by a person and confirmed, the file saying neither its source nor its witness.
    /// </summary>
    private static void AssertOpened(Seen seen)
    {
        Assert.All(seen.Authors, line => Assert.EndsWith($"|{Importer}", line, StringComparison.Ordinal));
        Assert.Empty(seen.Versions);
        Assert.Empty(seen.Photos);
        Assert.Equal("[]", seen.Settings[2]);
        Assert.All(seen.Texts.Select(text => JsonNode.Parse(text)!), text =>
        {
            Assert.Equal("fr", text["language"]!.GetValue<string>());
            Assert.Empty(text["stale"]!.AsArray());
            Assert.All(text["sources"]!.AsObject(), source => Assert.Equal("manual", source.Value!.GetValue<string>()));
        });
    }

    /// <summary>
    /// The duplication keeps the maps, the notes with their place, their ink and their order, the marks « to check », what
    /// is said in presentation, the rules and the texts of all of it in the three languages. What it leaves out is a
    /// written rule, stated by <see cref="AsDuplicate"/> so that a change of it is seen.
    /// </summary>
    private static async Task DuplicatedAsync(ApiClient admin, ApiHost host, Guid imported, Seen after)
    {
        var copy = (await admin.PostAsync($"/api/projects/{imported}/duplicate", new { code = ApiProject.NewCode() })).Ok(201).GetProperty("id").GetGuid();
        var seen = await SeenAsync(host, copy);

        AssertOpened(seen);
        Assert.All(seen.Sheets, sheet => Assert.Contains("\"status\":\"empty\"", sheet, StringComparison.Ordinal));
        Assert.Empty(seen.Tools);
        AssertSame(AsDuplicate(WithoutPeople(after)), AsDuplicate(seen));
    }

    /// <summary>
    /// The copy .pmap, opened again, gives back what a duplication does and, on option, the content of every sheet with its
    /// documents, its pain points, the rules it cites and the names of the tools; the English process comes back in French,
    /// its English words beside. What the format leaves out is stated by <see cref="AsFile"/>.
    /// </summary>
    private static async Task CopiedAsync(ApiClient admin, ApiHost host, Guid imported, Seen after)
    {
        var file = (await admin.GetAsync($"/api/projects/{imported}/pmap?with_sheets=true")).Body;
        Assert.Contains("\"version\": \"1.7\"", file, StringComparison.Ordinal);
        var opened = (await admin.PostAsync("/api/projects/import-pmap", new { content = file, code = ApiProject.NewCode() })).Ok(201).GetProperty("id").GetGuid();
        var seen = await SeenAsync(host, opened);

        AssertOpened(seen);
        Assert.Equal(["Gauge block", "Pied à coulisse", "Tableur"], seen.Tools.Select(tool => JsonNode.Parse(tool)!["original"]!.GetValue<string>()));
        AssertSame(AsFile(WithoutPeople(after)), AsFile(seen));
    }
}
