// ProjectSearchWidenedTests.cs
// The search widened (ADR 132, F-222): the names and summaries of the maps and the labels of the flows seen by every member, the purpose, the procedure and the free text of a sheet under the rule of the sheets for each role, the count made after that rule.

using Topogenia.Application.Search;
using Topogenia.Application.Sheets;
using Topogenia.Application.Tests.Support;
using Topogenia.Domain.Model;
using Topogenia.Domain.Sheets;
using Topogenia.Domain.Values;
using static Topogenia.Application.Tests.Search.SearchFixture;

namespace Topogenia.Application.Tests.Search;

public sealed class ProjectSearchWidenedTests
{
    /// <summary>Saves the draft of a sheet as the facilitator: its purpose, one line of the procedure, its free text.</summary>
    private static async Task TextsAsync(TestProject project, Guid stepId, string purpose, string line, string? freeText)
    {
        var user = project.CurrentUser.User;
        project.ActingAs(project.Facilitator);
        var fields = new Dictionary<string, SheetFieldValue?> { [SheetContentReader.PurposeKey] = new(purpose, null) };
        await project.Runner.RunAsync(new SaveSheetCommand(stepId, new SheetInput(fields, [new ProcedureLine(line, null, null)], freeText)), Token);
        project.CurrentUser.User = user;
    }

    private static void Summarize(TestProject project, Guid mapId, string text) =>
        project.Database.Add(new MapSummary(project.NextId(), mapId, text, "fr", SummaryOrigin.Manual, null, "fingerprint", TestProject.Now,
            project.Facilitator.Id, null, null, 1));

    private static Guid Labelled(TestProject project, Guid source, Guid target, string? label, Guid? mapId = null)
    {
        var id = project.Flow(source, target, mapId);
        project.Database.Add(project.Database.Get<Flow>(Flow.KeyOf(id)) with { Label = label });
        return id;
    }

    private static IReadOnlyList<(SearchKind Kind, string Text)> KindsAndTexts(ProjectSearchView view) =>
        [.. Hits(view).Select(hit => (hit.Kind, hit.Text))];

    [Fact]
    public async Task Names_and_summaries_of_maps_and_labels_of_flows_are_found_by_every_member_a_flow_leading_to_itself()
    {
        var project = new TestProject();
        RenameMap(project, project.RootMapId, "Commandes clients");
        Summarize(project, project.RootMapId, "Les commandes reçues puis livrées");
        var receive = Named(project, project.Step(0), "Recevoir");
        var deliver = Named(project, project.Step(1), "Livrer");
        var check = Named(project, project.Step(2), "Contrôler");
        // Written before the other: the order of the records does not make the order of the results.
        var late = Labelled(project, deliver, check, "Commande en retard");
        var complete = Labelled(project, receive, deliver, "Commande complète");
        Labelled(project, check, receive, null);
        var gone = Labelled(project, check, deliver, "Commande annulée");
        project.Database.Add(project.Database.Get<Flow>(Flow.KeyOf(gone)) with { DeletedAt = TestProject.Now, DeletionBatchId = project.NextId() });
        var (detail, detailLane) = project.SubMap(deliver);
        RenameMap(project, detail, "Livraison des commandes");
        var pack = Named(project, project.Step(0, laneId: detailLane, mapId: detail), "Emballer");
        var ship = Named(project, project.Step(1, laneId: detailLane, mapId: detail), "Expédier");
        var below = Labelled(project, pack, ship, "Commande prête", detail);

        foreach (var user in new[] { project.Reader, project.Contributor, project.Facilitator, project.Admin })
        {
            project.ActingAs(user);
            var view = await SearchAsync(project, "commande");
            Assert.Equal(
                [(1, SearchKind.Map, "Commandes clients"), (1, SearchKind.Summary, "Les commandes reçues puis livrées"),
                 (1, SearchKind.Flow, "Commande complète"), (1, SearchKind.Flow, "Commande en retard"),
                 (2, SearchKind.Map, "Livraison des commandes"), (2, SearchKind.Flow, "Commande prête")],
                Found(view));
            Assert.Equal(6, view.Total);
            var hits = Hits(view);
            Assert.All(hits, hit => Assert.Equal((null, null, "fr"), (hit.StepId, hit.LaneId, hit.Language)));
            Assert.Equal(new Guid?[] { null, null, complete, late, null, below }, hits.Select(hit => hit.FlowId));
            Assert.All(hits, hit => Assert.Null(hit.StepCode));
            Assert.Equal((0, 8), (hits[2].Start, hits[2].Length));
        }
        // The fold of ADR 110 point 3, several words in one label.
        Assert.Equal([(SearchKind.Flow, "Commande complète")], KindsAndTexts(await SearchAsync(project, "COMPLETE commande")));
        Assert.Equal(0, (await SearchAsync(project, "annulee")).Total);
    }

