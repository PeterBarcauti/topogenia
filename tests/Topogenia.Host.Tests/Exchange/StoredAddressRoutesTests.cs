// StoredAddressRoutesTests.cs
// A document whose address a 3.4 base keeps past the rule of the entry (audit CYB-02, lot 12 C7, lot 14 K5): an invisible character is taken out by the copy and the target state; a deceptive address refuses the copy, the opening of a .pmap, the target state, the import and a milestone, each refusal naming the document and the code of its step after the rule of the address (lot 14 K7); the preview counts the remote addresses of the milestones.

using System.Text.Json;
using Microsoft.Extensions.DependencyInjection;
using Topogenia.Application.Ports;
using Topogenia.Domain.Model;
using Topogenia.Domain.Workspace;
using Topogenia.Host.Tests.Infrastructure;
using Topogenia.Host.Tests.Steps;
using Topogenia.Persistence.Tests.Infrastructure;
using static Topogenia.Host.Tests.Milestones.MilestoneCalls;

namespace Topogenia.Host.Tests.Exchange;

public sealed class StoredAddressRoutesTests(ApiHosts hosts) : IClassFixture<ApiHosts>
{
    private const string Clean = "https://exemple.invalid/formulaire";

    /// <summary>The address as a 3.4 base may keep it: a zero width space pasted inside it, which the 3.4 accepted.</summary>
    private const string Kept = "https://exemple.invalid/​formulaire";

    /// <summary>An address the 3.4 accepted and that deceives: the eye reads the first host, the browser opens the second one.</summary>
    private const string Deceptive = "https://intranet.exemple.invalid@attaquant.exemple.invalid/formulaire";

    /// <summary>Another address on the same host, which the live project takes after a milestone froze the first one.</summary>
    private const string Signed = "https://exemple.invalid/formulaire-signe";

    private static readonly (string Name, string Value) French = ("Accept-Language", "fr-FR");

    private static CancellationToken Token => TestContext.Current.CancellationToken;

    /// <summary>The address of a document written in the base as a 3.4 base keeps it, past the rule of the entry.</summary>
    private static async Task KeepAsync(ApiProject project, Guid documentId, string location)
    {
        await using var scope = project.Host.Services.CreateAsyncScope();
        var services = scope.ServiceProvider;
        var store = services.GetRequiredService<IWorkspaceStore>();
        await services.GetRequiredService<IUnitOfWork>().RunAsync(async token =>
        {
            var workspace = (await store.LoadAsync(project.Id, WorkspaceContent.Documents, token))!;
            var document = workspace.Document(documentId)!;
            workspace.Put(document with { Location = location });
            await store.SaveAsync(workspace.Commit(new OperationContext(document.CreatedBy, DateTime.UtcNow, "fr", AppSettings.Default)), token);
            return true;
        }, Token);
    }

    private static async Task<IReadOnlyList<string?>> LocationsAsync(ApiProject project, Guid projectId)
    {
        await using var scope = project.Host.Services.CreateAsyncScope();
        var workspace = (await scope.ServiceProvider.GetRequiredService<IWorkspaceStore>().LoadAsync(projectId, WorkspaceContent.Documents, Token))!;
        return [.. workspace.All<Document>().Select(document => document.Location)];
    }

    /// <summary>The form « Formulaire », an output of the step, linked to the clean address.</summary>
    private static async Task<Guid> FormAsync(ApiClient client, Guid stepId) =>
        (await client.PostAsync($"/api/steps/{stepId}/documents", new { direction = "output", name = "Formulaire", location = Clean })).Ok()
            .GetProperty("outputs")[0].GetProperty("document").GetProperty("id").GetGuid();

    /// <summary>The package of the project, without the people, with or without its milestones.</summary>
    private static async Task<byte[]> ExportAsync(ApiClient facilitator, Guid projectId, bool withMilestones)
    {
        var reply = await facilitator.PostAsync($"/api/projects/{projectId}/export", new { without_people = true, with_milestones = withMilestones });
        Assert.True(reply.Status == 200, reply.Body);
        return reply.Bytes;
    }

    /// <summary>The documents a refusal names, each by its name and the code of its step.</summary>
    private static (string?, string?)[] DocumentsOf(JsonElement details) =>
        [.. details.GetProperty("documents").EnumerateArray().Select(document => (document.GetProperty("name").GetString(), document.GetProperty("step").GetString()))];

    private static string MessageOf(ApiResponse reply) => reply.Json.GetProperty("message").GetString()!;

    /// <summary>What a web address may not carry, in French (lot 14 K5): the sentence every refusal that names a document says (lot 14 K7).</summary>
    private const string AddressRule = "ne peut porter ni partie « nom@ » avant le site, ni barre oblique inverse";

