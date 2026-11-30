// FlowLanguageRoutesTests.cs
// The language of the label of a flow reversed or whose end is moved, through the whole host on both databases (ADR 119, guidance 2.15, 2.16, 2.18, 2.20): the label follows the language of its source, the translations, the comment of presentation and one undo follow, the summary of the map goes stale.

using System.Text.Json;
using Topogenia.Host.Tests.Exchange;
using Topogenia.Host.Tests.Infrastructure;
using Topogenia.Persistence.Tests.Infrastructure;

namespace Topogenia.Host.Tests.Steps;

public sealed class FlowLanguageRoutesTests(ApiHosts hosts) : IClassFixture<ApiHosts>
{
    /// <summary>
    /// A project imported from <see cref="TestPackages.TwoLanguages"/> (no route writes a step in another language than the
    /// one of its project): its French step, its English step, the flow between them, its lane and its root map.
    /// </summary>
    private sealed record TwoLanguages(ApiClient Admin, Guid Root, Guid Lane, Guid French, Guid English, Guid Flow) : IDisposable
    {
        public async Task<JsonElement> MapAsync() => (await Admin.GetAsync($"/api/maps/{Root}")).Ok().GetProperty("map");

        public async Task<JsonElement> FlowAsync(Guid flow) =>
            (await MapAsync()).GetProperty("flows").EnumerateArray().Single(item => item.GetProperty("id").GetGuid() == flow);

        public async Task<int> VersionAsync(Guid flow) => (await FlowAsync(flow)).GetProperty("version").GetInt32();

        /// <summary>The label of a flow, written in the language of its source, and its translation into the other language.</summary>
        public async Task LabelAsync(Guid flow, string label, string language, string translation)
        {
            (await Admin.PatchAsync($"/api/flows/{flow}", new { label }, await VersionAsync(flow))).Ok();
            (await Admin.PutAsync($"/api/flows/{flow}/translations", new Dictionary<string, object> { ["translations"] = new Dictionary<string, string> { [language] = translation } },
                await VersionAsync(flow))).Ok();
        }

        /// <summary>A third step, in the language of the project (French), in the column after the two others.</summary>
        public async Task<Guid> AddStepAsync(string label) =>
            (await Admin.PostAsync($"/api/maps/{Root}/steps", new { lane_id = Lane, column = 2, label })).Ok().GetProperty("id").GetGuid();

        public async Task<JsonElement> ReconnectAsync(Guid flow, string end, Guid step) =>
            (await Admin.PostAsync($"/api/flows/{flow}/reconnect", new { end, step_id = step }, await VersionAsync(flow))).Ok();

        public void Dispose() => Admin.Dispose();
    }

    private async Task<TwoLanguages> ImportAsync(EngineKind kind)
    {
        var admin = (await hosts.OfAsync(kind)).As(Logins.Admin);
        var root = (await admin.SendAsync(HttpMethod.Post, $"/api/projects/import?code={ApiProject.NewCode()}&with_members=false", TestPackages.TwoLanguages("PKG"), null))
            .Ok(201).GetProperty("root_map_id").GetGuid();
        var map = (await admin.GetAsync($"/api/maps/{root}")).Ok().GetProperty("map");
        var steps = map.GetProperty("steps").EnumerateArray().ToList();
        Guid StepOf(string language) => steps.Single(step => step.GetProperty("source_language").GetString() == language).GetProperty("id").GetGuid();
        var flow = map.GetProperty("flows").EnumerateArray().Single().GetProperty("id").GetGuid();
        return new TwoLanguages(admin, root, map.GetProperty("lanes")[0].GetProperty("id").GetGuid(), StepOf("fr"), StepOf("en"), flow);
    }

    /// <summary>The label of a flow and its translations, written <c>language=text</c> in the order of their languages.</summary>
    private static (string? Label, string Translations) Said(JsonElement flow) =>
        (flow.GetProperty("label").GetString(), string.Join(";", flow.GetProperty("translations").EnumerateObject()
            .OrderBy(item => item.Name, StringComparer.Ordinal).Select(item => $"{item.Name}={item.Value.GetString()}")));

    [Theory]
    [MemberData(nameof(Engines.All), MemberType = typeof(Engines))]
    public async Task A_flow_reversed_between_steps_of_two_languages_takes_its_translation_as_label(EngineKind kind)
    {
        using var project = await ImportAsync(kind);
        await project.LabelAsync(project.Flow, "Envoi", "en", "Shipment");

        (await project.Admin.PostAsync($"/api/flows/{project.Flow}/reverse", null, await project.VersionAsync(project.Flow))).Ok();

        var flow = await project.FlowAsync(project.Flow);
        Assert.Equal(project.English, flow.GetProperty("source_step_id").GetGuid());
        Assert.Equal(("Shipment", "fr=Envoi"), Said(flow));
    }

