// ProposalOriginSheetsRoutesTests.cs
// The button « Open as a new project » of the assistant on the sample project, by the routes of the whole gesture (3.6, finding F-02): the prompt copied, an answer that copies the map it read, the preview, then the opening with the map of origin; the new project says all the map of origin said, but its images.

using System.Globalization;
using System.Text.Json.Nodes;
using Topogenia.Host.Tests.Infrastructure;
using Topogenia.Host.Tests.Rules;
using Topogenia.Host.Tests.Sheets;
using Topogenia.Persistence.Tests.Infrastructure;

namespace Topogenia.Host.Tests.Exchange;

/// <summary>
/// The rules of what is kept live in PmapCarry (`PmapCarrySheetsTests`); what is proved here is the gesture whole, on the
/// project a person tries first: the answer starts from the very map the prompt holds, sheets included.
/// </summary>
public sealed class ProposalOriginSheetsRoutesTests(ApiHosts hosts) : IClassFixture<ApiHosts>
{
    private static byte[] Sample => File.ReadAllBytes(RepositoryPaths.Of("samples", "conges.topogenia"));

    /// <summary>The rule set of the project of origin: one rule, which a sheet cites.</summary>
    private static readonly byte[] Rules = TestRules.Bytes(TestRules.Document(
        """{ "id": "CONGES-001", "title": "Réponse sous 48 h", "text": "Une demande reçoit sa réponse sous 48 h.", "status": "approved" }"""));

    [Theory]
    [MemberData(nameof(Engines.All), MemberType = typeof(Engines))]
    public async Task An_answer_that_copies_the_sample_opens_a_project_that_says_all_its_map_said(EngineKind kind)
    {
        using var admin = (await hosts.OfAsync(kind)).As(Logins.Admin);
        var origin = await SceneAsync(admin);

        var opened = await OpenedAsync(admin, origin, MapOf(await PromptAsync(admin, origin.Map)));

        var (before, after) = (await SaidAsync(admin, origin.Id), await SaidAsync(admin, opened));
        // What the scene holds, so that the comparison compares something; the detail of the first task, which the assistant does not read.
        Assert.All(new[] { ".sub_map.steps[Remplir le formulaire]", "purpose_translations.en", "pain_point_status = scored", "glossary", "comment.text", "route.from", "rules[0] = CONGES-001", "raci", "headcount", "volume", "share = " },
            text => Assert.Contains(before, line => line.Contains(text, StringComparison.Ordinal)));
        var (lost, gained) = (before.Except(after).ToList(), after.Except(before).ToList());
        Assert.True(lost.Count == 0 && gained.Count == 0, $"Lost ({lost.Count}):\n{string.Join('\n', lost)}\nNew ({gained.Count}):\n{string.Join('\n', gained)}");
        // The images stay with the project of origin, as for a duplication (AR-10): the format of a proposal has no place for them.
        Assert.Equal((1, 0), (await ImagesAsync(admin, origin.Id), await ImagesAsync(admin, opened)));
    }

    /// <summary>The sample imported, its first task citing a rule, its approval commented, the flow that leaves it commented and routed, an image joined to its map.</summary>
    private static async Task<(Guid Id, Guid Map)> SceneAsync(ApiClient admin)
    {
        var id = (await admin.SendAsync(HttpMethod.Post, $"/api/projects/import?with_members=false&code={ApiProject.NewCode()}", Sample, null)).Ok(201).GetProperty("id").GetGuid();
        await TestRules.LoadAsync(admin, id, Rules);
        // The sample is confidential, and the assistant of a new installation reads internal projects alone.
        (await admin.PutAsync($"/api/projects/{id}/classification", new { classification = "internal" }, await TestRules.VersionAsync(admin, id))).Ok();
        var root = (await admin.GetAsync($"/api/projects/{id}")).Ok().GetProperty("root_map_id").GetGuid();
        var map = (await admin.GetAsync($"/api/maps/{root}")).Ok().GetProperty("map");
        Guid StepOf(string label) => map.GetProperty("steps").EnumerateArray().Single(found => found.GetProperty("label").GetString() == label).GetProperty("id").GetGuid();
        // The rule goes on the step whose sheet says its documents alone: saving a sheet writes all its fields.
        var (typed, step) = (StepOf("Saisir la demande"), StepOf("Valider la demande"));
        var flow = map.GetProperty("flows").EnumerateArray().Single(found => found.GetProperty("source_step_id").GetGuid() == step);
        (await admin.PutAsync($"/api/steps/{typed}/sheet", new { rules = new[] { "CONGES-001" } }, await StepSheets.ReadVersionAsync(admin, typed))).Ok();
        (await admin.PutAsync($"/api/steps/{step}/presentation-comment", new { text = "Le manager répond.", language = "fr" }, 0)).Ok();
        (await admin.PutAsync($"/api/flows/{flow.GetProperty("id").GetGuid()}/presentation-comment", new { text = "L’avis part aux RH.", language = "fr" }, 0)).Ok();
        (await admin.PutAsync($"/api/flows/{flow.GetProperty("id").GetGuid()}/route", new { source_side = "bottom", target_side = "top", via = (object?)null }, flow.GetProperty("version").GetInt32())).Ok();
        (await admin.SendAsync(HttpMethod.Post, $"/api/maps/{root}/attachments?kind=photo", CapturePhotos.Png(40, 30), null, ("X-File-Name", "tableau.png"))).Ok();
        return (id, root);
    }

