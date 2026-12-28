// ProjectSearchTranslatedTests.cs
// The search in what the 3.6 adds (lot 13, cadrage 3.14): the actor of a sheet, the notes, the description of the project, the pain points raised on no step, and every text in the language shown, tools included; a translation of a draft never found by whoever does not see the draft.

using System.Text.Json;
using Topogenia.Application.Ports;
using Topogenia.Application.Search;
using Topogenia.Application.Sheets;
using Topogenia.Application.Tests.Support;
using Topogenia.Domain.Model;
using Topogenia.Domain.Sheets;
using Topogenia.Domain.Values;
using static Topogenia.Application.Tests.Search.SearchFixture;

namespace Topogenia.Application.Tests.Search;

public sealed class ProjectSearchTranslatedTests
{
    private static async Task FillAsync(TestProject project, Guid stepId, string actor, string purpose, string line)
    {
        var fields = new Dictionary<string, SheetFieldValue?>
        {
            [SheetContentReader.ActorKey] = new(actor, null), [SheetContentReader.PurposeKey] = new(purpose, null), [SheetContentReader.ToolsKey] = new("Balance", null),
        };
        await project.Runner.RunAsync(new SaveSheetCommand(stepId, new SheetInput(fields, [new ProcedureLine(line, "Balance", null)], "Sans gants.")), Token);
    }

    private static void Translate(TestProject project, TranslationObject type, Guid id, TranslationField field, string text) =>
        project.Database.Add(new Translation(type, id, field, "ja", text, TranslationSource.Manual, TestProject.Now, project.Facilitator.Id));

    private static Guid AddNote(TestProject project, string text, Guid? mapId = null, Guid? stepId = null, Guid? flowId = null, int rank = 0)
    {
        var id = project.NextId();
        project.Database.Add(new MapNote(id, project.ProjectId, mapId, stepId, flowId, text, "fr", null, null, rank, false, null, TestProject.Now, project.Facilitator.Id,
            null, null, null, null, 1));
        return id;
    }

    /// <summary>A step whose sheet is translated into Japanese in every text, its tool included.</summary>
    private static async Task<(TestProject Project, Guid Step)> TranslatedAsync()
    {
        var project = new TestProject();
        var step = Named(project, project.Step(0), "Mesurer");
        await FillAsync(project, step, "Équipe du matin", "Relever la cote", "Noter la cote");
        var sheet = project.Database.All<StepSheet>().Single(found => found.StepId == step);
        Translate(project, TranslationObject.Sheet, sheet.Id, TranslationField.Actor, "朝の班");
        Translate(project, TranslationObject.Sheet, sheet.Id, TranslationField.Purpose, "寸法を読む");
        Translate(project, TranslationObject.Sheet, sheet.Id, TranslationField.FreeText, "手袋なし");
        Translate(project, TranslationObject.Operation, project.Database.All<SheetOperation>().Single(found => found.SheetId == sheet.Id).Id, TranslationField.Text, "寸法を書く");
        Translate(project, TranslationObject.Tool, project.Database.All<ProjectTool>().Single(found => found.Name == "Balance").Id, TranslationField.Name, "天秤");
        return (project, step);
    }

    [Fact]
    public async Task Each_text_of_a_sheet_is_found_in_the_language_shown_and_in_its_language_of_origin()
    {
        var (project, step) = await TranslatedAsync();
        foreach (var (kind, shown, origin) in new[]
        {
            (SearchKind.Actor, "朝の班", "Équipe du matin"), (SearchKind.Purpose, "寸法を読む", "Relever la cote"), (SearchKind.FreeText, "手袋なし", "Sans gants."),
            (SearchKind.Procedure, "寸法を書く", "Noter la cote"), (SearchKind.Tool, "天秤", "Balance"),
        })
        {
            var hit = Assert.Single(Hits(await SearchAsync(project, shown, "ja")));
            Assert.Equal((kind, shown, "ja", step), (hit.Kind, hit.Text, hit.Language, hit.StepId));
            var original = Assert.Single(Hits(await SearchAsync(project, origin, "ja")));
            Assert.Equal((kind, origin, "fr"), (original.Kind, original.Text, original.Language));
            // Another language shown: the Japanese text is not on the screen, it is not found.
            Assert.Equal(0, (await SearchAsync(project, shown, "en")).Total);
        }
    }

    [Fact]
    public async Task A_translation_of_a_draft_is_found_by_whoever_sees_the_draft_alone()
    {
        var (project, step) = await TranslatedAsync();
        project.ActingAs(project.Reader);
        foreach (var word in new[] { "朝の班", "寸法", "手袋なし", "天秤", "matin", "cote", "Balance" })
            Assert.Equal(0, (await SearchAsync(project, word, "ja")).Total);

        await ValidateAsync(project, step);
        Assert.Equal(2, (await SearchAsync(project, "寸法", "ja")).Total);
        // The draft moves on, and its translation with it: the reader finds what he reads, the facilitator what he sees.
        project.ActingAs(project.Facilitator);
        await FillAsync(project, step, "Équipe du soir", "Relever la cote", "Noter la cote");
        var sheet = project.Database.All<StepSheet>().Single(found => found.StepId == step);
        Translate(project, TranslationObject.Sheet, sheet.Id, TranslationField.Actor, "夜の班");
        Assert.Equal((1, 0), ((await SearchAsync(project, "夜の班", "ja")).Total, (await SearchAsync(project, "朝の班", "ja")).Total));
        project.ActingAs(project.Reader);
        Assert.Equal((0, 0), ((await SearchAsync(project, "夜の班", "ja")).Total, (await SearchAsync(project, "soir", "ja")).Total));
        Assert.Equal("Équipe du matin", Assert.Single(Hits(await SearchAsync(project, "matin", "ja"))).Text);
    }