    [Theory]
    [MemberData(nameof(Engines.All), MemberType = typeof(Engines))]
    public async Task An_address_kept_by_a_3_4_base_with_an_invisible_character_is_copied_and_taken_by_a_target_state_cleaned(EngineKind kind)
    {
        var project = await ApiProject.CreateAsync(await hosts.OfAsync(kind));
        using var admin = project.Admin;
        var step = await project.AddStepAsync(0, "Saisir la demande");
        var document = await FormAsync(admin, step.Id);
        await KeepAsync(project, document, Kept);
        Assert.Equal([Kept], await LocationsAsync(project, project.Id));

        var copy = await admin.GetAsync($"/api/projects/{project.Id}/pmap?with_sheets=true");
        var target = (await admin.PostAsync($"/api/projects/{project.Id}/target", new { code = ApiProject.NewCode(), name = "État cible", label = "État actuel" })).Ok(201);
        // The duplication carries no sheet (AR-10): it never reads the address again.
        var duplicated = (await admin.PostAsync($"/api/projects/{project.Id}/duplicate", new { code = ApiProject.NewCode() })).Ok(201);

        Assert.Equal(200, copy.Status);
        Assert.Contains(Clean, copy.Body, StringComparison.Ordinal);
        Assert.Equal([Clean], await LocationsAsync(project, target.GetProperty("id").GetGuid()));
        Assert.Empty(await LocationsAsync(project, duplicated.GetProperty("id").GetGuid()));
    }

    /// <summary>
    /// Audit CYB-02, lot 14 K5: an address with an at sign that a 3.4 base kept refuses the copy as .pmap with the sheets
    /// (ADRESSE_INVALIDE), the opening of a .pmap that carries it (FICHIER_INVALIDE, its fault ADRESSE_INVALIDE), the target
    /// state and the import of the package of the project (PAQUET_INVALIDE, reason values); each refusal names the document
    /// and the code of its step, as the project writes it, in its details and in its message.
    /// </summary>
    [Theory]
    [MemberData(nameof(Engines.All), MemberType = typeof(Engines))]
    public async Task An_address_with_an_at_sign_from_the_3_4_gives_a_refusal_that_names_the_document_and_its_step(EngineKind kind)
    {
        var project = await ApiProject.CreateAsync(await hosts.OfAsync(kind));
        using var admin = project.Admin;
        using var facilitator = project.Facilitator;
        var step = await project.AddStepAsync(0, "Saisir la demande");
        var document = await FormAsync(admin, step.Id);
        var file = (await admin.GetAsync($"/api/projects/{project.Id}/pmap?with_sheets=true")).Body.Replace(Clean, Deceptive, StringComparison.Ordinal);
        await KeepAsync(project, document, Deceptive);
        var package = await ExportAsync(facilitator, project.Id, withMilestones: false);

        var copy = await admin.SendAsync(HttpMethod.Get, $"/api/projects/{project.Id}/pmap?with_sheets=true", null, null, French);
        var opened = await admin.SendAsync(HttpMethod.Post, "/api/projects/import-pmap", new { content = file, code = ApiProject.NewCode() }, null, French);
        var target = await admin.SendAsync(HttpMethod.Post, $"/api/projects/{project.Id}/target",
            new { code = ApiProject.NewCode(), name = "État cible", label = "État actuel" }, null, French);
        var imported = await admin.SendAsync(HttpMethod.Post, $"/api/projects/import/preview?code={ApiProject.NewCode()}&with_members=false", package, null, French);

        var named = $"« Formulaire », étape {step.Code}";
        Assert.Equal([("Formulaire", step.Code)], DocumentsOf(copy.Refused(400, "ADRESSE_INVALIDE")));
        var fault = Assert.Single(opened.Refused(400, "FICHIER_INVALIDE").GetProperty("errors").EnumerateArray());
        Assert.Equal("ADRESSE_INVALIDE", fault.GetProperty("code").GetString());
        Assert.Equal([("Formulaire", step.Code)], DocumentsOf(fault));
        Assert.Contains(named, fault.GetProperty("message").GetString(), StringComparison.Ordinal);
        // The refused address says what a web address may not carry (lot 14 K5), on the copy and on the opening; and so does
        // the refused package that names its document, the target state as the import (lot 14 K7).
        Assert.All(new[] { MessageOf(copy), fault.GetProperty("message").GetString()!, MessageOf(target), MessageOf(imported) },
            message => Assert.Contains(AddressRule, message, StringComparison.Ordinal));
        foreach (var refused in new[] { target, imported })
        {
            var details = refused.Refused(400, "PAQUET_INVALIDE");
            Assert.Equal("values", details.GetProperty("reason").GetString());
            Assert.Equal([("Formulaire", step.Code)], DocumentsOf(details));
        }
        Assert.All(new[] { copy, target, imported }, reply => Assert.Contains(named, MessageOf(reply), StringComparison.Ordinal));
        Assert.Equal([Deceptive], await LocationsAsync(project, project.Id));
    }

