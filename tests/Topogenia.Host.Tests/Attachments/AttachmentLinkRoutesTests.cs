// AttachmentLinkRoutesTests.cs
// The routes of the link of an image to a step or to a document (3.7, lot A, cadrage C7): joined with its link, linked, moved, unlinked, shown under another step as well, their refusals, their rights and their undo; the link kept by a replacement and by the deletion of its step undone; the image of a document of the remainder of a step dissolved.

using System.Text.Json;
using Topogenia.Host.Tests.Dissolutions;
using Topogenia.Host.Tests.Infrastructure;
using Topogenia.Host.Tests.Steps;
using Topogenia.Persistence.Tests.Infrastructure;

namespace Topogenia.Host.Tests.Attachments;

public sealed class AttachmentLinkRoutesTests(ApiHosts hosts) : IClassFixture<ApiHosts>
{
    private static readonly byte[] Png = CapturePhotos.Png(40, 30);

    private static readonly byte[] Jpeg = CapturePhotos.Jpeg(64, 48);

    /// <summary>A project with two steps on its root map and a document the first one produces.</summary>
    private sealed record Bench(ApiProject Project, Guid First, Guid Second, Guid Document)
    {
        public string Map => $"/api/maps/{Project.RootMapId}";

        public async Task<JsonElement> ImageAsync(Guid id) =>
            (await Project.MapAsync()).GetProperty("attachments").EnumerateArray().Single(image => image.GetProperty("id").GetGuid() == id);

        public async Task<(Guid? Step, Guid? Document)> LinkAsync(Guid id) => LinkOf(await ImageAsync(id));

        public async Task<int> VersionAsync(Guid id) => (await ImageAsync(id)).GetProperty("version").GetInt32();
    }

    private async Task<Bench> BenchAsync(EngineKind kind)
    {
        var project = await ApiProject.CreateAsync(await hosts.OfAsync(kind));
        using var facilitator = project.Facilitator;
        var first = (await project.AddStepAsync(0, "Commander")).Id;
        var second = (await project.AddStepAsync(1, "Livrer")).Id;
        var document = (await facilitator.PostAsync($"/api/steps/{first}/documents", new { direction = "output", name = "Bon de commande" })).Ok()
            .GetProperty("outputs")[0].GetProperty("document").GetProperty("id").GetGuid();
        return new Bench(project, first, second, document);
    }

    private static Guid? IdOf(JsonElement image, string name) =>
        image.GetProperty(name).ValueKind == JsonValueKind.Null ? null : image.GetProperty(name).GetGuid();

    private static (Guid? Step, Guid? Document) LinkOf(JsonElement image) => (IdOf(image, "step_id"), IdOf(image, "document_id"));

    /// <summary>Joins an image, its link in the address beside its kind.</summary>
    private static Task<ApiResponse> AttachAsync(ApiClient caller, Bench bench, Guid? step = null, Guid? document = null, byte[]? content = null)
    {
        var link = (step is { } s ? $"&step_id={s}" : string.Empty) + (document is { } d ? $"&document_id={d}" : string.Empty);
        return caller.SendAsync(HttpMethod.Post, $"{bench.Map}/attachments?kind=document{link}", content ?? Png, null, ("X-File-Name", "bon.png"));
    }

    private static Task<ApiResponse> LinkAsync(ApiClient caller, Guid image, Guid? step, Guid? document, int? version) =>
        caller.PutAsync($"/api/attachments/{image}/link", new { step_id = step, document_id = document }, version);