    [Theory]
    [MemberData(nameof(Engines.All), MemberType = typeof(Engines))]
    public async Task A_flow_whose_source_moves_to_a_step_of_another_language_takes_its_translation_as_label_and_one_undo_gives_all_back(EngineKind kind)
    {
        using var project = await ImportAsync(kind);
        var third = await project.AddStepAsync("Facturer");
        var flow = (await project.Admin.PostAsync($"/api/maps/{project.Root}/flows", new { source_step_id = project.French, target_step_id = third }))
            .Ok().GetProperty("id").GetGuid();
        await project.LabelAsync(flow, "Facture", "en", "Invoice");
        var before = await project.FlowAsync(flow);

        var moved = await project.ReconnectAsync(flow, "source", project.English);

        Assert.Equal("changer_extremite_lien", moved.GetProperty("history").GetProperty("undo")[0].GetProperty("kind").GetString());
        var after = await project.FlowAsync(flow);
        Assert.Equal((project.English, third), (after.GetProperty("source_step_id").GetGuid(), after.GetProperty("target_step_id").GetGuid()));
        Assert.Equal(("Invoice", "fr=Facture"), Said(after));
        (await project.Admin.PostAsync($"/api/maps/{project.Root}/undo", null)).Ok();
        var undone = await project.FlowAsync(flow);
        Assert.Equal((project.French, third), (undone.GetProperty("source_step_id").GetGuid(), undone.GetProperty("target_step_id").GetGuid()));
        Assert.Equal(Said(before), Said(undone));
    }

    [Theory]
    [MemberData(nameof(Engines.All), MemberType = typeof(Engines))]
    public async Task A_flow_whose_target_moves_keeps_its_label_and_its_translations(EngineKind kind)
    {
        using var project = await ImportAsync(kind);
        var third = await project.AddStepAsync("Facturer");
        await project.LabelAsync(project.Flow, "Envoi", "en", "Shipment");

        await project.ReconnectAsync(project.Flow, "target", third);

        var flow = await project.FlowAsync(project.Flow);
        Assert.Equal((project.French, third), (flow.GetProperty("source_step_id").GetGuid(), flow.GetProperty("target_step_id").GetGuid()));
        Assert.Equal(("Envoi", "en=Shipment"), Said(flow));
    }

    [Theory]
    [MemberData(nameof(Engines.All), MemberType = typeof(Engines))]
    public async Task A_moved_flow_keeps_its_comment_of_presentation(EngineKind kind)
    {
        using var project = await ImportAsync(kind);
        var third = await project.AddStepAsync("Facturer");
        (await project.Admin.PutAsync($"/api/flows/{project.Flow}/presentation-comment", new { text = "La commande part.", language = "fr" }, 0)).Ok();
        async Task<List<(Guid, string?, string?)>> SaidAsync() =>
            [.. (await project.Admin.GetAsync($"/api/maps/{project.Root}/flow-presentation-comments")).Ok().EnumerateArray()
                .Select(comment => (comment.GetProperty("flow_id").GetGuid(), comment.GetProperty("language").GetString(), comment.GetProperty("text").GetString()))];
        var said = await SaidAsync();

        await project.ReconnectAsync(project.Flow, "target", third);

        Assert.Equal([(project.Flow, "fr", "La commande part.")], said);
        Assert.Equal(said, await SaidAsync());
    }

    [Theory]
    [MemberData(nameof(Engines.All), MemberType = typeof(Engines))]
    public async Task The_summary_of_the_map_is_stale_once_an_end_is_moved(EngineKind kind)
    {
        using var project = await ImportAsync(kind);
        var third = await project.AddStepAsync("Facturer");
        (await project.Admin.PutAsync($"/api/maps/{project.Root}/summaries", new { summaries = new[] { new { map_id = project.Root, text = "La commande est envoyée." } } })).Ok();
        Assert.False((await project.MapAsync()).GetProperty("summary").GetProperty("stale").GetBoolean());

        var moved = await project.ReconnectAsync(project.Flow, "target", third);

        Assert.True(moved.GetProperty("map").GetProperty("summary").GetProperty("stale").GetBoolean());
        Assert.True((await project.MapAsync()).GetProperty("summary").GetProperty("stale").GetBoolean());
    }
}
