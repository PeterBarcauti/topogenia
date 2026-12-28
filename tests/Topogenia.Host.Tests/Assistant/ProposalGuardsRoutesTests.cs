// ProposalGuardsRoutesTests.cs
// What a proposal may not write, through the whole host (3.6, lot 13 task 13.15): the actor that follows its lane, a translation confirmed by a person, a separator in the name of a tool, a text in its own language, and nothing at all for a contributor, a reader or under the version of a preview gone by.

using System.Text.Json.Nodes;
using Topogenia.Domain.Model;
using Topogenia.Domain.Values;
using Topogenia.Host.Tests.Infrastructure;
using Topogenia.Host.Tests.Steps;
using Topogenia.Persistence.Tests.Infrastructure;

namespace Topogenia.Host.Tests.Assistant;

public sealed class ProposalGuardsRoutesTests(ApiHosts hosts) : IClassFixture<ApiHosts>
{
    private static JsonObject In(string language, string text) => new() { [language] = text };

    private static JsonNode StepOf(JsonNode copy, int rank) => copy["map"]!["steps"]![rank - 1]!;

    /// <summary>The two doors of a proposal: a translation into English, a general proposal.</summary>
    public static TheoryData<EngineKind, string?> Doors()
    {
        var data = new TheoryData<EngineKind, string?>();
        foreach (var kind in Engines.All)
        {
            data.Add(kind, "en");
            data.Add(kind, null);
        }
        return data;
    }

    /// <summary>Test 3 of the reading grid: the translation of the lane is the one of the actor, whatever the proposal says of the actor.</summary>
    [Theory]
    [MemberData(nameof(Doors))]
    public async Task The_actor_that_follows_its_lane_takes_the_translation_of_the_lane_and_goes_on_following_it(EngineKind kind, string? language)
    {
        using var bench = await ProposalBench.OpenAsync(await hosts.OfAsync(kind), ProposalBench.Workshop.Replace("Le technicien", "Atelier", StringComparison.Ordinal));
        var proposal = await bench.CopyAsync();
        proposal["map"]!["lanes"]![0]!["translations"] = In("en", "Workshop");
        StepOf(proposal, 1)["sheet"]!["actor_translations"] = In("en", "Somebody else");

        await bench.ApplyAsync(proposal, language);

        async Task<List<string>> HeldAsync() => [.. (await bench.WorkspaceAsync()).All<Translation>()
            .Select(translation => $"{Codes.Of(translation.ObjectType)}.{Codes.Of(translation.Field)} {translation.Text} {Codes.Of(translation.Source)}").Order(StringComparer.Ordinal)];
        Assert.Equal(["lane.name Workshop auto", "sheet.actor Workshop auto"], await HeldAsync());
        var lane = (await bench.Client.GetAsync($"/api/maps/{bench.MapId}")).Ok().GetProperty("map").GetProperty("lanes")[0];
        (await bench.Client.PatchAsync($"/api/lanes/{lane.GetProperty("id").GetGuid()}", new { translations = new { en = "Shop floor" } }, lane.GetProperty("version").GetInt32())).Ok();
        Assert.Equal(["lane.name Shop floor manual", "sheet.actor Shop floor manual"], await HeldAsync());
    }