    [Theory]
    [MemberData(nameof(Engines.All), MemberType = typeof(Engines))]
    public async Task An_image_is_joined_with_its_link_and_the_views_tell_its_step_and_its_document(EngineKind kind)
    {
        var bench = await BenchAsync(kind);
        using var facilitator = bench.Project.Facilitator;
        using var reader = bench.Project.Reader;

        var free = (await AttachAsync(facilitator, bench)).Ok().GetProperty("id").GetGuid();
        var onStep = (await AttachAsync(facilitator, bench, bench.Second)).Ok().GetProperty("id").GetGuid();
        var reply = (await AttachAsync(facilitator, bench, bench.First, bench.Document)).Ok();
        var onDocument = reply.GetProperty("id").GetGuid();

        (Guid?, Guid?)[] links = [(null, null), (bench.Second, null), (bench.First, bench.Document)];
        Assert.Equal(links, reply.GetProperty("map").GetProperty("attachments").EnumerateArray().Select(LinkOf));
        var listed = (await reader.GetAsync($"{bench.Map}/attachments")).Ok().EnumerateArray().ToList();
        Assert.Equal([free, onStep, onDocument], listed.Select(image => image.GetProperty("id").GetGuid()));
        Assert.Equal(links, listed.Select(LinkOf));
        Assert.All(listed, image => Assert.False(image.GetProperty("has_thumbnail").GetBoolean()));

        // A document without its step, a document of another step, a step of no map of the project: nothing is joined.
        Assert.Equal("step_id", (await AttachAsync(facilitator, bench, null, bench.Document)).Refused(400, "CHAMP_OBLIGATOIRE").GetProperty("field").GetString());
        Assert.Equal("document_id", (await AttachAsync(facilitator, bench, bench.Second, bench.Document)).Refused(400, "VALEUR_INVALIDE").GetProperty("field").GetString());
        (await AttachAsync(facilitator, bench, Guid.NewGuid())).Refused(400, "ETAPE_HORS_CARTE");
        Assert.Equal(3, (await bench.Project.MapAsync()).GetProperty("attachments").GetArrayLength());

        // One undo takes the image away with its link, one redo gives both back.
        Assert.Equal("joindre_image", (await facilitator.PostAsync($"{bench.Map}/undo")).Ok().GetProperty("code").GetString());
        (await facilitator.PostAsync($"{bench.Map}/redo")).Ok();
        Assert.Equal((bench.First, bench.Document), await bench.LinkAsync(onDocument));
    }

    [Theory]
    [MemberData(nameof(Engines.All), MemberType = typeof(Engines))]
    public async Task An_image_is_linked_moved_and_unlinked_under_its_version_and_each_link_is_undone_and_redone(EngineKind kind)
    {
        var bench = await BenchAsync(kind);
        using var facilitator = bench.Project.Facilitator;
        using var contributor = bench.Project.Contributor;
        var image = (await AttachAsync(facilitator, bench)).Ok().GetProperty("id").GetGuid();

        (await LinkAsync(contributor, image, bench.First, null, 1)).Refused(403, "ACCES_REFUSE");
        (await LinkAsync(facilitator, image, bench.First, null, 7)).Refused(409, "CONFLIT_VERSION");
        var linked = (await LinkAsync(facilitator, image, bench.First, bench.Document, 1)).Ok();
        Assert.Equal(image, linked.GetProperty("id").GetGuid());
        var shown = Assert.Single(linked.GetProperty("map").GetProperty("attachments").EnumerateArray());
        Assert.Equal(((Guid?)bench.First, (Guid?)bench.Document, 2), (IdOf(shown, "step_id"), IdOf(shown, "document_id"), shown.GetProperty("version").GetInt32()));

        // The journal carries the two identifiers: the undo and the redo give back the link, not an image of the map.
        Assert.Equal("lier_image", (await facilitator.PostAsync($"{bench.Map}/undo")).Ok().GetProperty("code").GetString());
        Assert.Equal((null, null), await bench.LinkAsync(image));
        Assert.Equal("lier_image", (await facilitator.PostAsync($"{bench.Map}/redo")).Ok().GetProperty("code").GetString());
        Assert.Equal((bench.First, bench.Document), await bench.LinkAsync(image));

        (await LinkAsync(facilitator, image, bench.Second, null, await bench.VersionAsync(image))).Ok();
        Assert.Equal((bench.Second, null), await bench.LinkAsync(image));
        (await facilitator.PostAsync($"{bench.Map}/undo")).Ok();
        Assert.Equal((bench.First, bench.Document), await bench.LinkAsync(image));
        (await facilitator.PostAsync($"{bench.Map}/redo")).Ok();

        // Refused, the link stays: a document of another step, a document alone, a step of no map.
        var version = await bench.VersionAsync(image);
        Assert.Equal("document_id", (await LinkAsync(facilitator, image, bench.Second, bench.Document, version)).Refused(400, "VALEUR_INVALIDE").GetProperty("field").GetString());
        Assert.Equal("step_id", (await LinkAsync(facilitator, image, null, bench.Document, version)).Refused(400, "CHAMP_OBLIGATOIRE").GetProperty("field").GetString());
        (await LinkAsync(facilitator, image, Guid.NewGuid(), null, version)).Refused(400, "ETAPE_HORS_CARTE");
        Assert.Equal((bench.Second, null), await bench.LinkAsync(image));

        (await LinkAsync(facilitator, image, null, null, version)).Ok();
        Assert.Equal((null, null), await bench.LinkAsync(image));
        (await LinkAsync(facilitator, Guid.NewGuid(), bench.First, null, 1)).Refused(404, "INTROUVABLE");
    }