    [Fact]
    public async Task Maps_summaries_and_flows_are_searched_in_the_language_shown_then_in_their_language_of_origin()
    {
        var project = new TestProject();
        RenameMap(project, project.RootMapId, "Commandes clients");
        Translate(project, TranslationObject.Map, project.RootMapId, "en", "Customer orders");
        Summarize(project, project.RootMapId, "Les commandes livrées");
        Translate(project, TranslationObject.Summary, project.RootMapId, "en", "Orders delivered");
        var receive = Named(project, project.Step(0), "Recevoir");
        var deliver = Named(project, project.Step(1), "Livrer");
        var complete = Labelled(project, receive, deliver, "Commande complète");
        Translate(project, TranslationObject.Flow, complete, "en", "Complete order");
        Translate(project, TranslationObject.Flow, complete, "de", "Vollständige Bestellung");

        Assert.Equal([(SearchKind.Map, "Customer orders", "en"), (SearchKind.Summary, "Orders delivered", "en"), (SearchKind.Flow, "Complete order", "en")],
            Hits(await SearchAsync(project, "order", "en")).Select(hit => (hit.Kind, hit.Text, hit.Language)));
        Assert.Equal([(SearchKind.Map, "Commandes clients", "fr"), (SearchKind.Summary, "Les commandes livrées", "fr"), (SearchKind.Flow, "Commande complète", "fr")],
            Hits(await SearchAsync(project, "commande", "en")).Select(hit => (hit.Kind, hit.Text, hit.Language)));
        Assert.Equal(0, (await SearchAsync(project, "bestellung", "en")).Total);
        Assert.Equal(0, (await SearchAsync(project, "order")).Total);
        // A flow takes the language of the step it leaves (TranslationRules.Original): a step written in English.
        project.Database.Add(project.Database.Get<Step>(Step.KeyOf(receive)) with { SourceLanguage = "en" });
        Assert.Equal("en", Assert.Single(Hits(await SearchAsync(project, "complète"))).Language);
    }

    [Fact]
    public async Task A_reader_finds_the_purpose_procedure_and_free_text_of_the_validated_version_never_those_of_a_draft()
    {
        var project = new TestProject();
        var validated = project.Step(0);
        await TextsAsync(project, validated, "Payer la facture", "Saisir la facture", "Facture reçue par courrier");
        await ValidateAsync(project, validated);
        await TextsAsync(project, validated, "Payer le devis", "Saisir le devis", "Devis confidentiel");
        var never = project.Step(1);
        await TextsAsync(project, never, "Préparer le devis", "Chiffrer le devis", "Devis secret");

        project.ActingAs(project.Reader);
        var view = await SearchAsync(project, "facture");
        Assert.Equal([(SearchKind.Purpose, "Payer la facture"), (SearchKind.Procedure, "Saisir la facture"), (SearchKind.FreeText, "Facture reçue par courrier")],
            KindsAndTexts(view));
        Assert.All(Hits(view), hit => Assert.Equal((validated, "PRJ-E001", "Étape 0", "fr"), (hit.StepId!.Value, hit.StepCode, hit.Step!.Text, hit.Language)));
        Assert.Equal([(9, 7), (10, 7), (0, 7)], Hits(view).Select(hit => (hit.Start, hit.Length)));
        foreach (var hidden in new[] { "devis", "confidentiel", "secret", "chiffrer", "preparer", "payer devis" })
        {
            var nothing = await SearchAsync(project, hidden);
            Assert.Equal((0, 0), (nothing.Total, nothing.Maps.Count));
        }
        foreach (var user in new[] { project.Facilitator, project.Admin })
        {
            project.ActingAs(user);
            Assert.Equal(
                [(validated, SearchKind.Purpose, "Payer le devis"), (validated, SearchKind.Procedure, "Saisir le devis"), (validated, SearchKind.FreeText, "Devis confidentiel"),
                 (never, SearchKind.Purpose, "Préparer le devis"), (never, SearchKind.Procedure, "Chiffrer le devis"), (never, SearchKind.FreeText, "Devis secret")],
                Hits(await SearchAsync(project, "devis")).Select(hit => (hit.StepId!.Value, hit.Kind, hit.Text)));
            Assert.Equal(0, (await SearchAsync(project, "facture")).Total);
        }
    }