    /// <summary>
    /// Test 4 of the reading grid: confirmed by a person, kept; automatic, replaced; typed by a person then left « to
    /// review » by its original, replaced and no longer to review. The preview says exactly what the application does.
    /// </summary>
    [Theory]
    [MemberData(nameof(Doors))]
    public async Task A_translation_a_person_confirmed_stays_and_an_automatic_one_or_one_to_review_is_replaced(EngineKind kind, string? language)
    {
        // The translations of a file opened are the ones a person confirmed there.
        using var bench = await ProposalBench.OpenAsync(await hosts.OfAsync(kind), ProposalBench.Workshop
            .Replace("\"label\": \"Mesurer\",", "\"label\": \"Mesurer\", \"translations\": { \"en\": \"Gauge\" },", StringComparison.Ordinal)
            .Replace("\"label\": \"Archiver\"", "\"label\": \"Archiver\", \"translations\": { \"en\": \"File\" }", StringComparison.Ordinal)
            .Replace("\"purpose\": \"Relever la cote.\",", "\"purpose\": \"Relever la cote.\", \"purpose_translations\": { \"en\": \"Take the size\" },", StringComparison.Ordinal));
        var automatic = await bench.CopyAsync();
        StepOf(automatic, 2)["translations"] = In("en", "Former approval");
        StepOf(automatic, 1)["sheet"]!["free_text_translations"] = In("en", "Former text");
        await bench.ApplyAsync(automatic, "en");
        var third = (await bench.Client.GetAsync($"/api/maps/{bench.MapId}")).Ok().GetProperty("map").GetProperty("steps").EnumerateArray().Single(step => step.GetProperty("code").GetString() == bench.Step(3));
        (await bench.Client.PatchAsync($"/api/steps/{third.GetProperty("id").GetGuid()}", new { label = "Classer" }, third.GetProperty("version").GetInt32())).Ok();
        Assert.Equal(["step.label Classer = File manual stale", "step.label Mesurer = Gauge manual", "step.label Valider = Former approval auto", "sheet.free_text Voir le classeur. = Former text auto",
            "sheet.purpose Relever la cote. = Take the size manual"], (await bench.TranslationsAsync("en")).OrderBy(text => text[..5] == "sheet").ThenBy(text => text, StringComparer.Ordinal));
        var proposal = await bench.CopyAsync();
        StepOf(proposal, 1)["translations"] = In("en", "Proposed 1");
        StepOf(proposal, 2)["translations"] = In("en", "Proposed 2");
        StepOf(proposal, 3)["translations"] = In("en", "Proposed 3");
        StepOf(proposal, 1)["sheet"]!["purpose_translations"] = In("en", "Proposed 4");
        StepOf(proposal, 1)["sheet"]!["free_text_translations"] = In("en", "Proposed 5");

        var preview = await bench.ApplyAsync(proposal, language);

        Assert.Equal([$"translation_kept:{bench.Step(1)}"], ProposalBench.Warnings(preview));
        Assert.Equal(["step.label Classer = Proposed 3 auto", "step.label Mesurer = Gauge manual", "step.label Valider = Proposed 2 auto", "sheet.free_text Voir le classeur. = Proposed 5 auto",
            "sheet.purpose Relever la cote. = Take the size manual"], (await bench.TranslationsAsync("en")).OrderBy(text => text[..5] == "sheet").ThenBy(text => text, StringComparer.Ordinal));
        if (language is not null)
            Assert.Equal(["Gauge True", "Take the size True", "Proposed 5 False", "Proposed 2 False", "Proposed 3 False"],
                preview.GetProperty("translations").EnumerateArray().Select(text => $"{text.GetProperty("text").GetString()} {text.GetProperty("kept").GetBoolean()}"));
        // Undone, the translation to review is the one it was.
        (await bench.Client.PostAsync($"/api/maps/{bench.MapId}/undo")).Ok();
        Assert.Contains("step.label Classer = File manual stale", await bench.TranslationsAsync("en"));
    }

    public static TheoryData<EngineKind, string> Separators()
    {
        var data = new TheoryData<EngineKind, string>();
        foreach (var kind in Engines.All)
        {
            foreach (var separator in new[] { ',', ';', '\n', (char)0x3001, (char)0xFF0C, (char)0xFF1B, (char)0xFF64 })
                data.Add(kind, separator.ToString());
        }
        return data;
    }

    /// <summary>Test 7 of the reading grid: a name of tool stands in a list, so that its translation holds no separator of a list.</summary>
    [Theory]
    [MemberData(nameof(Separators))]
    public async Task A_translation_of_a_tool_that_holds_a_separator_is_refused_and_writes_nothing(EngineKind kind, string separator)
    {
        using var bench = await ProposalBench.OpenAsync(await hosts.OfAsync(kind));
        var proposal = await bench.CopyAsync();
        proposal["project"]!["tool_translations"] = new JsonArray(new JsonObject { ["name"] = "Tableur", ["translations"] = In("ja", $"表{separator}計算") });
        foreach (var language in new[] { null, "ja" })
        {
            (await bench.TryPreviewAsync(proposal, language)).Refused(400, "FICHIER_INVALIDE");
            (await bench.TryApplyAsync(proposal, await bench.VersionAsync(), language)).Refused(400, "FICHIER_INVALIDE");
        }
        Assert.Empty(await bench.TranslationsAsync("ja"));
    }

    [Theory]
    [MemberData(nameof(Engines.All), MemberType = typeof(Engines))]
    public async Task A_slash_and_the_middle_dot_of_the_katakana_stay_in_the_translation_of_a_tool(EngineKind kind)
    {
        using var bench = await ProposalBench.OpenAsync(await hosts.OfAsync(kind));
        var proposal = await bench.CopyAsync();
        var dotted = $"メール{(char)0x30FB}ソフト";
        proposal["project"]!["tool_translations"] = new JsonArray(new JsonObject { ["name"] = "Tableur", ["translations"] = In("ja", "Portail / Guichet") },
            new JsonObject { ["name"] = "Messagerie", ["translations"] = In("ja", dotted) });
        await bench.ApplyAsync(proposal, "ja");
        Assert.Equal([$"tool.name Messagerie = {dotted} auto", "tool.name Tableur = Portail / Guichet auto"], (await bench.TranslationsAsync("ja")).Order(StringComparer.Ordinal));
    }