    /// <summary>
    /// A live step of a sub-map of the same project is no step of the map of the image (review of A.3, r1): joining, linking
    /// and showing as well refuse it, and the same step takes an image of its own map.
    /// </summary>
    [Theory]
    [MemberData(nameof(Engines.All), MemberType = typeof(Engines))]
    public async Task A_live_step_of_a_sub_map_of_the_project_is_no_step_of_the_map_of_the_image(EngineKind kind)
    {
        var bench = await BenchAsync(kind);
        using var facilitator = bench.Project.Facilitator;
        var subMap = (await facilitator.PostAsync($"/api/steps/{bench.Second}/detail", null, await bench.Project.StepVersionAsync(bench.Second))).Ok().GetProperty("id").GetGuid();
        var lane = (await bench.Project.MapAsync(subMap)).GetProperty("lanes")[0].GetProperty("id").GetGuid();
        var inner = (await bench.Project.AddStepAsync(0, "Préparer", lane, subMap)).Id;
        var image = (await AttachAsync(facilitator, bench, bench.First)).Ok().GetProperty("id").GetGuid();

        (await AttachAsync(facilitator, bench, inner)).Refused(400, "ETAPE_HORS_CARTE");
        (await LinkAsync(facilitator, image, inner, null, 1)).Refused(400, "ETAPE_HORS_CARTE");
        (await facilitator.PostAsync($"/api/attachments/{image}/also", new { step_id = inner })).Refused(400, "ETAPE_HORS_CARTE");
        Assert.Equal((bench.First, null), await bench.LinkAsync(image));
        Assert.Single((await bench.Project.MapAsync()).GetProperty("attachments").EnumerateArray());

        var own = (await facilitator.SendAsync(HttpMethod.Post, $"/api/maps/{subMap}/attachments?kind=photo&step_id={inner}", Png, null, ("X-File-Name", "atelier.png"))).Ok();
        Assert.Equal(inner, IdOf(Assert.Single(own.GetProperty("map").GetProperty("attachments").EnumerateArray()), "step_id"));
    }