    /// <summary>
    /// The contre-audit of K5, point 2: a package whose milestone alone keeps a deceptive address (frozen while a 3.4 base
    /// kept it, the link corrected since) is refused from its preview on, naming the milestone and the document; the
    /// comparison of that milestone and its opening as a new project name the document too; each message says what a web
    /// address may not carry before the document (lot 14 K7).
    /// </summary>
    [Theory]
    [MemberData(nameof(Engines.All), MemberType = typeof(Engines))]
    public async Task A_package_whose_milestone_alone_keeps_a_deceptive_address_is_refused_from_its_preview_naming_the_document(EngineKind kind)
    {
        var project = await ApiProject.CreateAsync(await hosts.OfAsync(kind));
        using var admin = project.Admin;
        using var facilitator = project.Facilitator;
        var step = await project.AddStepAsync(0, "Saisir la demande");
        var document = await FormAsync(admin, step.Id);
        await KeepAsync(project, document, Deceptive);
        var milestone = IdOf(await SetAsync(project, "Avant l’atelier"));
        await KeepAsync(project, document, Clean);
        var package = await ExportAsync(facilitator, project.Id, withMilestones: true);

        var previewed = await admin.SendAsync(HttpMethod.Post, $"/api/projects/import/preview?code={ApiProject.NewCode()}&with_members=false", package, null, French);
        var comparing = await facilitator.SendAsync(HttpMethod.Get, Comparison(project.Id, milestone.ToString(), "current"), null, null, French);
        var opening = await admin.SendAsync(HttpMethod.Post, Open(project.Id, milestone), new { code = ApiProject.NewCode() }, null, French);
        var preview = previewed.Refused(400, "PAQUET_INVALIDE");
        var compared = comparing.Refused(409, "JALON_ILLISIBLE");
        var opened = opening.Refused(409, "JALON_ILLISIBLE");

        Assert.Equal(("Avant l’atelier", "milestones.json", "values"), (preview.GetProperty("milestone").GetString(), preview.GetProperty("entry").GetString(),
            preview.GetProperty("reason").GetString()));
        Assert.All(new[] { preview, compared, opened }, details => Assert.Equal([("Formulaire", step.Code)], DocumentsOf(details)));
        Assert.All(new[] { previewed, comparing, opening }, reply =>
        {
            var message = MessageOf(reply);
            Assert.Contains(AddressRule, message, StringComparison.Ordinal);
            Assert.True(message.IndexOf(AddressRule, StringComparison.Ordinal) < message.IndexOf("Document en cause", StringComparison.Ordinal), message);
        });
    }

    /// <summary>
    /// Lot 12 C7 § 7.7: the preview counts the remote addresses that the milestones of a package carry beside those of its
    /// project; a replacement leaves out a milestone whose fingerprint the replaced project holds already (the reload of the
    /// same file says nothing), and counts the one a project does not hold.
    /// </summary>
    [Theory]
    [MemberData(nameof(Engines.All), MemberType = typeof(Engines))]
    public async Task The_preview_counts_the_remote_addresses_of_the_milestones_and_a_replacement_leaves_out_a_milestone_held_already(EngineKind kind)
    {
        var host = await hosts.OfAsync(kind);
        var project = await ApiProject.CreateAsync(host);
        var other = await ApiProject.CreateAsync(host);
        using var admin = project.Admin;
        using var facilitator = project.Facilitator;
        var step = await project.AddStepAsync(0, "Saisir la demande");
        var document = await FormAsync(admin, step.Id);
        await SetAsync(project, "Avant l’atelier");
        await KeepAsync(project, document, Signed);
        var package = await ExportAsync(facilitator, project.Id, withMilestones: true);

        var asNew = (await admin.SendAsync(HttpMethod.Post, $"/api/projects/import/preview?code={ApiProject.NewCode()}&with_members=false", package, null)).Ok();
        var reload = (await facilitator.SendAsync(HttpMethod.Post, $"/api/projects/{project.Id}/import/preview?with_members=false", package, null)).Ok();
        var elsewhere = (await facilitator.SendAsync(HttpMethod.Post, $"/api/projects/{other.Id}/import/preview?with_members=false", package, null)).Ok();

        Assert.Equal((2, 0, 2), (Remote(asNew), Remote(reload), Remote(elsewhere)));
    }

    private static int Remote(JsonElement preview) => preview.GetProperty("remote_locations").GetInt32();
}