    [Fact]
    public async Task The_one_pass_and_the_rule_step_by_step_find_the_same_in_the_language_shown()
    {
        var (project, step) = await TranslatedAsync();
        await ValidateAsync(project, step);
        await FillAsync(project, step, "Équipe du soir", "Relever la cote deux fois", "Noter la cote");
        var workspace = (await new InMemoryWorkspaceStore(project.Database).LoadAsync(project.ProjectId,
            WorkspaceContent.Sheets | WorkspaceContent.Documents | WorkspaceContent.Translations, Token))!;
        foreach (var (user, role) in new[] { (project.Facilitator, MemberRole.Facilitator), (project.Contributor, MemberRole.Contributor), (project.Reader, MemberRole.Reader) })
        {
            foreach (var word in new[] { "寸法", "天秤", "cote", "班", "équipe" })
            {
                var everyStep = ProjectSearchWalk.Run(workspace, new SearchRequest(SearchTerms.Of(word)!, "ja", null), found => SheetRights.ViewerOf(workspace, found, role, user.Id), narrowed: false);
                Assert.Equal(JsonSerializer.Serialize(everyStep), JsonSerializer.Serialize(await SearchAsync(project.ActingAs(user), word, "ja")));
            }
        }
    }

    [Fact]
    public async Task The_actor_that_is_the_name_of_its_lane_is_found_once_by_the_lane()
    {
        var project = new TestProject();
        RenameLane(project, project.LaneId, "Accueil");
        foreach (var (column, label) in new[] { (0, "Un"), (1, "Deux") })
            await FillAsync(project, Named(project, project.Step(column), label), "Accueil", "Finalité", "Ligne");
        Assert.Equal([SearchKind.Lane], Hits(await SearchAsync(project, "Accueil")).Select(hit => hit.Kind));
    }

    [Fact]
    public async Task The_notes_are_found_with_what_bears_them_and_in_the_language_shown()
    {
        var project = new TestProject();
        var (first, second) = (project.Step(0), project.Step(1));
        var flow = project.Flow(first, second);
        var header = AddNote(project, "Légende du tableau", mapId: project.RootMapId);
        var onStep = AddNote(project, "Mot du tableau", stepId: first);
        var onFlow = AddNote(project, "Trait du tableau", flowId: flow);
        Translate(project, TranslationObject.Note, onStep, TranslationField.Text, "表の言葉");
        project.ActingAs(project.Reader);

        var hits = Hits(await SearchAsync(project, "tableau", "ja"));
        Assert.Equal([(SearchKind.Note, header, null, null), (SearchKind.Note, onStep, first, null), (SearchKind.Note, onFlow, null, flow)],
            hits.Select(hit => (hit.Kind, hit.NoteId!.Value, hit.StepId, hit.FlowId)));
        Assert.Equal((null, "fr"), (hits[0].StepCode, hits[0].Language));
        Assert.NotNull(hits[1].StepCode);
        var translated = Assert.Single(Hits(await SearchAsync(project, "言葉", "ja")));
        Assert.Equal(("表の言葉", "ja", onStep), (translated.Text, translated.Language, translated.NoteId!.Value));
    }

    [Fact]
    public async Task The_description_of_the_project_and_the_pain_points_of_no_step_are_found_on_the_root_map()
    {
        var project = new TestProject();
        project.Database.Add(project.Database.All<Project>().Single() with { Description = "De la commande au départ" });
        Translate(project, TranslationObject.Project, project.ProjectId, TranslationField.Description, "依頼から出発まで");
        var point = AddPainPoint(project, null, "PRJ-I09", "Attente au départ", action: "Prévenir plus tôt");
        Translate(project, TranslationObject.PainPoint, point, TranslationField.Action, "早く知らせる");
        project.ActingAs(project.Reader);

        var hits = Hits(await SearchAsync(project, "départ"));
        Assert.Equal([(SearchKind.Description, "De la commande au départ"), (SearchKind.PainPoint, "Attente au départ")], hits.Select(hit => (hit.Kind, hit.Text)));
        Assert.Equal((null, null, PainPointStatus.Reported), (hits[1].StepId, hits[1].StepCode, hits[1].Status!.Value));
        Assert.Equal((SearchKind.Description, "ja"), Assert.Single(Hits(await SearchAsync(project, "出発", "ja")).Select(hit => (hit.Kind, hit.Language))));
        Assert.Equal((SearchKind.Action, "早く知らせる"), Assert.Single(Hits(await SearchAsync(project, "知らせる", "ja")).Select(hit => (hit.Kind, hit.Text))));
    }

    [Fact]
    public async Task A_document_and_a_pain_point_are_found_by_their_translation()
    {
        var project = new TestProject();
        var step = project.Step(0);
        Translate(project, TranslationObject.Document, AddDocument(project, step, "Relevé"), TranslationField.Name, "記録");
        Translate(project, TranslationObject.PainPoint, AddPainPoint(project, step, "PRJ-I08", "Relevé perdu"), TranslationField.Description, "記録の紛失");
        Assert.Equal([(SearchKind.Document, "記録", "ja"), (SearchKind.PainPoint, "記録の紛失", "ja")],
            Hits(await SearchAsync(project, "記録", "ja")).Select(hit => (hit.Kind, hit.Text, hit.Language)));
        Assert.Equal(["Relevé", "Relevé perdu"], Hits(await SearchAsync(project, "relevé", "ja")).Select(hit => hit.Text));
    }
}