    [Theory]
    [MemberData(nameof(Engines.All), MemberType = typeof(Engines))]
    public async Task An_image_is_shown_under_another_step_as_well_without_a_version_and_its_step_is_required(EngineKind kind)
    {
        var bench = await BenchAsync(kind);
        using var facilitator = bench.Project.Facilitator;
        using var contributor = bench.Project.Contributor;
        using var reader = bench.Project.Reader;
        var image = (await AttachAsync(facilitator, bench, bench.Second)).Ok().GetProperty("id").GetGuid();
        var also = $"/api/attachments/{image}/also";

        // The step left out, or null, is told as required: never read as an empty identifier.
        Assert.Equal("step_id", (await facilitator.PostAsync(also, new { })).Refused(400, "CHAMP_OBLIGATOIRE").GetProperty("field").GetString());
        Assert.Equal("step_id", (await facilitator.PostAsync(also, new { step_id = (Guid?)null, document_id = bench.Document }))
            .Refused(400, "CHAMP_OBLIGATOIRE").GetProperty("field").GetString());
        (await contributor.PostAsync(also, new { step_id = bench.First })).Refused(403, "ACCES_REFUSE");
        (await facilitator.PostAsync(also, new { step_id = Guid.NewGuid() })).Refused(400, "ETAPE_HORS_CARTE");
        Assert.Equal("step_id", (await facilitator.PostAsync(also, new { step_id = bench.Second })).Refused(400, "VALEUR_INVALIDE").GetProperty("field").GetString());

        // No If-Match, in server mode either: the image named is not changed, a header is created.
        var reply = (await facilitator.PostAsync(also, new { step_id = bench.First, document_id = bench.Document })).Ok();
        var second = reply.GetProperty("id").GetGuid();
        Assert.NotEqual(image, second);
        Assert.Equal([(image, 1), (second, 1)], reply.GetProperty("map").GetProperty("attachments").EnumerateArray()
            .Select(shown => (shown.GetProperty("id").GetGuid(), shown.GetProperty("version").GetInt32())));
        Assert.Equal((bench.First, bench.Document), await bench.LinkAsync(second));
        Assert.Equal((bench.Second, null), await bench.LinkAsync(image));
        // The same bytes under the two headers, served to a reader.
        Assert.Equal(Png, (await reader.GetAsync($"/api/attachments/{second}/content")).Bytes);

        Assert.Equal("associer_image", (await facilitator.PostAsync($"{bench.Map}/undo")).Ok().GetProperty("code").GetString());
        Assert.Equal(image, Assert.Single((await bench.Project.MapAsync()).GetProperty("attachments").EnumerateArray()).GetProperty("id").GetGuid());
        (await facilitator.PostAsync($"{bench.Map}/redo")).Ok();
        Assert.Equal((bench.First, bench.Document), await bench.LinkAsync(second));
        // Taking one away leaves the other and its bytes.
        (await facilitator.DeleteAsync($"/api/attachments/{image}", 1)).Ok();
        Assert.Equal(Png, (await reader.GetAsync($"/api/attachments/{second}/content")).Bytes);
    }

    [Theory]
    [MemberData(nameof(Engines.All), MemberType = typeof(Engines))]
    public async Task An_image_replaced_keeps_its_link_and_one_deleted_with_its_step_comes_back_linked(EngineKind kind)
    {
        var bench = await BenchAsync(kind);
        using var facilitator = bench.Project.Facilitator;
        var image = (await AttachAsync(facilitator, bench, bench.First, bench.Document)).Ok().GetProperty("id").GetGuid();

        var replaced = (await facilitator.SendAsync(HttpMethod.Put, $"/api/attachments/{image}/content", Jpeg, 1)).Ok().GetProperty("id").GetGuid();
        Assert.NotEqual(image, replaced);
        Assert.Equal((bench.First, bench.Document), await bench.LinkAsync(replaced));
        (await facilitator.PostAsync($"{bench.Map}/undo")).Ok();
        Assert.Equal((bench.First, bench.Document), await bench.LinkAsync(image));
        (await facilitator.PostAsync($"{bench.Map}/redo")).Ok();

        // The step deleted takes its images with it; the undo gives them back under it, with their document.
        (await facilitator.DeleteAsync($"/api/steps/{bench.First}", await bench.Project.StepVersionAsync(bench.First))).Ok();
        Assert.Empty((await bench.Project.MapAsync()).GetProperty("attachments").EnumerateArray());
        (await facilitator.GetAsync($"/api/attachments/{replaced}/content")).Refused(404, "INTROUVABLE");
        (await facilitator.PostAsync($"{bench.Map}/undo")).Ok();
        Assert.Equal((bench.First, bench.Document), await bench.LinkAsync(replaced));
        Assert.Equal(Jpeg, (await facilitator.GetAsync($"/api/attachments/{replaced}/content")).Bytes);
    }