    [Fact]
    public async Task A_contributor_finds_the_draft_texts_of_the_steps_he_fills_and_the_validated_ones_where_he_does_not()
    {
        var project = new TestProject();
        project.Database.Add(project.Database.Get<Lane>(Lane.KeyOf(project.LaneId)) with { ActorUserId = project.Contributor.Id });
        var other = AddLane(project, project.RootMapId, "Comptabilité");
        var assigned = project.Step(0, assignee: project.Contributor.Id, laneId: other);
        var held = project.Step(1);
        var elsewhere = project.Step(2, laneId: other);
        foreach (var step in new[] { assigned, held, elsewhere })
        {
            await TextsAsync(project, step, "But ancien", "Ligne ancienne", "Texte ancien");
            await ValidateAsync(project, step);
            await TextsAsync(project, step, "But nouveau", "Ligne nouvelle", "Texte nouveau");
        }

        project.ActingAs(project.Contributor);
        Assert.Equal([assigned, assigned, assigned, held, held, held], Hits(await SearchAsync(project, "nouv")).Select(hit => hit.StepId!.Value));
        Assert.Equal([elsewhere, elsewhere, elsewhere], Hits(await SearchAsync(project, "ancien")).Select(hit => hit.StepId!.Value));
        Assert.Equal([SearchKind.Purpose, SearchKind.Procedure, SearchKind.FreeText], Hits(await SearchAsync(project, "ancien")).Select(hit => hit.Kind));
        project.ActingAs(project.Reader);
        Assert.Equal(9, (await SearchAsync(project, "ancien")).Total);
        Assert.Equal(0, (await SearchAsync(project, "nouv")).Total);
    }

    [Fact]
    public async Task The_count_is_made_after_the_rule_and_a_map_whose_words_are_all_hidden_is_not_given()
    {
        var project = new TestProject();
        var seen = Named(project, project.Step(0), "Relance client");
        var hiddenHere = project.Step(1);
        await TextsAsync(project, hiddenHere, "Relance du brouillon", "Relance écrite", "Relance au brouillon");
        var (detail, detailLane) = project.SubMap(seen);
        foreach (var column in Enumerable.Range(0, 5))
            await TextsAsync(project, project.Step(column, laneId: detailLane, mapId: detail), "Relance cachée", "Relance cachée", "Relance cachée");

        project.ActingAs(project.Reader);
        foreach (Guid? asked in new Guid?[] { null, detail })
        {
            var view = await SearchAsync(project, "relance", mapId: asked);
            Assert.Equal([(1, SearchKind.Step, "Relance client")], Found(view));
            Assert.Equal(1, view.Total);
            Assert.Equal([project.RootMapId], view.Maps.Select(map => map.MapId));
        }
        project.ActingAs(project.Facilitator);
        Assert.Equal(1 + 3 + (5 * 3), (await SearchAsync(project, "relance")).Total);
    }

    [Fact]
    public async Task Several_words_are_found_in_one_text_of_a_sheet_and_a_step_without_content_has_no_text()
    {
        var project = new TestProject();
        var pay = project.Step(0);
        await TextsAsync(project, pay, "Payer la facture", "Saisir la facture", "Reçue par courrier");
        var start = project.Step(1);
        await TextsAsync(project, start, "Ouvrir le courrier", "Trier le courrier", "Courrier du matin");
        Retype(project, start, StepType.Start);

        Assert.Equal([(SearchKind.Purpose, "Payer la facture")], KindsAndTexts(await SearchAsync(project, "facture payer")));
        foreach (var spread in new[] { "payer saisir", "facture courrier", "payer recue" })
            Assert.Equal(0, (await SearchAsync(project, spread)).Total);
        Assert.Equal([(SearchKind.FreeText, "Reçue par courrier")], KindsAndTexts(await SearchAsync(project, "courrier")));
        foreach (var type in new[] { StepType.End, StepType.Parallel, StepType.Inclusive })
        {
            Retype(project, pay, type);
            Assert.Equal(0, (await SearchAsync(project, "facture")).Total);
        }
    }
}