    /// <summary>The number of images joined to the root map of a project.</summary>
    private static async Task<int> ImagesAsync(ApiClient admin, Guid project)
    {
        var root = (await admin.GetAsync($"/api/projects/{project}")).Ok().GetProperty("root_map_id").GetGuid();
        return (await admin.GetAsync($"/api/maps/{root}/attachments")).Ok().GetArrayLength();
    }

    private static async Task<string> PromptAsync(ApiClient admin, Guid map) =>
        (await admin.PostAsync($"/api/maps/{map}/assistant/prompt", new { intent = "modify", request = "Ajuste la carte." })).Ok().GetProperty("prompt").GetString()!;

    /// <summary>The map the prompt gives to the assistant, between its two marks.</summary>
    private static string MapOf(string prompt)
    {
        var from = prompt.IndexOf('\n', prompt.LastIndexOf("<map name=", StringComparison.Ordinal)) + 1;
        return prompt[from..prompt.IndexOf("</map>", from, StringComparison.Ordinal)];
    }

    /// <summary>The preview the panel shows, then the button: the project opened.</summary>
    private static async Task<Guid> OpenedAsync(ApiClient admin, (Guid Id, Guid Map) origin, string answer)
    {
        var preview = (await admin.PostAsync($"/api/maps/{origin.Map}/assistant/preview", new { pmap = answer })).Ok();
        Assert.Equal(("in_place", 0), (preview.GetProperty("mode").GetString(), preview.GetProperty("changes").GetArrayLength()));
        return (await admin.PostAsync("/api/projects/import-pmap", new { content = answer, code = ApiProject.NewCode(), origin_map_id = origin.Map })).Ok(201).GetProperty("id").GetGuid();
    }

    /// <summary>
    /// What the whole copy of a project says of its maps and of itself, one line for a value under its place, each code said
    /// as the label or the name it stands for: a new project numbers its objects itself.
    /// </summary>
    private static async Task<List<string>> SaidAsync(ApiClient admin, Guid project)
    {
        var copy = JsonNode.Parse((await admin.GetAsync($"/api/projects/{project}/pmap?with_sheets=true")).Body)!;
        copy.AsObject().Remove("generated_at");
        copy["project"]!.AsObject().Remove("code");
        var names = new Dictionary<string, string>(StringComparer.Ordinal);
        Read(copy["map"]!);
        var lines = new List<string>();
        Say(copy, "");
        return lines;

        void Say(JsonNode? node, string place)
        {
            if (node is JsonObject record)
            {
                foreach (var (name, value) in record)
                    Say(value, $"{place}.{Named(name)}");
            }
            else if (node is JsonArray list)
            {
                for (var index = 0; index < list.Count; index++)
                    Say(list[index], $"{place}[{Mark(list[index]) ?? index.ToString(CultureInfo.InvariantCulture)}]");
            }
            else
            {
                lines.Add($"{place} = {Named(node?.ToString() ?? "null")}");
            }
        }

        // An item said by what it is, not by its place: its identifier, or the two steps of a flow.
        string? Mark(JsonNode? item) => item is not JsonObject record ? null
            : record["id"] is { } id ? Named(id.GetValue<string>())
            : record["source"] is { } source ? $"{Named(source.GetValue<string>())} > {Named(record["target"]!.GetValue<string>())}" : null;

        void Read(JsonNode map)
        {
            foreach (var lane in map["lanes"]!.AsArray())
                names[lane!["id"]!.GetValue<string>()] = lane["name"]!.GetValue<string>();
            foreach (var step in map["steps"]!.AsArray())
            {
                names[step!["id"]!.GetValue<string>()] = step["label"]!.GetValue<string>();
                // The code of a pain point is a number of its project, and the identifier of an operation a new one.
                foreach (var use in step["sheet"]?["uses"]?.AsArray() ?? [])
                    use!.AsObject().Remove("pain_point_code");
                foreach (var line in step["sheet"]?["procedure"]?.AsArray() ?? [])
                    line!.AsObject().Remove("id");
                if (step["sub_map"] is { } detail)
                    Read(detail);
            }
        }

        string Named(string text) => names.Aggregate(text, (said, name) => said.Replace(name.Key, name.Value, StringComparison.Ordinal));
    }
}