    /// <summary>
    /// Test 8 of the reading grid: a process written in English and inserted in a French project keeps its language. Into
    /// English its texts take nothing; into French they take their translation, the texts of the project nothing.
    /// </summary>
    [Theory]
    [MemberData(nameof(Engines.All), MemberType = typeof(Engines))]
    public async Task A_detailed_map_of_another_language_is_translated_from_its_own(EngineKind kind)
    {
        using var bench = await ProposalBench.OpenAsync(await hosts.OfAsync(kind));
        const string english = """
            { "format": "topogenia", "version": "1.7", "project": { "name": "Weighing", "language": "en" },
              "map": { "notes": [ { "text": "Ask the shift" } ], "lanes": [ { "id": "c1", "name": "Laboratory" } ],
                "steps": [ { "id": "e1", "lane": "c1", "label": "Weigh", "sheet": { "purpose": "Know the mass.", "outputs": [ { "id": "d", "name": "Mass" } ] } } ], "flows": [] } }
            """;
        var insert = $"/api/maps/{bench.MapId}/insert-pmap";
        var lane = (await bench.Client.GetAsync($"/api/maps/{bench.MapId}")).Ok().GetProperty("map").GetProperty("lanes")[0].GetProperty("id").GetGuid();
        var version = (await bench.Client.PostAsync($"{insert}/preview", new { content = english })).Ok().GetProperty("structure_version").GetInt32();
        (await bench.Client.PostAsync(insert, new { content = english, lane_id = lane, column = 3, row = 0, with_sheets = true }, version)).Ok();

        // Into English: the texts of the project take theirs, those of the inserted map are English already.
        var copy = await bench.CopyAsync();
        var inserted = copy["map"]!["steps"]!.AsArray().Single(step => step!["sub_map"] is not null)!;
        StepOf(copy, 1)["translations"] = In("en", "Measure");
        inserted["sub_map"]!["steps"]![0]!["translations"] = In("en", "Weigh again");
        inserted["sub_map"]!["steps"]![0]!["sheet"]!["purpose_translations"] = In("en", "Know the mass again.");
        inserted["sub_map"]!["notes"]![0]!["translations"] = In("en", "Ask the shift again");
        await bench.ApplyAsync(copy, "en");
        Assert.Equal(["step.label Mesurer = Measure auto", "step.label Weighing = Weighing manual"], await bench.TranslationsAsync("en"));

        // Into French, the language of the file: a model writes the text itself in French, which is its translation.
        copy = await bench.CopyAsync();
        inserted = copy["map"]!["steps"]!.AsArray().Single(step => step!["sub_map"] is not null)!["sub_map"]!;
        inserted["lanes"]![0]!["name"] = "Laboratoire";
        inserted["steps"]![0]!["label"] = "Peser";
        inserted["steps"]![0]!["sheet"]!["purpose"] = "Connaître la masse.";
        inserted["steps"]![0]!["sheet"]!["outputs"]![0]!["name"] = "Masse";
        inserted["notes"]![0]!["text"] = "Demander à l'équipe";
        await bench.ApplyAsync(copy, "fr");
        Assert.Equal(["document.name Mass = Masse auto", "lane.name Laboratory = Laboratoire auto", "note.text Ask the shift = Demander à l'équipe auto", "sheet.purpose Know the mass. = Connaître la masse. auto",
            "step.label Weigh = Peser auto"], (await bench.TranslationsAsync("fr")).Order(StringComparer.Ordinal));
    }

    /// <summary>Test 9 of the reading grid: the facilitator alone, and only on the map his preview read.</summary>
    [Theory]
    [MemberData(nameof(Engines.All), MemberType = typeof(Engines))]
    public async Task A_contributor_and_a_reader_are_refused_and_so_is_a_preview_gone_by(EngineKind kind)
    {
        var project = await ApiProject.CreateAsync(await hosts.OfAsync(kind));
        await project.AddStepAsync(0, "Mesurer");
        using var facilitator = project.Facilitator;
        var copy = JsonNode.Parse((await facilitator.GetAsync($"/api/projects/{project.Id}/pmap?with_sheets=true")).Body)!;
        copy["version"] = "1.7";
        copy["map"]!["notes"] = new JsonArray(new JsonObject { ["text"] = "Demander le gabarit", ["translations"] = In("en", "Ask for the gauge") });
        copy["map"]!["steps"]![0]!["needs_review"] = true;
        copy["map"]!["steps"]![0]!["translations"] = In("en", "Measure");
        var url = $"/api/maps/{project.RootMapId}/assistant";
        var pmap = copy.ToJsonString();
        var version = (await facilitator.PostAsync($"{url}/preview", new { pmap })).Ok().GetProperty("structure_version").GetInt32();
        foreach (var language in new[] { null, "en" })
        {
            foreach (var other in new[] { project.Contributor, project.Reader })
            {
                using (other)
                {
                    (await other.PostAsync($"{url}/preview", new { pmap, language })).Refused(403, "ACCES_REFUSE");
                    (await other.PostAsync($"{url}/apply", new { pmap, language }, version)).Refused(403, "ACCES_REFUSE");
                }
            }
        }
        // Another note is added in the meantime: the preview is of a map gone by.
        (await facilitator.PostAsync($"{url}/apply", new { pmap }, version)).Ok();
        (await facilitator.PostAsync($"{url}/apply", new { pmap }, version)).Refused(409, "CONFLIT_VERSION");
        var read = JsonNode.Parse((await facilitator.GetAsync($"/api/projects/{project.Id}/pmap?with_sheets=true")).Body)!;
        Assert.Single(read["map"]!["notes"]!.AsArray());
    }
}