    /// <summary>The refusal of the bound tells the bound of the project, which the message of every language shows.</summary>
    [Theory]
    [MemberData(nameof(Engines.All), MemberType = typeof(Engines))]
    public async Task The_image_beyond_the_sixty_of_a_project_is_refused_shown_under_a_step_as_well_or_joined(EngineKind kind)
    {
        var bench = await BenchAsync(kind);
        using var facilitator = bench.Project.Facilitator;
        var image = (await AttachAsync(facilitator, bench)).Ok().GetProperty("id").GetGuid();
        for (var rank = 1; rank < 59; rank++)
            (await AttachAsync(facilitator, bench)).Ok();
        (await facilitator.PostAsync($"/api/attachments/{image}/also", new { step_id = bench.First })).Ok();

        var refused = await facilitator.PostAsync($"/api/attachments/{image}/also", new { step_id = bench.Second });
        Assert.Equal(60, refused.Refused(409, "PIECES_LIMITE").GetProperty("max").GetInt32());
        Assert.Contains("60", refused.Json.GetProperty("message").GetString(), StringComparison.Ordinal);
        Assert.Equal(60, (await AttachAsync(facilitator, bench, bench.Second)).Refused(409, "PIECES_LIMITE").GetProperty("max").GetInt32());
    }

    /// <summary>
    /// The image of a document of a detailed step dissolved (cadrage P2 and P4): it stays, shown under no step while its
    /// document waits in the remainder, and still names it; replaced meanwhile, it keeps that link, which cites a step in
    /// the trash; its document filed under a step, it is shown under that step. An image of the step without a document
    /// is an image of the map again.
    /// </summary>
    [Theory]
    [MemberData(nameof(Engines.All), MemberType = typeof(Engines))]
    public async Task The_image_of_a_document_of_a_remainder_is_shown_under_no_step_keeps_its_link_when_replaced_and_follows_its_document(EngineKind kind)
    {
        var project = await ApiProject.CreateAsync(await hosts.OfAsync(kind));
        var row = await DetailedRow.CreateAsync(project, "Bon de commande");
        var bench = new Bench(project, row.Macro, row.First, row.Documents[0]);
        using var facilitator = project.Facilitator;
        var ofDocument = (await AttachAsync(facilitator, bench, row.Macro, bench.Document)).Ok().GetProperty("id").GetGuid();
        var ofStep = (await AttachAsync(facilitator, bench, row.Macro, content: Jpeg)).Ok().GetProperty("id").GetGuid();

        var frame = (await facilitator.PostAsync($"/api/steps/{row.Macro}/dissolve", null, await row.MacroVersionAsync())).Ok().GetProperty("id").GetGuid();
        Assert.Equal((null, bench.Document), await bench.LinkAsync(ofDocument));
        Assert.Equal((null, null), await bench.LinkAsync(ofStep));
        var listed = (await facilitator.GetAsync($"{bench.Map}/attachments")).Ok().EnumerateArray().Single(image => image.GetProperty("id").GetGuid() == ofDocument);
        Assert.Equal((null, bench.Document), LinkOf(listed));

        var replaced = (await facilitator.SendAsync(HttpMethod.Put, $"/api/attachments/{ofDocument}/content", Jpeg, await bench.VersionAsync(ofDocument)))
            .Ok().GetProperty("id").GetGuid();
        Assert.Equal((null, bench.Document), await bench.LinkAsync(replaced));

        (await facilitator.PostAsync($"/api/dissolutions/{frame}/assign", new { kind = "document", object_id = bench.Document, step_id = row.First })).Ok();
        Assert.Equal((row.First, bench.Document), await bench.LinkAsync(replaced));
    }
}
